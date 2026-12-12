import assert from 'node:assert/strict';
import * as THREE from 'three';

import { FarmSystem } from '../../src/world/FarmSystem.js';
import { FarmSystem as ModularFarmSystem } from '../../src/systems/farming/FarmSystem.js';

assert.equal(FarmSystem, ModularFarmSystem);

const scene = new THREE.Scene();
const farm = new FarmSystem(scene);
const mockWorld = { canFarmAt: () => true, getFloorY: () => 0 };

assert.equal(farm.applyEquipment('plow', 0, 0, mockWorld, 0), 'tilled');
assert.equal(farm.applyEquipment('seeder', 0, 0, mockWorld, 0), 'seeded');
assert.equal(farm.applyEquipment('pump', 0, 0, mockWorld, 0), 'watered');
assert.ok(farm.particlePool.stats().active > 0);

farm.spawnWorkDust('restore', 0, 0, 0, 0); // Safe no-op without crash

farm.setGrowthDuration(10);
const tickRes = farm.update(20, null, true);
assert.equal(tickRes.newlyRipe, 1);
assert.equal(farm.getStats().ripe, 1);
assert.equal(farm.harvestRipeAt(0, 0), 1);
assert.equal(farm.getStats().tilled, 1);

assert.equal(farm.restoreGrassAt(0, 0), true);
assert.equal(farm.getStats().total, 0);

farm.reset();
assert.equal(farm.particlePool.stats().active, 0);
farm.dispose();
assert.equal(farm.particlePool.stats().total, 0);

console.log('ALL PHASE 4 STEP 5 (FARMING & CROPS) TESTS PASSED');
