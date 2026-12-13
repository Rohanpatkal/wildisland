import assert from 'node:assert/strict';
import * as THREE from 'three';

import { WEAPONS, WeaponSystem } from '../../src/core/WeaponSystem.js';
import { getDifficultySpec } from '../../src/config/difficulty.js';
import { Inventory } from '../../src/entities/Inventory.js';
import { Pirate } from '../../src/entities/Pirate.js';
import { Zombie, ZOMBIE_SPECS } from '../../src/entities/Zombie.js';
import { ZombieManager, ZombieWaveManager } from '../../src/systems/combat/ZombieWaveManager.js';

// 1. WeaponSystem DataRegistry & Pooled Bullets / Sparks
assert.equal(WEAPONS.rifle.damage, 30);
assert.equal(WEAPONS.tank.shellScale, 3.2);
assert.equal(ZombieManager, ZombieWaveManager);

const scene = new THREE.Scene();
const ws = new WeaponSystem(scene);
const inv = new Inventory();
inv.addItem('ammo556', 30);

ws.weaponStates.rifle.mag = 0;
assert.equal(ws.startReload('rifle', inv), true);
ws.update(2.0, {
  weaponId: 'rifle',
  triggerDown: false,
  adsActive: false,
  moving: false,
  camera: new THREE.PerspectiveCamera(),
  muzzleWorldPos: new THREE.Vector3(),
  inventory: inv,
  zombieMeshes: [],
  worldMeshes: [],
});
assert.equal(ws.weaponStates.rifle.mag, 30);

ws.spawnRemoteBullet({ startX: 0, startY: 1, startZ: 0, dirX: 0, dirY: 0, dirZ: -1, weaponId: 'tank' });
assert.equal(ws.bulletPool.stats().active, 1);
assert.equal(ws.bullets[0].mesh.scale.x, 3.2);

ws.spawnSparks(new THREE.Vector3(1, 0, 1), 0x22c55e);
assert.equal(ws.sparkPool.stats().active, 4);

ws.reset();
assert.equal(ws.bulletPool.stats().active, 0);
assert.equal(ws.sparkPool.stats().active, 0);

// Ensure pooled bullet resets scale back to 1 when re-acquired for rifle
ws.spawnRemoteBullet({ startX: 0, startY: 1, startZ: 0, dirX: 0, dirY: 0, dirZ: -1, weaponId: 'rifle' });
assert.equal(ws.bullets[0].mesh.scale.x, 1);
ws.dispose();

// 2. Zombie Variant Specs, Headshot & Blast/Arrow Events
assert.equal(ZOMBIE_SPECS.normal.maxHealth, 100);
assert.equal(ZOMBIE_SPECS.blast.blastRadius, 5.2);
assert.equal(ZOMBIE_SPECS.arrow.speedMin, 2.75);

const z = new Zombie(0, 0, null, [], 0, 'normal', 101);
const hitRes = z.takeDamage(30, true, new THREE.Vector3(0, 0, 2));
assert.equal(hitRes.damage, 60);
assert.equal(z.health, 40);
assert.equal(z.hpGroup.visible, true);

// 3. ZombieWaveManager Pooled Blasts, Arrows & Wave Serialization
const mockAssets = { createInstance: () => ({ model: null, animations: [] }) };
const zm = new ZombieWaveManager(scene, mockAssets);
zm.triggerWaveNow();
assert.equal(zm.wavePhase, 'active');
assert.equal(zm.waveNumber, 1);

zm._spawnBlastEffect({ x: 2, y: 1, z: 2, radius: 5.2 });
zm._spawnArrow({ x: 0, y: 1.5, z: 0, vx: 0, vy: 1, vz: -15, maxRange: 18, damage: 10 });
assert.equal(zm.blastPool.stats().active, 1);
assert.equal(zm.arrowPool.stats().active, 1);

const saved = zm.exportState();
zm.kills = 42;
zm.importState(saved);
assert.equal(zm.waveNumber, 1);
assert.equal(zm.blastPool.stats().active, 0);
assert.equal(zm.arrowPool.stats().active, 0);

// 4. Difficulty / Game Level enemy power scaling (Normal / Medium / High)
const zNormal = new Zombie(0, 0, null, [], 0, 'normal', 1, getDifficultySpec('normal'));
const zMedium = new Zombie(0, 0, null, [], 0, 'normal', 2, getDifficultySpec('medium'));
const zHigh = new Zombie(0, 0, null, [], 0, 'normal', 3, getDifficultySpec('high'));
assert.ok(zMedium.maxHealth > zNormal.maxHealth && zHigh.maxHealth > zMedium.maxHealth);
assert.ok(zHigh.damageMult > zMedium.damageMult && zMedium.damageMult > zNormal.damageMult);

const pNormal = new Pirate(0, 0, null, [], 0, { role: 'fighter', difficulty: getDifficultySpec('normal') });
const pHigh = new Pirate(0, 0, null, [], 0, { role: 'fighter', difficulty: getDifficultySpec('high') });
assert.ok(pHigh.maxHealth > pNormal.maxHealth && pHigh.damage > pNormal.damage && pHigh.speed > pNormal.speed);
zNormal.dispose();
zMedium.dispose();
zHigh.dispose();
pNormal.dispose();
pHigh.dispose();
zm.dispose();
z.dispose();

console.log('ALL PHASE 4 STEP 3 (WEAPONS & ZOMBIES) TESTS PASSED');
