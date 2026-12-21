import * as THREE from 'three';
import { defaultConfigManager } from '../../core/ConfigManager.js';
import { PirateShip } from '../../entities/PirateShip.js';
import {
  computeIslandDevelopmentScore,
  PIRATE_RAID_CONFIG,
  selectFactionForProgression,
} from './PirateConfig.js';
import {
  createCannonballPool,
  damagePiratesInRadius,
  findNearestPirate,
  updateCannonballs,
} from './PirateCombat.js';
import { buildLootTargets, handlePirateSteal, rollRewards } from './PirateLoot.js';
import { pickApproachAngle, spawnLandingCrew } from './PirateSpawner.js';

const ACTIVE_RAID_STATES = new Set(['Invasion', 'Looting', 'Combat', 'Escape']);

function randInt(min, max) {
  return min + Math.floor(Math.random() * (max - min + 1));
}

/**
 * Orchestrates the complete 11-state Pirate Raid & Island Defence lifecycle:
 * Idle -> Detection -> Warning -> Approaching -> Landing -> Invasion ->
 * Looting -> Combat -> Escape -> Defeat -> Cooldown.
 */
export class PirateManager {
  constructor(scene, assets = null, options = {}) {
    this.scene = scene;
    this.assets = assets;
    this.configManager = options.configManager || defaultConfigManager;
    this.performance = options.performanceManager || null;

    this.state = 'Idle';
    this.phaseTimer = PIRATE_RAID_CONFIG.initialDelaySeconds;
    this.cooldownTotal = PIRATE_RAID_CONFIG.initialDelaySeconds;
    this.raidElapsed = 0;

    this.raidsCleared = 0;
    this.pirateKills = 0;
    this._nextNetIdRef = { value: 1 };
    this.difficultySpec = options.difficulty || {
      enemyHealthMult: 1.0,
      enemyDamageMult: 1.0,
      enemySpeedMult: 1.0,
    };

    this.activeFaction = null;
    this.ship = null;
    this.pirates = [];
    this.cannonballs = [];
    this.cannonMeshes = [];
    this.rewardChests = [];
    this.stolenTotal = 0;
    this.stolenByType = {};
    this.lastAlertMsg = '';

    this._defaultBoatPos = new THREE.Vector3(32, 0, 0);
    this._defaultPlayerPos = new THREE.Vector3(0, 0, 0);
    this._knockVec = new THREE.Vector3();
    this._nearbyObs = [];

    this.cannonBallGeo = new THREE.SphereGeometry(0.28, 10, 8);
    this.cannonBallMat = new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.4,
      metalness: 0.75,
    });
    this.cannonballPool = createCannonballPool(this.scene, this.cannonBallGeo, this.cannonBallMat);
  }

  get nextNetId() {
    return this._nextNetIdRef.value;
  }

  set nextNetId(v) {
    this._nextNetIdRef.value = Number(v) || 1;
  }

  _pickApproachAngle(world) {
    return pickApproachAngle(world);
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
    const { finalAngle, coastR } = pickApproachAngle(world);
    const oceanLevel = Number(this.configManager.get('world', 'oceanLevel', -0.26));

    const shorePos = new THREE.Vector3(
      Math.cos(finalAngle) * (coastR + 1.8),
      oceanLevel,
      Math.sin(finalAngle) * (coastR + 1.8)
    );
    const anchorPos = new THREE.Vector3(
      Math.cos(finalAngle) * (coastR + (faction.dockOffset || 6.0)),
      oceanLevel,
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
      this.scene?.remove?.(p.mesh);
      p.dispose?.();
    }
    this.pirates = [];
    for (let i = 0; i < this.cannonMeshes.length; i += 1) {
      this.cannonballPool.release(this.cannonMeshes[i]);
    }
    this.cannonMeshes = [];
    this.cannonballs = [];
  }

  setDifficulty(spec) {
    this.difficultySpec = spec || {
      enemyHealthMult: 1.0,
      enemyDamageMult: 1.0,
      enemySpeedMult: 1.0,
    };
  }

  _spawnLandingCrew(world) {
    spawnLandingCrew({
      scene: this.scene,
      assets: this.assets,
      ship: this.ship,
      faction: this.activeFaction,
      world,
      piratesOut: this.pirates,
      nextNetIdRef: this._nextNetIdRef,
      difficulty: this.difficultySpec,
    });
  }

  _buildLootTargets(storage, farm, world) {
    return buildLootTargets(storage, farm, world);
  }

  _handlePirateSteal(pirate, target, storage, farm, world, alertsOut) {
    const res = handlePirateSteal({
      pirate,
      target,
      storage,
      farm,
      world,
      faction: this.activeFaction,
      stolenTotal: this.stolenTotal,
      stolenByType: this.stolenByType,
    });
    if (res.qty > 0) {
      this.stolenTotal += res.qty;
      if (res.alert && Array.isArray(alertsOut)) {
        alertsOut.push(res.alert);
      }
    }
    return res.qty;
  }

  _rollRewards() {
    return rollRewards(this.activeFaction);
  }

  _spawnRewardChestVisual(x, y, z) {
    const chestMesh = this.assets?.clone('treasureChest');
    if (chestMesh) {
      chestMesh.position.set(x, y, z);
      chestMesh.rotation.y = Math.random() * Math.PI * 2;
      this.scene?.add?.(chestMesh);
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
    zombies = [],
  }) {
    const result = {
      banners: [],
      playerDamage: 0,
      fenceHit: false,
      fenceDestroyed: false,
      cannonExplosion: false,
      raidWarning: false,
      pirateLanding: false,
      pirateAttack: false,
      rewards: null,
      killedZombies: [],
      stateChanged: false,
    };

    for (let i = this.rewardChests.length - 1; i >= 0; i -= 1) {
      const ch = this.rewardChests[i];
      ch.ttl -= dt;
      if (ch.ttl <= 0) {
        this.scene?.remove?.(ch.mesh);
        this.rewardChests.splice(i, 1);
      }
    }

    const oceanLevel = Number(this.configManager.get('world', 'oceanLevel', -0.26));
    updateCannonballs(dt, {
      scene: this.scene,
      cannonballs: this.cannonballs,
      cannonMeshes: this.cannonMeshes,
      cannonballPool: this.cannonballPool,
      world,
      playerPos,
      oceanLevel,
      resultOut: result,
    });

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

    if (this.state === 'Detection' && this.phaseTimer <= 0) {
      this.state = 'Warning';
      this.phaseTimer = PIRATE_RAID_CONFIG.warningSeconds;
      result.stateChanged = true;
      result.raidWarning = true;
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
      result.pirateLanding = true;
      result.banners.push(`🏴‍☠️ Pirates Attack! Defend your island!`);
    }

    if (ACTIVE_RAID_STATES.has(this.state)) {
      const lootTargets = this._buildLootTargets(storage, farm, world);
      const boatPos = this.ship?.getLandingPoint() || this._defaultBoatPos;

      let hasLooterActive = false;
      let hasCombatActive = false;

      for (let i = this.pirates.length - 1; i >= 0; i -= 1) {
        const p = this.pirates[i];
        const wasDead = p.dead;
        const dxP = playerPos ? playerPos.x - p.mesh.position.x : 0;
        const dzP = playerPos ? playerPos.z - p.mesh.position.z : 0;
        const distSqP = dxP * dxP + dzP * dzP;

        if (this.performance && !this.performance.shouldShowHpBar(distSqP) && p.hpWidget) {
          p.hpWidget.setVisible(false);
        }

        if (!p.dead && this.performance && !this.performance.shouldUpdateAi(distSqP, i)) {
          p._lodAccumDt = (p._lodAccumDt || 0) + dt;
          if (p.mixer && !reducedMotion) p.mixer.update(dt);
          if (p.aiState === 'Looting') hasLooterActive = true;
          if (p.aiState === 'Combat') hasCombatActive = true;
          continue;
        }
        const stepDt = Math.min(0.16, dt + (p._lodAccumDt || 0));
        p._lodAccumDt = 0;

        const pObs = world?.queryNearbyObstacles
          ? world.queryNearbyObstacles(p.mesh.position.x, p.mesh.position.z, 3.6, this._nearbyObs)
          : (world?.obstacles || []);
        const pRes = p.update(stepDt, {
          raidPhase: this.state,
          playerPos: playerPos || this._defaultPlayerPos,
          obstacles: pObs,
          peers: this.pirates,
          boatPos,
          getFloorY: world ? (x, z, refY = null) => world.getFloorY(x, z, refY) : null,
          lootTargets,
          onStealLoot: (pirate, target) =>
            this._handlePirateSteal(pirate, target, storage, farm, world, result.banners),
          attackRangeOverride,
          cameraPos,
          reducedMotion,
          zombies,
        });

        if (pRes.playerDamage > 0) {
          result.playerDamage += pRes.playerDamage;
          result.pirateAttack = true;
        }
        if (pRes.killedZombie) {
          result.killedZombies.push(pRes.killedZombie);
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
          if (world && p.carriedTotal > 0) {
            for (const [itemId, qty] of Object.entries(p.carriedLoot)) {
              if (qty > 0) world.spawnDrop(itemId, qty, p.mesh.position.x, p.mesh.position.z);
            }
          } else if (world && Math.random() < 0.55) {
            world.spawnDrop(Math.random() < 0.5 ? 'wood' : 'stone', 2, p.mesh.position.x, p.mesh.position.z);
          }
        }

        if (p.boarded || p.readyToRemove) {
          this.scene?.remove?.(p.mesh);
          p.dispose?.();
          this.pirates.splice(i, 1);
        }
      }

      const aliveCount = this.pirates.filter((p) => !p.dead).length;
      if (this.state !== 'Escape') {
        if (aliveCount === 0) {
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
    return findNearestPirate(this.pirates, pos, maxDist);
  }

  damagePiratesInRadius(centerPos, radius = 3.5, maxDamage = 120) {
    return damagePiratesInRadius(this.pirates, centerPos, radius, maxDamage, this._knockVec);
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

  exportState() {
    return {
      raidsCleared: this.raidsCleared,
      pirateKills: this.pirateKills,
      cooldownRemaining:
        this.state === 'Idle' || this.state === 'Cooldown'
          ? Math.max(15, Number(this.phaseTimer) || PIRATE_RAID_CONFIG.initialDelaySeconds)
          : PIRATE_RAID_CONFIG.cooldownMinSeconds,
    };
  }

  importState(state = {}) {
    this.reset();
    this.raidsCleared = Math.max(0, Number(state.raidsCleared) || 0);
    this.pirateKills = Math.max(0, Number(state.pirateKills) || 0);
    if (Number.isFinite(state.cooldownRemaining)) {
      this.state = 'Cooldown';
      this.phaseTimer = Math.max(15, Number(state.cooldownRemaining));
    }
  }

  reset() {
    this._clearEntities();
    for (const ch of this.rewardChests) {
      this.scene?.remove?.(ch.mesh);
    }
    this.rewardChests = [];
    this.state = 'Idle';
    this.phaseTimer = PIRATE_RAID_CONFIG.initialDelaySeconds;
    this.activeFaction = null;
    this.raidsCleared = 0;
    this.pirateKills = 0;
    this.stolenTotal = 0;
    this.stolenByType = {};
  }

  dispose() {
    this.reset();
    this.cannonballPool.disposeAll();
    this.cannonBallGeo?.dispose?.();
    this.cannonBallMat?.dispose?.();
  }
}
