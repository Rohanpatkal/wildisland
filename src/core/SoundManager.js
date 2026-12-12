/**
 * Procedural Web Audio API sound effects for weapons, resource gathering, zombies, vehicles, and UI.
 */
export class SoundManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this._eventUnsubs = [];
  }

  /**
   * Subscribes SoundManager to EventManager audio topics without changing direct calls.
   * @param {import('./EventManager.js').EventManager} eventManager
   * @returns {Function} Unbind callback
   */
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

  dispose() {
    this.unbindEvents();
    if (this.engineOsc) {
      try {
        this.engineOsc.stop();
        this.engineOsc.disconnect();
      } catch {
        // ignore oscillator stop edge cases
      }
      this.engineOsc = null;
      this.engineGain = null;
    }
    if (this.ctx && typeof this.ctx.close === 'function') {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }

  _getCtx() {
    if (this.muted) return null;
    if (typeof navigator !== 'undefined' && navigator.userActivation && !navigator.userActivation.hasBeenActive) {
      return null;
    }
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      this.ctx = new AudioCtx();
    } catch {
      return null;
    }
    return this.ctx;
  }

  setMuted(muted) {
    this.muted = muted;
    if (muted && this.engineGain && this.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
  }

  _tone(freqStart, freqEnd, duration, type = 'triangle', volume = 0.1) {
    const ctx = this._getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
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
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  _noiseBurst(duration, filterFreq, volume = 0.2) {
    const ctx = this._getCtx();
    if (!ctx) return;
    const now = ctx.currentTime;
    const size = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, size, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < size; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (size * 0.28));
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  playGunshot(kind = 'rifle') {
    if (kind === 'tank') {
      this._tone(135, 32, 0.34, 'sawtooth', 0.28);
      this._noiseBurst(0.28, 380, 0.26);
      return;
    }
    this._noiseBurst(kind === 'rifle' ? 0.11 : 0.085, kind === 'rifle' ? 1100 : 1450, 0.22);
  }

  playClick(freq = 640, dur = 0.045) {
    this._tone(freq, freq, dur, 'triangle', 0.08);
  }

  playChopWood() {
    this._tone(190, 75, 0.09, 'triangle', 0.18);
    this._noiseBurst(0.06, 550, 0.14);
  }

  playMineStone(isGold = false) {
    this._tone(isGold ? 1320 : 960, isGold ? 1680 : 620, 0.1, 'sine', 0.14);
    this._noiseBurst(0.05, 1900, 0.1);
  }

  playPickup(isGold = false) {
    this._tone(isGold ? 880 : 660, isGold ? 1320 : 990, 0.14, 'sine', 0.12);
  }

  playShopBuy() {
    this._tone(587, 880, 0.1, 'sine', 0.12);
    setTimeout(() => this._tone(880, 1175, 0.12, 'sine', 0.11), 65);
  }

  playZombieHit() {
    this._tone(260, 110, 0.09, 'sawtooth', 0.12);
  }

  playZombieDeath() {
    this._tone(210, 55, 0.24, 'sawtooth', 0.14);
  }

  playPlayerHurt() {
    this._tone(170, 75, 0.16, 'sawtooth', 0.18);
  }

  playExplosion() {
    this._tone(125, 26, 0.55, 'sawtooth', 0.34);
    this._noiseBurst(0.48, 280, 0.36);
  }

  playFuseHiss() {
    this._tone(680, 1180, 0.22, 'triangle', 0.12);
    this._noiseBurst(0.18, 2800, 0.11);
  }

  playArrowShoot() {
    this._tone(340, 160, 0.11, 'triangle', 0.14);
    this._noiseBurst(0.08, 2200, 0.1);
  }

  playArrowHit() {
    this._tone(210, 95, 0.08, 'triangle', 0.15);
  }

  playHarvestCrop() {
    this._tone(520, 780, 0.12, 'triangle', 0.11);
  }

  updateEngineSound(active, speedRatio = 0, mode = 'vehicle') {
    const ctx = this._getCtx();
    if (!ctx || !active) {
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
      }
      return;
    }

    if (!this.engineOsc) {
      this.engineOsc = ctx.createOscillator();
      this.engineGain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 220;
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 48;
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(ctx.destination);
      this.engineOsc.start();
    }

    const baseFreq = mode === 'tank' ? 38 : mode === 'tractor' ? 31 : 55;
    const pitchRange = mode === 'vehicle' ? 75 : mode === 'tractor' ? 28 : 45;
    const targetFreq = baseFreq + Math.min(1, Math.abs(speedRatio)) * pitchRange;
    const targetVol = 0.035 + Math.min(1, Math.abs(speedRatio)) * 0.045;
    this.engineOsc.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.08);
    this.engineGain.gain.setTargetAtTime(targetVol, ctx.currentTime, 0.08);
  }
}

export { SoundManager as AudioManager };
