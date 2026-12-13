import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';

import {
  PIRATE_FACTIONS,
  PIRATE_ROLES,
  selectFactionForProgression,
} from '../../src/config/pirateFactions.js';
import { buildLootTargets } from '../../src/systems/pirates/PirateLoot.js';
import { Zombie } from '../../src/entities/Zombie.js';
import { PirateRaidManager } from '../../src/world/PirateRaidManager.js';
import { PirateManager } from '../../src/systems/pirates/PirateManager.js';

// 1. Hydrated Hex Colors & Roles via DataRegistry
assert.equal(PIRATE_RAID_CLASS_MATCH(), true);
function PIRATE_RAID_CLASS_MATCH() {
  return PirateRaidManager === PirateManager;
}
assert.equal(PIRATE_FACTIONS.coastal_raiders.flagBgHex, 0xdc2626);
assert.equal(PIRATE_ROLES.captain.hasHat, true);
assert.ok(PIRATE_ROLES.fighter.maxHealth > 100 && PIRATE_ROLES.fighter.damage > 12, 'Fighter pirate must be stronger than normal zombie');
assert.ok(PIRATE_ROLES.scout.maxHealth > 100 && PIRATE_ROLES.scout.damage > 12, 'Scout pirate must be stronger than normal zombie');
assert.equal(selectFactionForProgression(0).id, 'coastal_raiders');

// 2. Verify FarmSystem Map plots fix in PirateLoot.buildLootTargets
const mapPlots = new Map();
mapPlots.set('5,6', { x: 5, z: 6, stage: 3 });
mapPlots.set('7,8', { x: 7, z: 8, stage: 1 });
const targets = buildLootTargets(null, { plots: mapPlots }, null);
assert.equal(targets.length, 1);
assert.equal(targets[0].kind, 'crop');
assert.equal(targets[0].x, 5);
assert.equal(targets[0].z, 6);

// 3. PirateRaidManager State Machine, Cannonball Pool & Serialization + Pirates Attacking Zombies
const scene = new THREE.Scene();
const manager = new PirateRaidManager(scene, null);
assert.equal(manager.state, 'Idle');
assert.equal(manager.cannonballPool.stats().free, 6);

const started = manager.triggerRaid({ factionId: 'black_tide' });
assert.equal(started.started, true);
assert.equal(manager.state, 'Detection');
assert.ok(manager.ship !== null);

manager._spawnLandingCrew(null);
assert.ok(manager.pirates.length >= 5);

// Verify Pirate kills nearby Zombie in 1v1 combat cleanly
manager.state = 'Invasion';
const duelPirate = manager.pirates.find((p) => p.role === 'fighter') || manager.pirates[0];
duelPirate.mesh.position.set(0, 0, 0);
duelPirate.attackCooldown = 0;
const duelZombie = new Zombie(1.1, 0, null, [], 0, 'normal');
const duelRes = manager.update(0.1, 1.0, {
  playerPos: new THREE.Vector3(30, 0, 30),
  zombies: [duelZombie],
});
assert.ok(duelZombie.health < duelZombie.maxHealth, 'Pirate must attack nearby Zombie');
assert.equal(duelRes.playerDamage, 0);

// 4. Pirate swimming animation when entering ocean water + GLB clip export check
const swimClip = new THREE.AnimationClip('Swim', 1, [new THREE.NumberKeyframeTrack('.rotation[x]', [0, 1], [0, 0.5])]);
const walkClip = new THREE.AnimationClip('Walk', 1, [new THREE.NumberKeyframeTrack('.rotation[x]', [0, 1], [0, -0.5])]);
duelPirate.actions = {
  ...duelPirate.actions,
  Swim: (duelPirate.mixer || (duelPirate.mixer = new THREE.AnimationMixer(duelPirate.mesh))).clipAction(swimClip),
  Walk: duelPirate.mixer.clipAction(walkClip),
};
duelPirate.animRig = { mixer: duelPirate.mixer, actions: duelPirate.actions, currentState: duelPirate.currentState };
duelPirate.mesh.position.set(35, 0, 0);
manager.update(0.1, 1.0, {
  world: {
    getFloorY: () => -1.8,
    queryNearbyObstacles: () => [],
  },
  playerPos: new THREE.Vector3(45, -1.5, 0),
  zombies: [],
});
assert.equal(duelPirate.inSwimWater, true, 'Pirate in deep ocean should enter swim state');
assert.equal(duelPirate.currentState, 'Swim', 'Swimming Pirate should play Swim animation clip');
assert.ok(duelPirate.mesh.position.y < -1.0, 'Swimming Pirate should float at waterline rather than standing on top of ocean');

const pGlb = fs.readFileSync('public/assets/models/pirate.glb');
const pJsonLen = pGlb.readUInt32LE(12);
const pGltf = JSON.parse(pGlb.subarray(20, 20 + pJsonLen).toString('utf-8'));
assert.ok((pGltf.animations || []).some((a) => a.name === 'Swim'), 'pirate.glb must export Swim animation');

manager.raidsCleared = 4;
manager.pirateKills = 19;
const saved = manager.exportState();
manager.reset();
assert.equal(manager.raidsCleared, 0);
manager.importState(saved);
assert.equal(manager.raidsCleared, 4);
assert.equal(manager.pirateKills, 19);
manager.dispose();

console.log('ALL PHASE 4 STEP 4 (MODULAR PIRATE SYSTEM) TESTS PASSED');
