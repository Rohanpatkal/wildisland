import * as THREE from 'three';
import { defaultDataRegistry } from '../core/DataRegistry.js';
import { bindAnimationClips, playClipState } from '../lib/AnimationUtils.js';
import { canMeleeAttackTarget, circleIntersectsObstacleXZ, hasObstacleBetweenXZ } from '../lib/CollisionUtils.js';
import { createHealthBarWidget } from '../lib/HealthBarWidget.js';
import { shortestAngleDiff } from '../lib/MathUtils.js';

export const ZOMBIE_SPECS = defaultDataRegistry.getAll('zombies');
const ZOMBIE_LOOP_ONCE = new Set(['Attack', 'Death']);

/**
 * Animated Zombie enemy supporting 4 variants:
 * - 'normal': melee shambler
 * - 'blast': volatile runner that fuses near player and explodes with area radius damage
 * - 'arrow': ranged archer zombie shooting limited-range, limited-aim arrows
 * - 'boss': armored Brute with Charge Rush telegraph, Ground-Slam AoE shockwave, and flanking stride
 */
export class Zombie {
  constructor(x, z, model = null, animations = [], floorY = 0, type = 'normal', netId = null, difficulty = null) {
    this.netId = netId;
    this.type = ZOMBIE_SPECS[type] ? type : 'normal';
    this.spec = ZOMBIE_SPECS[this.type];
    this.mesh = model || this._createFallbackMesh();
    this.mesh.position.set(x, floorY, z);

    const hpMult = Math.max(0.25, Number(difficulty?.enemyHealthMult ?? 1.0));
    const spdMult = Math.max(0.25, Number(difficulty?.enemySpeedMult ?? 1.0));
    this.damageMult = Math.max(0.25, Number(difficulty?.enemyDamageMult ?? 1.0));

    this.maxHealth = Math.round(this.spec.maxHealth * hpMult);
    this.health = this.maxHealth;
    this.dead = false;
    this.deathTimer = 0;
    this.readyToRemove = false;

    this.speed = (this.spec.speedMin + Math.random() * this.spec.speedVar) * spdMult;
    this.attackRange = this.spec.attackRange || 1.65;
    this.attackCooldown = this.type === 'arrow' ? 1.2 + Math.random() * 1.0 : 0;
    this.flashTimer = 0;
    this.knockback = new THREE.Vector3();
    this._knockPush = new THREE.Vector3();
    this.baseScale = this.type === 'boss' ? Number(this.spec.scale || 1.55) : 1;
    this.radius = this.type === 'boss' ? 0.85 : 0.55;
    this.yaw = Math.random() * Math.PI * 2;
    this.hitMeshes = [];
    this._localDisposables = [];

    // Boss variant tactical state (Charge Rush + Ground Slam + Flanking Stride)
    this.bossPhase = 'chase';
    this.bossPhaseTimer = 0;
    this.bossChargeCooldown = 2.4;
    this.bossSlamCooldown = 1.8;
    this.bossChargeDirX = 0;
    this.bossChargeDirZ = 0;
    this.bossStrafePhase = Math.random() * Math.PI * 2;
    this.bossAuraMesh = null;
    this.slamEvent = null;

    // Blast variant fuse state
    this.fusing = false;
    this.fuseTimer = this.spec.fuseDuration || 1.15;
    this.fuseElapsed = 0;
    this.exploded = false;
    this.justStartedFuse = false;
    this.blastEvent = null;
    this.blastCoreMesh = null;

    // Arrow variant projectile event & Fence melee event
    this.arrowEvent = null;
    this._wasInMeleeRange = false;
    this.fenceAttackEvent = null;

    this.animRig = { mixer: null, actions: {}, currentState: null };
    this.mixer = null;
    this.actions = {};
    this.currentState = null;

    this._tagHitMeshes();
    this._applyVariantVisuals();
    this._createHealthBar();
    this._setupAnimations(animations);
  }

  _createFallbackMesh() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.4, 0.9, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0x4d7c3f, roughness: 0.8 })
    );
    body.name = 'ZTorso';
    body.position.y = 0.85;
    body.castShadow = true;
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.42, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x5f8f4e, roughness: 0.75 })
    );
    head.name = 'ZHead';
    head.position.y = 1.55;
    group.add(body, head);
    return group;
  }

  _tagHitMeshes() {
    this.mesh.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        if (child.material) {
          child.material = child.material.clone();
          this._localDisposables.push(child.material);
        }
        const isHead = child.name.includes('ZHead') || child.name.includes('ZEye');
        child.userData = { zombie: this, isHead };
        this.hitMeshes.push(child);
      }
    });
  }

  _applyVariantVisuals() {
    if (this.type === 'blast') {
      for (const m of this.hitMeshes) {
        if (!m.material) continue;
        if (m.name.includes('ZTorso')) {
          m.material.color.setHex(0xdc2626);
          m.material.emissive?.setHex(0x9a3412);
          m.material.emissiveIntensity = 0.45;
        } else if (m.name.includes('ZEye')) {
          m.material.color.setHex(0xfef08a);
          m.material.emissive?.setHex(0xfacc15);
          m.material.emissiveIntensity = 1.4;
        } else if (m.name.includes('ZHead') || m.name.includes('ZArm')) {
          m.material.color.setHex(0x7c2d12);
        }
      }

      const packGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.36, 8);
      const packMat = new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xea580c,
        emissiveIntensity: 0.75,
        roughness: 0.35,
      });
      const pack = new THREE.Mesh(packGeo, packMat);
      pack.position.set(0, 0.92, 0.24);
      pack.rotation.x = Math.PI * 0.5;
      this.blastCoreMesh = pack;
      this.mesh.add(pack);
      this._localDisposables.push(packGeo, packMat);
    } else if (this.type === 'arrow') {
      for (const m of this.hitMeshes) {
        if (!m.material) continue;
        if (m.name.includes('ZTorso')) {
          m.material.color.setHex(0x334155);
        } else if (m.name.includes('ZEye')) {
          m.material.color.setHex(0x38bdf8);
          m.material.emissive?.setHex(0x0ea5e9);
          m.material.emissiveIntensity = 1.25;
        } else if (m.name.includes('ZHead') || m.name.includes('ZArm')) {
          m.material.color.setHex(0x64748b);
        }
      }

      const bowGroup = new THREE.Group();
      bowGroup.position.set(-0.36, 0.98, -0.32);
      const arcGeo = new THREE.TorusGeometry(0.32, 0.03, 6, 12, Math.PI * 1.15);
      const arcMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
      const bowArc = new THREE.Mesh(arcGeo, arcMat);
      bowArc.rotation.y = Math.PI * 0.5;
      bowArc.rotation.z = -Math.PI * 0.55;
      const quiverGeo = new THREE.CylinderGeometry(0.08, 0.06, 0.42, 6);
      const quiverMat = new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 });
      const quiver = new THREE.Mesh(quiverGeo, quiverMat);
      quiver.position.set(0.46, 0.04, 0.54);
      quiver.rotation.z = 0.25;
      bowGroup.add(bowArc, quiver);
      this.mesh.add(bowGroup);
      this._localDisposables.push(arcGeo, arcMat, quiverGeo, quiverMat);
    } else if (this.type === 'boss') {
      this.mesh.scale.setScalar(this.baseScale);
      for (const m of this.hitMeshes) {
        if (!m.material) continue;
        if (m.name.includes('ZTorso')) {
          m.material.color.setHex(0x450a0a);
          m.material.emissive?.setHex(0x991b1b);
          m.material.emissiveIntensity = 0.5;
        } else if (m.name.includes('ZEye')) {
          m.material.color.setHex(0xfef08a);
          m.material.emissive?.setHex(0xef4444);
          m.material.emissiveIntensity = 1.8;
        } else if (m.name.includes('ZHead') || m.name.includes('ZArm')) {
          m.material.color.setHex(0x3f2e26);
        }
      }

      // Armored shoulder plates + spiked horn crown + ground telegraph ring
      const armorMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        metalness: 0.45,
        roughness: 0.55,
      });
      const hornMat = new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0xdc2626,
        emissiveIntensity: 0.85,
        roughness: 0.4,
      });
      const shoulderGeo = new THREE.BoxGeometry(0.26, 0.16, 0.30);
      const hornGeo = new THREE.ConeGeometry(0.06, 0.28, 5);
      const shoulderL = new THREE.Mesh(shoulderGeo, armorMat);
      shoulderL.position.set(-0.34, 1.32, 0);
      const shoulderR = new THREE.Mesh(shoulderGeo, armorMat);
      shoulderR.position.set(0.34, 1.32, 0);
      const hornL = new THREE.Mesh(hornGeo, hornMat);
      hornL.position.set(-0.14, 1.82, -0.02);
      hornL.rotation.z = 0.28;
      const hornR = new THREE.Mesh(hornGeo, hornMat);
      hornR.position.set(0.14, 1.82, -0.02);
      hornR.rotation.z = -0.28;

      const auraGeo = new THREE.RingGeometry(0.7, 1.05, 24);
      auraGeo.rotateX(-Math.PI / 2);
      const auraMat = new THREE.MeshBasicMaterial({
        color: 0xef4444,
        transparent: true,
        opacity: 0.32,
        side: THREE.DoubleSide,
      });
      const aura = new THREE.Mesh(auraGeo, auraMat);
      aura.position.y = 0.05;
      this.bossAuraMesh = aura;

      this.mesh.add(shoulderL, shoulderR, hornL, hornR, aura);
      this._localDisposables.push(armorMat, hornMat, shoulderGeo, hornGeo, auraGeo, auraMat);
    }
  }

  _createHealthBar() {
    this.hpWidget = createHealthBarWidget({
      width: 0.84,
      height: 0.11,
      yOffset: 2.05,
      bgColor: 0x0f172a,
      fillColor: 0xef4444,
    });
    this.hpGroup = this.hpWidget.group;
    this.hpFill = this.hpWidget.fillMesh;
    this.hpWidget.setVisible(false);
    this.mesh.add(this.hpGroup);
  }

  _setupAnimations(animations) {
    this.animRig = bindAnimationClips(this.mesh, animations, ZOMBIE_LOOP_ONCE);
    this.mixer = this.animRig.mixer;
    this.actions = this.animRig.actions;
    this.currentState = this.animRig.currentState;
    if (this.actions.Walk) {
      this._playState('Walk', 0);
    }
  }

  _playState(name, fade = 0.14, force = false) {
    if (playClipState(this.animRig, name, fade, force)) {
      this.currentState = this.animRig.currentState;
    }
  }

  getHitMeshes() {
    return this.dead ? [] : this.hitMeshes;
  }

  takeDamage(amount, isHead = false, fromPos = null) {
    if (this.dead) return null;

    const finalDmg = Math.round(isHead ? amount * 2 : amount);
    this.health = Math.max(0, this.health - finalDmg);
    this.flashTimer = 0.15;

    for (const m of this.hitMeshes) {
      if (m.material?.emissive) {
        m.material.emissive.setHex(isHead ? 0xfacc15 : 0xdc2626);
        m.material.emissiveIntensity = 0.75;
      }
    }

    if (fromPos) {
      this._knockPush.subVectors(this.mesh.position, fromPos).setY(0);
      if (this._knockPush.lengthSq() > 0.001) {
        this._knockPush.normalize().multiplyScalar(isHead ? 5.5 : 3.5);
        this.knockback.copy(this._knockPush);
      }
    }

    this.hpWidget.setVisible(this.health < this.maxHealth && this.health > 0);
    this.hpWidget.setProgress(Math.max(0.01, this.health / this.maxHealth));

    if (this.health <= 0) {
      this.dead = true;
      this.fusing = false;
      this.bossPhase = 'dead';
      if (this.bossAuraMesh) this.bossAuraMesh.visible = false;
      this.mesh.scale.setScalar(this.baseScale);
      this.deathTimer = 2.4;
      this.hpWidget.setVisible(false);
      this._playState('Death', 0.1, true);
      return { damage: finalDmg, isHead, killed: true };
    }

    return { damage: finalDmg, isHead, killed: false };
  }

  _resetHitEmissive() {
    for (const m of this.hitMeshes) {
      if (!m.material?.emissive) continue;
      if (this.type === 'blast' && m.name.includes('ZTorso')) {
        m.material.emissive.setHex(0x9a3412);
        m.material.emissiveIntensity = 0.45;
      } else if (this.type === 'boss' && m.name.includes('ZTorso')) {
        m.material.emissive.setHex(0x991b1b);
        m.material.emissiveIntensity = 0.5;
      } else if (m.name.includes('ZEye')) {
        m.material.emissive.setHex(
          this.type === 'arrow' ? 0x0ea5e9 : this.type === 'boss' ? 0xef4444 : 0xfacc15
        );
        m.material.emissiveIntensity = this.type === 'boss' ? 1.8 : 1.25;
      } else {
        m.material.emissive.setHex(0x000000);
        m.material.emissiveIntensity = 0;
      }
    }
  }

  update(
    dt,
    playerPos,
    cameraPos,
    obstacles,
    getFloorY,
    otherZombies,
    reducedMotion = false,
    attackRangeOverride = null
  ) {
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      if (this.flashTimer === 0) {
        this._resetHitEmissive();
      }
    }

    if (this.dead) {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) {
        this.readyToRemove = true;
      }
      if (this.mixer && !reducedMotion) this.mixer.update(dt);
      return 0;
    }

    if (this.hpGroup.visible && cameraPos) {
      this.hpGroup.lookAt(cameraPos);
    }

    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    }

    if (!this.fusing && this.knockback.lengthSq() > 0.01) {
      this.mesh.position.x += this.knockback.x * dt;
      this.mesh.position.z += this.knockback.z * dt;
      this.knockback.multiplyScalar(Math.exp(-10 * dt));
    }

    const dx = playerPos.x - this.mesh.position.x;
    const dz = playerPos.z - this.mesh.position.z;
    const dist = Math.hypot(dx, dz);

    let dealtDamage = 0;

    if (this.type === 'blast') {
      dealtDamage = this._updateBlastBehavior(
        dt,
        dx,
        dz,
        dist,
        playerPos,
        obstacles,
        otherZombies,
        reducedMotion,
        attackRangeOverride
      );
    } else if (this.type === 'boss') {
      dealtDamage = this._updateBossBehavior(
        dt,
        dx,
        dz,
        dist,
        playerPos,
        obstacles,
        otherZombies,
        attackRangeOverride
      );
    } else if (this.type === 'arrow') {
      dealtDamage = this._updateArrowBehavior(
        dt,
        dx,
        dz,
        dist,
        playerPos,
        obstacles,
        otherZombies,
        attackRangeOverride
      );
    } else {
      const activeRange = attackRangeOverride ?? this.attackRange;
      if (dist <= activeRange) {
        if (!this._wasInMeleeRange) {
          this._wasInMeleeRange = true;
          this.attackCooldown = Math.max(this.attackCooldown, 0.32);
        }
        const targetYaw = Math.atan2(-dx, -dz);
        this.yaw += shortestAngleDiff(this.yaw, targetYaw) * Math.min(1, dt * 10);
        this.mesh.rotation.y = this.yaw;

        const meleeCheck = canMeleeAttackTarget(this.mesh.position, playerPos, 2.25, obstacles);
        if (meleeCheck.allowed) {
          if (this.attackCooldown <= 0) {
            this.attackCooldown = 1.35;
            this._playState('Attack', 0.08, true);
            dealtDamage = Math.round(this.spec.damage * this.damageMult);
          } else if (this.currentState !== 'Attack') {
            this._playState('Idle', 0.15);
          }
        } else if (meleeCheck.blockingObstacle?.fenceId) {
          if (this.attackCooldown <= 0) {
            this.attackCooldown = 1.35;
            this._playState('Attack', 0.08, true);
            this.fenceAttackEvent = { fenceId: meleeCheck.blockingObstacle.fenceId, damage: 15 };
          } else if (this.currentState !== 'Attack') {
            this._playState('Idle', 0.15);
          }
        } else if (!meleeCheck.verticalBlocked) {
          this._moveToward(dx, dz, dist, dt, obstacles, otherZombies);
        } else if (this.currentState !== 'Attack') {
          this._playState('Idle', 0.18);
        }
      } else if (dist < 42) {
        this._wasInMeleeRange = false;
        this._moveToward(dx, dz, dist, dt, obstacles, otherZombies);
      } else {
        this._wasInMeleeRange = false;
        this._playState('Idle', 0.2);
      }
    }

    if (getFloorY) {
      this.mesh.position.y = getFloorY(this.mesh.position.x, this.mesh.position.z, this.mesh.position.y);
    }

    if (this.mixer && !reducedMotion) {
      this.mixer.update(dt);
    }

    return dealtDamage;
  }

  _updateBlastBehavior(dt, dx, dz, dist, playerPos, obstacles, otherZombies, reducedMotion, attackRangeOverride) {
    const vehicleExtra = attackRangeOverride ? Math.max(0, attackRangeOverride - 1.65) : 0;
    const triggerDist = this.spec.triggerRange + vehicleExtra;
    const vertOk = Math.abs((playerPos?.y ?? 0) - this.mesh.position.y) <= 2.75;

    if (!this.fusing && dist <= triggerDist && vertOk) {
      const coverObs = hasObstacleBetweenXZ(
        this.mesh.position.x,
        this.mesh.position.z,
        playerPos.x,
        playerPos.z,
        obstacles,
        { padding: 0.02 }
      );
      if (!coverObs || coverObs.fenceId) {
        this.fusing = true;
        this.justStartedFuse = true;
        this.fuseTimer = this.spec.fuseDuration;
        this.fuseElapsed = 0;
        this._playState('Attack', 0.08, true);
      }
    }

    if (this.fusing) {
      this.fuseTimer -= dt;
      this.fuseElapsed += dt;

      if (!reducedMotion) {
        const pulse = 1 + Math.abs(Math.sin(this.fuseElapsed * 16)) * 0.22;
        this.mesh.scale.setScalar(pulse);
        const flashWhite = Math.sin(this.fuseElapsed * 24) > 0;
        if (this.blastCoreMesh?.material?.emissive) {
          this.blastCoreMesh.material.emissive.setHex(flashWhite ? 0xfef08a : 0xef4444);
          this.blastCoreMesh.material.emissiveIntensity = flashWhite ? 2.2 : 1.0;
        }
      }

      if (this.fuseTimer <= 0) {
        this.exploded = true;
        this.dead = true;
        this.fusing = false;
        this.readyToRemove = true;
        this.hpWidget.setVisible(false);
        this.mesh.visible = false;
        this.blastEvent = {
          x: this.mesh.position.x,
          y: this.mesh.position.y + 0.9,
          z: this.mesh.position.z,
          radius: this.spec.blastRadius,
        };

        const effRadius = this.spec.blastRadius + vehicleExtra * 0.5;
        if (dist <= effRadius && vertOk) {
          const factor = Math.max(0.35, 1 - dist / effRadius);
          const wallCover = hasObstacleBetweenXZ(
            this.mesh.position.x,
            this.mesh.position.z,
            playerPos.x,
            playerPos.z,
            obstacles,
            { padding: 0.02 }
          );
          const coverScale = wallCover && !wallCover.fenceId ? 0.35 : 1.0;
          return Math.round(this.spec.maxDamage * this.damageMult * factor * coverScale);
        }
      }
      return 0;
    }

    if (dist < 44) {
      const blockedFenceId = this._moveToward(dx, dz, dist, dt, obstacles, otherZombies);
      if (blockedFenceId && dist <= this.spec.blastRadius + 0.5) {
        this.fusing = true;
        this.justStartedFuse = true;
        this.fuseTimer = this.spec.fuseDuration;
        this.fuseElapsed = 0;
        this._playState('Attack', 0.08, true);
      } else if (blockedFenceId && this.attackCooldown <= 0) {
        this.attackCooldown = 1.35;
        this._playState('Attack', 0.08, true);
        this.fenceAttackEvent = { fenceId: blockedFenceId, damage: 20 };
      }
    } else {
      this._playState('Idle', 0.2);
    }
    return 0;
  }

  _updateArrowBehavior(dt, dx, dz, dist, playerPos, obstacles, otherZombies, attackRangeOverride) {
    const meleeReach = Math.max(this.spec.meleeRange, attackRangeOverride || 0);
    if (dist <= meleeReach) {
      const targetYaw = Math.atan2(-dx, -dz);
      this.yaw += shortestAngleDiff(this.yaw, targetYaw) * Math.min(1, dt * 10);
      this.mesh.rotation.y = this.yaw;
      const meleeCheck = canMeleeAttackTarget(this.mesh.position, playerPos, 2.25, obstacles);
      if (meleeCheck.allowed) {
        if (this.attackCooldown <= 0) {
          this.attackCooldown = 2.0;
          this._playState('Attack', 0.08, true);
          return Math.round(this.spec.meleeDamage * this.damageMult);
        }
        return 0;
      }
      if (meleeCheck.blockingObstacle?.fenceId && this.attackCooldown <= 0) {
        this.attackCooldown = 1.6;
        this._playState('Attack', 0.08, true);
        this.fenceAttackEvent = { fenceId: meleeCheck.blockingObstacle.fenceId, damage: 12 };
        return 0;
      }
    }

    const losBlocked =
      dist <= this.spec.shootMaxRange &&
      hasObstacleBetweenXZ(
        this.mesh.position.x,
        this.mesh.position.z,
        playerPos.x,
        playerPos.z,
        obstacles,
        { padding: 0.02 }
      );
    if (dist <= this.spec.shootMaxRange && !losBlocked) {
      const targetYaw = Math.atan2(-dx, -dz);
      this.yaw += shortestAngleDiff(this.yaw, targetYaw) * Math.min(1, dt * 8);
      this.mesh.rotation.y = this.yaw;

      if (this.attackCooldown <= 0) {
        this.attackCooldown = this.spec.fireInterval;
        this._playState('Attack', 0.08, true);

        const baseAngle = Math.atan2(dx, dz);
        const spreadYaw = (Math.random() - 0.5) * this.spec.aimSpreadRad;
        const aimAngle = baseAngle + spreadYaw;
        const speed = 18.5;
        const flightTime = dist / speed;
        const aimYError = (Math.random() - 0.5) * 1.1;
        const vy =
          (playerPos.y + 1.05 - (this.mesh.position.y + 1.28) + aimYError) / Math.max(0.25, flightTime) +
          0.5 * 9.2 * flightTime;

        this.arrowEvent = {
          x: this.mesh.position.x + Math.sin(baseAngle) * 0.5,
          y: this.mesh.position.y + 1.28,
          z: this.mesh.position.z + Math.cos(baseAngle) * 0.5,
          vx: Math.sin(aimAngle) * speed,
          vy: Math.min(8.5, Math.max(-2.5, vy)),
          vz: Math.cos(aimAngle) * speed,
          maxRange: this.spec.arrowRange,
          damage: Math.round(this.spec.arrowDamage * this.damageMult),
        };
      } else if (this.currentState !== 'Attack') {
        this._playState('Idle', 0.15);
      }
      return 0;
    }

    if (dist < 44) {
      this._moveToward(dx, dz, dist, dt, obstacles, otherZombies);
    } else {
      this._playState('Idle', 0.2);
    }
    return 0;
  }

  _updateBossBehavior(dt, dx, dz, dist, playerPos, obstacles, otherZombies, attackRangeOverride) {
    this.bossChargeCooldown = Math.max(0, this.bossChargeCooldown - dt);
    this.bossSlamCooldown = Math.max(0, this.bossSlamCooldown - dt);
    this.bossStrafePhase += dt * 2.4;

    const vehicleExtra = attackRangeOverride ? Math.max(0, attackRangeOverride - 1.65) : 0;
    const activeRange = (this.spec.attackRange || 2.35) + vehicleExtra;
    const slamRadius = (this.spec.slamRadius || 3.4) + vehicleExtra;

    // 1. Telegraph phase before Bull-Rush Charge
    if (this.bossPhase === 'telegraph') {
      this.bossPhaseTimer -= dt;
      const targetYaw = Math.atan2(-this.bossChargeDirX, -this.bossChargeDirZ);
      this.yaw += shortestAngleDiff(this.yaw, targetYaw) * Math.min(1, dt * 14);
      this.mesh.rotation.y = this.yaw;
      if (this.bossAuraMesh?.material) {
        this.bossAuraMesh.material.color.setHex(0xfacc15);
        this.bossAuraMesh.material.opacity = 0.72;
        this.bossAuraMesh.scale.setScalar(1.35);
      }
      this._playState('Idle', 0.08);
      if (this.bossPhaseTimer <= 0) {
        this.bossPhase = 'rush';
        this.bossPhaseTimer = this.spec.chargeDuration || 0.85;
      }
      return 0;
    }

    // 2. Bull-Rush Charge phase (fast sprint forward, smashes fences, hits on impact)
    if (this.bossPhase === 'rush') {
      this.bossPhaseTimer -= dt;
      const rushSpeed = this.speed * (this.spec.chargeSpeedMult || 2.35);
      const nextX = this.mesh.position.x + this.bossChargeDirX * rushSpeed * dt;
      const nextZ = this.mesh.position.z + this.bossChargeDirZ * rushSpeed * dt;

      const hitX = this._findCollision(nextX, this.mesh.position.z, obstacles);
      if (!hitX) this.mesh.position.x = nextX;
      else if (hitX.fenceId) {
        this.fenceAttackEvent = { fenceId: hitX.fenceId, damage: 45 };
        this.bossPhaseTimer = 0;
      }
      const hitZ = this._findCollision(this.mesh.position.x, nextZ, obstacles);
      if (!hitZ) this.mesh.position.z = nextZ;
      else if (hitZ.fenceId) {
        this.fenceAttackEvent = { fenceId: hitZ.fenceId, damage: 45 };
        this.bossPhaseTimer = 0;
      }

      if (this.bossAuraMesh?.material) {
        this.bossAuraMesh.material.color.setHex(0xf97316);
        this.bossAuraMesh.material.opacity = 0.65;
        this.bossAuraMesh.scale.setScalar(1.25);
      }
      this._playState('Walk', 0.08);

      const impactDist = Math.hypot(playerPos.x - this.mesh.position.x, playerPos.z - this.mesh.position.z);
      if (impactDist <= activeRange + 0.45) {
        const meleeCheck = canMeleeAttackTarget(this.mesh.position, playerPos, 2.5, obstacles);
        if (meleeCheck.allowed) {
          this.bossPhase = 'chase';
          this.bossChargeCooldown = this.spec.chargeCooldown || 6.2;
          this.attackCooldown = 1.2;
          this._playState('Attack', 0.06, true);
          return Math.round((this.spec.damage || 18) * this.damageMult);
        }
      }

      if (this.bossPhaseTimer <= 0 || (hitX && !hitX.fenceId && hitZ && !hitZ.fenceId)) {
        this.bossPhase = 'chase';
        this.bossChargeCooldown = this.spec.chargeCooldown || 6.2;
      }
      return 0;
    }

    // 3. Wind-up before Ground-Slam AoE Shockwave
    if (this.bossPhase === 'slam_windup') {
      this.bossPhaseTimer -= dt;
      const targetYaw = Math.atan2(-dx, -dz);
      this.yaw += shortestAngleDiff(this.yaw, targetYaw) * Math.min(1, dt * 10);
      this.mesh.rotation.y = this.yaw;
      if (this.bossAuraMesh?.material) {
        this.bossAuraMesh.material.color.setHex(0xef4444);
        this.bossAuraMesh.material.opacity = 0.8;
        this.bossAuraMesh.scale.setScalar(1.55);
      }
      this._playState('Attack', 0.08);
      if (this.bossPhaseTimer <= 0) {
        this.bossPhase = 'chase';
        this.bossSlamCooldown = this.spec.slamCooldown || 4.6;
        this.slamEvent = {
          x: this.mesh.position.x,
          y: this.mesh.position.y + 0.25,
          z: this.mesh.position.z,
          radius: slamRadius,
        };
        if (dist <= slamRadius) {
          const check = canMeleeAttackTarget(this.mesh.position, playerPos, 2.6, obstacles);
          if (check.allowed) {
            return Math.round((this.spec.slamDamage || 22) * this.damageMult);
          }
        }
      }
      return 0;
    }

    // Normal chase state Aura
    if (this.bossAuraMesh?.material) {
      this.bossAuraMesh.material.color.setHex(0xef4444);
      this.bossAuraMesh.material.opacity = 0.32;
      this.bossAuraMesh.scale.setScalar(1.0);
    }

    // Decide tactical special move: Ground Slam when close OR Bull-Rush Charge when mid-range with clear LOS
    if (dist <= slamRadius * 0.85 && this.bossSlamCooldown <= 0) {
      const check = canMeleeAttackTarget(this.mesh.position, playerPos, 2.6, obstacles);
      if (check.allowed) {
        this.bossPhase = 'slam_windup';
        this.bossPhaseTimer = 0.42;
        return 0;
      }
    }

    const minCharge = this.spec.chargeMinDist || 4.2;
    const maxCharge = this.spec.chargeRange || 10.5;
    if (dist >= minCharge && dist <= maxCharge && this.bossChargeCooldown <= 0 && Math.abs((playerPos?.y ?? 0) - this.mesh.position.y) <= 2.4) {
      const cover = hasObstacleBetweenXZ(this.mesh.position.x, this.mesh.position.z, playerPos.x, playerPos.z, obstacles, { padding: 0.05 });
      if (!cover) {
        this.bossPhase = 'telegraph';
        this.bossPhaseTimer = this.spec.chargeTelegraph || 0.72;
        this.bossChargeDirX = dx / Math.max(0.001, dist);
        this.bossChargeDirZ = dz / Math.max(0.001, dist);
        return 0;
      }
    }

    // Standard melee range or fence bash
    if (dist <= activeRange) {
      const targetYaw = Math.atan2(-dx, -dz);
      this.yaw += shortestAngleDiff(this.yaw, targetYaw) * Math.min(1, dt * 10);
      this.mesh.rotation.y = this.yaw;
      const meleeCheck = canMeleeAttackTarget(this.mesh.position, playerPos, 2.4, obstacles);
      if (meleeCheck.allowed) {
        if (this.attackCooldown <= 0) {
          this.attackCooldown = 1.25;
          this._playState('Attack', 0.08, true);
          return Math.round((this.spec.damage || 18) * this.damageMult);
        }
        if (this.currentState !== 'Attack') this._playState('Idle', 0.15);
      } else if (meleeCheck.blockingObstacle?.fenceId) {
        if (this.attackCooldown <= 0) {
          this.attackCooldown = 1.25;
          this._playState('Attack', 0.08, true);
          this.fenceAttackEvent = { fenceId: meleeCheck.blockingObstacle.fenceId, damage: 30 };
        }
      } else if (!meleeCheck.verticalBlocked) {
        this._moveToward(dx, dz, dist, dt, obstacles, otherZombies);
      }
      return 0;
    }

    // Tactical flanking approach (subtle sine strafe offset while closing distance)
    if (dist < 46) {
      const strafeMag = dist > 4.0 ? Math.sin(this.bossStrafePhase) * 0.42 * dist * 0.18 : 0;
      const perpX = (-dz / Math.max(0.001, dist)) * strafeMag;
      const perpZ = (dx / Math.max(0.001, dist)) * strafeMag;
      this._moveToward(dx + perpX, dz + perpZ, dist, dt, obstacles, otherZombies);
    } else {
      this._playState('Idle', 0.2);
    }
    return 0;
  }

  _moveToward(dx, dz, dist, dt, obstacles, otherZombies) {
    const dirX = dx / Math.max(0.001, dist);
    const dirZ = dz / Math.max(0.001, dist);

    let sepX = 0;
    let sepZ = 0;
    for (const other of otherZombies) {
      if (other === this || other.dead) continue;
      const ox = this.mesh.position.x - other.mesh.position.x;
      const oz = this.mesh.position.z - other.mesh.position.z;
      const dSq = ox * ox + oz * oz;
      if (dSq > 0.0001 && dSq < 1.6 * 1.6) {
        const d = Math.sqrt(dSq);
        sepX += (ox / d) * (1.6 - d);
        sepZ += (oz / d) * (1.6 - d);
      }
    }

    const moveX = dirX * this.speed + sepX * 2.5;
    const moveZ = dirZ * this.speed + sepZ * 2.5;
    const nextX = this.mesh.position.x + moveX * dt;
    const nextZ = this.mesh.position.z + moveZ * dt;

    let blockedFenceId = null;
    const hitX = this._findCollision(nextX, this.mesh.position.z, obstacles);
    if (!hitX) {
      this.mesh.position.x = nextX;
    } else if (hitX.fenceId) {
      blockedFenceId = hitX.fenceId;
    }

    const hitZ = this._findCollision(this.mesh.position.x, nextZ, obstacles);
    if (!hitZ) {
      this.mesh.position.z = nextZ;
    } else if (hitZ.fenceId) {
      blockedFenceId = hitZ.fenceId;
    }

    if (!blockedFenceId && dist < 18) {
      const reach = this.radius + 0.85;
      for (const obs of obstacles) {
        if (!obs.fenceId || obs.radius <= 0) continue;
        const fdx = this.mesh.position.x - obs.x;
        const fdz = this.mesh.position.z - obs.z;
        if (fdx * fdx + fdz * fdz <= (reach + obs.radius) * (reach + obs.radius)) {
          blockedFenceId = obs.fenceId;
          break;
        }
      }
    }

    if (blockedFenceId && this.type === 'normal' && this.attackCooldown <= 0) {
      this.attackCooldown = 1.35;
      this._playState('Attack', 0.08, true);
      this.fenceAttackEvent = { fenceId: blockedFenceId, damage: 15 };
    }

    const targetYaw = Math.atan2(-dirX, -dirZ);
    this.yaw += shortestAngleDiff(this.yaw, targetYaw) * Math.min(1, dt * 8);
    this.mesh.rotation.y = this.yaw;
    this._playState('Walk', 0.15);
    return blockedFenceId;
  }

  _findCollision(x, z, obstacles) {
    if (!Array.isArray(obstacles)) return null;
    for (let i = 0; i < obstacles.length; i += 1) {
      const obs = obstacles[i];
      if (!obs || (obs.radius !== undefined && obs.radius <= 0)) continue;
      if (circleIntersectsObstacleXZ(x, z, this.radius, obs)) {
        return obs;
      }
    }
    return null;
  }

  _collides(x, z, obstacles) {
    return Boolean(this._findCollision(x, z, obstacles));
  }

  dispose() {
    this.hpWidget?.dispose?.();
    for (let i = 0; i < this._localDisposables.length; i += 1) {
      this._localDisposables[i]?.dispose?.();
    }
    this._localDisposables.length = 0;
  }
}
