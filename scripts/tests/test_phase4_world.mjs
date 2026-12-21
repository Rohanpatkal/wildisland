import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';

import { SHOP_CATALOG } from '../../src/entities/ShopCatalog.js';
import { STORE_SPOT, WATCHTOWER_SPOT, World } from '../../src/world/World.js';
import { OceanShaderSystem } from '../../src/world/OceanShaderSystem.js';
import { SandCollector, shortestAngleDiff } from '../../src/entities/SandCollector.js';
import {
  BUILD_GRID_SIZE,
  computeFenceSnapSockets,
  computePlacementTarget,
  FENCE_SEGMENT_LENGTH,
  validateSandCollectorPlacement,
} from '../../src/world/BuildingPlanner.js';

// 1. Watchtower Ground Y Fix & SpatialGrid & InstancedMesh Batching
const scene = new THREE.Scene();
const world = new World(scene, null);

assert.ok(world.watchtowerBaseY < 1.5, 'Watchtower base should sit on terrain, not float +3.24m');
assert.ok(world.getFloorY(WATCHTOWER_SPOT.x, WATCHTOWER_SPOT.z) >= 3.0, 'Watchtower deck still walkable >= 3m');
assert.ok(
  world.getFloorY(WATCHTOWER_SPOT.x, WATCHTOWER_SPOT.z, 0.2) < 1.5,
  'Player on ground must NOT teleport straight onto Watchtower deck without climbing stairs'
);
const deckY = world.watchtowerBaseY + WATCHTOWER_SPOT.deckHeight;
assert.ok(
  world.getFloorY(WATCHTOWER_SPOT.x, WATCHTOWER_SPOT.z, deckY) >= 3.0,
  'Player at deck height should stand cleanly on Watchtower deck'
);
const railClamp = world.clampWatchtowerBarrier(
  WATCHTOWER_SPOT.x,
  WATCHTOWER_SPOT.z,
  deckY,
  WATCHTOWER_SPOT.x + 2.5,
  WATCHTOWER_SPOT.z + 2.5,
  true
);
assert.ok(railClamp.x <= WATCHTOWER_SPOT.x + 1.35 && railClamp.z <= WATCHTOWER_SPOT.z + 1.35, 'Grounded player cannot fall off Watchtower parapet');
const stairExit = world.clampWatchtowerBarrier(
  WATCHTOWER_SPOT.x,
  WATCHTOWER_SPOT.z,
  deckY,
  WATCHTOWER_SPOT.x,
  WATCHTOWER_SPOT.z - 2.0,
  true
);
assert.ok(stairExit.z < WATCHTOWER_SPOT.z - 1.35, 'Player can walk down North stair opening freely');
const jumpExit = world.clampWatchtowerBarrier(
  WATCHTOWER_SPOT.x,
  WATCHTOWER_SPOT.z,
  deckY + 0.5,
  WATCHTOWER_SPOT.x + 2.5,
  WATCHTOWER_SPOT.z + 2.5,
  false
);
assert.equal(jumpExit.x, WATCHTOWER_SPOT.x + 2.5, 'Jumping (!onGround) allows player to leap over Watchtower parapet');

const storeObs = world.queryNearbyObstacles(STORE_SPOT.x, STORE_SPOT.z, 4);
assert.ok(storeObs.some((o) => Math.abs(o.x - STORE_SPOT.x) < 0.01));

let instancedCount = 0;
scene.traverse((obj) => {
  if (obj.isInstancedMesh) instancedCount += 1;
});
assert.ok(instancedCount >= 4, 'Grass tufts, flowers, and volcano pebbles should use InstancedMesh');

// 2. OceanShaderSystem GPU uniform + CPU vertex fallback
assert.equal(world.oceanShader.useGpuShader, true);
world.oceanShader.update(2.5, false, false);
assert.equal(world.oceanShader.uniforms.uOceanTime.value, 2.5);

// Verify working CPU fallback
const yBefore = world.oceanMesh.geometry.attributes.position.getY(5);
world.oceanShader.update(1.75, false, true);
const yAfter = world.oceanMesh.geometry.attributes.position.getY(5);
assert.notEqual(yBefore, yAfter);

// 3. SandCollector 3-level upgrades, 2-5 min cycle, 8-step continuous expansion & clip binding
assert.ok(Math.abs(shortestAngleDiff(0, 1) - 1) < 1e-6);
const idleClip = new THREE.AnimationClip('Idle', 1, [
  new THREE.NumberKeyframeTrack('.rotation[y]', [0, 1], [0, 0]),
]);
const operateClip = new THREE.AnimationClip('Operate', 1, [
  new THREE.NumberKeyframeTrack('.rotation[x]', [0, 1], [0, Math.PI]),
]);
const collector = new SandCollector(0.5, null, [idleClip, operateClip]);
assert.ok(collector.mixer && collector.actions.Idle && collector.actions.Operate);
assert.equal(collector.animRig.currentState, 'Idle');
assert.equal(collector.level, 1);
assert.equal(collector.maxFuel, 100);
assert.equal(collector.cycleSeconds, 75);

assert.equal(collector.addFuel(2), 2);
assert.equal(collector.fuel, 100);
collector.update(0.2, false);
assert.equal(collector.animRig.currentState, 'Operate');
assert.equal(collector._smokePool.some((p) => p.mesh.visible), true, 'Chimney smoke puffs animate while dredging');
assert.equal(collector._splashPool.some((p) => p.mesh.visible), true, 'Underwater scoop splashes animate while dredging');
assert.equal(collector._sandPool.some((p) => p.mesh.visible), true, 'Chute falling sand particles animate while dredging');
assert.equal(collector._sandBankMesh.visible, true, 'Continuous shore sandbank grows between mesh rebuild steps');

// Advance past 12.5% to verify progressive step expansion (1/8 -> +0.75m) & dredging loot on step 2
const stepRes = collector.update(9.4, false);
assert.ok(stepRes.stepExpansion && stepRes.stepExpansion.step === 1);
assert.equal(stepRes.stepExpansion.boost, 0.75);
world.applyProgressiveExpansion(stepRes.stepExpansion);
assert.equal(world.expansions.length, 1);
const step2Res = collector.update(9.4, false);
assert.ok(step2Res.stepExpansion && step2Res.stepExpansion.step === 2);
assert.ok(step2Res.dredgingLoot && step2Res.dredgingLoot.itemId === 'coin', 'Dredging Step 2 washes up sea coins');
world.applyProgressiveExpansion(step2Res.stepExpansion);
assert.equal(world.expansions.length, 1, 'Progressive steps mutate the single sector expansion entry in place');
assert.equal(world.expansions[0].boost, 1.5);

collector.update(0.2, true);
assert.equal(collector._smokePool.every((p) => !p.mesh.visible), true, 'Reduced motion hides particle pools');

// Upgrade Lv 1 -> Lv 2 -> Lv 3: increases fuel capacity (200 -> 300) and dredging speed (52s -> 34s)
assert.equal(collector.upgrade(), true);
assert.equal(collector.level, 2);
assert.equal(collector.maxFuel, 200);
assert.equal(collector.cycleSeconds, 52);
assert.equal(collector.upgrade(), true);
assert.equal(collector.level, 3);
assert.equal(collector.maxFuel, 300);
assert.equal(collector.cycleSeconds, 34);
assert.equal(collector.upgrade(), false);

const scShop = SHOP_CATALOG.find((i) => i.id === 'sandcollector');
assert.equal(scShop?.unlockLevel, 1, 'Sand Collector must be unlocked at Store Level 1');
assert.ok(scShop?.price >= 700, 'Level 1 Sand Collector must be high-priced');
const hammerShop = SHOP_CATALOG.find((i) => i.id === 'hammer');
assert.ok(hammerShop && hammerShop.unlockLevel === 1, 'Builder Hammer must be available at Store Lv 1');

const glbBuf = fs.readFileSync('public/assets/models/sand_collector.glb');
const jsonLen = glbBuf.readUInt32LE(12);
const gltfJson = JSON.parse(glbBuf.subarray(20, 20 + jsonLen).toString('utf-8'));
const animNames = (gltfJson.animations || []).map((a) => a.name);
assert.ok(animNames.includes('Idle') && animNames.includes('Operate'), 'sand_collector.glb must export Idle & Operate animations');

collector.sandProgress = 100;
const exp = collector.triggerExpand();
assert.equal(exp.boost, 6.0);
assert.equal(collector.completed, true);
assert.equal(collector.canStartNextCycle([exp]), true);
assert.equal(collector.restartCycle(), true);
assert.equal(collector.completed, false);
assert.equal(collector.sandProgress, 0);

const vOk = validateSandCollectorPlacement({
  angle: 1.2,
  tx: Math.cos(1.2) * 27,
  tz: Math.sin(1.2) * 27,
  coastR: 27,
  baseRadius: 27,
  expansions: [],
  collectors: [{ x: Math.cos(2.8) * 27, z: Math.sin(2.8) * 27 }],
});
assert.equal(vOk.valid, true);
const vOverlap = validateSandCollectorPlacement({
  angle: 1.2,
  tx: Math.cos(1.2) * 27,
  tz: Math.sin(1.2) * 27,
  coastR: 27,
  baseRadius: 27,
  expansions: [],
  collectors: [{ x: Math.cos(1.2) * 27.35, z: Math.sin(1.2) * 27.35 }],
});
assert.equal(vOverlap.valid, false);

// 4. Minecraft/Raft-style BuildingPlanner, Grid Snap, Sockets & Fence Upgrade/Repair
const sockets = computeFenceSnapSockets([{ x: 0, z: 4, yaw: 0 }]);
assert.equal(sockets.length, 6);
assert.ok(sockets.some((s) => s.kind === 'extend' && Math.abs(s.x - FENCE_SEGMENT_LENGTH) < 1e-6));
const snappedWall = computePlacementTarget({
  kind: 'fence',
  rawX: FENCE_SEGMENT_LENGTH + 0.4,
  rawZ: 4.2,
  rawYaw: 0.2,
  snapEnabled: true,
  fences: [{ x: 0, z: 4, yaw: 0 }],
});
assert.equal(snappedWall.snapMode, 'socket');
assert.ok(Math.abs(snappedWall.x - FENCE_SEGMENT_LENGTH) < 1e-6);
const gridSilo = computePlacementTarget({
  kind: 'silo',
  rawX: 2.4,
  rawZ: 3.4,
  rawYaw: 0.1,
  rotationSteps: 2,
  snapEnabled: true,
});
assert.equal(gridSilo.snapMode, 'grid');
assert.ok(Math.abs(gridSilo.x - Math.round(2.4 / BUILD_GRID_SIZE) * BUILD_GRID_SIZE) < 1e-6);

const wf = world.placeFence(0, 6, 0);
assert.ok(wf && wf.tier === 'wood' && wf.maxHealth === 150);
assert.equal(world.canPlaceBuilding('fence', 0.1, 6.1).valid, false);
world.damageFence(wf.id, 60);
assert.equal(world.repairFence(wf.id, 100), true);
assert.equal(wf.health, 150);
assert.equal(world.upgradeFenceToStone(wf.id), true);
assert.equal(wf.tier, 'stone');
assert.equal(wf.maxHealth, 360);
assert.equal(wf.health, 360);

// Verify player can stand on top of rock platforms when jumping onto them
const firstRock = world.rockPlatforms[0];
assert.ok(firstRock && firstRock.rockTopY > 0.3, 'World should expose rock platforms with rockTopY');
const lowY = world.getFloorY(firstRock.x, firstRock.z, 0);
const topY = world.getFloorY(firstRock.x, firstRock.z, firstRock.rockTopY + 0.1);
assert.ok(topY >= firstRock.rockTopY - 0.05 && topY > lowY + 0.25, 'Player jumped onto rock must stand atop rockTopY');

console.log('ALL PHASE 4 STEP 7 (WORLD / WATCHTOWER / OCEAN SHADER / INSTANCED PROPS) TESTS PASSED');
