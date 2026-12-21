import assert from 'node:assert/strict';
import * as THREE from 'three';

import { Inventory } from '../../src/entities/Inventory.js';
import { Player } from '../../src/entities/Player.js';
import { applyRespawnPenalties, DEATH_DROP_DESPAWN_SECONDS, extractDeathDrops, SurvivalSystem } from '../../src/systems/player/SurvivalSystem.js';
import { CameraController } from '../../src/core/CameraController.js';
import { ConfigManager } from '../../src/core/ConfigManager.js';
import { ResourceDrop } from '../../src/entities/ResourceNode.js';
import { EventManager } from '../../src/core/EventManager.js';

const configManager = new ConfigManager();
const events = new EventManager();
const survival = new SurvivalSystem({ configManager, eventManager: events });

// 1. SurvivalSystem Boost Tiers
assert.deepEqual(survival.getBoostState(0), { tier: 0, healPerSec: 0, speedBonus: 1.0 });
assert.deepEqual(survival.getBoostState(10), { tier: 1, healPerSec: 1.0, speedBonus: 1.0 });
assert.deepEqual(survival.getBoostState(50), { tier: 2, healPerSec: 2.0, speedBonus: 1.0 });
assert.deepEqual(survival.getBoostState(80), { tier: 3, healPerSec: 3.0, speedBonus: 1.06 });
assert.deepEqual(survival.getBoostState(95), { tier: 4, healPerSec: 4.0, speedBonus: 1.1 });

// 2. Player Damage, Healing Cap & Survival Integration
const player = new Player(null, [], { configManager, survivalSystem: survival });
assert.equal(player.health, 100);
assert.equal(player.takeDamage(50), true);
assert.equal(player.health, 50);
assert.equal(player.takeDamage(10), false); // 0.85s damageCooldown active
assert.equal(player.heal(40, 75), 25); // capped cleanly at 75
assert.equal(player.health, 75);

// 3. Environmental Hazards (Lava burns player & vehicle, Oasis heals)
let lavaEvent = null;
events.on('player:lavaBurn', (payload) => { lavaEvent = payload; });
player.damageCooldown = 0;
let tankDamage = 0;
const mockTank = { damageVehicle(amt) { tankDamage += amt; } };
const lavaRes = survival.stepEnvironmentHazards(player, 0.1, {
  inLava: true,
  activeVehicle: mockTank,
  drivingMode: 'tank',
});
assert.equal(lavaRes.kind, 'lava');
assert.equal(lavaRes.damaged, true);
assert.equal(player.health, 59);
assert.equal(tankDamage, 2);
assert.equal(lavaEvent?.damage, 16);

const oasisRes = survival.stepEnvironmentHazards(player, 2.0, { inWater: true });
assert.equal(oasisRes.kind, 'oasis');
assert.equal(oasisRes.healed, 5);
assert.equal(player.health, 64);

// 4. Underwater Oxygen Drain (+ simultaneous Tier 2 Boost Energy passive heal of +2/s -> 64 + 2 - 14 = 52) & Surface Recovery
player.oxygen = 5;
survival.stepBoostAndOxygen(player, true, 1.0);
assert.equal(player.oxygen, 0);
assert.equal(player.health, 52);
survival.stepBoostAndOxygen(player, false, 1.0);
assert.equal(player.oxygen, 28);

// 5. Player Movement, Obstacles & Island Boundary Clamping
const fakeInput = {
  getMoveAxes: () => ({ forward: 1, right: 0 }),
  isSprinting: () => false,
  isCelebratePressed: () => false,
  isJumpPressed: () => false,
  isDown: () => false,
};
player.mesh.position.set(0, 0, 29.5);
player.update(0.5, fakeInput, Math.PI, [], true, false, () => 0);
assert.ok(Math.hypot(player.mesh.position.x, player.mesh.position.z) <= 29.81);

// Blocking obstacle stops X movement when walking straight into it
player.mesh.position.set(0, 0, 0);
const wallObs = [{ x: 1.4, z: 0, radius: 1.0 }];
const eastInput = { ...fakeInput, getMoveAxes: () => ({ forward: 1, right: 0 }) };
player.update(0.2, eastInput, -Math.PI * 0.5, wallObs, true, false, () => 0);
assert.ok(player.mesh.position.x < 1.0);

// 6. CameraController clamping, ADS FOV, and tractor auto-centering
const camCtrl = new CameraController({ configManager });
const cam = new THREE.PerspectiveCamera(60, 1.6, 0.1, 500);
camCtrl.updateLook(0.1, { zoomDelta: -1000, mouseY: 50000 });
assert.ok(camCtrl.cameraDistance >= 2.8);
assert.ok(camCtrl.cameraPitch <= 1.25);

const followPos = new THREE.Vector3(2, 0, 3);
const viewRes = camCtrl.updateView(0.1, {
  camera: cam,
  followTarget: followPos,
  adsActive: true,
  hasWeapon: true,
  baseFov: 60,
  reducedMotion: false,
  getFloorY: () => 0,
  playerUnderwater: false,
});
assert.equal(viewRes.camUnderwater, false);
assert.ok(camCtrl.currentFov < 60 && camCtrl.currentFov >= 42);
assert.ok(Number.isFinite(cam.position.x) && cam.position.y >= 0.34);

// 7. Respawn recovery (always 50% HP, physical death drop with 5-minute TTL) + 3-Level Armor Vests
const invPenalty = new Inventory();
invPenalty.addItem('wood', 20);
invPenalty.addItem('crop', 10);

player.reset();
const otherRespawn = applyRespawnPenalties({ player, deathCause: 'oxygen' });
assert.equal(otherRespawn.health, 50, 'Default death must respawn with half health (50/100)');
assert.equal(otherRespawn.lostItems, 0);

player.reset();
const zombieRespawn = applyRespawnPenalties({ player, deathCause: 'zombie' });
assert.equal(zombieRespawn.health, 50, 'Zombie death must also respawn with half health (no permanent -5% penalty)');
assert.equal(zombieRespawn.lostItems, 0);

const droppedRes = extractDeathDrops(invPenalty, 0.1);
assert.equal(droppedRes.droppedCount, 3, '10% of 30 items should be extracted as physical drops');
assert.equal(invPenalty.getItemCount('wood') + invPenalty.getItemCount('crop'), 27);
const physDrop = new ResourceDrop(droppedRes.droppedItems[0].id, droppedRes.droppedItems[0].count, 2, 0, 2, null, {
  ttl: DEATH_DROP_DESPAWN_SECONDS,
});
assert.equal(physDrop.ttl, 300);
assert.equal(physDrop.expired, false);
physDrop.update(299, 1, new THREE.Vector3(20, 0, 20), true);
assert.equal(physDrop.expired, false);
physDrop.update(2, 3, new THREE.Vector3(20, 0, 20), true);
assert.equal(physDrop.expired, true, 'Death drops must expire cleanly after 5 minutes (300s)');

// 8. 3-Level Armor Vests damage reduction
player.reset();
player.equipArmor(1, 50);
player.takeDamage(20);
assert.equal(player.health, 85, 'Lv1 Vest must block 25% of 20 dmg (5 absorbed, 15 HP lost)');
assert.equal(player.armor, 45);
player.equipArmor(3, 140);
player.damageCooldown = 0;
player.takeDamage(20);
assert.equal(player.health, 77, 'Lv3 Vest must block 58% (~12 absorbed, 8 HP lost)');
assert.equal(player.armor, 128);

console.log('ALL PHASE 4 STEP 1 (PLAYER / SURVIVAL / CAMERA) TESTS PASSED');
