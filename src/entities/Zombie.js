import * as THREE from 'three';
import { GAME_SETTINGS } from '../config/settings.js';

function shortestAngleDiff(from, to) {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

const ZOMBIE_SPECS = {
  normal: {
    maxHealth: 100,
    speedMin: 3.1,
    speedVar: 0.7,
    attackRange: 1.65,
    damage: 12,
  },
  blast: {
    maxHealth: 80,
    speedMin: 3.55,
    speedVar: 0.65,
    triggerRange: 2.6,
    blastRadius: 5.2,
    maxDamage: 36,
    fuseDuration: 1.15,
  },
  arrow: {
    maxHealth: 75,
    speedMin: 2.75,
    speedVar: 0.5,
    shootMaxRange: 17.0,
    meleeRange: 2.2,
    meleeDamage: 6,
    arrowDamage: 10,
    arrowRange: 18.5,
    aimSpreadRad: 0.28,
    fireInterval: 2.6,
  },
};

/**
 * Animated Zombie enemy supporting 3 variants:
 * - 'normal': melee shambler
 * - 'blast': volatile runner that fuses near player and explodes with area radius damage
 * - 'arrow': ranged archer zombie shooting limited-range, limited-aim arrows
 */
export class Zombie {
  constructor(x, z, model = null, animations = [], floorY = 0, type = 'normal', netId = null) {
    this.netId = netId;
    this.type = ZOMBIE_SPECS[type] ? type : 'normal';
    this.spec = ZOMBIE_SPECS[this.type];
    this.mesh = model || this._createFallbackMesh();
    this.mesh.position.set(x, floorY, z);

    this.maxHealth = this.spec.maxHealth;
    this.health = this.maxHealth;
    this.dead = false;
    this.deathTimer = 0;
    this.readyToRemove = false;

    this.speed = this.spec.speedMin + Math.random() * this.spec.speedVar;
    this.attackRange = this.spec.attackRange || 1.65;
    this.attackCooldown = this.type === 'arrow' ? 1.2 + Math.random() * 1.0 : 0;
    this.flashTimer = 0;
    this.knockback = new THREE.Vector3();
    this.radius = 0.55;
    this.yaw = Math.random() * Math.PI * 2;
    this.hitMeshes = [];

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
    this.fenceAttackEvent = null;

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

      const pack = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.24, 0.36, 8),
        new THREE.MeshStandardMaterial({
          color: 0xf97316,
          emissive: 0xea580c,
          emissiveIntensity: 0.75,
          roughness: 0.35,
        })
      );
      pack.position.set(0, 0.92, 0.24);
      pack.rotation.x = Math.PI * 0.5;
      this.blastCoreMesh = pack;
      this.mesh.add(pack);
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

      // Curved low-poly Bow held in front-left + quiver on back
      const bowGroup = new THREE.Group();
      bowGroup.position.set(-0.36, 0.98, -0.32);
      const bowArc = new THREE.Mesh(
        new THREE.TorusGeometry(0.32, 0.03, 6, 12, Math.PI * 1.15),
        new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 })
      );
      bowArc.rotation.y = Math.PI * 0.5;
      bowArc.rotation.z = -Math.PI * 0.55;
      const quiver = new THREE.Mesh(
        new THREE.CylinderGeometry(0.08, 0.06, 0.42, 6),
        new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.85 })
      );
      quiver.position.set(0.46, 0.04, 0.54);
      quiver.rotation.z = 0.25;
      bowGroup.add(bowArc, quiver);
      this.mesh.add(bowGroup);
    }
  }

  _createHealthBar() {
    this.hpGroup = new THREE.Group();
    this.hpGroup.position.set(0, 2.05, 0);
    this.hpGroup.visible = false;

    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.12),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
    );
    this.hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.84, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide })
    );
    this.hpFill.position.z = 0.01;
    this.hpGroup.add(bg, this.hpFill);
    this.mesh.add(this.hpGroup);
  }

  _setupAnimations(animations) {
    if (!animations || animations.length === 0) return;
    this.mixer = new THREE.AnimationMixer(this.mesh);
    for (const clip of animations) {
      const action = this.mixer.clipAction(clip);
      if (clip.name === 'Attack' || clip.name === 'Death') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
      }
      this.actions[clip.name] = action;
    }
    this._playState('Walk', 0);
  }

  _playState(name, fade = 0.14, force = false) {
    const next = this.actions[name];
    if (!next) return;
    const prev = this.currentState ? this.actions[this.currentState] : null;
    if (prev === next && !force) return;
    next.reset();
    if (prev && prev !== next && fade > 0) {
      next.play();
      prev.crossFadeTo(next, fade, false);
    } else {
      if (prev && prev !== next) prev.stop();
      next.fadeIn(fade).play();
    }
    this.currentState = name;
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
      const push = this.mesh.position.clone().sub(fromPos).setY(0);
      if (push.lengthSq() > 0.001) {
        push.normalize().multiplyScalar(isHead ? 5.5 : 3.5);
        this.knockback.copy(push);
      }
    }

    this.hpGroup.visible = this.health < this.maxHealth && this.health > 0;
    const ratio = Math.max(0.01, this.health / this.maxHealth);
    this.hpFill.scale.x = ratio;
    this.hpFill.position.x = -(1 - ratio) * 0.42;

    if (this.health <= 0) {
      this.dead = true;
      this.fusing = false;
      this.mesh.scale.setScalar(1);
      this.deathTimer = 2.4;
      this.hpGroup.visible = false;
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
      } else if (m.name.includes('ZEye')) {
        m.material.emissive.setHex(this.type === 'arrow' ? 0x0ea5e9 : 0xfacc15);
        m.material.emissiveIntensity = 1.25;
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

    // Apply knockback decay (unless already fusing)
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
        obstacles,
        otherZombies,
        reducedMotion,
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
        const targetYaw = Math.atan2(-dx, -dz);
        this.yaw += shortestAngleDiff(this.yaw, targetYaw) * Math.min(1, dt * 10);
        this.mesh.rotation.y = this.yaw;

        if (this.attackCooldown <= 0) {
          this.attackCooldown = 1.35;
          this._playState('Attack', 0.08, true);
          dealtDamage = this.spec.damage;
        } else if (this.currentState !== 'Attack') {
          this._playState('Idle', 0.15);
        }
      } else if (dist < 42) {
        this._moveToward(dx, dz, dist, dt, obstacles, otherZombies);
      } else {
        this._playState('Idle', 0.2);
      }
    }

    if (getFloorY) {
      this.mesh.position.y = getFloorY(this.mesh.position.x, this.mesh.position.z);
    }

    if (this.mixer && !reducedMotion) {
      this.mixer.update(dt);
    }

    return dealtDamage;
  }

  _updateBlastBehavior(dt, dx, dz, dist, obstacles, otherZombies, reducedMotion, attackRangeOverride) {
    const vehicleExtra = attackRangeOverride ? Math.max(0, attackRangeOverride - 1.65) : 0;
    const triggerDist = this.spec.triggerRange + vehicleExtra;

    if (!this.fusing && dist <= triggerDist) {
      this.fusing = true;
      this.justStartedFuse = true;
      this.fuseTimer = this.spec.fuseDuration;
      this.fuseElapsed = 0;
      this._playState('Attack', 0.08, true);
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
        this.hpGroup.visible = false;
        this.mesh.visible = false;
        this.blastEvent = {
          x: this.mesh.position.x,
          y: this.mesh.position.y + 0.9,
          z: this.mesh.position.z,
          radius: this.spec.blastRadius,
        };

        // Area blast radius damage with linear falloff
        const effRadius = this.spec.blastRadius + vehicleExtra * 0.5;
        if (dist <= effRadius) {
          const factor = Math.max(0.35, 1 - dist / effRadius);
          return Math.round(this.spec.maxDamage * factor);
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
      if (this.attackCooldown <= 0) {
        this.attackCooldown = 2.0;
        this._playState('Attack', 0.08, true);
        return this.spec.meleeDamage;
      }
      return 0;
    }

    // Limited shooting range: stops walking once inside shootMaxRange and aims inaccurately
    if (dist <= this.spec.shootMaxRange) {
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
        const vy = (playerPos.y + 1.05 - (this.mesh.position.y + 1.28) + aimYError) / Math.max(0.25, flightTime) + 0.5 * 9.2 * flightTime;

        this.arrowEvent = {
          x: this.mesh.position.x + Math.sin(baseAngle) * 0.5,
          y: this.mesh.position.y + 1.28,
          z: this.mesh.position.z + Math.cos(baseAngle) * 0.5,
          vx: Math.sin(aimAngle) * speed,
          vy: Math.min(8.5, Math.max(-2.5, vy)),
          vz: Math.cos(aimAngle) * speed,
          maxRange: this.spec.arrowRange,
          damage: this.spec.arrowDamage,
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

    // Also attack an adjacent fence directly if zombie is pressed up against one near the player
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
    for (const obs of obstacles) {
      if (obs.radius <= 0) continue;
      const dx = x - obs.x;
      const dz = z - obs.z;
      const minDist = this.radius + obs.radius;
      if (dx * dx + dz * dz < minDist * minDist) return obs;
    }
    return null;
  }

  _collides(x, z, obstacles) {
    return Boolean(this._findCollision(x, z, obstacles));
  }
}

/**
 * Spawns and manages timed Zombie Horde Waves across Normal, Blast, and Arrow variants,
 * plus active blast animations and arrow projectiles.
 */
export class ZombieManager {
  constructor(scene, assets) {
    this.scene = scene;
    this.assets = assets;
    this.zombies = [];
    this.arrows = [];
    this.blasts = [];
    this.kills = 0;
    this.nextNetId = 1;
    this.minDelayMinutes = GAME_SETTINGS.tuning.zombieMinDelayMin;
    this.maxDelayMinutes = GAME_SETTINGS.tuning.zombieMaxDelayMin;
    this.waveDurationSeconds = GAME_SETTINGS.tuning.zombieWaveSeconds;
    this.wavePhase = 'waiting'; // 'waiting' | 'active'
    this.waveNumber = 0;
    this.phaseTimer = this._pickNextDelaySeconds();
    this.spawnTimer = 1.5;
    this.spawnIndex = 0;

    this.arrowGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.72, 5);
    this.arrowGeo.rotateX(Math.PI * 0.5);
    this.arrowMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.8 });
    this.blastGeo = new THREE.SphereGeometry(1, 14, 10);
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
      this.scene.remove(z.mesh);
    }
    for (const a of this.arrows) {
      this.scene.remove(a.mesh);
    }
    for (const b of this.blasts) {
      this.scene.remove(b.mesh);
    }
    this.zombies = [];
    this.arrows = [];
    this.blasts = [];
    this.kills = 0;
    this.nextNetId = 1;
    this.wavePhase = 'waiting';
    this.waveNumber = 0;
    this.spawnIndex = 0;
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
      this.spawnTimer = 5.0; // Brief 5-second grace before wave zombies spawn on load
    } else {
      this.phaseTimer = Math.max(5, Number(state.phaseTimer) || this._pickNextDelaySeconds());
    }
  }

  _spawnBlastEffect(ev) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xf97316,
      transparent: true,
      opacity: 0.85,
    });
    const sphere = new THREE.Mesh(this.blastGeo, mat);
    sphere.position.set(ev.x, ev.y, ev.z);
    sphere.scale.setScalar(0.35);
    this.scene.add(sphere);
    this.blasts.push({
      mesh: sphere,
      maxRadius: ev.radius,
      life: 0.55,
      maxLife: 0.55,
    });
  }

  _spawnArrow(ev) {
    const group = new THREE.Group();
    const shaft = new THREE.Mesh(this.arrowGeo, this.arrowMat);
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.16, 5),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.3 })
    );
    tip.rotation.x = Math.PI * 0.5;
    tip.position.z = 0.4;
    group.add(shaft, tip);
    group.position.set(ev.x, ev.y, ev.z);
    this.scene.add(group);
    this.arrows.push({
      mesh: group,
      pos: new THREE.Vector3(ev.x, ev.y, ev.z),
      vel: new THREE.Vector3(ev.vx, ev.vy, ev.vz),
      traveled: 0,
      maxRange: ev.maxRange,
      damage: ev.damage,
      life: 3.0,
    });
  }

  findByNetId(netId) {
    return this.zombies.find((z) => z.netId === netId) || null;
  }

  damageZombieById(netId, rawDamage, isHead, fromPos) {
    const z = this.findByNetId(netId);
    if (!z || z.dead) return null;
    // Apply exact same logic without double-scaling if rawDamage is base; WeaponSystem already sends b.damage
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
        this.scene.add(z.mesh);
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
      if (z.hpGroup) {
        z.hpGroup.visible = !z.dead && z.health < z.maxHealth && z.health > 0;
        const ratio = Math.max(0.01, z.health / Math.max(1, z.maxHealth));
        z.hpFill.scale.x = ratio;
        z.hpFill.position.x = -(1 - ratio) * 0.42;
        if (z.hpGroup.visible && cameraPos) z.hpGroup.lookAt(cameraPos);
      }
      if (z.actions[z._netState] && z.currentState !== z._netState) {
        z._playState(z._netState, 0.14, z._netState === 'Death' || z._netState === 'Attack');
      }
    }

    for (let i = this.zombies.length - 1; i >= 0; i -= 1) {
      const z = this.zombies[i];
      if (!seen.has(z.netId)) {
        this.scene.remove(z.mesh);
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
        this.scene.remove(b.mesh);
        this.blasts.splice(i, 1);
      } else {
        const p = 1 - b.life / b.maxLife;
        b.mesh.scale.setScalar(0.35 + Math.sin(p * Math.PI * 0.5) * b.maxRadius);
        b.mesh.material.opacity = Math.max(0, 0.85 * (1 - p));
      }
    }
  }

  update(dt, playerPos, cameraPos, world, reducedMotion = false, attackRangeOverride = null, remoteTargets = []) {
    let waveStarted = false;
    let waveEnded = false;
    let fuseStarted = false;
    let blastTriggered = false;
    let arrowFired = false;
    let arrowHit = false;
    let fenceHit = false;
    let fenceDestroyed = false;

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
      const maxAlive = Math.min(12, 5 + this.waveNumber * 2);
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

    for (let i = this.zombies.length - 1; i >= 0; i -= 1) {
      const z = this.zombies[i];
      let nearestTarget = targets[0] || { peerId: null, pos: playerPos, reach: attackRangeOverride };
      let bestDistSq = Infinity;
      for (const t of targets) {
        const dSq =
          (t.pos.x - z.mesh.position.x) ** 2 + (t.pos.z - z.mesh.position.z) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          nearestTarget = t;
        }
      }

      const dmg = z.update(
        dt,
        nearestTarget.pos,
        cameraPos,
        world.obstacles,
        (x, zz) => world.getFloorY(x, zz),
        this.zombies,
        reducedMotion,
        nearestTarget.reach
      );
      if (dmg > 0) {
        if (nearestTarget.peerId) {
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
          for (const fence of [...world.fences]) {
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
        this.scene.remove(z.mesh);
        this.zombies.splice(i, 1);
      }
    }

    // Update animated blast spheres
    for (let i = this.blasts.length - 1; i >= 0; i -= 1) {
      const b = this.blasts[i];
      b.life -= dt;
      if (b.life <= 0) {
        this.scene.remove(b.mesh);
        this.blasts.splice(i, 1);
        continue;
      }
      const p = 1 - b.life / b.maxLife;
      const scale = 0.35 + Math.sin(p * Math.PI * 0.5) * b.maxRadius;
      b.mesh.scale.setScalar(scale);
      b.mesh.material.opacity = Math.max(0, 0.85 * (1 - p));
      b.mesh.material.color.setHex(p < 0.35 ? 0xfacc15 : 0xea580c);
    }

    // Update arrow projectiles (blocked by obstacles/fences, limited range, any player hit)
    for (let i = this.arrows.length - 1; i >= 0; i -= 1) {
      const a = this.arrows[i];
      a.life -= dt;
      a.vel.y -= 9.2 * dt;
      const step = a.vel.clone().multiplyScalar(dt);
      a.pos.add(step);
      a.traveled += step.length();
      a.mesh.position.copy(a.pos);
      a.mesh.lookAt(a.pos.clone().add(a.vel));

      let removeArrow = a.life <= 0 || a.traveled >= a.maxRange;

      if (!removeArrow && world?.getFloorY) {
        const floorY = world.getFloorY(a.pos.x, a.pos.z);
        if (a.pos.y <= floorY + 0.05) removeArrow = true;
      }

      if (!removeArrow && world?.obstacles) {
        for (const obs of world.obstacles) {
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
        this.scene.remove(a.mesh);
        this.arrows.splice(i, 1);
      }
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
    };
  }

  _spawnZombie(playerPos, world) {
    const types = ['normal', 'blast', 'arrow', 'normal', 'blast', 'arrow'];
    const variant = types[this.spawnIndex % types.length];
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
      const zombie = new Zombie(x, z, model, animations, floorY, variant, this.nextNetId++);
      this.scene.add(zombie.mesh);
      this.zombies.push(zombie);
      return;
    }
  }
}
