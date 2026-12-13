import assert from 'node:assert/strict';
import * as THREE from 'three';

import { Vehicle } from '../../src/entities/Vehicle.js';
import { Tank } from '../../src/entities/Tank.js';
import { FarmEquipment, Tractor } from '../../src/entities/Tractor.js';
import { Harvester } from '../../src/entities/Harvester.js';
import { FarmEquipment as ExtractedFarmEquipment } from '../../src/systems/vehicles/FarmEquipment.js';
import { BaseVehicle } from '../../src/systems/vehicles/BaseVehicle.js';
import { FarmSystem } from '../../src/world/FarmSystem.js';

assert.equal(FarmEquipment, ExtractedFarmEquipment);

const buggy = new Vehicle();
const tank = new Tank();
const tractor = new Tractor();

assert.ok(buggy instanceof BaseVehicle);
assert.ok(tank instanceof BaseVehicle);
assert.ok(tractor instanceof BaseVehicle);

// Shared BaseVehicle damage / repair / refuel
assert.equal(buggy.isNear({ x: 0, z: 0 }), false); // not owned yet
buggy.spawnInParking(2, 3, 0);
assert.equal(buggy.isNear({ x: 2.5, z: 3 }), true);
assert.equal(buggy.damageVehicle(35), 35);
assert.equal(buggy.health, 65);
assert.equal(buggy.repair(20), true);
assert.equal(buggy.health, 85);
buggy.fuel = 40;
assert.equal(buggy.refuel(100), true);
assert.equal(buggy.fuel, 100);

// Tank turret slew & muzzle
tank.spawnInParking(0, 0, 0);
const mockInput = { getMoveAxes: () => ({ forward: 0, right: 0 }), isDown: () => false };
tank.update(0.5, mockInput, Math.PI * 0.5, []);
assert.ok(Math.abs(tank.turretWorldYaw) > 0.1);
const muzzlePos = tank.getMuzzleWorldPosition();
assert.ok(Number.isFinite(muzzlePos.x) && Number.isFinite(muzzlePos.y));

// Tractor capacity, hitch & trailer cargo
assert.equal(tractor.maxFuel, 300);
const trailer = new FarmEquipment('trailer', 'Crop Trolley', 0, 0, 0);
assert.equal(tractor.attach(trailer), true);
assert.equal(trailer.loadCargo(10), 10);
assert.equal(trailer.unloadAllCargo(), 10);
assert.equal(trailer.supply, 0);

const scene = new THREE.Scene();
const detached = tractor.detach(scene, () => 0);
assert.equal(detached, trailer);
assert.equal(trailer.attached, false);

// 0.2.1 Coastal rocks ignored by vehicles & ocean water edge blocked
buggy.spawnInParking(0, 0, 0);
const coastalRocks = [{ x: 0, z: -1.5, radius: 1.2, ignoreVehicleCollision: true }];
const driveForwardInput = { getMoveAxes: () => ({ forward: 1, right: 0 }), isDown: () => false };
for (let i = 0; i < 12; i += 1) {
  buggy.update(0.1, driveForwardInput, coastalRocks, () => 0.1, () => 40);
}
assert.ok(buggy.mesh.position.z < -2.0, 'Vehicles must pass coastal rocks without glitching/blocking');

buggy.spawnInParking(0, 0, 0);
buggy.speed = 6;
for (let i = 0; i < 15; i += 1) {
  buggy.update(0.1, driveForwardInput, [], (_x, z) => (z < -2.0 ? -0.35 : 0.2), () => 40);
}
assert.ok(buggy.mesh.position.z >= -2.05, 'Vehicles must be blocked from entering ocean water (floorY < oceanLevel + 0.08)');

// Multi-tier Tractors (2nd improved, 3rd faster + higher HP) & 2 Combine Harvesters
const tractor2 = new Tractor(null, { variant: 'tractor2' });
const tractor3 = new Tractor(null, { variant: 'tractor3' });
assert.ok(tractor2 instanceof BaseVehicle && tractor3 instanceof BaseVehicle);
assert.ok(tractor2.maxRoadSpeed > tractor.maxRoadSpeed, 'Pro Utility Tractor must be faster than Vintage Tractor');
assert.ok(tractor2.maxHealth > tractor.maxHealth && tractor2.maxFuel > tractor.maxFuel, 'Pro Utility Tractor must have upgraded HP and fuel');
assert.ok(tractor3.maxRoadSpeed > tractor2.maxRoadSpeed, 'Turbo Titan Tractor must be faster than Pro Utility Tractor');
assert.ok(tractor3.maxHealth > tractor2.maxHealth && tractor3.maxFuel > tractor2.maxFuel, 'Turbo Titan Tractor must have highest HP and fuel');

const harvester1 = new Harvester(null, { variant: 'harvester' });
const harvester2 = new Harvester(null, { variant: 'harvester2' });
assert.ok(harvester1 instanceof BaseVehicle && harvester2 instanceof BaseVehicle);
assert.equal(harvester1.hopperCapacity, 32);
assert.equal(harvester2.hopperCapacity, 64);
assert.ok(harvester2.cutRadius > harvester1.cutRadius && harvester2.maxForwardSpeed > harvester1.maxForwardSpeed);
assert.ok(harvester2.maxHealth > harvester1.maxHealth);

// Harvester grain collection capped by hopper capacity
const farm = new FarmSystem(new THREE.Scene());
const mockWorld = { canFarmAt: () => true, getFloorY: () => 0.1 };
farm.applyEquipment('plow', 0, 0, mockWorld, 0);
farm.applyEquipment('seeder', 0, 0, mockWorld, 0);
farm.applyEquipment('pump', 0, 0, mockWorld, 0);
farm.setGrowthDuration(1);
farm.update(5, { x: 0, y: 0, z: 0 }, true);
const harvestedByCombine = farm.harvestRipeAt(0, 0, harvester1.cutRadius, harvester1.hopperCapacity - harvester1.hopper);
assert.equal(harvestedByCombine, 1);
assert.equal(harvester1.addGrain(harvestedByCombine), 1);
assert.equal(harvester1.hopper, 1);
assert.equal(harvester1.unloadGrain(1), 1);
assert.equal(harvester1.hopper, 0);

console.log('ALL PHASE 4 STEP 6 (BASE VEHICLE & MACHINERY) TESTS PASSED');
