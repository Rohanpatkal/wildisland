import * as THREE from 'three';
import { defaultConfigManager } from '../../core/ConfigManager.js';
import { shortestAngleDiff } from '../../lib/MathUtils.js';
import { ObjectPool } from '../../lib/ObjectPool.js';
import { Zombie } from '../../entities/Zombie.js';

/**
 * Spawns and manages timed Zombie Horde Waves across Normal, Blast, and Arrow variants,
 * using ObjectPool for blast rings and arrow projectiles.
 */
export class ZombieWaveManager {
  constructor(scene, assets, options = {}) {
    this.scene = scene;
    this.assets = assets;
    this.configManager = options.configManager || defaultConfigManager;
    this.performance = options.performanceManager || null;

    this.zombies = [];
    this.arrows = [];
    this.blasts = [];
    this.kills = 0;
    this.nextNetId = 1;
    this.difficultySpec = options.difficulty || {
      enemyHealthMult: 1.0,
      enemyDamageMult: 1.0,
      enemySpeedMult: 1.0,
      waveCountMult: 1.0,
    };

    const gameCfg = this.configManager.getDomain('game');
    this.minDelayMinutes = Number(gameCfg.zombieMinDelayMin ?? 5);
    this.maxDelayMinutes = Number(gameCfg.zombieMaxDelayMin ?? 15);
    this.waveDurationSeconds = Number(gameCfg.zombieWaveSeconds ?? 120);
    this.wavePhase = 'waiting'; // 'waiting' | 'active'
    this.waveNumber = 0;
    this.phaseTimer = this._pickNextDelaySeconds();
    this.spawnTimer = 1.5;
    this.spawnIndex = 0;

    this.arrowGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.72, 5);
    this.arrowGeo.rotateX(Math.PI * 0.5);
    this.arrowTipGeo = new THREE.ConeGeometry(0.055, 0.16, 5);
    this.arrowTipGeo.rotateX(Math.PI * 0.5);
    this.arrowMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
    this.arrowTipMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.3 });
    this.blastGeo = new THREE.SphereGeometry(1, 14, 10);

    this._arrowStep = new THREE.Vector3();
    this._arrowLookTarget = new THREE.Vector3();
    this._nearbyObs = [];

    this.blastPool = new ObjectPool({
      create: () => {
        const mat = new THREE.MeshBasicMaterial({
          color: 0xf97316,
          transparent: true,
          opacity: 0.85,
        });
        const mesh = new THREE.Mesh(this.blastGeo, mat);
        mesh.visible = false;
        return {
          mesh,
          maxRadius: 5.2,
          life: 0,
          maxLife: 0.55,
        };
      },
      reset: (blast) => {
        blast.mesh.visible = false;
        blast.mesh.scale.setScalar(0.35);
        blast.mesh.position.set(0, 0, 0);
        blast.mesh.material.color.setHex(0xf97316);
        blast.mesh.material.opacity = 0.85;
        blast.life = 0;
        blast.maxLife = 0.55;
        this.scene?.remove?.(blast.mesh);
      },
      dispose: (blast) => {
        this.scene?.remove?.(blast.mesh);
        blast.mesh.material?.dispose?.();
      },
      initialSize: 4,
      maxSize: 24,
    });

    this.arrowPool = new ObjectPool({
      create: () => {
        const group = new THREE.Group();
        const shaft = new THREE.Mesh(this.arrowGeo, this.arrowMat);
        const tip = new THREE.Mesh(this.arrowTipGeo, this.arrowTipMat);
        tip.position.z = 0.4;
        group.add(shaft, tip);
        group.visible = false;
        return {
          mesh: group,
          pos: new THREE.Vector3(),
          vel: new THREE.Vector3(),
          traveled: 0,
          maxRange: 18.5,
          damage: 10,
          life: 0,
        };
      },
      reset: (arrow) => {
        arrow.mesh.visible = false;
        arrow.mesh.position.set(0, 0, 0);
        arrow.pos.set(0, 0, 0);
        arrow.vel.set(0, 0, 0);
        arrow.traveled = 0;
        arrow.life = 0;
        this.scene?.remove?.(arrow.mesh);
      },
      initialSize: 10,
      maxSize: 64,
    });
  }

  _pickNextDelaySeconds() {
    const minSec = Math.max(10, this.minDelayMinutes * 60);
    const maxSec = Math.max(minSec, this.maxDelayMinutes * 60);
    return minSec + Math.random() * (maxSec - minSec);
  }

  setWaveSettings({ minDelayMin, maxDelayMin, waveSeconds }) {
    if (minDelayMin !== undefined) this.minDelayMinutes = Math.max(0.25, Number(minDelayMin));
    if (maxDelayMin !== undefined) this.maxDelayMinutes = Math.max(this.minDelayMinutes, Number(maxDelayMin));
    if (waveSeconds !== undefined) this.waveDurationSeconds = Math.max(15, Number(waveSeconds));

    if (this.wavePhase === 'waiting') {
      const maxSec = this.maxDelayMinutes * 60;
      if (this.phaseTimer > maxSec) {
        this.phaseTimer = this._pickNextDelaySeconds();
      }
    }
  }

  triggerWaveNow() {
    this.wavePhase = 'active';
    this.waveNumber += 1;
    this.phaseTimer = this.waveDurationSeconds;
    this.spawnTimer = 0.5;
    this._bossSpawnedThisWave = false;
  }

  endWaveNow() {
    this.wavePhase = 'waiting';
    this.phaseTimer = this._pickNextDelaySeconds();
  }

  getSessionStatus() {
    return {
      phase: this.wavePhase,
      remainingSeconds: Math.max(0, this.phaseTimer),
      waveNumber: this.waveNumber,
      aliveCount: this.zombies.filter((z) => !z.dead).length,
    };
  }

  getHitMeshes() {
    const meshes = [];
    for (const z of this.zombies) {
      meshes.push(...z.getHitMeshes());
    }
    return meshes;
  }

  reset() {
    for (const z of this.zombies) {
      this.scene?.remove?.(z.mesh);
      z.dispose?.();
    }
    for (let i = 0; i < this.arrows.length; i += 1) {
      this.arrowPool.release(this.arrows[i]);
    }
    for (let i = 0; i < this.blasts.length; i += 1) {
      this.blastPool.release(this.blasts[i]);
    }
    this.zombies = [];
    this.arrows = [];
    this.blasts = [];
    this.kills = 0;
    this.nextNetId = 1;
    this.wavePhase = 'waiting';
    this.waveNumber = 0;
    this.spawnIndex = 0;
    this._bossSpawnedThisWave = false;
    this._pendingBossSpawn = false;
    this.phaseTimer = this._pickNextDelaySeconds();
    this.spawnTimer = 1.5;
  }

  exportState() {
    return {
      kills: this.kills,
      waveNumber: this.waveNumber,
      wavePhase: this.wavePhase,
      phaseTimer: this.phaseTimer,
    };
  }

  importState(state = {}) {
    this.reset();
    this.kills = Math.max(0, Number(state.kills) || 0);
    this.waveNumber = Math.max(0, Number(state.waveNumber) || 0);
    this.wavePhase = state.wavePhase === 'active' ? 'active' : 'waiting';
    if (this.wavePhase === 'active') {
      this.phaseTimer = Math.max(15, Number(state.phaseTimer) || this.waveDurationSeconds);
      this.spawnTimer = 5.0;
    } else {
      this.phaseTimer = Math.max(5, Number(state.phaseTimer) || this._pickNextDelaySeconds());
    }
  }

  _spawnBlastEffect(ev) {
    const blast = this.blastPool.acquire();
    blast.maxRadius = ev.radius;
    blast.life = 0.55;
    blast.maxLife = 0.55;
    blast.mesh.position.set(ev.x, ev.y, ev.z);
    blast.mesh.scale.setScalar(0.35);
    blast.mesh.material.opacity = 0.85;
    blast.mesh.material.color.setHex(ev.color || 0xf97316);
    blast.mesh.visible = true;
    this.scene?.add?.(blast.mesh);
    this.blasts.push(blast);
  }

  _spawnArrow(ev) {
    const arrow = this.arrowPool.acquire();
    arrow.pos.set(ev.x, ev.y, ev.z);
    arrow.vel.set(ev.vx, ev.vy, ev.vz);
    arrow.traveled = 0;
    arrow.maxRange = ev.maxRange;
    arrow.damage = ev.damage;
    arrow.life = 3.0;
    arrow.mesh.position.copy(arrow.pos);
    arrow.mesh.visible = true;
    this.scene?.add?.(arrow.mesh);
    this.arrows.push(arrow);
  }

  findByNetId(netId) {
    return this.zombies.find((z) => z.netId === netId) || null;
  }

  damageZombieById(netId, rawDamage, isHead, fromPos) {
    const z = this.findByNetId(netId);
    if (!z || z.dead) return null;
    const baseDmg = isHead ? Math.round(rawDamage / 2) : rawDamage;
    return z.takeDamage(baseDmg, isHead, fromPos);
  }

  exportLiveState() {
    return {
      kills: this.kills,
      wavePhase: this.wavePhase,
      waveNumber: this.waveNumber,
      phaseTimer: Math.max(0, Number(this.phaseTimer) || 0),
      zombies: this.zombies.map((z) => ({
        id: z.netId,
        t: z.type,
        x: Number(z.mesh.position.x.toFixed(2)),
        y: Number(z.mesh.position.y.toFixed(2)),
        z: Number(z.mesh.position.z.toFixed(2)),
        yaw: Number(z.yaw.toFixed(3)),
        st: z.currentState || 'Idle',
        hp: z.health,
        mhp: z.maxHealth,
        dead: z.dead,
        fusing: z.fusing,
      })),
    };
  }

  syncFromNetwork(state, cameraPos, reducedMotion = false, dt = 0.016) {
    if (!state) return;
    if (state.kills !== undefined) this.kills = Number(state.kills) || 0;
    if (state.wavePhase) this.wavePhase = state.wavePhase;
    if (state.waveNumber !== undefined) this.waveNumber = Number(state.waveNumber) || 0;
    if (state.phaseTimer !== undefined) this.phaseTimer = Math.max(0, Number(state.phaseTimer) || 0);

    const list = Array.isArray(state.zombies) ? state.zombies : [];
    const seen = new Set();

    for (const s of list) {
      seen.add(s.id);
      let z = this.findByNetId(s.id);
      if (!z) {
        const { model, animations } = this.assets.createInstance('zombie');
        z = new Zombie(s.x, s.z, model, animations, s.y, s.t, s.id);
        z.yaw = s.yaw;
        z.mesh.rotation.y = s.yaw;
        this.scene?.add?.(z.mesh);
        this.zombies.push(z);
      }
      z._netTargetX = s.x;
      z._netTargetY = s.y;
      z._netTargetZ = s.z;
      z._netTargetYaw = s.yaw;
      z._netState = s.st || 'Idle';
      z.health = s.hp;
      z.maxHealth = s.mhp || z.maxHealth;
      z.dead = Boolean(s.dead);
      z.fusing = Boolean(s.fusing);
      if (z.hpWidget) {
        const show = !z.dead && z.health < z.maxHealth && z.health > 0;
        z.hpWidget.setVisible(show);
        z.hpWidget.setProgress(Math.max(0.01, z.health / Math.max(1, z.maxHealth)));
        if (show && cameraPos) z.hpGroup.lookAt(cameraPos);
      }
      if (z.actions[z._netState] && z.currentState !== z._netState) {
        z._playState(z._netState, 0.14, z._netState === 'Death' || z._netState === 'Attack');
      }
    }

    for (let i = this.zombies.length - 1; i >= 0; i -= 1) {
      const z = this.zombies[i];
      if (!seen.has(z.netId)) {
        this.scene?.remove?.(z.mesh);
        z.dispose?.();
        this.zombies.splice(i, 1);
      } else if (dt > 0) {
        this._stepPuppetZombie(z, dt, cameraPos, reducedMotion);
      }
    }
  }

  stepPuppets(dt, cameraPos, reducedMotion = false) {
    for (const z of this.zombies) {
      this._stepPuppetZombie(z, dt, cameraPos, reducedMotion);
    }
    this._updateVfxOnly(dt);
  }

  _stepPuppetZombie(z, dt, cameraPos, reducedMotion) {
    const a = reducedMotion ? 1 : Math.min(1, dt * 12);
    if (z._netTargetX !== undefined) {
      z.mesh.position.x += (z._netTargetX - z.mesh.position.x) * a;
      z.mesh.position.y += (z._netTargetY - z.mesh.position.y) * a;
      z.mesh.position.z += (z._netTargetZ - z.mesh.position.z) * a;
      z.yaw += shortestAngleDiff(z.yaw, z._netTargetYaw) * a;
      z.mesh.rotation.y = z.yaw;
    }
    if (z.hpGroup?.visible && cameraPos) z.hpGroup.lookAt(cameraPos);
    if (z.mixer && !reducedMotion) z.mixer.update(dt);
  }

  _updateVfxOnly(dt) {
    for (let i = this.blasts.length - 1; i >= 0; i -= 1) {
      const b = this.blasts[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.blastPool.release(b);
        this.blasts.splice(i, 1);
      } else {
        const p = 1 - b.life / b.maxLife;
        b.mesh.scale.setScalar(0.35 + Math.sin(p * Math.PI * 0.5) * b.maxRadius);
        b.mesh.material.opacity = Math.max(0, 0.85 * (1 - p));
        b.mesh.material.color.setHex(p < 0.35 ? 0xfacc15 : 0xea580c);
      }
    }
  }

  update(dt, playerPos, cameraPos, world, reducedMotion = false, attackRangeOverride = null, remoteTargets = [], pirateTargets = []) {
    let waveStarted = false;
    let waveEnded = false;
    let fuseStarted = false;
    let blastTriggered = false;
    let arrowFired = false;
    let arrowHit = false;
    let fenceHit = false;
    let fenceDestroyed = false;
    let bossSpawned = false;
    let bossSlam = false;

    const targets = [];
    if (playerPos) {
      targets.push({
        peerId: null,
        pos: playerPos,
        reach: attackRangeOverride,
      });
    }
    if (Array.isArray(remoteTargets)) {
      for (const rt of remoteTargets) {
        if (rt && !rt.dead && rt.pos) {
          targets.push(rt);
        }
      }
    }

    this.phaseTimer -= dt;
    if (this.wavePhase === 'waiting') {
      if (this.phaseTimer <= 0) {
        this.triggerWaveNow();
        waveStarted = true;
      }
    } else {
      const countMult = Math.max(0.5, Number(this.difficultySpec?.waveCountMult ?? 1.0));
      const maxAlive = Math.min(18, Math.round((5 + this.waveNumber * 2) * countMult));
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0 && this.zombies.filter((z) => !z.dead).length < maxAlive && targets.length > 0) {
        const chosen = targets[this.spawnIndex % targets.length].pos;
        this._spawnZombie(chosen, world);
        this.spawnTimer = Math.max(3.0, 7.0 - this.waveNumber * 0.4);
      }
      if (this.phaseTimer <= 0) {
        this.endWaveNow();
        waveEnded = true;
      }
    }

    let playerDamage = 0;
    const remotePlayerHits = [];

    const combatTargets = [...targets];
    if (Array.isArray(pirateTargets)) {
      for (const pt of pirateTargets) {
        if (pt && !pt.dead && pt.pos) {
          combatTargets.push(pt);
        }
      }
    }

    for (let i = this.zombies.length - 1; i >= 0; i -= 1) {
      const z = this.zombies[i];
      const dxP = playerPos ? playerPos.x - z.mesh.position.x : 0;
      const dzP = playerPos ? playerPos.z - z.mesh.position.z : 0;
      const distSqP = dxP * dxP + dzP * dzP;

      if (this.performance && !this.performance.shouldShowHpBar(distSqP) && z.hpWidget) {
        z.hpWidget.setVisible(false);
      }

      if (!z.dead && !z.fusing && this.performance && !this.performance.shouldUpdateAi(distSqP, i)) {
        z._lodAccumDt = (z._lodAccumDt || 0) + dt;
        if (z.mixer && !reducedMotion) z.mixer.update(dt);
        continue;
      }
      const stepDt = Math.min(0.16, dt + (z._lodAccumDt || 0));
      z._lodAccumDt = 0;

      let nearestTarget = combatTargets[0] || { peerId: null, pos: playerPos, reach: attackRangeOverride };
      let bestDistSq = Infinity;
      for (const t of combatTargets) {
        const dSq =
          (t.pos.x - z.mesh.position.x) ** 2 + (t.pos.z - z.mesh.position.z) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          nearestTarget = t;
        }
      }

      const zObs = world?.queryNearbyObstacles
        ? world.queryNearbyObstacles(z.mesh.position.x, z.mesh.position.z, 3.6, this._nearbyObs)
        : (world?.obstacles || []);
      const dmg = z.update(
        stepDt,
        nearestTarget.pos,
        cameraPos,
        zObs,
        (x, zz, refY = null) => world.getFloorY(x, zz, refY),
        this.zombies,
        reducedMotion,
        nearestTarget.reach
      );
      if (dmg > 0) {
        if (nearestTarget.pirate) {
          nearestTarget.pirate.takeDamage?.(dmg, false, z.mesh.position);
        } else if (nearestTarget.peerId) {
          remotePlayerHits.push({
            peerId: nearestTarget.peerId,
            damage: dmg,
            blastTriggered: Boolean(z.blastEvent),
            arrowHit: false,
          });
        } else {
          playerDamage += dmg;
        }
      }

      if (z.justStartedFuse) {
        z.justStartedFuse = false;
        fuseStarted = true;
      }
      if (z.blastEvent) {
        const ev = z.blastEvent;
        this._spawnBlastEffect(ev);
        z.blastEvent = null;
        blastTriggered = true;
        if (world?.fences && world.damageFence) {
          for (let fi = world.fences.length - 1; fi >= 0; fi -= 1) {
            const fence = world.fences[fi];
            if (!fence) continue;
            const fd = Math.hypot(fence.x - ev.x, fence.z - ev.z);
            if (fd <= ev.radius) {
              const fDmg = Math.max(30, Math.round(90 * (1 - fd / ev.radius)));
              const res = world.damageFence(fence.id, fDmg);
              if (res?.damaged) fenceHit = true;
              if (res?.destroyed) fenceDestroyed = true;
            }
          }
        }
      }
      if (z.slamEvent) {
        const ev = z.slamEvent;
        this._spawnBlastEffect({ ...ev, color: 0xef4444 });
        z.slamEvent = null;
        bossSlam = true;
        if (world?.fences && world.damageFence) {
          for (let fi = world.fences.length - 1; fi >= 0; fi -= 1) {
            const fence = world.fences[fi];
            if (!fence) continue;
            const fd = Math.hypot(fence.x - ev.x, fence.z - ev.z);
            if (fd <= ev.radius) {
              const res = world.damageFence(fence.id, 35);
              if (res?.damaged) fenceHit = true;
              if (res?.destroyed) fenceDestroyed = true;
            }
          }
        }
      }
      if (z.fenceAttackEvent) {
        const fev = z.fenceAttackEvent;
        z.fenceAttackEvent = null;
        if (world?.damageFence) {
          const res = world.damageFence(fev.fenceId, fev.damage);
          if (res?.damaged) fenceHit = true;
          if (res?.destroyed) fenceDestroyed = true;
        }
      }
      if (z.arrowEvent) {
        this._spawnArrow(z.arrowEvent);
        z.arrowEvent = null;
        arrowFired = true;
      }

      if (z.readyToRemove) {
        this.scene?.remove?.(z.mesh);
        z.dispose?.();
        this.zombies.splice(i, 1);
      }
    }

    this._updateVfxOnly(dt);

    // Update pooled arrow projectiles
    for (let i = this.arrows.length - 1; i >= 0; i -= 1) {
      const a = this.arrows[i];
      a.life -= dt;
      a.vel.y -= 9.2 * dt;
      this._arrowStep.copy(a.vel).multiplyScalar(dt);
      a.pos.add(this._arrowStep);
      a.traveled += this._arrowStep.length();
      a.mesh.position.copy(a.pos);
      this._arrowLookTarget.copy(a.pos).add(a.vel);
      a.mesh.lookAt(this._arrowLookTarget);

      let removeArrow = a.life <= 0 || a.traveled >= a.maxRange;

      if (!removeArrow && world?.getFloorY) {
        const floorY = world.getFloorY(a.pos.x, a.pos.z);
        if (a.pos.y <= floorY + 0.05) removeArrow = true;
      }

      if (!removeArrow && world?.obstacles) {
        const arrowObs = world.queryNearbyObstacles
          ? world.queryNearbyObstacles(a.pos.x, a.pos.z, 2.5, this._nearbyObs)
          : world.obstacles;
        for (const obs of arrowObs) {
          if (obs.radius <= 0) continue;
          const dx = a.pos.x - obs.x;
          const dz = a.pos.z - obs.z;
          if (dx * dx + dz * dz < obs.radius * obs.radius && a.pos.y < 1.8) {
            if (obs.fenceId && world.damageFence) {
              const res = world.damageFence(obs.fenceId, 6);
              if (res?.damaged) fenceHit = true;
              if (res?.destroyed) fenceDestroyed = true;
            }
            removeArrow = true;
            break;
          }
        }
      }

      if (!removeArrow) {
        for (const t of targets) {
          const hitPlayerRadius = t.reach ? Math.max(0.85, t.reach * 0.55) : 0.72;
          const dx = a.pos.x - t.pos.x;
          const dz = a.pos.z - t.pos.z;
          const dy = a.pos.y - (t.pos.y + 0.95);
          if (dx * dx + dz * dz <= hitPlayerRadius * hitPlayerRadius && Math.abs(dy) <= 1.25) {
            if (t.peerId) {
              remotePlayerHits.push({
                peerId: t.peerId,
                damage: a.damage,
                blastTriggered: false,
                arrowHit: true,
              });
            } else {
              playerDamage += a.damage;
              arrowHit = true;
            }
            removeArrow = true;
            break;
          }
        }
      }

      if (removeArrow) {
        this.arrowPool.release(a);
        this.arrows.splice(i, 1);
      }
    }

    if (this._pendingBossSpawn) {
      bossSpawned = true;
      this._pendingBossSpawn = false;
    }

    return {
      playerDamage,
      remotePlayerHits,
      waveStarted,
      waveEnded,
      fuseStarted,
      blastTriggered,
      arrowFired,
      arrowHit,
      fenceHit,
      fenceDestroyed,
      bossSpawned,
      bossSlam,
    };
  }

  spawnBossNow(playerPos, world) {
    return this._spawnZombie(playerPos, world, 'boss');
  }

  _spawnZombie(playerPos, world, forcedVariant = null) {
    const types = ['normal', 'blast', 'arrow', 'normal', 'blast', 'arrow'];
    let variant = forcedVariant;
    if (!variant) {
      const shouldSpawnBoss = this.waveNumber >= 2 && !this._bossSpawnedThisWave && (this.spawnIndex % 6 === 2);
      variant = shouldSpawnBoss ? 'boss' : types[this.spawnIndex % types.length];
    }
    this.spawnIndex += 1;

    for (let attempt = 0; attempt < 8; attempt += 1) {
      const angle = Math.random() * Math.PI * 2;
      const rad = 16 + Math.random() * Math.max(4, world.islandRadius - 18);
      const x = Math.cos(angle) * rad;
      const z = Math.sin(angle) * rad;

      if (Math.hypot(x - playerPos.x, z - playerPos.z) < 11) continue;
      if (world.isInWater({ x, y: 0, z })) continue;

      const { model, animations } = this.assets.createInstance('zombie');
      const floorY = world.getFloorY(x, z);
      const zombie = new Zombie(
        x,
        z,
        model,
        animations,
        floorY,
        variant,
        this.nextNetId++,
        this.difficultySpec
      );
      this.scene?.add?.(zombie.mesh);
      this.zombies.push(zombie);
      if (variant === 'boss') {
        this._bossSpawnedThisWave = true;
        this._pendingBossSpawn = true;
      }
      return zombie;
    }
    return null;
  }

  setDifficulty(spec) {
    this.difficultySpec = spec || {
      enemyHealthMult: 1.0,
      enemyDamageMult: 1.0,
      enemySpeedMult: 1.0,
      waveCountMult: 1.0,
    };
  }

  dispose() {
    this.reset();
    this.blastPool.disposeAll();
    this.arrowPool.disposeAll();
    this.arrowGeo?.dispose?.();
    this.arrowTipGeo?.dispose?.();
    this.arrowMat?.dispose?.();
    this.arrowTipMat?.dispose?.();
    this.blastGeo?.dispose?.();
  }
}

export { ZombieWaveManager as ZombieManager };
