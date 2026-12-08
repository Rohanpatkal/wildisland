import * as THREE from 'three';
import {
  computeIslandDevelopmentScore,
  PIRATE_RAID_CONFIG,
  selectFactionForProgression,
} from '../config/pirateFactions.js';
import { Pirate } from '../entities/Pirate.js';
import { PirateShip } from '../entities/PirateShip.js';
import { STORAGE_SPOT } from '../entities/FarmStorage.js';
import { GAME_SETTINGS } from '../config/settings.js';

function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * Orchestrates the complete 11-state Pirate Raid & Island Defence lifecycle:
 * Idle -> Detection -> Warning -> Approaching -> Landing -> Invasion ->
 * Looting -> Combat -> Escape -> Defeat -> Cooldown.
 */
export class PirateRaidManager {
  constructor(scene, assets = null) {
    this.scene = scene;
    this.assets = assets;

    this.state = 'Idle';
    this.phaseTimer = PIRATE_RAID_CONFIG.initialDelaySeconds;
    this.cooldownTotal = PIRATE_RAID_CONFIG.initialDelaySeconds;
    this.raidElapsed = 0;

    this.raidsCleared = 0;
    this.pirateKills = 0;
    this.nextNetId = 1;

    this.activeFaction = null;
    this.ship = null;
    this.pirates = [];
    this.cannonballs = [];
    this.cannonMeshes = [];
    this.rewardChests = [];
    this.stolenTotal = 0;
    this.stolenByType = {};
    this.lastAlertMsg = '';

    this.cannonBallGeo = new THREE.SphereGeometry(0.28, 10, 8);
    this.cannonBallMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.75,
    });
  }

  _pickApproachAngle(world) {
    // Prefer open West/South/North beaches (avoid Volcano bridge / cone on East [-0.65 .. +0.30])
    const candidates = [2.45, 3.35, -2.35, 1.55, -1.65];
    const angle = candidates[Math.floor(Math.random() * candidates.length)];
    const jitter = (Math.random() - 0.5) * 0.35;
    const finalAngle = angle + jitter;
    const coastR = world?.getCoastRadiusAt ? world.getCoastRadiusAt(finalAngle) : 27;
    return { finalAngle, coastR };
  }

  triggerRaid({ factionId = null, devMetrics = {}, world = null } = {}) {
    if (this.state !== 'Idle' && this.state !== 'Cooldown') {
      return false;
    }
    this._clearEntities();

    const devScore = computeIslandDevelopmentScore({
      ...devMetrics,
      raidsCleared: this.raidsCleared,
    });
    const faction = selectFactionForProgression(devScore, factionId);
    const { finalAngle, coastR } = this._pickApproachAngle(world);

    const shorePos = new THREE.Vector3(
      Math.cos(finalAngle) * (coastR + 1.8),
      GAME_SETTINGS.world.oceanLevel,
      Math.sin(finalAngle) * (coastR + 1.8)
    );
    const anchorPos = new THREE.Vector3(
      Math.cos(finalAngle) * (coastR + (faction.dockOffset || 6.0)),
      GAME_SETTINGS.world.oceanLevel,
      Math.sin(finalAngle) * (coastR + (faction.dockOffset || 6.0))
    );

    this.activeFaction = faction;
    this.ship = new PirateShip(this.scene, this.assets, faction, finalAngle, shorePos, anchorPos);
    this.state = 'Detection';
    this.phaseTimer = PIRATE_RAID_CONFIG.detectionSeconds;
    this.raidElapsed = 0;
    this.stolenTotal = 0;
    this.stolenByType = {};

    return {
      started: true,
      faction,
      banner: `🔭 Pirate Ship Spotted on Horizon! [${faction.name} · ${faction.flagLabel}]`,
    };
  }

  endRaidEarly() {
    if (this.state === 'Idle' || this.state === 'Cooldown') return false;
    this._clearEntities();
    this.state = 'Cooldown';
    this.phaseTimer = PIRATE_RAID_CONFIG.cooldownMinSeconds;
    return true;
  }

  _clearEntities() {
    if (this.ship) {
      this.ship.dispose();
      this.ship = null;
    }
    for (const p of this.pirates) {
      this.scene.remove(p.mesh);
    }
    this.pirates = [];
    for (const m of this.cannonMeshes) {
      this.scene.remove(m);
    }
    this.cannonMeshes = [];
    this.cannonballs = [];
  }

  _spawnLandingCrew(world) {
    if (!this.ship || !this.activeFaction) return;
    const count = randInt(this.activeFaction.crewCount[0], this.activeFaction.crewCount[1]);
    const origin = this.ship.getLandingPoint();
    const shore = this.ship.shorePos;

    for (let i = 0; i < count; i += 1) {
      let role;
      if (i === 0 && this.activeFaction.rolesPool.includes('captain')) {
        role = 'captain';
      } else {
        const pool = this.activeFaction.rolesPool.filter((r) => r !== 'captain');
        role = pool[i % pool.length] || 'fighter';
      }

      const spreadAngle = this.ship.approachAngle + ((i - (count - 1) * 0.5) * 0.14);
      const landR = Math.max(12, Math.hypot(shore.x, shore.z) - 2.6 - (i % 2) * 1.2);
      const sx = Math.cos(spreadAngle) * landR || origin.x;
      const sz = Math.sin(spreadAngle) * landR || origin.z;
      const sy = world?.getFloorY ? world.getFloorY(sx, sz) : 0;

      const inst = this.assets?.createInstance('pirate') || { model: null, animations: [] };
      const cutlass = this.assets?.clone('cutlass') || null;
      const pirate = new Pirate(sx, sz, inst.model, inst.animations, sy, {
        netId: this.nextNetId++,
        role,
        faction: this.activeFaction,
        cutlassModel: cutlass,
      });
      this.scene.add(pirate.mesh);
      this.pirates.push(pirate);
    }
  }

  _buildLootTargets(storage, farm, world) {
    const targets = [];
    if (storage && storage.getTotalStored() > 0) {
      targets.push({ kind: 'storage', x: STORAGE_SPOT.x, z: STORAGE_SPOT.z });
    }
    if (farm?.plots) {
      for (const plot of farm.plots) {
        if (plot.stage === 3) {
          targets.push({ kind: 'crop', x: plot.x, z: plot.z, plot });
        }
      }
    }
    if (world?.drops) {
      for (const drop of world.drops) {
        if (!drop.collected && ['crop', 'wood', 'stone', 'gold'].includes(drop.itemId)) {
          targets.push({ kind: 'drop', x: drop.mesh.position.x, z: drop.mesh.position.z, drop });
        }
      }
    }
    return targets;
  }

  _handlePirateSteal(pirate, target, storage, farm, world, alertsOut) {
    if (!this.activeFaction || this.stolenTotal >= this.activeFaction.maxLootSteal) {
      return 0;
    }
    let itemId = null;
    let qty = 0;

    if (target.kind === 'storage' && storage) {
      for (const id of ['gold', 'crop', 'wood', 'stone']) {
        const taken = storage.takeDirect(id, 2);
        if (taken > 0) {
          itemId = id;
          qty = taken;
          break;
        }
      }
    } else if (target.kind === 'crop' && target.plot && target.plot.stage === 3) {
      // Safely steal ripe crop without breaking soil plot
      target.plot.stage = 1;
      target.plot.growth = 0;
      target.plot.meshDirty = true;
      farm?._refreshPlotVisual?.(target.plot);
      itemId = 'crop';
      qty = 1;
    } else if (target.kind === 'drop' && target.drop && !target.drop.collected && world) {
      itemId = target.drop.itemId;
      qty = target.drop.count;
      target.drop.collected = true;
      world.scene.remove(target.drop.mesh);
    }

    if (qty > 0 && itemId) {
      pirate.carriedLoot[itemId] = (pirate.carriedLoot[itemId] || 0) + qty;
      pirate.carriedTotal += qty;
      this.stolenTotal += qty;
      this.stolenByType[itemId] = (this.stolenByType[itemId] || 0) + qty;
      alertsOut.push(`⚠️ ${this.activeFaction.name} stole ${qty}x ${itemId}! Stop them before they escape!`);
      return qty;
    }
    return 0;
  }

  _rollRewards() {
    const rw = this.activeFaction?.rewards || {};
    const out = { coins: 0, items: {}, blueprint: rw.blueprint || null };
    if (Array.isArray(rw.coins)) out.coins = randInt(rw.coins[0], rw.coins[1]);
    for (const key of ['wood', 'stone', 'gold', 'crop']) {
      if (Array.isArray(rw[key])) {
        out.items[key] = randInt(rw[key][0], rw[key][1]);
      }
    }
    for (const fixedKey of ['ammo556', 'ammo9', 'medkit']) {
      if (rw[fixedKey] > 0) out.items[fixedKey] = rw[fixedKey];
    }
    return out;
  }

  _spawnRewardChestVisual(x, y, z) {
    const chestMesh = this.assets?.clone('treasureChest');
    if (chestMesh) {
      chestMesh.position.set(x, y, z);
      chestMesh.rotation.y = Math.random() * Math.PI * 2;
      this.scene.add(chestMesh);
      this.rewardChests.push({ mesh: chestMesh, ttl: 14 });
    }
  }

  update(dt, elapsed, {
    playerPos,
    world = null,
    storage = null,
    farm = null,
    devMetrics = {},
    attackRangeOverride = 0,
    cameraPos = null,
    reducedMotion = false,
  }) {
    const result = {
      banners: [],
      playerDamage: 0,
      fenceHit: false,
      fenceDestroyed: false,
      cannonExplosion: false,
      rewards: null,
      stateChanged: false,
    };

    // Decay transient celebration reward chests cleanly
    for (let i = this.rewardChests.length - 1; i >= 0; i -= 1) {
      const ch = this.rewardChests[i];
      ch.ttl -= dt;
      if (ch.ttl <= 0) {
        this.scene.remove(ch.mesh);
        this.rewardChests.splice(i, 1);
      }
    }

    // Update airborne ship cannonballs regardless of raid exit transition
    for (let i = this.cannonballs.length - 1; i >= 0; i -= 1) {
      const cb = this.cannonballs[i];
      cb.life -= dt;
      cb.vel.y -= cb.grav * dt;
      cb.pos.addScaledVector(cb.vel, dt);

      if (!this.cannonMeshes[i]) {
        const m = new THREE.Mesh(this.cannonBallGeo, this.cannonBallMat);
        this.scene.add(m);
        this.cannonMeshes[i] = m;
      }
      this.cannonMeshes[i].position.copy(cb.pos);

      const floorY = world?.getFloorY ? world.getFloorY(cb.pos.x, cb.pos.z) : 0;
      if (cb.pos.y <= Math.max(GAME_SETTINGS.world.oceanLevel, floorY) || cb.life <= 0) {
        result.cannonExplosion = true;
        if (playerPos) {
          const dist = Math.hypot(playerPos.x - cb.pos.x, playerPos.z - cb.pos.z);
          if (dist <= cb.radius) {
            const factor = Math.max(0.35, 1 - dist / cb.radius);
            result.playerDamage += Math.round(cb.damage * factor);
          }
        }
        const hitFence = world?.findNearestFence?.({ x: cb.pos.x, z: cb.pos.z }, cb.radius);
        if (hitFence) {
          const fRes = world.damageFence(hitFence.id, 30);
          if (fRes?.damaged) result.fenceHit = true;
          if (fRes?.destroyed) result.fenceDestroyed = true;
        }
        this.scene.remove(this.cannonMeshes[i]);
        this.cannonMeshes.splice(i, 1);
        this.cannonballs.splice(i, 1);
      }
    }

    // 1. Idle / Cooldown progression
    if (this.state === 'Idle' || this.state === 'Cooldown') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        const started = this.triggerRaid({ devMetrics, world });
        if (started?.banner) result.banners.push(started.banner);
        result.stateChanged = true;
      }
      return result;
    }

    this.raidElapsed += dt;
    this.phaseTimer = Math.max(0, this.phaseTimer - dt);

    if (this.ship) {
      this.ship.update(dt, elapsed, this.state, playerPos, this.cannonballs);
    }

    // 2. Detection -> Warning -> Approaching -> Landing -> Invasion transitions
    if (this.state === 'Detection' && this.phaseTimer <= 0) {
      this.state = 'Warning';
      this.phaseTimer = PIRATE_RAID_CONFIG.warningSeconds;
      result.stateChanged = true;
      result.banners.push(
        `☠️ PIRATE RAID WARNING! ${this.activeFaction.name} (${this.activeFaction.difficulty}) approaching in ${PIRATE_RAID_CONFIG.warningSeconds}s!`
      );
    } else if (this.state === 'Warning' && this.phaseTimer <= 0) {
      this.state = 'Approaching';
      result.stateChanged = true;
      result.banners.push(`⛵ ${this.activeFaction.name} ships closing on the shoreline!`);
    } else if (this.state === 'Approaching' && this.ship?.anchored) {
      this.state = 'Landing';
      this.ship.deployLandingBoat();
      result.stateChanged = true;
    } else if (this.state === 'Landing' && this.ship?.landingBoatArrived) {
      this._spawnLandingCrew(world);
      this.state = 'Invasion';
      this.phaseTimer = this.activeFaction.raidDuration || 110;
      result.stateChanged = true;
      result.banners.push(`🏴‍☠️ Pirates Attack! Defend your island!`);
    }

    // 3. Active raid crew AI updates (Invasion / Looting / Combat / Escape)
    const activeStates = new Set(['Invasion', 'Looting', 'Combat', 'Escape']);
    if (activeStates.has(this.state)) {
      const lootTargets = this._buildLootTargets(storage, farm, world);
      const boatPos = this.ship?.getLandingPoint() || new THREE.Vector3(32, 0, 0);

      let hasLooterActive = false;
      let hasCombatActive = false;

      for (let i = this.pirates.length - 1; i >= 0; i -= 1) {
        const p = this.pirates[i];
        const wasDead = p.dead;
        const pRes = p.update(dt, {
          raidPhase: this.state,
          playerPos: playerPos || new THREE.Vector3(0, 0, 0),
          obstacles: world?.obstacles || [],
          peers: this.pirates,
          boatPos,
          getFloorY: world ? (x, z) => world.getFloorY(x, z) : null,
          lootTargets,
          onStealLoot: (pirate, target) =>
            this._handlePirateSteal(pirate, target, storage, farm, world, result.banners),
          attackRangeOverride,
          cameraPos,
          reducedMotion,
        });

        if (pRes.playerDamage > 0) {
          result.playerDamage += pRes.playerDamage;
        }
        if (p.fenceAttackEvent && world) {
          const fRes = world.damageFence(p.fenceAttackEvent.fenceId, p.fenceAttackEvent.damage);
          if (fRes?.damaged) result.fenceHit = true;
          if (fRes?.destroyed) result.fenceDestroyed = true;
        }
        if (p.aiState === 'Looting') hasLooterActive = true;
        if (p.aiState === 'Combat') hasCombatActive = true;

        if (!wasDead && p.dead) {
          this.pirateKills += 1;
          // Drop any carried stolen loot back onto the island!
          if (world && p.carriedTotal > 0) {
            for (const [itemId, qty] of Object.entries(p.carriedLoot)) {
              if (qty > 0) world.spawnDrop(itemId, qty, p.mesh.position.x, p.mesh.position.z);
            }
          } else if (world && Math.random() < 0.55) {
            world.spawnDrop(Math.random() < 0.5 ? 'wood' : 'stone', 2, p.mesh.position.x, p.mesh.position.z);
          }
        }

        if (p.boarded || p.readyToRemove) {
          this.scene.remove(p.mesh);
          this.pirates.splice(i, 1);
        }
      }

      const aliveCount = this.pirates.filter((p) => !p.dead).length;
      if (this.state !== 'Escape') {
        if (aliveCount === 0) {
          // Raid Defeated! Award Victory Loot
          this.state = 'Defeat';
          this.raidsCleared += 1;
          result.rewards = this._rollRewards();
          if (this.ship?.shorePos && world) {
            const sy = world.getFloorY(this.ship.shorePos.x * 0.9, this.ship.shorePos.z * 0.9);
            this._spawnRewardChestVisual(this.ship.shorePos.x * 0.9, sy, this.ship.shorePos.z * 0.9);
          }
          result.stateChanged = true;
          result.banners.push(
            `🏆 ${this.activeFaction.name} Defeated! +🪙 ${result.rewards.coins} & Supply Chest recovered!`
          );
          this.phaseTimer = 4.0;
        } else if (this.phaseTimer <= 0 || this.stolenTotal >= this.activeFaction.maxLootSteal) {
          this.state = 'Escape';
          this.phaseTimer = 25;
          result.stateChanged = true;
          result.banners.push(`💨 Surviving pirates are retreating to their boats!`);
        } else if (hasCombatActive) {
          this.state = 'Combat';
        } else if (hasLooterActive) {
          this.state = 'Looting';
        } else {
          this.state = 'Invasion';
        }
      } else if (this.phaseTimer <= 0 || this.pirates.length === 0 || this.ship?.escaped) {
        this._clearEntities();
        this.state = 'Cooldown';
        this.cooldownTotal = randInt(PIRATE_RAID_CONFIG.cooldownMinSeconds, PIRATE_RAID_CONFIG.cooldownMaxSeconds);
        this.phaseTimer = this.cooldownTotal;
        result.stateChanged = true;
        result.banners.push(`⚓ Pirate Fleet retreated to the deep sea.`);
      }
    } else if (this.state === 'Defeat' && this.phaseTimer <= 0) {
      this._clearEntities();
      this.state = 'Cooldown';
      this.cooldownTotal = randInt(PIRATE_RAID_CONFIG.cooldownMinSeconds, PIRATE_RAID_CONFIG.cooldownMaxSeconds);
      this.phaseTimer = this.cooldownTotal;
      result.stateChanged = true;
    }

    return result;
  }

  getHitMeshes() {
    const meshes = [];
    for (const p of this.pirates) {
      if (!p.dead) meshes.push(...p.hitMeshes);
    }
    return meshes;
  }

  findNearestPirate(pos, maxDist = 2.6) {
    let best = null;
    let bestDSq = maxDist * maxDist;
    for (const p of this.pirates) {
      if (p.dead) continue;
      const dx = p.mesh.position.x - pos.x;
      const dz = p.mesh.position.z - pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDSq) {
        bestDSq = dSq;
        best = p;
      }
    }
    return best;
  }

  damagePiratesInRadius(centerPos, radius = 3.5, maxDamage = 120) {
    let hits = 0;
    let kills = 0;
    for (const p of this.pirates) {
      if (p.dead) continue;
      const dx = p.mesh.position.x - centerPos.x;
      const dz = p.mesh.position.z - centerPos.z;
      const d = Math.hypot(dx, dz);
      if (d <= radius) {
        const dmg = Math.round(maxDamage * Math.max(0.35, 1 - d / radius));
        const res = p.takeDamage(dmg, false, new THREE.Vector3(dx, 0, dz));
        if (res.damage > 0) hits += 1;
        if (res.killed) kills += 1;
      }
    }
    return { hits, kills };
  }

  getRadarMarkers() {
    const markers = [];
    if (this.ship && this.state !== 'Idle' && this.state !== 'Cooldown') {
      markers.push({
        kind: 'ship',
        x: this.ship.mesh.position.x,
        z: this.ship.mesh.position.z,
        color: this.activeFaction?.flagCss || '#dc2626',
      });
    }
    for (const p of this.pirates) {
      if (!p.dead) {
        markers.push({
          kind: p.role === 'captain' ? 'captain' : 'pirate',
          x: p.mesh.position.x,
          z: p.mesh.position.z,
          color: p.role === 'captain' ? '#facc15' : '#ef4444',
        });
      }
    }
    return markers;
  }

  getStatus() {
    const alive = this.pirates.filter((p) => !p.dead).length;
    return {
      state: this.state,
      phaseTimer: Math.max(0, Math.ceil(this.phaseTimer)),
      faction: this.activeFaction,
      alivePirates: alive,
      totalPirates: this.pirates.length,
      raidsCleared: this.raidsCleared,
      pirateKills: this.pirateKills,
      stolenTotal: this.stolenTotal,
    };
  }

  reset() {
    this._clearEntities();
    for (const ch of this.rewardChests) {
      this.scene.remove(ch.mesh);
    }
    this.rewardChests = [];
    this.state = 'Idle';
    this.phaseTimer = PIRATE_RAID_CONFIG.initialDelaySeconds;
    this.activeFaction = null;
    this.stolenTotal = 0;
    this.stolenByType = {};
  }
}
