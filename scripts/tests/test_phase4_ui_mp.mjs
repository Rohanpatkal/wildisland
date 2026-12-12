import assert from 'node:assert/strict';
import * as THREE from 'three';

import { renderPirateRadar, renderVehicleMinimap } from '../../src/ui/RadarRenderer.js';
import { StorePreview } from '../../src/ui/StorePreview.js';
import { RemotePlayer } from '../../src/multiplayer/RemotePlayer.js';
import { generateRoomCode } from '../../src/multiplayer/NetworkManager.js';

function createMockCtx() {
  const calls = new Set();
  return {
    calls,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    clearRect: () => calls.add('clearRect'),
    fillRect: () => calls.add('fillRect'),
    beginPath: () => calls.add('beginPath'),
    closePath: () => calls.add('closePath'),
    moveTo: () => calls.add('moveTo'),
    lineTo: () => calls.add('lineTo'),
    arc: () => calls.add('arc'),
    ellipse: () => calls.add('ellipse'),
    fill: () => calls.add('fill'),
    stroke: () => calls.add('stroke'),
    save: () => calls.add('save'),
    translate: () => calls.add('translate'),
    rotate: () => calls.add('rotate'),
    restore: () => calls.add('restore'),
  };
}

const mockWorld = {
  getCoastRadiusAt: () => 27,
  fences: [{ x: 2, z: 3 }],
};

// 1. RadarRenderer
const ctx1 = createMockCtx();
renderPirateRadar(ctx1, {
  pos: { x: 0, z: 0 },
  yaw: 0.5,
  world: mockWorld,
  markers: [{ kind: 'ship', x: 30, z: 20, color: '#dc2626' }],
});
assert.ok(ctx1.calls.has('arc') && ctx1.calls.has('stroke'));

const ctx2 = createMockCtx();
const mockCoordsEl = { textContent: '' };
renderVehicleMinimap(
  ctx2,
  {
    pos: { x: 1, z: -2 },
    yaw: 0,
    world: mockWorld,
    farm: { plots: new Map() },
    zombies: { zombies: [] },
    pirateMarkers: [
      { kind: 'pirate', x: 5, z: 2, color: '#ef4444' },
      { kind: 'ship', x: 48, z: -12, color: '#dc2626' },
    ],
  },
  mockCoordsEl
);
assert.ok(ctx2.calls.has('fillRect') && ctx2.calls.has('ellipse'));
assert.ok(ctx2.calls.has('lineTo') && ctx2.calls.has('stroke'), 'Offscreen pirate ship threat chevron should draw on border');
assert.ok(mockCoordsEl.textContent.includes('1, -2'));

// 2. StorePreview SVG & Headless Disposal
const preview = new StorePreview();
const thumb = preview.getThumbnailUrl({ id: 'rifle', icon: '🔫' });
assert.ok(thumb.startsWith('data:image/svg+xml;utf8,'));
preview.dispose();
assert.equal(preview.thumbCache.size, 0);

// 3. RemotePlayer Shared AnimationUtils + Clean Dispose
if (typeof globalThis.document === 'undefined') {
  globalThis.document = {
    createElement: () => ({
      width: 256,
      height: 72,
      getContext: () => ({
        clearRect: () => {},
        fillRect: () => {},
        fillText: () => {},
        beginPath: () => {},
        roundRect: () => {},
        fill: () => {},
        stroke: () => {},
        font: '',
        fillStyle: '',
        strokeStyle: '',
        textAlign: '',
      }),
    }),
  };
}
const scene = new THREE.Scene();
const rp = new RemotePlayer(scene, { peerId: 'peer1', name: 'Alex' }, null, [
  new THREE.AnimationClip('Idle', 1, []),
]);
assert.equal(rp.currentState, 'Idle');
rp.update(0.05, false);
rp.dispose();
assert.equal(rp.mesh.parent, null);

// 4. Room Code Generator
const code = generateRoomCode();
assert.ok(typeof code === 'string' && code.length >= 4 && code === code.toUpperCase());

console.log('ALL PHASE 4 STEP 8 (UI RADAR / STOREPREVIEW / MULTIPLAYER) TESTS PASSED');
