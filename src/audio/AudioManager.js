import * as THREE from 'three';
import { AUDIO_DEFAULTS, AUDIO_MANIFEST, clamp01, computeChannelGain } from './AudioConfig.js';
import { AudioLoader } from './AudioLoader.js';
import { AmbientAudio } from './AmbientAudio.js';
import { PlayerAudio } from './PlayerAudio.js';
import { VehicleAudio } from './VehicleAudio.js';
import { FarmingAudio } from './FarmingAudio.js';
import { CombatAudio } from './CombatAudio.js';
import { EnemyAudio } from './EnemyAudio.js';
import { UIAudio } from './UIAudio.js';

/**
 * Centralized game AudioManager built on native Web Audio submix buses + Three.js AudioListener
 * / spatial PannerNodes, with tiered lazy asset loading, voice polyphony limits, mobile
 * autoplay unlock, and full procedural fallback.
 */
export class AudioManager {
  constructor(options = {}) {
    this.volumes = { ...AUDIO_DEFAULTS, ...(options.volumes || {}) };
    this.muted = Boolean(this.volumes.muted);
    this.ctx = null;
    this.listener = null;
    this.buses = {};
    this.loader = new AudioLoader(options.manifest || AUDIO_MANIFEST);

    this._lastPlayAt = new Map();
    this._activeVoices = new Map(); // id -> count
    this._loops = new Map(); // key -> { id, source, gain, panner, bus, targetGain }
    this._noiseBuffer = null;
    this._eventUnsubs = [];
    this._unlockBound = false;
    this._onGesture = this._onGesture.bind(this);
    this._onVisibility = this._onVisibility.bind(this);

    this.ambient = new AmbientAudio(this);
    this.player = new PlayerAudio(this);
    this.vehicle = new VehicleAudio(this);
    this.farming = new FarmingAudio(this);
    this.combat = new CombatAudio(this);
    this.enemy = new EnemyAudio(this);
    this.ui = new UIAudio(this);

    this._bindMobileUnlockers();
  }

  _bindMobileUnlockers() {
    if (this._unlockBound || typeof window === 'undefined') return;
    this._unlockBound = true;
    const opts = { passive: true };
    window.addEventListener('pointerdown', this._onGesture, opts);
    window.addEventListener('touchstart', this._onGesture, opts);
    window.addEventListener('keydown', this._onGesture, opts);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibility);
    }
  }

  _unbindMobileUnlockers() {
    if (!this._unlockBound || typeof window === 'undefined') return;
    this._unlockBound = false;
    window.removeEventListener('pointerdown', this._onGesture);
    window.removeEventListener('touchstart', this._onGesture);
    window.removeEventListener('keydown', this._onGesture);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this._onVisibility);
    }
  }

  _onGesture() {
    const ctx = this._ensureContext(true);
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    // Silent 1-sample unlock for iOS Safari / Android Chrome WebViews
    try {
      const buf = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // ignore if already running
    }
    this.loader.preloadTier('essential', ctx);
  }

  _onVisibility() {
    if (typeof document === 'undefined' || !this.ctx) return;
    if (document.hidden) {
      this.ctx.suspend?.().catch(() => {});
    } else if (!this.muted) {
      this.ctx.resume?.().catch(() => {});
    }
  }

  attachListener(camera) {
    if (!camera || typeof THREE === 'undefined') return null;
    if (!this.listener && typeof THREE.AudioListener === 'function') {
      try {
        this.listener = new THREE.AudioListener();
        camera.add?.(this.listener);
        if (!this.ctx && this.listener.context) {
          this.ctx = this.listener.context;
          this._buildBuses(this.ctx);
        }
      } catch {
        this.listener = null;
      }
    }
    return this.listener;
  }

  _ensureContext(fromGesture = false) {
    if (this.ctx) {
      if (this.ctx.state === 'suspended' && !this.muted) {
        this.ctx.resume().catch(() => {});
      }
      if (!this.buses.master) {
        this._buildBuses(this.ctx);
      }
      return this.ctx;
    }

    if (
      !fromGesture &&
      typeof navigator !== 'undefined' &&
      navigator.userActivation &&
      !navigator.userActivation.hasBeenActive
    ) {
      return null;
    }

    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      this.ctx = this.listener?.context || new AudioCtx();
      this._buildBuses(this.ctx);
      this.loader.preloadTier('essential', this.ctx);
      return this.ctx;
    } catch {
      return null;
    }
  }

  _getCtx() {
    if (this.muted || computeChannelGain(this.volumes, 'sfx') <= 0 && computeChannelGain(this.volumes, 'environment') <= 0 && computeChannelGain(this.volumes, 'music') <= 0) {
      return null;
    }
    return this._ensureContext(false);
  }

  _buildBuses(ctx) {
    if (!ctx || this.buses.master) return;
    const destination = this.listener?.getInput?.() || ctx.destination;
    const master = ctx.createGain();
    const music = ctx.createGain();
    const sfx = ctx.createGain();
    const environment = ctx.createGain();

    music.connect(master);
    sfx.connect(master);
    environment.connect(master);
    master.connect(destination);

    this.buses = { master, music, sfx, environment };
    this._applyBusGains();
  }

  _getBusNode(busName = 'sfx') {
    if (!this.buses.master) this._buildBuses(this.ctx);
    return this.buses[busName] || this.buses.sfx || this.ctx?.destination || null;
  }

  _applyBusGains() {
    if (!this.ctx || !this.buses.master) return;
    const now = this.ctx.currentTime;
    const m = this.muted ? 0 : clamp01(this.volumes.master, AUDIO_DEFAULTS.master);
    this.buses.master.gain.setTargetAtTime(m, now, 0.03);
    this.buses.music.gain.setTargetAtTime(clamp01(this.volumes.music, AUDIO_DEFAULTS.music), now, 0.04);
    this.buses.sfx.gain.setTargetAtTime(clamp01(this.volumes.sfx, AUDIO_DEFAULTS.sfx), now, 0.03);
    this.buses.environment.gain.setTargetAtTime(clamp01(this.volumes.environment, AUDIO_DEFAULTS.environment), now, 0.05);
  }

  setVolumes(next = {}) {
    if (!next || typeof next !== 'object') return this.getVolumes();
    if (next.master !== undefined) this.volumes.master = clamp01(next.master, this.volumes.master);
    if (next.music !== undefined) this.volumes.music = clamp01(next.music, this.volumes.music);
    if (next.sfx !== undefined) this.volumes.sfx = clamp01(next.sfx, this.volumes.sfx);
    if (next.environment !== undefined) this.volumes.environment = clamp01(next.environment, this.volumes.environment);
    if (next.muted !== undefined) {
      this.muted = Boolean(next.muted);
      this.volumes.muted = this.muted;
    }
    this._applyBusGains();
    return this.getVolumes();
  }

  getVolumes() {
    return {
      master: this.volumes.master,
      music: this.volumes.music,
      sfx: this.volumes.sfx,
      environment: this.volumes.environment,
      muted: this.muted,
    };
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    this.volumes.muted = this.muted;
    this._applyBusGains();
    if (this.muted && this.ctx) {
      for (const loop of this._loops.values()) {
        loop.gain?.gain?.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      }
    }
  }

  _canPlay(key, minGapMs = 65) {
    if (minGapMs <= 0) return true;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this._lastPlayAt.get(key) || 0;
    if (now - prev < minGapMs) return false;
    this._lastPlayAt.set(key, now);
    return true;
  }

  /**
   * Plays a registered CC0 cue (non-spatial or 3D positional when `worldPos` is provided).
   * Falls back to `fallbackFn()` immediately if buffer is still lazy-loading or missing.
   */
  play(id, { worldPos = null, volumeScale = 1, pitchScale = 1, fallback = null, listenerPos = null } = {}) {
    const spec = this.loader.getSpec(id);
    const bus = spec?.bus || 'sfx';
    if (this.muted || computeChannelGain(this.volumes, bus) <= 0) return false;
    const ctx = this._ensureContext(false);
    if (!ctx) return false;

    // Distance early-out when listenerPos & worldPos known (saves mobile CPU!)
    const maxDist = spec?.maxDistance || 65;
    if (worldPos && listenerPos) {
      const dx = worldPos.x - listenerPos.x;
      const dy = (worldPos.y || 0) - (listenerPos.y || 0);
      const dz = worldPos.z - listenerPos.z;
      if (dx * dx + dy * dy + dz * dz > maxDist * maxDist) return false;
    }

    const maxVoices = spec?.maxVoices || 6;
    const active = this._activeVoices.get(id) || 0;
    if (active >= maxVoices) return false;

    if (!this._canPlay(id, spec?.minGapMs ?? 55)) return false;

    const buffer = this.loader.getCached(id);
    if (!buffer) {
      // Queue lazy fetch for future calls and trigger lightweight procedural fallback right now
      this.loader.load(id, ctx);
      if (typeof fallback === 'function') fallback();
      return false;
    }

    try {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const jitter = spec?.pitchVar ? (Math.random() * 2 - 1) * spec.pitchVar : 0;
      src.playbackRate.value = Math.max(0.45, Math.min(2.2, pitchScale * (1 + jitter)));

      const gain = ctx.createGain();
      gain.gain.value = clamp01((spec?.volume ?? 0.5) * volumeScale, 0.5);

      const destBus = this._getBusNode(bus);
      let panner = null;

      if (worldPos && typeof ctx.createPanner === 'function') {
        panner = ctx.createPanner();
        panner.panningModel = 'HRTF';
        panner.distanceModel = 'inverse';
        panner.refDistance = spec?.refDistance || 6;
        panner.maxDistance = maxDist;
        panner.rolloffFactor = spec?.rolloffFactor ?? 1.35;
        panner.positionX.value = Number(worldPos.x) || 0;
        panner.positionY.value = Number(worldPos.y) || 0;
        panner.positionZ.value = Number(worldPos.z) || 0;
        src.connect(gain);
        gain.connect(panner);
        panner.connect(destBus);
      } else {
        src.connect(gain);
        gain.connect(destBus);
      }

      this._activeVoices.set(id, active + 1);
      src.onended = () => {
        const cur = this._activeVoices.get(id) || 1;
        this._activeVoices.set(id, Math.max(0, cur - 1));
        try {
          src.disconnect();
          gain.disconnect();
          panner?.disconnect();
        } catch {
          // ignore
        }
      };

      src.start(ctx.currentTime);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Starts or smoothly updates a persistent looping sound (ambient, engine, machine).
   */
  updateLoop(key, id, { active = true, gainScale = 1, pitchScale = 1, worldPos = null } = {}) {
    const spec = this.loader.getSpec(id);
    const bus = spec?.bus || 'sfx';
    const existing = this._loops.get(key);

    if (!active || this.muted || computeChannelGain(this.volumes, bus) <= 0) {
      if (existing && this.ctx) {
        existing.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      return;
    }

    const ctx = this._ensureContext(false);
    if (!ctx) return;

    if (!existing) {
      const buffer = this.loader.getCached(id);
      if (!buffer) {
        this.loader.load(id, ctx);
        return;
      }
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.playbackRate.value = Math.max(0.4, Math.min(2.4, pitchScale));

      const gain = ctx.createGain();
      gain.gain.value = 0;

      const destBus = this._getBusNode(bus);
      let panner = null;
      if (worldPos && typeof ctx.createPanner === 'function') {
        panner = ctx.createPanner();
        panner.distanceModel = 'inverse';
        panner.refDistance = spec?.refDistance || 6;
        panner.maxDistance = spec?.maxDistance || 40;
        panner.rolloffFactor = 1.4;
        src.connect(gain);
        gain.connect(panner);
        panner.connect(destBus);
      } else {
        src.connect(gain);
        gain.connect(destBus);
      }

      src.start(ctx.currentTime);
      this._loops.set(key, { id, src, gain, panner, bus });
    }

    const loop = this._loops.get(key);
    if (!loop) return;
    const targetGain = clamp01((spec?.volume ?? 0.35) * gainScale, 0);
    loop.gain.gain.setTargetAtTime(targetGain, ctx.currentTime, 0.08);
    loop.src.playbackRate.setTargetAtTime(Math.max(0.4, Math.min(2.4, pitchScale)), ctx.currentTime, 0.07);
    if (loop.panner && worldPos) {
      loop.panner.positionX.setTargetAtTime(Number(worldPos.x) || 0, ctx.currentTime, 0.06);
      loop.panner.positionY.setTargetAtTime(Number(worldPos.y) || 0, ctx.currentTime, 0.06);
      loop.panner.positionZ.setTargetAtTime(Number(worldPos.z) || 0, ctx.currentTime, 0.06);
    }
  }

  stopLoop(key) {
    const loop = this._loops.get(key);
    if (!loop) return;
    try {
      loop.src.stop();
      loop.src.disconnect();
      loop.gain.disconnect();
      loop.panner?.disconnect();
    } catch {
      // ignore
    }
    this._loops.delete(key);
  }

  /**
   * Synchronizes Three.js AudioListener world transform with active camera each frame.
   */
  update(dt, context = {}) {
    if (!this.ctx || this.muted) return;
    if (this.listener && context.camera && typeof this.listener.updateMatrixWorld === 'function') {
      // AudioListener is already parented to camera; matrixWorld updates automatically during render
    }
    this.ambient.update(dt, context);
    this.farming.update(dt, context);
    this.enemy.update(dt, context);
  }

  // --- Procedural Web Audio Fallback Primitives (routed through SFX submix bus) ---
  _tone(freqStart, freqEnd, duration, type = 'triangle', volume = 0.1, delaySec = 0) {
    const ctx = this._getCtx();
    if (!ctx) return;
    const now = ctx.currentTime + Math.max(0, delaySec);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(this._getBusNode('sfx'));
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {}
    };
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  _noiseBurst(duration, filterFreq, volume = 0.2) {
    const ctx = this._getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (!this._noiseBuffer || this._noiseBuffer.sampleRate !== ctx.sampleRate) {
      const len = Math.max(1, Math.floor(ctx.sampleRate * 0.6));
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      this._noiseBuffer = buf;
    }
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this._getBusNode('sfx'));
    src.onended = () => {
      try {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {}
    };
    src.start(now, 0, Math.min(0.6, duration));
  }

  // --- EventManager bindings ---
  bindEvents(eventManager) {
    if (!eventManager || typeof eventManager.on !== 'function') return () => {};
    this.unbindEvents();
    this._eventUnsubs.push(
      eventManager.on('audio:pickup', (p) => this.playPickup(Boolean(p?.isGold))),
      eventManager.on('audio:shopBuy', () => this.playShopBuy()),
      eventManager.on('audio:zombieHit', () => this.playZombieHit()),
      eventManager.on('audio:zombieDeath', () => this.playZombieDeath()),
      eventManager.on('audio:playerHurt', () => this.playPlayerHurt()),
      eventManager.on('audio:explosion', () => this.playExplosion()),
      eventManager.on('audio:cropHarvest', () => this.playHarvestCrop())
    );
    return () => this.unbindEvents();
  }

  unbindEvents() {
    for (let i = 0; i < this._eventUnsubs.length; i += 1) {
      this._eventUnsubs[i]();
    }
    this._eventUnsubs.length = 0;
  }

  // --- Backward-Compatible API Delegating to Domain Modules ---
  playGunshot(kind = 'rifle') { return this.combat.playGunshot(kind); }
  playClick(freq = 640, dur = 0.045) { return this.ui.playClick(freq, dur); }
  playChopWood() { return this.player.playGatherWood(); }
  playMineStone(isGold = false) { return this.player.playGatherStone(isGold); }
  playPickup(isGold = false) { return this.ui.playPickup(isGold); }
  playShopBuy() { return this.ui.playShopBuy(); }
  playZombieHit() { return this.enemy.playZombieHit(); }
  playZombieDeath() { return this.enemy.playZombieDeath(); }
  playPlayerHurt() { return this.player.playHurt(); }
  playExplosion() { return this.combat.playExplosion(); }
  playFuseHiss() { return this.combat.playFuseHiss(); }
  playArrowShoot() { return this.combat.playArrowShoot(); }
  playArrowHit() { return this.combat.playArrowHit(); }
  playHarvestCrop() { return this.farming.playHarvestCrop(); }
  updateEngineSound(active, speedRatio = 0, mode = 'vehicle', load = 0) {
    return this.vehicle.updateEngine(active, speedRatio, mode, load);
  }

  dispose() {
    this.unbindEvents();
    this._unbindMobileUnlockers();
    for (const key of Array.from(this._loops.keys())) {
      this.stopLoop(key);
    }
    this.vehicle.dispose();
    this.loader.dispose();
    if (this.listener?.parent) {
      this.listener.parent.remove?.(this.listener);
    }
    this.listener = null;
    if (this.ctx && typeof this.ctx.close === 'function') {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.buses = {};
    this._noiseBuffer = null;
  }
}

export { AudioManager as SoundManager };
