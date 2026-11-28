import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';

import { GAME_SETTINGS } from '../src/config/settings.js';
import { FarmStorage } from '../src/entities/FarmStorage.js';
import { Inventory } from '../src/entities/Inventory.js';
import { MarketSystem } from '../src/entities/MarketSystem.js';
import { Player } from '../src/entities/Player.js';
import { ResourceNode } from '../src/entities/ResourceNode.js';
import { SandCollector } from '../src/entities/SandCollector.js';
import { SELL_VALUES, SHOP_CATALOG, SHOP_CATEGORIES } from '../src/entities/ShopCatalog.js';
import { FarmEquipment, Tractor } from '../src/entities/Tractor.js';
import { Zombie, ZombieManager } from '../src/entities/Zombie.js';
import { FarmSystem } from '../src/world/FarmSystem.js';
import { createIslandTerrainMesh, createOceanVisuals, getCoastRadius } from '../src/world/IslandTerrain.js';
import { UNIFIED_PARKING, World } from '../src/world/World.js';

// 1. Clean start: empty inventory & expected catalog
const inv = new Inventory();
assert.equal(inv.slots.every((s) => s === null), true, 'Inventory should start completely empty');
assert.ok(SHOP_CATEGORIES.some((c) => c.id === 'farming_vehicles'));
assert.ok(SHOP_CATEGORIES.some((c) => c.id === 'farming_tools'));
assert.ok(SHOP_CATEGORIES.some((c) => c.id === 'combat_vehicles'));
assert.ok(SHOP_CATEGORIES.some((c) => c.id === 'weapons_ammo'));
assert.ok(SHOP_CATEGORIES.some((c) => c.id === 'base_harvest'));
assert.ok(SHOP_CATALOG.some((i) => i.id === 'axe'), 'Store should sell Axe');
assert.ok(SHOP_CATALOG.some((i) => i.id === 'pickaxe'), 'Store should sell Pickaxe');
assert.ok(SHOP_CATALOG.some((i) => i.id === 'tractor'), 'Store should sell Tractor');
assert.ok(SHOP_CATALOG.some((i) => i.id === 'plow' && i.id), 'Store should sell Plow');
assert.ok(SHOP_CATALOG.some((i) => i.id === 'seeder'), 'Store should sell Seeder');
assert.ok(SHOP_CATALOG.some((i) => i.id === 'pump'), 'Store should sell Water Sprayer');
assert.ok(SHOP_CATALOG.some((i) => i.id === 'trailer'), 'Store should sell Crop Trolley');
assert.ok(SHOP_CATALOG.some((i) => i.id === 'fence'), 'Store should sell Wooden Fence');
assert.ok(SHOP_CATALOG.some((i) => i.id === 'wheatseed'), 'Store should sell Wheat Seed Bag');
assert.ok(SHOP_CATALOG.some((i) => i.id === 'sapling'), 'Store should sell Pine Sapling');
assert.ok(SHOP_CATALOG.some((i) => i.id === 'decostone'), 'Store should sell Decorative Stone');
assert.ok(SHOP_CATALOG.some((i) => i.id === 'sandcollector'), 'Store should sell Sand Collector');
assert.ok(SHOP_CATALOG.some((i) => i.id === 'rifle'), 'Store should sell M416 Rifle');
assert.ok(SHOP_CATALOG.some((i) => i.id === 'pistol'), 'Store should sell P92 Pistol');
assert.ok(SELL_VALUES.wood > 0 && SELL_VALUES.stone > 0 && SELL_VALUES.gold > 0 && SELL_VALUES.crop > 0);

// 2. Resource harvesting (Axe -> Wood, Pickaxe -> Stone & Gold)
const treeNode = new ResourceNode('tree', 0, 0, 0, new THREE.Object3D(), 0.5);
assert.equal(treeNode.canHarvestWith('axe'), true);
assert.equal(treeNode.canHarvestWith('pickaxe'), false);
treeNode.hit(25);
treeNode.hit(25);
const treeDestroy = treeNode.hit(25);
assert.equal(treeDestroy.destroyed, true);
assert.equal(treeDestroy.dropId, 'wood');
assert.ok(
  treeDestroy.saplingCount >= 0 && treeDestroy.saplingCount <= 2,
  'Tree chop should yield random saplings between 0 and 2'
);
treeNode.update(120, 120);
assert.equal(treeNode.depleted, true, 'Cut trees must NOT auto-respawn');

const stoneNode = new ResourceNode('stone', 1, 0, 1, new THREE.Object3D(), 0.9);
stoneNode.hit(50);
const stoneDestroy = stoneNode.hit(50);
assert.equal(stoneDestroy.destroyed, true);
stoneNode.update(120, 120);
assert.equal(stoneNode.depleted, true, 'Mined stones must NOT auto-respawn');

const goldNode = new ResourceNode('gold', 2, 0, 2, new THREE.Object3D(), 0.9);
assert.equal(goldNode.canHarvestWith('pickaxe'), true);
assert.equal(goldNode.canHarvestWith('axe'), false);
goldNode.hit(50);
const goldDestroy = goldNode.hit(50);
assert.equal(goldDestroy.destroyed, true);
assert.equal(goldDestroy.dropId, 'gold');
goldNode.update(120, 120);
assert.equal(goldNode.depleted, true, 'Mined gold boulders must NOT auto-respawn');

const passPlayer = new Player();
assert.equal(
  passPlayer._collides(0, 0, 0.6, [treeNode.collider, stoneNode.collider, goldNode.collider]),
  false,
  'Player must walk freely through depleted tree and stone positions without phantom collisions'
);

// 3. Zombie damage, headshot multiplier, death & melee attack
const z = new Zombie(0, 5, null, [], 0);
const bodyHit = z.takeDamage(30, false, new THREE.Vector3(0, 0, 0));
assert.equal(bodyHit.damage, 30);
assert.equal(bodyHit.killed, false);
const headHit = z.takeDamage(40, true, new THREE.Vector3(0, 0, 0));
assert.equal(headHit.damage, 80);
assert.equal(headHit.killed, true);
assert.equal(z.dead, true);

const attacker = new Zombie(0, 1.0, null, [], 0);
const dealt = attacker.update(0.1, new THREE.Vector3(0, 0, 0), null, [], null, [], true);
assert.equal(dealt, 12, 'Zombie within melee range should deal 12 damage');

const vehAttacker = new Zombie(0, 2.3, null, [], 0);
const vehDealt = vehAttacker.update(0.1, new THREE.Vector3(0, 0, 0), null, [], null, [], true, 2.65);
assert.equal(vehDealt, 12, 'Zombie should damage player inside vehicles at vehicle attack reach');

// 3a. Blast Zombie (fusing -> explosion animation -> blast radius damage)
const blastZ = new Zombie(0, 1.8, null, [], 0, 'blast');
blastZ.update(0.1, new THREE.Vector3(0, 0, 0), null, [], null, [], true);
assert.equal(blastZ.fusing, true, 'Blast zombie near player should begin fuse countdown');
let blastDmg = 0;
for (let i = 0; i < 10; i += 1) {
  blastDmg += blastZ.update(0.2, new THREE.Vector3(0, 0, 0), null, [], null, [], true);
  if (blastZ.exploded) break;
}
assert.equal(blastZ.exploded, true, 'Blast zombie should explode after fuse finishes');
assert.ok(blastZ.blastEvent && blastZ.blastEvent.radius === 5.2);
assert.ok(blastDmg >= 15, `Blast zombie should deal radius damage inside 5.2m (got ${blastDmg})`);

const farBlastZ = new Zombie(0, 1.8, null, [], 0, 'blast');
farBlastZ.update(0.1, new THREE.Vector3(0, 0, 0), null, [], null, [], true);
let farDmg = 0;
for (let i = 0; i < 10; i += 1) {
  farDmg += farBlastZ.update(0.2, new THREE.Vector3(12, 0, 12), null, [], null, [], true);
  if (farBlastZ.exploded) break;
}
assert.equal(farDmg, 0, 'Player safely outside blast radius (>5.2m) should take 0 blast damage');

// 3a-2. Arrow Zombie (limited range <= 17m + limited aim arrow projectile)
const farArrowZ = new Zombie(0, 24, null, [], 0, 'arrow');
farArrowZ.attackCooldown = 0;
farArrowZ.update(0.1, new THREE.Vector3(0, 0, 0), null, [], null, [], true);
assert.equal(farArrowZ.arrowEvent, null, 'Arrow zombie out of range (>17m) must walk closer before shooting');

const arrowZ = new Zombie(0, 12, null, [], 0, 'arrow');
arrowZ.attackCooldown = 0;
arrowZ.update(0.1, new THREE.Vector3(0, 0, 0), null, [], null, [], true);
assert.ok(arrowZ.arrowEvent && arrowZ.arrowEvent.maxRange === 18.5, 'Arrow zombie inside range should fire limited-range arrow');

// 3b. Zombie Wave Sessions (5-15 min calm wait -> 2 min active wave) & Fence Blocking
const zm = new ZombieManager(new THREE.Scene(), { createInstance: () => ({ model: null, animations: [] }) });
const initStatus = zm.getSessionStatus();
assert.equal(initStatus.phase, 'waiting');
assert.ok(initStatus.remainingSeconds >= 300 && initStatus.remainingSeconds <= 900, 'Wave delay should be 5-15 mins');
zm.triggerWaveNow();
const waveStatus = zm.getSessionStatus();
assert.equal(waveStatus.phase, 'active');
assert.equal(waveStatus.remainingSeconds, 120);

const testWorld = new World(new THREE.Scene(), null);
const fence = testWorld.placeFence(0, 5, 0);
assert.ok(fence && fence.colliders.length === 3 && fence.health === 150, 'Fence should place 3 barrier colliders with 150 HP');
const blockerZ = new Zombie(0, 6.2, null, [], 0);
blockerZ.attackCooldown = 0;
const zMgr = new ZombieManager(new THREE.Scene(), { createInstance: () => ({ model: null, animations: [] }) });
blockerZ.mesh.position.set(0, 0, 5.95);
zMgr.zombies.push(blockerZ);
const fenceRes = zMgr.update(0.1, new THREE.Vector3(0, 0, 0), null, testWorld, true);
assert.ok(fence.mesh.position.z < 6, 'Fence stays in place');
assert.ok(blockerZ.mesh.position.z > 5.4, 'Fence colliders should block Zombie from crossing fence');
assert.equal(fenceRes.fenceHit, true, 'Zombie blocked near fence should attack and damage it');
assert.equal(fence.health, 135, 'Fence health should decrease from 150 to 135 when struck by Zombie');

// Damaging fence to 0 destroys and clears its colliders cleanly
const breakRes = testWorld.damageFence(fence.id, 135);
assert.equal(breakRes.destroyed, true, 'Fence should break at 0 HP');
assert.equal(testWorld.fences.length, 0);

const fence2 = testWorld.placeFence(0, 5, 0);
assert.ok(fence2);
assert.equal(testWorld.removeNearestFence(new THREE.Vector3(0, 0, 4.5)), true, 'Should reclaim placed fence');

// 3c. Sapling planting & tree growth + decorative stone placement
const beforeNodeCount = testWorld.resourceNodes.length;
const sap = testWorld.plantSapling(2, 4);
assert.ok(sap, 'Should plant sapling on island grass');
testWorld.update(21, 21, new THREE.Vector3(50, 0, 50), true);
assert.equal(testWorld.resourceNodes.length, beforeNodeCount + 1, 'Grown sapling should turn into harvestable tree');
const dStone = testWorld.placeDecoStone(-2, 4);
assert.ok(dStone, 'Should place decorative stone');
assert.equal(testWorld.removeNearestDecoStone(new THREE.Vector3(-2, 0, 4)), true, 'Should reclaim decorative stone');

// 4. Player oxygen drain -> health drain -> death underwater
const mockInput = {
  getMoveAxes: () => ({ forward: 0, right: 0 }),
  isSprinting: () => false,
  isCelebratePressed: () => false,
  isJumpPressed: () => false,
  isDown: () => false,
};
const p = new Player();
for (let i = 0; i < 400; i += 1) {
  p.update(0.05, mockInput, 0, [], true, false, () => -4.0, () => 95);
  if (p.dead) break;
}
assert.equal(p.oxygen, 0, 'Oxygen should drain to 0 underwater');
assert.equal(p.dead, true, 'Player should die when out of oxygen');

// 5. Tractor equipment hitching & full farming lifecycle (Plow -> Seeder -> Water Pump -> Ripe -> Harvest)
const scene = new THREE.Scene();
const tractor = new Tractor();
const plow = new FarmEquipment('plow', 'Plow', 0, 0, 0);
const seeder = new FarmEquipment('seeder', 'Seeder', 2, 0, 0);
const pump = new FarmEquipment('pump', 'Water Pump', 4, 0, 0);

assert.equal(tractor.attach(plow), true);
assert.equal(tractor.attachedEquipment, plow);
assert.equal(tractor.toolActive, false, 'Attached tool must NOT start working until N is pressed');
assert.equal(tractor.toggleToolActive(), true, 'Pressing N should toggle attached tool ON');
assert.equal(tractor.toggleToolActive(), false, 'Pressing N again should toggle tool OFF');

// Verify Seed Drill supply depletion & refill
assert.equal(seeder.supply, 18);
for (let s = 0; s < 18; s += 1) assert.equal(seeder.consumeSupply(1), true);
assert.equal(seeder.hasSupply(), false, 'Seeder should stop when empty');
assert.equal(seeder.consumeSupply(1), false);
assert.equal(seeder.refillSupply(), true, 'Seeder should refill back to full');
assert.equal(seeder.supply, 18);

// Verify realistic slow tractor speed & Ackermann steering controls
const driveForwardRight = {
  getMoveAxes: () => ({ forward: 1, right: 1 }),
  isSprinting: () => false,
  isDown: () => false,
};
for (let i = 0; i < 60; i += 1) {
  tractor.update(0.05, driveForwardRight, []);
}
assert.ok(tractor.speed > 0 && tractor.speed <= 2.9, `Attached tractor max speed should be slow (<=2.9 m/s), got ${tractor.speed}`);
assert.ok(tractor.steerAngle < 0 && tractor.yaw < Math.PI * 0.5, 'Ackermann steering should turn wheels & yaw right');

tractor.detach(scene, () => 0);
assert.equal(tractor.attachedEquipment, null);
for (let i = 0; i < 60; i += 1) {
  tractor.update(0.05, driveForwardRight, []);
}
assert.ok(tractor.speed <= 4.65, `Unhitched tractor max speed should be slow (<=4.65 m/s), got ${tractor.speed}`);

const farm = new FarmSystem(scene);
assert.equal(farm.growthDuration, 45, 'Wheat growth duration should default to 45s');
farm.setGrowthDuration(8.0);
const mockWorld = {
  canFarmAt: () => true,
  getFloorY: () => 0,
};
assert.equal(farm.applyEquipment('plow', 4, 4, mockWorld, 0), 'tilled');
assert.equal(farm.applyEquipment('seeder', 4, 4, mockWorld, 0), 'seeded');
assert.equal(farm.applyEquipment('pump', 4, 4, mockWorld, 0), 'watered');
const growRes = farm.update(8.5, null, true);
assert.equal(growRes.newlyRipe, 1, 'Watered crop should become ripe');
const harvestRes = farm.update(0.1, new THREE.Vector3(4, 0, 4), true);
assert.equal(harvestRes.harvested, 1, 'Walking over ripe crop should harvest it');

// 6. Sand Collector Wood fuel, 1-tile limit & directional island expansion
const collector = new SandCollector(1.05);
collector.update(10, true);
assert.equal(collector.sandProgress, 0, 'Sand Collector must not work without Wood fuel');
assert.equal(collector.canExpand(), false);

assert.equal(collector.addFuel(2), 2, 'Adding 2 Wood logs fills Sand Collector fuel to 100%');
assert.equal(collector.fuel, 100);
for (let i = 0; i < 40; i += 1) {
  collector.update(0.5, true);
}
assert.equal(collector.canExpand(), true, 'Fueled Sand Collector should reach 100% sand progress');
assert.ok(collector.fuel < 100, 'Fuel should drain while dredging sand');
const exp = collector.triggerExpand();
assert.ok(exp && exp.boost > 0);
assert.equal(collector.completed, true, 'Sand Collector completes its 1-tile limit until repositioned');
assert.equal(collector.triggerExpand(), false, 'Cannot expand twice without picking up and repositioning');
const rBefore = getCoastRadius(1.05, GAME_SETTINGS.world.islandRadius, []);
const rAfter = getCoastRadius(1.05, GAME_SETTINGS.world.islandRadius, [exp]);
assert.ok(rAfter > rBefore + 4.5, 'Island radius should expand significantly near Sand Collector');

// 7. Terrain & Ocean upward normals + all Blender GLB assets present
const pool = { x: 19, z: 7, radiusX: 4.6, radiusZ: 3.6 };
const islandMesh = createIslandTerrainMesh(27, 5.5, pool, [exp]);
const ocean = createOceanVisuals(27, 5.5, 260, -0.26, [exp]);
for (const m of [ocean.seabedMesh, ocean.oceanMesh, ocean.foamMesh]) {
  const n = m.geometry.attributes.normal;
  for (let i = 0; i < n.count; i += 1) {
    assert.ok(n.getY(i) > 0, 'Ocean/seabed normals must point upward (+Y)');
  }
}
assert.ok(islandMesh.geometry.attributes.position.count > 2000);

const expectedGlbs = [
  'player.glb', 'pine_tree.glb', 'rock.glb', 'gold_rock.glb', 'rifle.glb', 'pistol.glb',
  'axe.glb', 'pickaxe.glb', 'store_house.glb', 'vehicle.glb', 'tank.glb', 'water_pool.glb',
  'zombie.glb', 'tractor.glb', 'tractor_plow.glb', 'tractor_seeder.glb', 'tractor_pump.glb',
  'tractor_trailer.glb', 'storage_silo.glb', 'sand_collector.glb', 'wooden_fence.glb',
];
for (const file of expectedGlbs) {
  const full = path.join('public', 'assets', 'models', file);
  assert.ok(fs.existsSync(full) && fs.statSync(full).size > 1000, `Missing or empty GLB: ${file}`);
}

// 8. MarketSystem surge, FarmStorage Silo, Crop Trolley hauling, unified parking, fence breaking & dust FX
const market = new MarketSystem();
assert.equal(market.getPrice('crop'), SELL_VALUES.crop, 'Initial crop market price matches base value');
const shift = market.advanceMarket();
assert.equal(shift.changed, true);
assert.ok(market.getMultiplier('crop') >= 1.55, 'First market shift should guarantee a wheat boom');
assert.equal(market.getTrend('crop'), 'boom');
assert.ok(market.getPrice('crop') > SELL_VALUES.crop, 'Wheat boom price must exceed base value');

const silo = new FarmStorage(50);
const storageInv = new Inventory();
storageInv.addItem('crop', 12);
assert.equal(silo.depositFromInventory(storageInv, 'crop', 12), 12, 'Silo should accept wheat from bag');
assert.equal(storageInv.getItemCount('crop'), 0);
assert.equal(silo.getCount('crop'), 12);
assert.equal(silo.withdrawToInventory(storageInv, 'crop', 4), 4, 'Silo should withdraw wheat back to bag');
assert.equal(silo.getCount('crop'), 8);
assert.equal(silo.takeDirect('crop', 5), 5, 'Trolley direct load should pull from Silo');
assert.equal(silo.getCount('crop'), 3);

const trolley = new FarmEquipment('trailer', 'Crop Trolley', 0, 0, 0);
assert.equal(trolley.supply, 0, 'Crop Trolley must start empty');
assert.equal(trolley.maxSupply, 24);
assert.equal(trolley.loadCargo(10), 10);
assert.equal(trolley.unloadAllCargo(), 10);
assert.equal(trolley.supply, 0);

assert.ok(UNIFIED_PARKING.width >= 10 && UNIFIED_PARKING.length >= 6, 'Unified parking lot should be spacious');

const fenceWorld = new World(new THREE.Scene(), null);
const placedFence = fenceWorld.placeFence(3, 3, 0);
assert.ok(placedFence, 'Fence placement should succeed');
const foundFence = fenceWorld.findNearestFence({ x: 3.5, z: 3.2 }, 3.2);
assert.equal(foundFence?.id, placedFence.id, 'findNearestFence should locate placed fence for player break');
const playerBreakRes = fenceWorld.damageFence(placedFence.id, 999);
assert.equal(playerBreakRes.destroyed, true, 'Player axe/gun damage should destroy fence');

farm.spawnTireDust(4, 0, 4);
farm.spawnWorkDust('plow', 4, 0, 4);
assert.ok(farm.particles.length >= 4, 'Tractor tire & work dust should spawn particles');
farm.applyEquipment('seeder', 4, 4, mockWorld, 0);
farm.applyEquipment('pump', 4, 4, mockWorld, 0);
farm.update(8.5, null, true);
assert.equal(farm.harvestRipeAt(4, 4), 1, 'Trolley auto-harvest should harvest ripe plot');

console.log('ALL 8 TASK VERIFICATIONS PASSED:', {
  glbCount: expectedGlbs.length,
  islandExpandedDelta: +(rAfter - rBefore).toFixed(2),
  farmStatsAfterHarvest: farm.getStats(),
  marketBoomCropPrice: market.getPrice('crop'),
});
