import * as THREE from 'three';
import { clampToIsland, GAME_SETTINGS } from '../config/settings.js';
import { CharacterWeaponPose } from './CharacterWeaponPose.js';

const LOOP_ONCE_STATES = new Set(['Jump', 'Celebrate']);

/**
 * Playable 3D character with Blender animations and PUBG-style Health & 4-tier Boost Energy.
 */
export class Player {
  constructor(model = null, animations = []) {
    this.mesh = model || this._createFallbackMesh();
    this.velocity = new THREE.Vector3();
    this.onGround = true;

    this.maxHealth = GAME_SETTINGS.player.maxHealth;
    this.maxEnergy = GAME_SETTINGS.player.maxEnergy;
    this.maxOxygen = GAME_SETTINGS.player.maxOxygen;
    this.health = this.maxHealth;
    this.energy = GAME_SETTINGS.player.startEnergy;
    this.oxygen = this.maxOxygen;
    this.damageCooldown = 0;
    this.underwater = false;
    this.inDeepWater = false;
    this.dead = false;

    this.mixer = null;
    this.actions = {};
    this.currentState = null;
    this.celebrating = false;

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

  attachWeaponModels({ rifle = null, pistol = null, axe = null, pickaxe = null } = {}) {
    this.weaponModels.rifle = rifle || this._createFallbackGun(true);
    this.weaponModels.pistol = pistol || this._createFallbackGun(false);
    this.weaponModels.axe = axe || this._createFallbackTool(0x94a3b8);
    this.weaponModels.pickaxe = pickaxe || this._createFallbackTool(0x64748b);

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
    if (!animations || animations.length === 0) return;

    this.mixer = new THREE.AnimationMixer(this.mesh);
    for (const clip of animations) {
      const action = this.mixer.clipAction(clip);
      if (LOOP_ONCE_STATES.has(clip.name)) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
      }
      this.actions[clip.name] = action;
    }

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
    const { x, y, z } = GAME_SETTINGS.player.startPosition;
    this.mesh.position.set(x, y, z);
    this.mesh.rotation.set(0, 0, 0);
    this.velocity.set(0, 0, 0);
    this.onGround = true;
    this.health = this.maxHealth;
    this.energy = GAME_SETTINGS.player.startEnergy;
    this.oxygen = this.maxOxygen;
    this.damageCooldown = 0;
    this.underwater = false;
    this.inDeepWater = false;
    this.dead = false;
    this.celebrating = false;

    if (this.actions.Idle) {
      this._playState('Idle', 0);
    }
  }

  getBoostState() {
    if (this.energy <= 0) return { tier: 0, healPerSec: 0, speedBonus: 1.0 };
    if (this.energy <= 20) return { tier: 1, healPerSec: 1.0, speedBonus: 1.0 };
    if (this.energy <= 60) return { tier: 2, healPerSec: 2.0, speedBonus: 1.0 };
    if (this.energy <= 90) return { tier: 3, healPerSec: 3.0, speedBonus: 1.06 };
    return { tier: 4, healPerSec: 4.0, speedBonus: 1.1 };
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

  takeDamage(amount) {
    if (this.dead || this.damageCooldown > 0 || amount <= 0) return false;
    this.health = Math.max(0, this.health - amount);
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
    getMaxRadius = null
  ) {
    if (this.dead) return;

    const {
      moveSpeed,
      swimSpeed,
      sprintMultiplier,
      jumpSpeed,
      gravity,
      radius,
      boostDecayPerSec,
      oxygenDrainPerSec,
      oxygenRegenPerSec,
      drownDamagePerSec,
    } = GAME_SETTINGS.player;
    const { playBoundary, oceanLevel } = GAME_SETTINGS.world;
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

    // PUBG-style Boost Energy: decays over time, heals HP passively, boosts speed at Tier 3-4
    const boost = this.getBoostState();
    if (this.energy > 0) {
      this.heal(boost.healPerSec * dt, this.maxHealth);
      this.energy = Math.max(0, this.energy - boostDecayPerSec * dt);
    }

    const preFloorY = getFloorY ? getFloorY(this.mesh.position.x, this.mesh.position.z) : 0;
    this.inDeepWater = preFloorY < oceanLevel - 0.55;

    const sprinting = isMoving && input.isSprinting();
    const activeMoveSpeed = this.inDeepWater ? swimSpeed : moveSpeed;
    const baseSpeed = sprinting ? activeMoveSpeed * sprintMultiplier : activeMoveSpeed;
    const speed = baseSpeed * boost.speedBonus;

    if (input.isCelebratePressed() && this.onGround && !isMoving && !this.inDeepWater) {
      this.playCelebrate();
    }

    const moveDir = new THREE.Vector3();
    if (isMoving) {
      this.celebrating = false;
      const forwardVec = new THREE.Vector3(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
      const rightVec = new THREE.Vector3(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
      moveDir
        .addScaledVector(forwardVec, forward)
        .addScaledVector(rightVec, right)
        .normalize();

      this.mesh.rotation.y = aimLock ? cameraYaw : Math.atan2(-moveDir.x, -moveDir.z);
    } else if (aimLock) {
      this.mesh.rotation.y = cameraYaw;
    }

    const nextX = this.mesh.position.x + moveDir.x * speed * dt;
    const nextZ = this.mesh.position.z + moveDir.z * speed * dt;

    if (!this._collides(nextX, this.mesh.position.z, radius, obstacles)) {
      this.mesh.position.x = nextX;
    }
    if (!this._collides(this.mesh.position.x, nextZ, radius, obstacles)) {
      this.mesh.position.z = nextZ;
    }
    const maxRadius = getMaxRadius
      ? getMaxRadius(this.mesh.position.x, this.mesh.position.z)
      : playBoundary;
    const clamped = clampToIsland(this.mesh.position.x, this.mesh.position.z, maxRadius);
    this.mesh.position.x = clamped.x;
    this.mesh.position.z = clamped.z;

    const floorY = getFloorY ? getFloorY(this.mesh.position.x, this.mesh.position.z) : 0;
    this.inDeepWater = floorY < oceanLevel - 0.55;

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

    // Underwater Oxygen & Drowning check (head height = y + 1.42)
    const headY = this.mesh.position.y + 1.42;
    this.underwater = headY < oceanLevel;
    if (this.underwater) {
      this.oxygen = Math.max(0, this.oxygen - oxygenDrainPerSec * dt);
      if (this.oxygen <= 0) {
        this.health = Math.max(0, this.health - drownDamagePerSec * dt);
        if (this.health <= 0) {
          this.dead = true;
        }
      }
    } else {
      this.oxygen = Math.min(this.maxOxygen, this.oxygen + oxygenRegenPerSec * dt);
    }

    const movingBackward = isMoving && aimLock && forward < 0;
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
    });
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
        if (!this.onGround) {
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
          activeAction.timeScale =
            this.currentState === 'Run' ? dir * (sprinting ? 1.35 : 1.0) * speedBonus : 1.0;
        }

        this.mixer.update(dt);
      }
    }

    this._applyWeaponPose(reducedMotion ? 0 : dt);
  }

  _playState(name, fadeDuration = 0.14, forceRestart = false) {
    const nextAction = this.actions[name];
    if (!nextAction) return;

    const prevAction = this.currentState ? this.actions[this.currentState] : null;
    if (prevAction === nextAction && !forceRestart) return;

    nextAction.reset();
    if (prevAction && prevAction !== nextAction && fadeDuration > 0) {
      nextAction.play();
      prevAction.crossFadeTo(nextAction, fadeDuration, false);
    } else {
      if (prevAction && prevAction !== nextAction) {
        prevAction.stop();
      }
      nextAction.fadeIn(fadeDuration).play();
    }

    this.currentState = name;
  }

  _collides(x, z, playerRadius, obstacles) {
    for (const obstacle of obstacles) {
      if (obstacle.radius <= 0) continue;
      const dx = x - obstacle.x;
      const dz = z - obstacle.z;
      const minDist = playerRadius + obstacle.radius;
      if (dx * dx + dz * dz < minDist * minDist) {
        return true;
      }
    }
    return false;
  }
}
