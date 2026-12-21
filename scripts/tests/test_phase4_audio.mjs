import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';

import { AUDIO_DEFAULTS, AUDIO_MANIFEST, clamp01, computeChannelGain } from '../../src/audio/AudioConfig.js';
import { AudioManager } from '../../src/audio/AudioManager.js';
import { SoundManager } from '../../src/core/SoundManager.js';
import { SettingsManager } from '../../src/core/SettingsManager.js';
import { EventManager } from '../../src/core/EventManager.js';

// 1. Verify every asset path registered in AUDIO_MANIFEST exists on disk & is compact
const rootDir = process.cwd();
let totalAssetBytes = 0;
for (const [id, spec] of Object.entries(AUDIO_MANIFEST)) {
  assert.ok(spec.url.startsWith('./audio/'), `Manifest url for ${id} should start with ./audio/`);
  const absPath = path.resolve(rootDir, 'public', spec.url.replace(/^\.\//, ''));
  assert.ok(fs.existsSync(absPath), `Missing public audio file for ${id}: ${absPath}`);
  const st = fs.statSync(absPath);
  const maxBytes = spec.bus === 'music' ? 3 * 1024 * 1024 : 1024 * 1024;
  assert.ok(st.size > 512 && st.size < maxBytes, `Unexpected file size for ${id}: ${st.size} bytes`);
  totalAssetBytes += st.size;
}
assert.equal(Object.keys(AUDIO_MANIFEST).length, 81, 'Expected all 81 curated CC0 audio cues (78 + 3 music themes)');

// 2. Volume math & mute safety
assert.equal(clamp01(1.5), 1);
assert.equal(clamp01(-0.2), 0);
assert.equal(computeChannelGain({ master: 0.8, music: 0.5, muted: false }, 'music'), 0.4);
assert.equal(computeChannelGain({ master: 0.8, music: 0.5, muted: true }, 'music'), 0);

// 3. SettingsManager audio persistence round-trip
const memStore = new Map();
const storageMock = {
  getItem: (k) => memStore.get(k) ?? null,
  setItem: (k, v) => memStore.set(k, String(v)),
};
const sm1 = new SettingsManager(storageMock);
assert.deepEqual(sm1.data.audio, AUDIO_DEFAULTS);
sm1.data.audio.master = 0.55;
sm1.data.audio.music = 0.2;
sm1.data.audio.sfx = 0.75;
sm1.data.audio.environment = 0.4;
sm1.data.audio.muted = true;
sm1.save();

const sm2 = new SettingsManager(storageMock);
assert.equal(sm2.data.audio.master, 0.55);
assert.equal(sm2.data.audio.music, 0.2);
assert.equal(sm2.data.audio.sfx, 0.75);
assert.equal(sm2.data.audio.environment, 0.4);
assert.equal(sm2.data.audio.muted, true);

// 4. AudioManager & SoundManager facade + Mocked WebAudio submix buses, 3D positional panner & cleanup
function createMockAudioContext() {
  const createdNodes = [];
  const makeGain = () => {
    const node = {
      gain: { value: 1, setValueAtTime: () => {}, setTargetAtTime: (v) => { node.gain.value = v; }, exponentialRampToValueAtTime: () => {} },
      connect: () => {},
      disconnect: () => { node.disconnected = true; },
    };
    createdNodes.push(node);
    return node;
  };
  const makePanner = () => {
    const node = {
      panningModel: 'HRTF',
      distanceModel: 'inverse',
      refDistance: 6,
      maxDistance: 40,
      rolloffFactor: 1,
      positionX: { value: 0, setTargetAtTime: (v) => { node.positionX.value = v; } },
      positionY: { value: 0, setTargetAtTime: (v) => { node.positionY.value = v; } },
      positionZ: { value: 0, setTargetAtTime: (v) => { node.positionZ.value = v; } },
      connect: () => {},
      disconnect: () => { node.disconnected = true; },
    };
    createdNodes.push(node);
    return node;
  };
  return {
    state: 'running',
    currentTime: 0,
    sampleRate: 44100,
    destination: { id: 'dest' },
    createdNodes,
    resume: async () => {},
    suspend: async () => {},
    close: async () => {},
    createGain: makeGain,
    createPanner: makePanner,
    createBiquadFilter: () => ({ type: 'lowpass', frequency: { value: 200 }, connect: () => {}, disconnect: () => {} }),
    createBuffer: (ch, len) => ({ sampleRate: 44100, length: len, getChannelData: () => new Float32Array(len) }),
    createOscillator: () => ({
      type: 'triangle',
      frequency: { value: 440, setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {}, setTargetAtTime: () => {} },
      connect: () => {},
      disconnect: () => {},
      start: () => {},
      stop: () => {},
    }),
    createBufferSource: () => {
      const src = {
        buffer: null,
        loop: false,
        playbackRate: { value: 1, setTargetAtTime: () => {} },
        connect: () => {},
        disconnect: () => { src.disconnected = true; },
        start: () => {},
        stop: () => { src.stopped = true; },
        onended: null,
      };
      createdNodes.push(src);
      return src;
    },
  };
}

assert.equal(SoundManager, AudioManager, 'SoundManager must remain aliased to AudioManager');
const prevWindow = globalThis.window;
globalThis.window = {
  AudioContext: function MockAudioCtx() { return createMockAudioContext(); },
  addEventListener: () => {},
  removeEventListener: () => {},
};

try {
  const mgr = new AudioManager({ volumes: sm2.data.audio });
  assert.equal(mgr.getVolumes().muted, true);
  mgr.setVolumes({ master: 0.9, music: 0.5, sfx: 0.8, environment: 0.6, muted: false });
  assert.equal(mgr.muted, false);

  const ctx = mgr._ensureContext(true);
  assert.ok(ctx && mgr.buses.master && mgr.buses.music && mgr.buses.sfx && mgr.buses.environment);
  assert.ok(Math.abs(mgr.buses.master.gain.value - 0.9) < 1e-6);

  // Inject decoded buffers for positional & loop verification
  const fakeBuf = { duration: 1.0 };
  mgr.loader.buffers.set('wep_rifle_shot', fakeBuf);
  mgr.loader.buffers.set('veh_tractor_loop', fakeBuf);
  mgr.loader.buffers.set('env_ocean_waves', fakeBuf);

  // Distance attenuation early-out beyond maxDistance
  const skippedFar = mgr.play('wep_rifle_shot', {
    worldPos: { x: 200, y: 0, z: 0 },
    listenerPos: { x: 0, y: 0, z: 0 },
  });
  assert.equal(skippedFar, false, 'Positional sound beyond maxDistance should skip cleanly');

  const playedNear = mgr.play('wep_rifle_shot', {
    worldPos: { x: 4, y: 1, z: -3 },
    listenerPos: { x: 0, y: 1, z: 0 },
  });
  assert.equal(playedNear, true, 'Positional sound inside maxDistance should play with 3D panner');

  // Engine RPM + Load loop and clean shutdown
  mgr.updateEngineSound(true, 0.8, 'tractor', 0.55);
  assert.ok(mgr._loops.has('veh_engine'), 'Buffered tractor engine loop should activate');
  mgr.updateEngineSound(false);
  assert.equal(mgr._loops.get('veh_engine').gain.gain.value, 0, 'Stopping engine fades loop gain to 0');

  // EventManager integration + unbind cleanup
  const events = new EventManager();
  mgr.bindEvents(events);
  assert.equal(events.listenerCount('audio:pickup'), 1);
  events.emit('audio:pickup', { isGold: true });

  // Three.js camera listener attach safety
  const cam = new THREE.PerspectiveCamera();
  mgr.attachListener(cam);
  assert.ok(mgr.listener === null || cam.children.includes(mgr.listener));

  mgr.dispose();
  assert.equal(mgr._loops.size, 0, 'All active loops must stop and clear on dispose');
  assert.equal(events.listenerCount('audio:pickup'), 0, 'EventManager listeners must unbind cleanly');
} finally {
  globalThis.window = prevWindow;
}

console.log('ALL AUDIO SYSTEM TESTS PASSED:', {
  curatedClips: Object.keys(AUDIO_MANIFEST).length,
  totalAssetMB: Number((totalAssetBytes / 1024 / 1024).toFixed(2)),
});
