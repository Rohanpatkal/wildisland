import * as THREE from 'three';
import { defaultConfigManager } from '../core/ConfigManager.js';
import { bindAnimationClips, playClipState } from '../lib/AnimationUtils.js';
import { circleIntersectsObstacleXZ } from '../lib/CollisionUtils.js';
import { clampToIsland } from '../lib/MathUtils.js';
import { SurvivalSystem } from '../systems/player/SurvivalSystem.js';
import { CharacterWeaponPose } from './CharacterWeaponPose.js';

const LOOP_ONCE_STATES = new Set(['Jump', 'Celebrate']);

/**
 * Playable 3D character with shared Blender animations, collision, and Survival vitals.
 */
export class Player {
  constructor(model = null, animations = [], options = {}) {
    const configManager = options.configManager || defaultConfigManager;
    const survivalCfg = configManager.getDomain('survival');

    this.configManager = configManager;
    this.survival = options.survivalSystem || new SurvivalSystem({ configManager });
    this.mesh = model || this._createFallbackMesh();
    this.velocity = new THREE.Vector3();
    this.onGround = true;

    this.maxHealth = Number(survivalCfg.maxHealth ?? 100);
    this.maxEnergy = Number(survivalCfg.maxEnergy ?? 100);
    this.maxOxygen = Number(survivalCfg.maxOxygen ?? 100);
    this.health = this.maxHealth;
    this.energy = Number(survivalCfg.startEnergy ?? 25);
    this.oxygen = this.maxOxygen;
    this.armor = 0;
    this.maxArmor = 0;
    this.armorLevel = 0;
    this.damageCooldown = 0;
    this.underwater = false;
    this.inDeepWater = false;
    this.inSwimWater = false;
    this.dead = false;

    this.animRig = { mixer: null, actions: {}, currentState: null };
    this.mixer = null;
    this.actions = {};
    this.currentState = null;
    this.celebrating = false;

    this._moveDir = { x: 0, z: 0 };
    this._clampedPos = { x: 0, z: 0 };

    this.weaponMount = new THREE.Group();
    this.poseController = new CharacterWeaponPose(this.mesh, this.weaponMount);

    this.weaponModels = {};
    this.equippedWeaponId = null;
    this.aimPitch = 0;
    this.swingTimer = 0;
    this.swingDuration = 0.34;
    this.recoilTimer = 0;
    this.recoilDuration = 0.12;
    this._wasMuzzleFlash = false;

    const flashGeo = new THREE.SphereGeometry(0.11, 8, 8);
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    this.muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
    this.muzzleFlash.visible = false;
    this.weaponMount.add(this.muzzleFlash);

    this._setupAnimations(animations);
    this.reset();
  }

  attachWeaponModels({ rifle = null, pistol = null, axe = null, pickaxe = null, hoe = null, wateringcan = null, sickle = null, hammer = null } = {}) {
    this.weaponModels.rifle = rifle || this._createFallbackGun(true);
    this.weaponModels.pistol = pistol || this._createFallbackGun(false);
    this.weaponModels.axe = axe || this._createFallbackTool(0x94a3b8);
    this.weaponModels.pickaxe = pickaxe || this._createFallbackTool(0x64748b);
    this.weaponModels.hoe = hoe || this._createFallbackTool(0xa16207);
    this.weaponModels.wateringcan = wateringcan || this._createFallbackTool(0x14b8a6);
    this.weaponModels.sickle = sickle || this._createFallbackTool(0xcbd5e1);
    this.weaponModels.hammer = hammer || this._createFallbackTool(0xd97706);

    for (const model of Object.values(this.weaponModels)) {
      model.visible = false;
      this.weaponMount.add(model);
    }
  }

  _createFallbackTool(color) {
    const geo = new THREE.BoxGeometry(0.06, 0.06, 0.65);
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.4 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 0, -0.25);
    return mesh;
  }

  _createFallbackGun(isRifle) {
    const geo = new THREE.BoxGeometry(0.06, 0.08, isRifle ? 0.72 : 0.32);
    const mat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4 });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, 0, isRifle ? -0.22 : -0.1);
    return mesh;
  }

  setEquippedWeapon(itemId) {
    this.equippedWeaponId = itemId || null;
    for (const [id, model] of Object.entries(this.weaponModels)) {
      model.visible = id === this.equippedWeaponId;
    }
    this.poseController.syncWeaponMountGrip(this.equippedWeaponId);
    if (itemId === 'rifle') {
      this.muzzleFlash.position.set(0, 0.03, -0.74);
    } else if (itemId === 'pistol') {
      this.muzzleFlash.position.set(0, 0.04, -0.28);
    }
  }

  triggerToolSwing() {
    this.swingTimer = this.swingDuration;
  }

  triggerFireRecoil() {
    this.recoilDuration = this.equippedWeaponId === 'pistol' ? 0.14 : 0.11;
    this.recoilTimer = this.recoilDuration;
  }

  setMuzzleFlash(active) {
    const next = Boolean(
      active && (this.equippedWeaponId === 'rifle' || this.equippedWeaponId === 'pistol')
    );
    if (next && !this._wasMuzzleFlash) {
      this.triggerFireRecoil();
    }
    this._wasMuzzleFlash = next;
    this.muzzleFlash.visible = next;
  }

  setAimPitch(pitch) {
    this.aimPitch = pitch || 0;
    this._applyWeaponPose(0);
  }

  getMuzzleWorldPosition(out = new THREE.Vector3()) {
    this.mesh.updateMatrixWorld(true);
    this.muzzleFlash.getWorldPosition(out);
    return out;
  }

  _setupAnimations(animations) {
    this.animRig = bindAnimationClips(this.mesh, animations, LOOP_ONCE_STATES);
    this.mixer = this.animRig.mixer;
    this.actions = this.animRig.actions;
    this.currentState = this.animRig.currentState;
    if (!this.mixer) return;

    this.mixer.addEventListener('finished', (event) => {
      if (event.action === this.actions.Celebrate) {
        this.celebrating = false;
      }
    });
  }

  _createFallbackMesh() {
    const group = new THREE.Group();

    const bodyGeo = new THREE.CapsuleGeometry(0.45, 0.9, 8, 16);
    const bodyMat = new THREE.MeshStandardMaterial({
      color: 0x3b82f6,
      roughness: 0.45,
    });
    const body = new THREE.Mesh(bodyGeo, bodyMat);
    body.position.y = 0.9;
    body.castShadow = true;
    body.receiveShadow = true;

    const visorGeo = new THREE.BoxGeometry(0.5, 0.2, 0.25);
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0xfef08a,
      roughness: 0.2,
    });
    const visor = new THREE.Mesh(visorGeo, visorMat);
    visor.position.set(0, 1.25, -0.38);

    group.add(body, visor);
    return group;
  }

  reset() {
    const playerCfg = this.configManager.getDomain('player');
    const survivalCfg = this.configManager.getDomain('survival');
    const { x, y, z } = playerCfg.startPosition || { x: 0, y: 0, z: 0 };
    this.mesh.position.set(x, y, z);
    this.mesh.rotation.set(0, 0, 0);
    this.velocity.set(0, 0, 0);
    this.onGround = true;
    this.health = this.maxHealth;
    this.energy = Number(survivalCfg.startEnergy ?? 25);
    this.oxygen = this.maxOxygen;
    this.armor = 0;
    this.maxArmor = 0;
    this.armorLevel = 0;
    this.damageCooldown = 0;
    this.underwater = false;
    this.inDeepWater = false;
    this.inSwimWater = false;
    this.dead = false;
    this.celebrating = false;

    if (this.actions.Idle) {
      this._playState('Idle', 0);
    }
  }

  getBoostState() {
    return this.survival.getBoostState(this.energy);
  }

  heal(amount, maxCap = this.maxHealth) {
    const cap = Math.min(this.maxHealth, maxCap);
    if (this.health >= cap) return 0;
    const before = this.health;
    this.health = Math.min(cap, this.health + amount);
    return this.health - before;
  }

  restoreEnergy(amount) {
    if (this.energy >= this.maxEnergy) return 0;
    const before = this.energy;
    this.energy = Math.min(this.maxEnergy, this.energy + amount);
    return this.energy - before;
  }

  equipArmor(level = 1, maxArmor = 50) {
    const lv = Math.max(1, Math.min(3, Math.floor(Number(level) || 1)));
    const cap = Math.max(1, Math.round(Number(maxArmor) || (lv === 3 ? 140 : lv === 2 ? 90 : 50)));
    this.armorLevel = lv;
    this.maxArmor = cap;
    this.armor = cap;
    return { level: this.armorLevel, armor: this.armor, maxArmor: this.maxArmor };
  }

  getArmorReduction() {
    if (this.armor <= 0 || this.armorLevel <= 0) return 0;
    if (this.armorLevel >= 3) return 0.58;
    if (this.armorLevel === 2) return 0.42;
    return 0.25;
  }

  takeDamage(amount, { bypassArmor = false } = {}) {
    if (this.dead || this.damageCooldown > 0 || amount <= 0) return false;
    let remaining = Number(amount) || 0;
    if (!bypassArmor && this.armor > 0 && this.armorLevel > 0) {
      const reduction = this.getArmorReduction();
      const desiredAbsorb = Math.min(remaining - 1, Math.max(1, Math.round(remaining * reduction)));
      const absorbed = Math.min(this.armor, Math.max(0, desiredAbsorb));
      this.armor = Math.max(0, this.armor - absorbed);
      remaining = Math.max(1, Math.round(remaining - absorbed));
      if (this.armor <= 0) {
        this.armorLevel = 0;
        this.maxArmor = 0;
      }
    }
    this.health = Math.max(0, this.health - remaining);
    this.damageCooldown = 0.85;
    if (this.health <= 0) {
      this.dead = true;
    }
    return true;
  }

  playCelebrate() {
    if (!this.actions.Celebrate) return;
    this.celebrating = true;
    this._playState('Celebrate', 0.1, true);
  }

  update(
    dt,
    input,
    cameraYaw,
    obstacles,
    reducedMotion = false,
    aimLock = false,
    getFloorY = null,
    getMaxRadius = null,
    clampBarrier = null
  ) {
    if (this.dead) return;

    const playerCfg = this.configManager.getDomain('player');
    const worldCfg = this.configManager.getDomain('world');
    const moveSpeed = Number(playerCfg.moveSpeed ?? 9);
    const swimSpeed = Number(playerCfg.swimSpeed ?? 5.4);
    const sprintMultiplier = Number(playerCfg.sprintMultiplier ?? 1.45);
    const jumpSpeed = Number(playerCfg.jumpSpeed ?? 9.5);
    const gravity = Number(playerCfg.gravity ?? 24);
    const radius = Number(playerCfg.radius ?? 0.6);
    const playBoundary = Number(worldCfg.playBoundary ?? 29.8);
    const oceanLevel = Number(worldCfg.oceanLevel ?? -0.26);

    const { forward, right } = input.getMoveAxes();
    const isMoving = forward !== 0 || right !== 0;

    if (this.damageCooldown > 0) {
      this.damageCooldown = Math.max(0, this.damageCooldown - dt);
    }
    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
    }
    if (this.recoilTimer > 0) {
      this.recoilTimer = Math.max(0, this.recoilTimer - dt);
    }

    const boost = this.survival.getBoostState(this.energy);

    const prevX = this.mesh.position.x;
    const prevZ = this.mesh.position.z;
    const curY = this.mesh.position.y;
    const preFloorY = getFloorY ? getFloorY(prevX, prevZ, curY) : 0;
    this.inDeepWater = preFloorY < oceanLevel - 0.72;

    const sprinting = isMoving && input.isSprinting();
    const activeMoveSpeed = this.inDeepWater ? swimSpeed : moveSpeed;
    const baseSpeed = sprinting ? activeMoveSpeed * sprintMultiplier : activeMoveSpeed;
    const speed = baseSpeed * boost.speedBonus;

    if (input.isCelebratePressed() && this.onGround && !isMoving && !this.inDeepWater) {
      this.playCelebrate();
    }

    let dirX = 0;
    let dirZ = 0;
    if (isMoving) {
      this.celebrating = false;
      const sinY = Math.sin(cameraYaw);
      const cosY = Math.cos(cameraYaw);
      const rawX = -sinY * forward + cosY * right;
      const rawZ = -cosY * forward - sinY * right;
      const len = Math.hypot(rawX, rawZ);
      if (len > 1e-6) {
        dirX = rawX / len;
        dirZ = rawZ / len;
      }

      this.mesh.rotation.y = aimLock ? cameraYaw : Math.atan2(-dirX, -dirZ);
    } else if (aimLock) {
      this.mesh.rotation.y = cameraYaw;
    }

    this._moveDir.x = dirX;
    this._moveDir.z = dirZ;

    const nextX = prevX + dirX * speed * dt;
    const nextZ = prevZ + dirZ * speed * dt;
    const maxStepUp = 0.78;

    const canMoveX =
      !this._collides(nextX, this.mesh.position.z, radius, obstacles, curY) &&
      (!getFloorY || getFloorY(nextX, this.mesh.position.z, curY) - curY <= maxStepUp);
    if (canMoveX) {
      this.mesh.position.x = nextX;
    }

    const canMoveZ =
      !this._collides(this.mesh.position.x, nextZ, radius, obstacles, curY) &&
      (!getFloorY || getFloorY(this.mesh.position.x, nextZ, curY) - curY <= maxStepUp);
    if (canMoveZ) {
      this.mesh.position.z = nextZ;
    }

    if (clampBarrier) {
      const guarded = clampBarrier(prevX, prevZ, curY, this.mesh.position.x, this.mesh.position.z, this.onGround);
      this.mesh.position.x = guarded.x;
      this.mesh.position.z = guarded.z;
    }

    const maxRadius = getMaxRadius
      ? getMaxRadius(this.mesh.position.x, this.mesh.position.z)
      : playBoundary;
    clampToIsland(this.mesh.position.x, this.mesh.position.z, maxRadius, this._clampedPos);
    this.mesh.position.x = this._clampedPos.x;
    this.mesh.position.z = this._clampedPos.z;

    const floorY = getFloorY ? getFloorY(this.mesh.position.x, this.mesh.position.z, curY) : 0;
    this.inDeepWater = floorY < oceanLevel - 0.72;
    this.inSwimWater = floorY < oceanLevel - 0.68;

    if (this.inDeepWater) {
      // Swimming & diving: Space swims up toward surface to breathe; otherwise slowly sink along deep ocean floor
      const swimSurfaceY = oceanLevel - 0.95;
      if (input.isDown('Space')) {
        this.velocity.y = 6.2;
        this.onGround = false;
      } else {
        this.velocity.y = Math.max(-2.6, this.velocity.y - 4.5 * dt);
      }
      this.mesh.position.y = Math.min(swimSurfaceY, this.mesh.position.y + this.velocity.y * dt);
      if (this.mesh.position.y <= floorY) {
        this.mesh.position.y = floorY;
        this.velocity.y = 0;
        this.onGround = true;
      }
    } else {
      if (this.onGround && input.isJumpPressed()) {
        this.velocity.y = jumpSpeed;
        this.onGround = false;
        this.celebrating = false;
        this._playState('Jump', 0.08, true);
      }

      this.velocity.y -= gravity * dt;
      this.mesh.position.y += this.velocity.y * dt;

      if (this.mesh.position.y <= floorY) {
        this.mesh.position.y = floorY;
        this.velocity.y = 0;
        this.onGround = true;
      } else if (this.mesh.position.y > floorY + 0.15 && this.velocity.y <= 0 && this.onGround) {
        this.mesh.position.y = Math.max(floorY, this.mesh.position.y - 6.0 * dt);
      }
    }

    // Head height = y + 1.42: resolve Boost Energy regen/decay & Oxygen/Drowning via SurvivalSystem
    const headY = this.mesh.position.y + 1.42;
    this.underwater = headY < oceanLevel;
    this.survival.stepBoostAndOxygen(this, this.underwater, dt);

    const movingBackward = isMoving && aimLock && forward < 0;
    this._isSprintingRiflePose = isMoving && sprinting && !aimLock && !this.inDeepWater;
    this._updateAnimation(dt, isMoving, sprinting, boost.speedBonus, reducedMotion, movingBackward);
  }

  _applyWeaponPose(dt = 0) {
    this.poseController.apply({
      dt,
      equippedId: this.equippedWeaponId,
      aimPitch: this.aimPitch,
      swingTimer: this.swingTimer,
      swingDuration: this.swingDuration,
      recoilTimer: this.recoilTimer,
      recoilDuration: this.recoilDuration,
      celebrating: this.celebrating,
      sprinting: Boolean(this._isSprintingRiflePose),
    });
  }

  /**
   * Places and animates the player sitting on the tractor driver seat holding the steering wheel.
   * @param {THREE.Vector3} seatWorldPos
   * @param {number} yaw
   * @param {number} steerAngle
   */
  setSeatedDrivingPose(seatWorldPos, yaw, steerAngle = 0) {
    if (!seatWorldPos) return;
    this.mesh.position.set(seatWorldPos.x, seatWorldPos.y - 0.78, seatWorldPos.z);
    this.mesh.rotation.set(0, yaw, 0);
    if (this.mixer) {
      if (this.currentState !== 'Idle' && this.actions.Idle) {
        this._playState('Idle', 0);
      }
      this.mixer.setTime(0);
    }
    this.poseController.applyDrivingPose(steerAngle);
  }

  clearDrivingPose() {
    this.poseController.clearDrivingPose();
    if (this.mixer && this.actions.Idle) {
      this._playState('Idle', 0);
    }
  }

  _updateAnimation(dt, isMoving, sprinting, speedBonus, reducedMotion, movingBackward = false) {
    if (this.mixer) {
      if (reducedMotion) {
        if (this.currentState !== 'Idle' && this.actions.Idle) {
          this._playState('Idle', 0);
        }
        this.mixer.setTime(0);
      } else {
        let nextState = 'Idle';
        if ((this.inDeepWater || this.inSwimWater) && this.actions.Swim) {
          nextState = 'Swim';
        } else if (!this.onGround) {
          nextState = this.velocity.y > -0.6 ? 'Jump' : 'Fall';
        } else if (this.celebrating) {
          nextState = 'Celebrate';
        } else if (isMoving) {
          nextState = 'Run';
        }

        if (nextState !== this.currentState) {
          this._playState(nextState, 0.14, nextState === 'Jump' || nextState === 'Celebrate');
        }

        const activeAction = this.actions[this.currentState];
        if (activeAction) {
          const dir = movingBackward ? -1 : 1;
          if (this.currentState === 'Swim') {
            activeAction.timeScale = isMoving ? (sprinting ? 1.45 : 1.15) * speedBonus : 0.48;
          } else {
            activeAction.timeScale =
              this.currentState === 'Run' ? dir * (sprinting ? 1.35 : 1.0) * speedBonus : 1.0;
          }
        }

        this.mixer.update(dt);
      }
    }

    this._applyWeaponPose(reducedMotion ? 0 : dt);
  }

  _playState(name, fadeDuration = 0.14, forceRestart = false) {
    if (playClipState(this.animRig, name, fadeDuration, forceRestart)) {
      this.currentState = this.animRig.currentState;
    }
  }

  _collides(x, z, playerRadius, obstacles, curY = 0) {
    if (!Array.isArray(obstacles)) return false;
    for (let i = 0; i < obstacles.length; i += 1) {
      const obstacle = obstacles[i];
      if (!obstacle) continue;
      if (obstacle.radius !== undefined && obstacle.radius <= 0) continue;
      if (obstacle.rockTopY !== undefined && curY >= obstacle.rockTopY - 0.50) continue;
      if (circleIntersectsObstacleXZ(x, z, playerRadius, obstacle)) {
        return true;
      }
    }
    return false;
  }
}
