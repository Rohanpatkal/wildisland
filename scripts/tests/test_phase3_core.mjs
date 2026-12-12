import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
  clamp,
  clampToIsland,
  distSqXZ,
  lerp,
  normalizeAngle,
  parseHexColor,
  shortestAngleDiff,
  smoothstep,
} from '../../src/lib/MathUtils.js';
import {
  circleIntersectsCircleXZ,
  circleIntersectsRectXZ,
  computeSeparationXZ,
  resolveCircleObstacles,
} from '../../src/lib/CollisionUtils.js';
import { applyDamping, computeDirectionXZ, steerYawToward } from '../../src/lib/MovementUtils.js';
import { ObjectPool } from '../../src/lib/ObjectPool.js';
import { SpatialGrid } from '../../src/lib/SpatialGrid.js';
import { bindAnimationClips, findFirstBone, playClipState } from '../../src/lib/AnimationUtils.js';
import { createHealthBarWidget } from '../../src/lib/HealthBarWidget.js';
import { EventManager } from '../../src/core/EventManager.js';
import { ConfigManager, sanitizeConfig } from '../../src/core/ConfigManager.js';
import { DataRegistry } from '../../src/core/DataRegistry.js';
import { PerformanceManager } from '../../src/core/PerformanceManager.js';
import { DebugManager } from '../../src/core/DebugManager.js';
import { GameLoop } from '../../src/core/GameLoop.js';
import { GameManager } from '../../src/core/GameManager.js';
import { SaveManager, SaveSystem } from '../../src/core/SaveSystem.js';
import { AudioManager, SoundManager } from '../../src/core/SoundManager.js';

// 1. MathUtils
assert.equal(clamp(15, 0, 10), 10);
assert.equal(clamp(-2, 0, 10), 0);
assert.equal(lerp(10, 20, 0.25), 12.5);
assert.equal(smoothstep(5, 5, 4), 0);
assert.equal(smoothstep(5, 5, 6), 1);
assert.equal(smoothstep(0, 10, 5), 0.5);
assert.ok(Math.abs(shortestAngleDiff(Math.PI - 0.1, -Math.PI + 0.1) - 0.2) < 1e-6);
assert.equal(normalizeAngle(Math.PI * 3), -Math.PI);
assert.deepEqual(clampToIsland(30, 0, 27), { x: 27, z: 0 });
assert.equal(distSqXZ(1, 2, 4, 6), 25);
assert.equal(parseHexColor('#87ceeb'), 0x87ceeb);
assert.equal(parseHexColor('0xff00aa'), 0xff00aa);

// 2. CollisionUtils
assert.equal(circleIntersectsCircleXZ(0, 0, 1, 1.5, 0, 1), true);
assert.equal(circleIntersectsCircleXZ(0, 0, 1, 3, 0, 1), false);
const rectObs = { x: 0, z: 0, halfW: 2, halfD: 1 };
assert.equal(circleIntersectsRectXZ(0, 0, 0.5, rectObs), true); // center inside
assert.equal(circleIntersectsRectXZ(2.4, 0.5, 0.5, rectObs), true); // edge overlap
assert.equal(circleIntersectsRectXZ(2.9, 1.9, 0.5, rectObs), false); // diagonal corner miss

const resolved = { x: 0, z: 0 };
resolveCircleObstacles(1.5, 0, 1.0, [{ x: 0, z: 0, radius: 1.0 }], resolved);
assert.ok(Math.abs(resolved.x - 2.0) < 1e-6 && Math.abs(resolved.z) < 1e-6);

const sep = computeSeparationXZ(0, 0, 0.5, [{ x: 0.5, z: 0, radius: 0.5 }], 0.1);
assert.ok(sep.x < 0);

// 3. MovementUtils
const turned = steerYawToward(0, 2.0, 0.5);
assert.ok(Math.abs(turned - 0.5) < 1e-6);
const halfTurn = steerYawToward(0, Math.PI, 0.5);
assert.ok(Math.abs(Math.abs(halfTurn) - 0.5) < 1e-6);
const dir = computeDirectionXZ(Math.PI * 0.5);
assert.ok(Math.abs(dir.x - 1) < 1e-6 && Math.abs(dir.z) < 1e-6);
assert.ok(applyDamping(0, 10, 5, 0.1) > 0 && applyDamping(0, 10, 5, 0.1) < 10);

// 4. ObjectPool
let createdCount = 0;
let disposedCount = 0;
const pool = new ObjectPool({
  create: () => ({ id: ++createdCount, active: false }),
  reset: (item) => { item.active = false; },
  dispose: () => { disposedCount += 1; },
  initialSize: 3,
});
assert.deepEqual(pool.stats(), { active: 0, free: 3, total: 3 });
const pItem = pool.acquire();
pItem.active = true;
assert.deepEqual(pool.stats(), { active: 1, free: 2, total: 3 });
assert.equal(pool.release(pItem), true);
assert.equal(pool.release(pItem), false); // safe against double release
assert.equal(pItem.active, false);
pool.disposeAll();
assert.equal(disposedCount, 3);
assert.deepEqual(pool.stats(), { active: 0, free: 0, total: 0 });

// 5. SpatialGrid
const grid = new SpatialGrid(8);
const multiCellWall = { id: 'wall', x: 8, z: 8, halfW: 5, halfD: 5 };
const farRock = { id: 'far', x: 40, z: 40, radius: 1 };
grid.rebuild([multiCellWall, farRock]);
const hits = grid.queryRadius(5, 5, 6);
assert.equal(hits.length, 1);
assert.equal(hits[0].id, 'wall');
assert.equal(grid.remove(multiCellWall), true);
assert.equal(grid.queryRadius(5, 5, 6).length, 0);

// 6. AnimationUtils & HealthBarWidget
const animGroup = new THREE.Group();
const rightHand = new THREE.Object3D();
rightHand.name = 'HandSocket_R';
animGroup.add(rightHand);
assert.equal(findFirstBone(animGroup, ['MissingBone', 'handsocket_r']), rightHand);
const idleClip = new THREE.AnimationClip('Idle', 1, []);
const attackClip = new THREE.AnimationClip('Attack', 0.4, []);
const rig = bindAnimationClips(animGroup, [idleClip, attackClip]);
assert.equal(playClipState(rig, 'Idle', 0), true);
assert.equal(rig.currentState, 'Idle');
assert.equal(playClipState(rig, 'Attack', 0.1), true);
assert.equal(rig.currentState, 'Attack');

const hpBar = createHealthBarWidget();
hpBar.setProgress(0.5);
assert.ok(hpBar.fillMesh.scale.x > 0.4 && hpBar.fillMesh.scale.x < 0.55);
hpBar.dispose();

// 7. EventManager
const events = new EventManager();
let callCount = 0;
const unsub = events.on('ping', (v) => { callCount += v; });
events.once('ping', (v) => { callCount += v * 10; });
events.emit('ping', 2);
events.emit('ping', 2);
assert.equal(callCount, 24);
unsub();
assert.equal(events.listenerCount('ping'), 0);

// 8. ConfigManager & sanitizeConfig
const sanitized = sanitizeConfig(
  { speed: Number.NaN, count: -5, mode: 'invalid', meta: [] },
  {
    speed: { type: 'number', default: 9, min: 1, max: 50 },
    count: { type: 'number', default: 3, min: 0, max: 10 },
    mode: { type: 'string', default: 'AUTO', enum: ['AUTO', 'SINGLE'] },
    meta: { type: 'object', default: { ok: true } },
  }
);
assert.deepEqual(sanitized, { speed: 9, count: 0, mode: 'AUTO', meta: { ok: true } });

const cfg = new ConfigManager({ eventManager: events });
const legacy = cfg.toLegacyGameSettings();
assert.equal(legacy.world.islandRadius, 27);
assert.equal(legacy.world.skyColor, 0x87ceeb);
assert.equal(legacy.tuning.tractorSpeed, 4.6);

// 9. DataRegistry
const data = new DataRegistry();
assert.equal(data.get('weapons', 'rifle').damage, 30);
assert.equal(data.get('pirateRoles', 'captain').hasHat, true);
assert.equal(data.get('resources', 'gold').dropId, 'gold');
assert.equal(data.get('zombies', 'blast').blastRadius, 5.2);
assert.equal(Object.isFrozen(data.get('weapons', 'rifle')), true);

// 10. PerformanceManager, DebugManager, GameLoop, GameManager & Manager Reuse Aliases
assert.equal(SaveManager, SaveSystem);
assert.equal(AudioManager, SoundManager);

const perf = new PerformanceManager({ configManager: cfg });
perf.recordFrame(0.016);
assert.equal(perf.getAiTier(10 * 10), 'near');
assert.equal(perf.getAiTier(40 * 40), 'mid');
assert.equal(perf.getAiTier(60 * 60), 'far');
assert.equal(perf.shouldShowHpBar(20 * 20), true);
assert.equal(perf.shouldShowHpBar(30 * 30), false);

const gm = new GameManager({ configManager: cfg, dataRegistry: data, eventManager: events, performanceManager: perf });
let sysInit = 0;
let sysUpdates = 0;
let sysDisposed = 0;
gm.registerSystem('mockSystem', {
  init() { sysInit += 1; },
  update() { sysUpdates += 1; },
  dispose() { sysDisposed += 1; },
});
gm.debug.registerInspector('mock', () => ({ alive: true }));
gm.init();
gm.loop.step(0.02);
assert.equal(sysInit, 1);
assert.equal(sysUpdates, 1);
assert.equal(gm.debug.getSnapshot().mock.alive, true);
gm.dispose();
assert.equal(sysDisposed, 1);

console.log('ALL PHASE 3 CORE & LIBRARY TESTS PASSED');
