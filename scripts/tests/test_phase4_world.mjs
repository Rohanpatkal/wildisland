import assert from 'node:assert/strict';
import * as THREE from 'three';

import { STORE_SPOT, WATCHTOWER_SPOT, World } from '../../src/world/World.js';
import { OceanShaderSystem } from '../../src/world/OceanShaderSystem.js';
import { SandCollector, shortestAngleDiff } from '../../src/entities/SandCollector.js';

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

// 3. SandCollector shared MathUtils & fuel/expansion
assert.ok(Math.abs(shortestAngleDiff(0, 1) - 1) < 1e-6);
const collector = new SandCollector(0.5);
assert.equal(collector.addFuel(2), 2);
assert.equal(collector.fuel, 100);
collector.sandProgress = 100;
const exp = collector.triggerExpand();
assert.equal(exp.boost, 6.0);

console.log('ALL PHASE 4 STEP 7 (WORLD / WATCHTOWER / OCEAN SHADER / INSTANCED PROPS) TESTS PASSED');
