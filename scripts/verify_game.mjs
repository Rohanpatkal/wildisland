import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';

import { GAME_SETTINGS } from '../src/config/settings.js';
import { InputManager } from '../src/core/InputManager.js';
import { AUTOSAVE_SLOT_ID, SaveSystem } from '../src/core/SaveSystem.js';
import { SettingsManager } from '../src/core/SettingsManager.js';
import { WeaponSystem } from '../src/core/WeaponSystem.js';
import { NetworkManager } from '../src/multiplayer/NetworkManager.js';
import { RemotePlayer } from '../src/multiplayer/RemotePlayer.js';
import { FarmStorage } from '../src/entities/FarmStorage.js';
import { Inventory } from '../src/entities/Inventory.js';
import { MarketSystem } from '../src/entities/MarketSystem.js';
import { Player } from '../src/entities/Player.js';
import { ResourceNode } from '../src/entities/ResourceNode.js';
import { SandCollector } from '../src/entities/SandCollector.js';
import { SELL_VALUES, SHOP_CATALOG, SHOP_CATEGORIES, STORE_LEVELS } from '../src/entities/ShopCatalog.js';
import { Tank } from '../src/entities/Tank.js';
import { FarmEquipment, Tractor } from '../src/entities/Tractor.js';
import { Vehicle } from '../src/entities/Vehicle.js';
import { Zombie } from '../src/entities/Zombie.js';
import { ZombieManager } from '../src/systems/combat/ZombieWaveManager.js';
import { FarmSystem } from '../src/world/FarmSystem.js';
import { PirateRaidManager } from '../src/world/PirateRaidManager.js';
import { computeIslandDevelopmentScore, PIRATE_FACTIONS, RAID_STATES, selectFactionForProgression } from '../src/config/pirateFactions.js';
import {
  createIslandTerrainMesh,
  createOceanVisuals,
  createVolcanoTerrainMesh,
  getCoastRadius,
  getFarmRoadWeight,
} from '../src/world/IslandTerrain.js';
import {
  ALARM_BELL_SPOT,
  BARN_SPOT,
  DOCK_SPOT,
  FUEL_SPOT,
  REPAIR_SPOT,
  UNIFIED_PARKING,
  WATCHTOWER_SPOT,
  World,
} from '../src/world/World.js';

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
assert.ok(SHOP_CATALOG.some((i) => i.id === 'hoe' && i.unlockLevel === 1), 'Store Lv 1 should sell Farming Hoe');
assert.ok(SHOP_CATALOG.some((i) => i.id === 'wateringcan' && i.unlockLevel === 1), 'Store Lv 1 should sell Watering Can');
assert.ok(SHOP_CATALOG.some((i) => i.id === 'sickle' && i.unlockLevel === 1), 'Store Lv 1 should sell Crop Sickle');
assert.equal(STORE_LEVELS.length, 3, 'Store should expose 3 upgradeable levels');
assert.equal(SHOP_CATALOG.find((i) => i.id === 'tractor')?.unlockLevel, 2);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'vehicle')?.unlockLevel, 3);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'tank')?.unlockLevel, 3);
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
const preDelayDealt = attacker.update(0.1, new THREE.Vector3(0, 0, 0), null, [], null, [], true);
assert.equal(preDelayDealt, 0, 'Zombie must delay first strike (~0.32s) when entering melee range');
const dealt = attacker.update(0.35, new THREE.Vector3(0, 0, 0), null, [], null, [], true);
assert.equal(dealt, 12, 'Zombie within melee range should deal 12 damage after 0.32s windup');

const vehAttacker = new Zombie(0, 2.3, null, [], 0);
assert.equal(vehAttacker.update(0.1, new THREE.Vector3(0, 0, 0), null, [], null, [], true, 2.65), 0);
const vehDealt = vehAttacker.update(0.35, new THREE.Vector3(0, 0, 0), null, [], null, [], true, 2.65);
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

// 3c. Sapling planting & Minecraft-style staged tree growth + decorative stone placement
const beforeNodeCount = testWorld.resourceNodes.length;
const sap = testWorld.plantSapling(2, 4);
assert.ok(sap, 'Should plant sapling on island grass');
assert.ok(sap.duration >= 200 && sap.duration <= 400, 'Natural tree growth duration should span ~3.75-6.5 minutes');
assert.equal(sap.stage, 0, 'Fresh sapling starts at Minecraft sapling stage 0');
testWorld.update(sap.duration * 0.6, sap.duration * 0.6, new THREE.Vector3(50, 0, 50), true);
assert.equal(sap.stage, 1, 'Halfway-grown sapling should advance to budding stage 1 before popping');
assert.equal(testWorld.resourceNodes.length, beforeNodeCount, 'Sapling should not prematurely become a full tree');
testWorld.update(sap.duration * 0.5, sap.duration * 1.1, new THREE.Vector3(50, 0, 50), true);
assert.equal(testWorld.resourceNodes.length, beforeNodeCount + 1, 'Mature sapling should pop into a harvestable tree');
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

// Verify Tractor increased fuel capacity & Seed Drill / Water Sprayer capacities + refill
assert.equal(tractor.maxFuel, 300, 'Tractor fuel tank capacity should be 300L');
assert.equal(seeder.maxSupply, 60, 'Seed Drill capacity should be 60 plots');
assert.equal(seeder.supply, 60);
assert.equal(pump.maxSupply, 60, 'Water Sprayer capacity should be 60 plots');
assert.equal(pump.supply, 60);
for (let s = 0; s < 60; s += 1) assert.equal(seeder.consumeSupply(1), true);
assert.equal(seeder.hasSupply(), false, 'Seeder should stop when empty');
assert.equal(seeder.consumeSupply(1), false);
assert.equal(seeder.refillSupply(), true, 'Seeder should refill back to full');
assert.equal(seeder.supply, 60);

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
assert.equal(farm.growthDuration, 240, 'Wheat growth duration should default to 240s (4 minutes)');
farm.setGrowthDuration(8.0);
const mockWorld = {
  canFarmAt: () => true,
  getFloorY: () => 0,
};
assert.equal(farm.applyEquipment('plow', 4, 4, mockWorld, 0), 'tilled');
assert.equal(farm.applyEquipment('restore', 4, 4, mockWorld, 0), 'restored');
assert.equal(farm.plots.size, 0, 'Restoring grass over an accidental plow should clear the plot');
assert.equal(farm.applyEquipment('plow', 4, 4, mockWorld, 0), 'tilled');
assert.equal(farm.applyEquipment('seeder', 4, 4, mockWorld, 0), 'seeded');
assert.equal(farm.applyEquipment('pump', 4, 4, mockWorld, 0), 'watered');
const midRes = farm.update(4.0, null, true);
assert.equal(midRes.newlyRipe, 0, 'Watered wheat should progress through stages before ripening');
const midPlot = [...farm.plots.values()][0];
assert.ok(midPlot.growthStage >= 2 && midPlot.growthStage <= 6, 'Wheat should advance through intermediate Minecraft growth stages');
const growRes = farm.update(6.5, null, true);
assert.equal(growRes.newlyRipe, 1, 'Watered crop should become ripe after natural variance duration');
const walkOverRes = farm.update(0.1, new THREE.Vector3(4, 0, 4), true);
assert.equal(walkOverRes.harvested, 0, 'Walking over ripe crop must NOT auto-harvest without Crop Sickle');
const sickleCutCount = farm.harvestRipeAt(4, 4, 1.5);
assert.equal(sickleCutCount, 1, 'Crop Sickle cut must harvest ripe crop');

// 6. Sand Collector Wood fuel, 1-tile limit & directional island expansion
const collector = new SandCollector(1.05);
collector.update(10, true);
assert.equal(collector.sandProgress, 0, 'Sand Collector must not work without Wood fuel');
assert.equal(collector.canExpand(), false);

assert.equal(collector.addFuel(2), 2, 'Adding 2 Wood logs fills Level 1 Sand Collector fuel to 100%');
assert.equal(collector.fuel, 100);
for (let i = 0; i < 10; i += 1) {
  collector.update(30, true);
}
assert.equal(collector.canExpand(), true, 'Fueled Sand Collector should reach 100% sand progress within ~4.5m cycle');
assert.ok(collector.fuel <= 5, 'Single Wood load should gradually drain over the cycle');
const exp = collector.triggerExpand();
assert.ok(exp && exp.boost > 0);
assert.equal(collector.completed, true, 'Sand Collector completes its 1-tile cycle until restarted or relocated');
assert.equal(collector.triggerExpand(), false, 'Cannot expand twice without restarting or picking up');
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
  'axe.glb', 'pickaxe.glb', 'hammer.glb', 'store_house.glb', 'vehicle.glb', 'tank.glb', 'water_pool.glb',
  'zombie.glb', 'tractor.glb', 'tractor_plow.glb', 'tractor_seeder.glb', 'tractor_pump.glb',
  'tractor_trailer.glb', 'storage_silo.glb', 'sand_collector.glb', 'wooden_fence.glb',
  'volcano_island.glb', 'pirate_boat_small.glb', 'pirate_ship_medium.glb',
  'pirate_warship_large.glb', 'pirate.glb', 'cutlass.glb', 'wooden_dock.glb',
  'watchtower.glb', 'treasure_chest.glb', 'alarm_bell.glb',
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

// 9. Countryside roads, barn/fuel pump, tractor fuel/suspension & falling seed drill stream
assert.ok(getFarmRoadWeight(-10, 2.7) > 0.4, 'Dirt farm road lane weight should be painted toward center');
assert.ok(fenceWorld.getRoadWeightAt(-10, 2.7) > 0.4, 'World road query helper should report lane weight');
assert.ok(
  !fenceWorld.obstacles.some((o) => Math.hypot(o.x - BARN_SPOT.x, o.z - BARN_SPOT.z) < 0.5),
  'Removed Red Barn house should no longer spawn an obstacle collider'
);
assert.ok(
  fenceWorld.obstacles.some((o) => Math.hypot(o.x - FUEL_SPOT.x, o.z - FUEL_SPOT.z) < 0.5),
  'Diesel Fuel Pump station should register collider'
);
assert.ok(
  fenceWorld.obstacles.some((o) => Math.hypot(o.x - REPAIR_SPOT.x, o.z - REPAIR_SPOT.z) < 0.5),
  'Vehicle Repair Box station should register collider'
);

const fuelTractor = new Tractor();
assert.equal(fuelTractor.fuel, 300);
assert.equal(fuelTractor.maxFuel, 300);
assert.equal(fuelTractor.health, 100);
for (let i = 0; i < 60; i += 1) {
  fuelTractor.update(0.25, driveForwardRight, []);
}
assert.ok(fuelTractor.fuel < 300, 'Tractor fuel should drain gradually while driving');
assert.equal(fuelTractor.refuel(fuelTractor.maxFuel), true, 'Refuel should restore diesel tank');
assert.equal(fuelTractor.fuel, 300);
assert.equal(fuelTractor.damageVehicle(3), 3, 'Tractor crushing zombie damage should deduct 3% health');
assert.equal(fuelTractor.health, 97);
assert.equal(fuelTractor.repair(100), true, 'Repair station should restore vehicle health');
assert.equal(fuelTractor.health, 100);

const buggy = new Vehicle();
const battleTank = new Tank();
assert.equal(buggy.fuel, 100);
assert.equal(battleTank.fuel, 100);

const pCountBeforeSeeds = farm.particles.length;
farm.spawnSeederStream(4, 0, 4, 0);
assert.ok(farm.particles.length >= pCountBeforeSeeds + 3, 'Seed drill should emit falling golden seeds');

// 10. SaveSystem: 3 browser slots, auto-save, JSON validation & full world/farm/vehicle export-import round-trip
const memStore = new Map();
const mockStorage = {
  getItem: (k) => (memStore.has(k) ? memStore.get(k) : null),
  setItem: (k, v) => memStore.set(k, String(v)),
  removeItem: (k) => memStore.delete(k),
};
const saveSys = new SaveSystem(mockStorage);
const badJsonRes = saveSys.validateSaveData('{corrupt-json');
assert.equal(badJsonRes.ok, false, 'Invalid JSON save file must be rejected safely');
const badVerRes = saveSys.validateSaveData({ version: 99, player: {}, inventory: { slots: [] }, world: {} });
assert.equal(badVerRes.ok, false, 'Unsupported save version must be rejected cleanly');

const srcScene = new THREE.Scene();
const srcWorld = new World(srcScene, null);
srcWorld.expandIsland({ angle: 1.05, boost: 6.0, width: 0.48, level: 1 });
srcWorld.resourceNodes[0].hit(999); // Chop first starter tree cleanly
const srcFence = srcWorld.placeFence(2, 6, 0.5);
srcWorld.damageFence(srcFence.id, 45);

const srcFarm = new FarmSystem(srcScene);
srcFarm.setGrowthDuration(12);
srcFarm.applyEquipment('plow', 2, 2, { canFarmAt: () => true, getFloorY: () => 0 }, 0);
srcFarm.applyEquipment('seeder', 2, 2, { canFarmAt: () => true, getFloorY: () => 0 }, 0);
srcFarm.applyEquipment('pump', 2, 2, { canFarmAt: () => true, getFloorY: () => 0 }, 0);

const srcInv = new Inventory();
srcInv.addItem('crop', 9);
srcInv.selectSlot(2);
const srcStorage = new FarmStorage(200);
srcStorage.stored.crop = 25;
const srcMarket = new MarketSystem();
srcMarket.advanceMarket();
const srcTractor = new Tractor();
srcTractor.setOwned(true);
srcTractor.fuel = 68;
const srcPlow = new FarmEquipment('plow', 'Tractor Plow', -3.5, 7.5, 0);
srcPlow.setOwned(true);
srcTractor.attach(srcPlow);
srcTractor.toolActive = true;

const srcZombies = new ZombieManager(srcScene, { createInstance: () => ({ model: null, animations: [] }) });
srcZombies.kills = 14;
srcZombies.triggerWaveNow();

const srcPlayer = new Player();
srcPlayer.mesh.position.set(5, 0, 7);
srcPlayer.health = 74;

const savePayload = saveSys.buildPayload(
  {
    coins: 925,
    worldClockMinutes: 1920, // Day 2 08:00
    driveSeconds: 180,
    elapsed: 42,
    drivingMode: 'tractor',
    moveYaw: 1.25,
    player: srcPlayer,
    inventory: srcInv,
    weapons: { weaponStates: { rifle: { mag: 18, mode: 'SINGLE' }, pistol: { mag: 12, mode: 'SINGLE' }, tank: { mag: 1, mode: 'HE' } } },
    storage: srcStorage,
    market: srcMarket,
    tractor: srcTractor,
    vehicle: new Vehicle(),
    tank: new Tank(),
    equipments: [srcPlow],
    sandCollectors: [],
    farm: srcFarm,
    world: srcWorld,
    zombies: srcZombies,
  },
  'Wheat Boom Slot'
);

assert.equal(saveSys.saveSlot('1', savePayload), true);
assert.equal(saveSys.saveSlot(AUTOSAVE_SLOT_ID, savePayload), true);
const listedSlots = saveSys.listSlots();
assert.equal(listedSlots.length, 4, 'Should list Auto-Save + 3 manual save slots');
assert.equal(listedSlots.find((s) => s.slotId === '1')?.label, 'Wheat Boom Slot');

// Verify Minecraft-style multi-world registry (migrate, list, rename, load, delete)
const migratedId = saveSys.migrateLegacySave();
assert.ok(migratedId, 'Legacy auto-save should migrate cleanly into a named World');
const wId2 = saveSys.createWorldId('Highlands Farm');
assert.equal(saveSys.saveWorld(wId2, { ...savePayload, label: 'Highlands Farm' }), true);
assert.equal(saveSys.listWorlds().length, 2, 'Worlds list should contain both saved worlds');
assert.equal(saveSys.renameWorld(wId2, 'Golden Wheat Valley'), true);
assert.equal(saveSys.loadWorld(wId2)?.label, 'Golden Wheat Valley');
assert.equal(saveSys.deleteWorld(migratedId), true);
assert.equal(saveSys.listWorlds().length, 1);

// Simulate saving to a portable JSON file and importing into a brand-new session
const exportedJson = JSON.stringify(savePayload);
const dstScene = new THREE.Scene();
const dstWorld = new World(dstScene, null);
const dstFarm = new FarmSystem(dstScene);
const dstInv = new Inventory();
const dstStorage = new FarmStorage(200);
const dstMarket = new MarketSystem();
const dstTractor = new Tractor();
const dstPlow = new FarmEquipment('plow', 'Tractor Plow', -3.5, 7.5, 0);
dstPlow.setOwned(false);
const dstZombies = new ZombieManager(dstScene, { createInstance: () => ({ model: null, animations: [] }) });
const dstPlayer = new Player();
const dstTarget = {
  coins: 0,
  worldClockMinutes: 480,
  driveSeconds: 0,
  elapsed: 0,
  drivingMode: null,
  moveYaw: 0,
  engine: { scene: dstScene },
  player: dstPlayer,
  inventory: dstInv,
  weapons: { weaponStates: { rifle: { mag: 30, mode: 'AUTO' }, pistol: { mag: 15, mode: 'SINGLE' }, tank: { mag: 1, mode: 'HE' } } },
  storage: dstStorage,
  market: dstMarket,
  tractor: dstTractor,
  vehicle: new Vehicle(),
  tank: new Tank(),
  equipments: [dstPlow],
  sandCollectors: [],
  farm: dstFarm,
  world: dstWorld,
  zombies: dstZombies,
};

const applyRes = saveSys.applyPayload(dstTarget, exportedJson);
assert.equal(applyRes.ok, true, 'Importing valid exported JSON save file should succeed');
assert.equal(dstTarget.coins, 925);
assert.equal(dstTarget.drivingMode, 'tractor');
assert.equal(dstPlayer.health, 74);
assert.equal(dstInv.getItemCount('crop'), 9);
assert.equal(dstInv.selectedSlot, 2);
assert.equal(dstStorage.getCount('crop'), 25);
assert.equal(dstTractor.owned, true);
assert.equal(Math.round(dstTractor.fuel), 68);
assert.equal(dstTractor.attachedEquipment?.type, 'plow');
assert.equal(dstTractor.toolActive, true);
assert.equal(dstWorld.expansions.length, 1, 'Island expansions should restore cleanly');
assert.equal(dstWorld.resourceNodes[0].depleted, true, 'Chopped starter trees should stay depleted cleanly');
assert.equal(dstWorld.fences.length, 1);
assert.equal(dstWorld.fences[0].health, 105, 'Placed fence health should restore cleanly');
assert.equal(dstFarm.plots.size, 1, 'Farm plots should restore cleanly');
assert.equal(dstZombies.kills, 14);
assert.equal(dstZombies.wavePhase, 'active');
assert.equal(dstZombies.spawnTimer, 5.0, 'Active wave load should grant a 5s grace spawn timer');

// 11. Android / Touch screen virtual joystick, pedals, camera & contextual pulse input
const prevWindow = globalThis.window;
globalThis.window = {
  addEventListener: () => {},
  removeEventListener: () => {},
};
try {
  const touchInput = new InputManager(null);
  touchInput.setTouchMove(0.92, -0.4);
  const joyAxes = touchInput.getMoveAxes();
  assert.ok(joyAxes.forward > 0.9 && joyAxes.right < -0.35, 'Virtual joystick should feed move axes');
  assert.equal(touchInput.isSprinting(), true, 'Full joystick deflection should engage sprint/creep');

  touchInput.setTouchHold('fire', true);
  assert.equal(touchInput.isFiring(), true, 'Touch fire hold should trigger firing');
  assert.equal(touchInput.toggleTouchAim(), true, 'Touch aim button should toggle ADS');
  assert.equal(touchInput.isAiming(), true);

  touchInput.setTouchMove(0, 0);
  touchInput.setTouchHold('gas', true);
  touchInput.setTouchHold('steerLeft', true);
  touchInput.setTouchHold('brake', true);
  const pedalAxes = touchInput.getMoveAxes();
  assert.equal(pedalAxes.forward, 1, 'Touch gas pedal should drive forward');
  assert.equal(pedalAxes.right, -1, 'Touch steerLeft pedal should steer left');
  assert.equal(touchInput.isDown('Space'), true, 'Touch brake pedal should activate handbrake');

  touchInput.triggerTouchKey('KeyV');
  touchInput.triggerTouchKey('KeyT');
  assert.equal(touchInput.wasPressed('KeyV'), true);
  assert.equal(touchInput.wasPressed('KeyT'), true);
  touchInput.endFrame();
  assert.equal(touchInput.wasPressed('KeyV'), false, 'Touch key pulse must clear at frame end');
  touchInput.dispose();
} finally {
  if (prevWindow === undefined) delete globalThis.window;
  else globalThis.window = prevWindow;
}

// 12. PUBG-style SettingsManager (Graphics presets, Aim Sensitivity curves, Custom Button Alignments)
const settingsMem = new Map();
const settingsStorage = {
  getItem: (k) => (settingsMem.has(k) ? settingsMem.get(k) : null),
  setItem: (k, v) => settingsMem.set(k, String(v)),
};
const sm = new SettingsManager(settingsStorage);
assert.equal(sm.data.graphics.quality, 'high');
sm.applyGraphicsPreset('low');
assert.equal(sm.data.graphics.shadows, false, 'Low graphics preset should disable shadows for FPS');
assert.equal(sm.data.graphics.resolutionScale, 0.75);

sm.applySensitivityPreset('pro');
assert.equal(sm.data.sensitivity.camera, 1.9);
assert.ok(sm.data.sensitivity.ads > 1.0 && sm.data.sensitivity.firing > 1.2);

sm.applyControlPreset('claw');
assert.equal(sm.data.controls.preset, 'claw');
assert.equal(sm.data.controls.offsets.fireLeft.y, -120, 'Claw preset should raise Left Quick Fire');

sm.setOffset('fireRight', -28, -42);
assert.equal(sm.data.controls.preset, 'custom');
assert.deepEqual(sm.data.controls.offsets.fireRight, { x: -28, y: -42 });

// Reload from persisted JSON to confirm values survive restarts
const smReloaded = new SettingsManager(settingsStorage);
assert.equal(smReloaded.data.graphics.quality, 'low');
assert.equal(smReloaded.data.sensitivity.camera, 1.9);
assert.deepEqual(smReloaded.data.controls.offsets.fireRight, { x: -28, y: -42 });

smReloaded.applyControlPreset('lefthanded');
assert.equal(smReloaded.data.controls.leftHanded, true);

smReloaded.resetAll();
assert.equal(smReloaded.data.graphics.quality, 'high');
assert.equal(smReloaded.data.sensitivity.preset, 'medium');

// 13. Multiplayer Sync (Room Host/Join via BroadcastChannel, sharedWorldOnly snapshot, RemotePlayer PvP hitboxes, Zombie puppet sync)
const prevBC = globalThis.BroadcastChannel;
const prevDoc = globalThis.document;
const bcChannels = new Map();
class FakeBroadcastChannel {
  constructor(name) {
    this.name = name;
    this.onmessage = null;
    if (!bcChannels.has(name)) bcChannels.set(name, new Set());
    bcChannels.get(name).add(this);
  }
  postMessage(data) {
    const subs = bcChannels.get(this.name);
    if (!subs) return;
    for (const ch of subs) {
      if (ch !== this && typeof ch.onmessage === 'function') {
        ch.onmessage({ data });
      }
    }
  }
  close() {
    bcChannels.get(this.name)?.delete(this);
  }
}
globalThis.BroadcastChannel = FakeBroadcastChannel;
globalThis.document = {
  createElement: () => ({
    width: 256,
    height: 72,
    getContext: () => ({
      clearRect: () => {},
      beginPath: () => {},
      roundRect: () => {},
      fill: () => {},
      stroke: () => {},
      fillRect: () => {},
      fillText: () => {},
    }),
  }),
};

try {
  let hostJoinedPeer = null;
  let clientWelcome = null;
  let clientChat = null;

  const hostNet = new NetworkManager({
    onPeerJoined: (p) => {
      hostJoinedPeer = p;
      hostNet.sendToPeer(p.peerId, {
        kind: 'welcome',
        hostName: hostNet.localName,
        hostColor: hostNet.localColor,
        friendlyFire: true,
        players: [{ peerId: hostNet.localPeerId, name: hostNet.localName, isHost: true }],
        snapshot: exportedJson,
      });
    },
  });

  const clientNet = new NetworkManager({
    onWelcome: (msg) => { clientWelcome = msg; },
    onPacket: (msg) => {
      if (msg.kind === 'chat') clientChat = msg;
    },
  });

  const roomCode = hostNet.hostRoom({ code: 'WLT999', name: 'HostRohan' });
  assert.equal(roomCode, 'WLT999');
  clientNet.joinRoom({ code: roomCode, name: 'PlayerTwo' });

  assert.ok(hostJoinedPeer, 'Host should receive peer join over BroadcastChannel');
  assert.ok(clientWelcome, 'Client should receive welcome + world snapshot over BroadcastChannel');
  assert.equal(clientWelcome.friendlyFire, true);

  hostNet.broadcast({ kind: 'chat', sender: 'HostRohan', text: 'Ready to farm!' });
  assert.equal(clientChat?.text, 'Ready to farm!', 'Host chat broadcast should reach Client');

  // Verify sharedWorldOnly preserves Client's personal bag, coins, and HP while syncing Host's world/fences/storage
  const mpClientInv = new Inventory();
  mpClientInv.addItem('pistol', 1);
  const mpClientPlayer = new Player();
  mpClientPlayer.health = 88;
  const mpClientZombies = new ZombieManager(new THREE.Scene(), { createInstance: () => ({ model: null, animations: [] }) });
  const mpClientWorld = new World(new THREE.Scene());
  const mpClientFarm = new FarmSystem(new THREE.Scene());
  const mpClientStorage = new FarmStorage(200);
  const mpClientTarget = {
    coins: 420,
    worldClockMinutes: 480,
    driveSeconds: 0,
    elapsed: 0,
    drivingMode: null,
    moveYaw: 0,
    engine: { scene: new THREE.Scene() },
    player: mpClientPlayer,
    inventory: mpClientInv,
    weapons: { weaponStates: { rifle: { mag: 30, mode: 'AUTO' }, pistol: { mag: 15, mode: 'SINGLE' }, tank: { mag: 1, mode: 'HE' } } },
    storage: mpClientStorage,
    market: new MarketSystem(),
    tractor: new Tractor(),
    vehicle: new Vehicle(),
    tank: new Tank(),
    equipments: [new FarmEquipment('plow', 'Tractor Plow', -3.5, 7.5, 0)],
    sandCollectors: [],
    farm: mpClientFarm,
    world: mpClientWorld,
    zombies: mpClientZombies,
  };
  saveSys.applyPayload(mpClientTarget, exportedJson, { sharedWorldOnly: true });
  assert.equal(mpClientTarget.coins, 420, 'sharedWorldOnly should preserve client personal coins');
  assert.equal(mpClientPlayer.health, 88, 'sharedWorldOnly should preserve client personal HP');
  assert.equal(mpClientInv.getItemCount('pistol'), 1, 'sharedWorldOnly should preserve client personal bag');
  assert.equal(mpClientWorld.fences.length, 1, 'sharedWorldOnly should sync Host world fences');
  assert.equal(mpClientStorage.getCount('crop'), 25, 'sharedWorldOnly should sync shared Grain Silo');

  // RemotePlayer proxy & PvP hitboxes + Zombie puppet sync
  const mpScene = new THREE.Scene();
  const rp = new RemotePlayer(mpScene, { peerId: 'peer-2', name: 'Teammate', isHost: false });
  rp.applyNetworkState({ x: 4, y: 0, z: -6, yaw: 0.5, health: 90, maxHealth: 100 });
  rp.setFriendlyFire(true);
  rp.update(0.1, true);
  assert.equal(rp.mesh.position.x, 4, 'RemotePlayer should snap in reducedMotion / interpolate smoothly');
  assert.equal(rp.hitMeshes.length, 2, 'RemotePlayer should expose body & head hitboxes for PvP');
  assert.equal(rp.hitMeshes[1].userData.remotePlayerPeerId, 'peer-2');
  assert.equal(rp.hitMeshes[1].userData.isHead, true);

  // ZombieManager live export + client puppet sync
  const hostZm = new ZombieManager(new THREE.Scene(), { createInstance: () => ({ model: null, animations: [] }) });
  const hz = new Zombie(6, 6, null, [], 0, 'normal', hostZm.nextNetId++);
  hostZm.scene.add(hz.mesh);
  hostZm.zombies.push(hz);
  hostZm.kills = 7;
  const liveZState = hostZm.exportLiveState();
  mpClientZombies.syncFromNetwork(liveZState, null, true, 0.016);
  assert.equal(mpClientZombies.kills, 7);
  assert.equal(mpClientZombies.zombies.length, 1, 'Client ZombieManager should mirror Host active zombies');
  assert.equal(mpClientZombies.zombies[0].netId, hz.netId);

  rp.dispose();
  hostNet.disconnect({ silent: true });
  clientNet.disconnect({ silent: true });
} finally {
  if (prevBC === undefined) delete globalThis.BroadcastChannel;
  else globalThis.BroadcastChannel = prevBC;
  if (prevDoc === undefined) delete globalThis.document;
  else globalThis.document = prevDoc;
}

// 14. Volcano Island causeway, ocean-merging flowing lava, hazard burn & varied infinite quarry stones
const volcanoMesh = createVolcanoTerrainMesh();
const vNormals = volcanoMesh.geometry.attributes.normal;
for (let i = 0; i < vNormals.count; i += 1) {
  assert.ok(vNormals.getY(i) > 0, 'Volcano causeway & quarry normals must point upward (+Y)');
}
const volcanoWorld = new World(new THREE.Scene(), null);
assert.ok(volcanoWorld.getFloorY(30, -6.9) > 0.15, 'Sandy causeway should sit safely above ocean level');
assert.ok(volcanoWorld.getFloorY(42.2, -16.8) > 0.2, 'Volcano quarry shore should be walkable');
assert.ok(volcanoWorld.getWalkBoundaryAt(42.2, -16.8, 0) >= 45, 'Vehicle/walk boundary must allow crossing causeway onto Volcano Island');
assert.equal(volcanoWorld.volcanoLavaGlobs.length, 21, 'Volcano should stream flowing lava crests across 3 channels');
assert.equal(volcanoWorld.volcanoOceanPuffs.length, 15, 'Volcano should emit ocean-merge steam puffs at sea mouths');
assert.ok(volcanoWorld.volcanoLavaZones.length >= 3, 'Volcano should expose shoreline molten lava hazard zones');

const lavaZone = volcanoWorld.volcanoLavaZones[1];
assert.equal(volcanoWorld.isInLava(new THREE.Vector3(lavaZone.x, 0.2, lavaZone.z)), true, 'Player entering lava delta should trigger lava hazard');
assert.equal(volcanoWorld.isInLava(new THREE.Vector3(42.2, 0.4, -16.8)), false, 'Safe quarry apron stones must stay clear of lava hazard');

const burnPlayer = new Player(new THREE.Scene());
const hpBeforeLava = burnPlayer.health;
assert.equal(burnPlayer.takeDamage(16), true, 'Lava contact should damage player');
assert.equal(burnPlayer.health, hpBeforeLava - 16);

const firstGlobU = volcanoWorld.volcanoLavaGlobs[0].u;
volcanoWorld.update(0.4, 1.0, new THREE.Vector3(0, 0, 0), false);
assert.notEqual(volcanoWorld.volcanoLavaGlobs[0].u, firstGlobU, 'Lava crests should flow continuously along volcano channels');

const quarryRocks = volcanoWorld.resourceNodes.filter((n) => n.quarry && n.type === 'stone');
assert.equal(quarryRocks.length, 12, 'Volcano quarry should populate 12 varied harvestable big/medium/small stones');
assert.ok(quarryRocks.some((r) => r.health >= 50), 'Quarry should include heavy Big Hero boulders');
assert.ok(quarryRocks.some((r) => r.health <= 20), 'Quarry should include Small quarry stones');
const starterTree = volcanoWorld.resourceNodes[0];
starterTree.hit(999);
quarryRocks[0].hit(999);
assert.equal(quarryRocks[0].depleted, true, 'Quarry stone should deplete when mined');
volcanoWorld.update(5.0, 2.0, new THREE.Vector3(0, 0, 0), false);
assert.equal(quarryRocks[0].depleted, true, 'Quarry stone should wait full respawn cooldown');
volcanoWorld.update(5.0, 7.0, new THREE.Vector3(0, 0, 0), false);
assert.equal(quarryRocks[0].depleted, false, 'Quarry stone must respawn infinitely after cooldown');
assert.equal(quarryRocks[0].health, quarryRocks[0].maxHealth);
assert.equal(starterTree.depleted, true, 'Main-island starter trees must stay depleted');

// 15. Pirate Raid & Island Defence (factions, ship approach, landing, looting, combat, rewards & defenses)
assert.equal(RAID_STATES.length, 11, 'Pirate raid state sequence should define all 11 lifecycle states');
assert.equal(Object.keys(PIRATE_FACTIONS).length, 4, 'Should define 4 escalating pirate factions');
const earlyScore = computeIslandDevelopmentScore({ coins: 100 });
assert.equal(selectFactionForProgression(earlyScore, 'coastal_raiders').id, 'coastal_raiders');
const richScore = computeIslandDevelopmentScore({
  coins: 1600,
  storedTotal: 150,
  defenseCount: 8,
  raidsCleared: 4,
  hasWatchtower: true,
  hasTank: true,
  hasRifle: true,
});
assert.ok(richScore >= PIRATE_FACTIONS.legendary.minPower, 'Developed island score should unlock Legendary tier');

assert.ok(
  volcanoWorld.getFloorY(WATCHTOWER_SPOT.x, WATCHTOWER_SPOT.z) >= 3.0,
  'Watchtower deck must support climbing player above 3m'
);
assert.ok(
  volcanoWorld.getFloorY(DOCK_SPOT.x, DOCK_SPOT.z + 3.0) >= 0.6,
  'Coastal Wooden Dock must let player walk out over shallow ocean water'
);
assert.equal(
  volcanoWorld.isNearAlarmBell(new THREE.Vector3(ALARM_BELL_SPOT.x, 0, ALARM_BELL_SPOT.z)),
  true
);

const raidScene = new THREE.Scene();
const raidMgr = new PirateRaidManager(raidScene, null);
const raidStorage = new FarmStorage(100);
raidStorage.stored.crop = 10;

const startInfo = raidMgr.triggerRaid({ factionId: 'coastal_raiders', world: volcanoWorld });
assert.equal(startInfo.started, true);
assert.equal(raidMgr.state, 'Detection');

// Fast-forward Detection -> Warning -> Approaching -> Landing -> Invasion
raidMgr.phaseTimer = 0.05;
raidMgr.update(0.1, 1.0, { playerPos: new THREE.Vector3(0, 0, 0), world: volcanoWorld, storage: raidStorage });
assert.equal(raidMgr.state, 'Warning');

raidMgr.phaseTimer = 0.05;
raidMgr.update(0.1, 2.0, { playerPos: new THREE.Vector3(0, 0, 0), world: volcanoWorld, storage: raidStorage });
assert.equal(raidMgr.state, 'Approaching');

// Step ship smoothly to anchor & deploy landing party
for (let t = 0; t < 260 && raidMgr.state === 'Approaching'; t += 1) {
  raidMgr.update(0.2, 3.0 + t * 0.2, { playerPos: new THREE.Vector3(0, 0, 0), world: volcanoWorld, storage: raidStorage });
}
assert.ok(raidMgr.state === 'Landing' || raidMgr.state === 'Invasion', `Expected Landing/Invasion, got ${raidMgr.state}`);
for (let t = 0; t < 40 && raidMgr.state === 'Landing'; t += 1) {
  raidMgr.update(0.2, 60 + t * 0.2, { playerPos: new THREE.Vector3(0, 0, 0), world: volcanoWorld, storage: raidStorage });
}
assert.ok(
  ['Invasion', 'Looting', 'Combat'].includes(raidMgr.state),
  `Expected active raid state, got ${raidMgr.state}`
);
assert.ok(raidMgr.pirates.length >= 3, 'Landing crew should spawn onto beach');

// Defeat all landed pirates -> verify Defeat rewards & recovery
for (const p of raidMgr.pirates) {
  p.takeDamage(999, true);
}
const defeatRes = raidMgr.update(0.1, 90, { playerPos: new THREE.Vector3(0, 0, 0), world: volcanoWorld, storage: raidStorage });
assert.equal(raidMgr.state, 'Defeat');
assert.ok(defeatRes.rewards && defeatRes.rewards.coins >= 30, 'Defeating raid must award fair Pirate loot & coins');

// Verify Blender GLB assets & SaveSystem storeLevel persistence
assert.ok(fs.existsSync(path.join(process.cwd(), 'public/assets/models/hoe.glb')), 'hoe.glb must exist');
assert.ok(fs.existsSync(path.join(process.cwd(), 'public/assets/models/watering_can.glb')), 'watering_can.glb must exist');
assert.ok(fs.existsSync(path.join(process.cwd(), 'public/assets/models/sickle.glb')), 'sickle.glb must exist');
const storeSaves = new SaveSystem();
const lvlTarget = {
  storeLevel: 2,
  coins: 300,
  world: volcanoWorld,
  farm,
  inventory: inv,
  market,
  storage: raidStorage,
  zombies: zMgr,
  player: passPlayer,
  worldClockMinutes: 500,
  driveSeconds: 0,
  elapsed: 10,
};
const lvlRaw = storeSaves.buildPayload(lvlTarget, 'StoreLvTest');
assert.equal(lvlRaw.economy.storeLevel, 2);
const lvlDst = {
  storeLevel: 1,
  coins: 0,
  world: new World(new THREE.Scene(), null),
  farm: new FarmSystem(new THREE.Scene()),
  inventory: new Inventory(),
  market: new MarketSystem(),
  storage: new FarmStorage(200),
  zombies: new ZombieManager(new THREE.Scene(), { createInstance: () => ({ model: null, animations: [] }) }),
  player: new Player(),
};
storeSaves.applyPayload(lvlDst, lvlRaw);
assert.equal(lvlDst.storeLevel, 2, 'SaveSystem must persist and restore storeLevel');

console.log('ALL 15 TASK VERIFICATIONS PASSED:', {
  glbCount: expectedGlbs.length,
  quarryRocks: quarryRocks.length,
  pirateFactions: Object.keys(PIRATE_FACTIONS).length,
  raidRewardCoins: defeatRes.rewards.coins,
  islandExpandedDelta: +(rAfter - rBefore).toFixed(2),
  farmStatsAfterHarvest: farm.getStats(),
  marketBoomCropPrice: market.getPrice('crop'),
  importedCoins: dstTarget.coins,
});
