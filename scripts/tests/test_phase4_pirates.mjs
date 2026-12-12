import assert from 'node:assert/strict';
import * as THREE from 'three';

import {
  PIRATE_FACTIONS,
  PIRATE_ROLES,
  selectFactionForProgression,
} from '../../src/config/pirateFactions.js';
import { buildLootTargets } from '../../src/systems/pirates/PirateLoot.js';
import { PirateRaidManager } from '../../src/world/PirateRaidManager.js';
import { PirateManager } from '../../src/systems/pirates/PirateManager.js';

// 1. Hydrated Hex Colors & Roles via DataRegistry
assert.equal(PIRATE_RAID_CLASS_MATCH(), true);
function PIRATE_RAID_CLASS_MATCH() {
  return PirateRaidManager === PirateManager;
}
assert.equal(PIRATE_FACTIONS.coastal_raiders.flagBgHex, 0xdc2626);
assert.equal(PIRATE_ROLES.captain.hasHat, true);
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

// 3. PirateRaidManager State Machine, Cannonball Pool & Serialization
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
