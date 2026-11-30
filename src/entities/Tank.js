import * as THREE from 'three';
import { clampToIsland, GAME_SETTINGS } from '../config/settings.js';

function shortestAngleDiff(from, to) {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

/**
 * Drivable heavy battle tank with rotatable Blender turret and 120mm cannon muzzle.
 */
export class Tank {
  constructor(model = null) {
    this.mesh = model || this._createFallbackMesh();
    this.mesh.visible = false;

    this.turret = this.mesh.getObjectByName('TankTurret') || null;
    this.muzzle = this.mesh.getObjectByName('TankMuzzle') || null;

    this.owned = false;
    this.speed = 0;
    this.yaw = 0;
    this.turretWorldYaw = 0;
    this.radius = 2.15;
    this.maxForwardSpeed = GAME_SETTINGS.tuning.tankSpeed;
    this.fuel = 100;
    this.maxFuel = 100;
    this.health = 100;
    this.maxHealth = 100;
  }

  refuel(amount = 100) {
    if (this.fuel >= this.maxFuel) return false;
    this.fuel = Math.min(this.maxFuel, this.fuel + amount);
    return true;
  }

  repair(amount = 100) {
    if (this.health >= this.maxHealth) return false;
    this.health = Math.min(this.maxHealth, this.health + amount);
    return true;
  }

  damageVehicle(amount = 0) {
    if (this.health <= 0 || amount <= 0) return 0;
    const before = this.health;
    this.health = Math.max(0, this.health - amount);
    return before - this.health;
  }

  setMaxSpeed(speed) {
    this.maxForwardSpeed = Math.max(3, Number(speed) || 13);
  }

  _createFallbackMesh() {
    const group = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 1.0, 4.0),
      new THREE.MeshStandardMaterial({ color: 0x3f4e32, roughness: 0.6 })
    );
    hull.position.y = 0.5;
    hull.castShadow = true;

    const turret = new THREE.Group();
    turret.name = 'TankTurret';
    const turretBox = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.6, 2.0),
      new THREE.MeshStandardMaterial({ color: 0x334028, roughness: 0.55 })
    );
    turretBox.position.y = 1.35;
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.1, 0.1, 2.2, 10),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4 })
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 1.35, -2.0);
    const muzzle = new THREE.Object3D();
    muzzle.name = 'TankMuzzle';
    muzzle.position.set(0, 1.35, -3.2);

    turret.add(turretBox, barrel, muzzle);
    group.add(hull, turret);
    return group;
  }

  spawnInParking(x, z, yaw = 0) {
    this.owned = true;
    this.speed = 0;
    this.yaw = yaw;
    this.turretWorldYaw = yaw;
    this.fuel = this.maxFuel;
    this.health = this.maxHealth;
    this.mesh.position.set(x, 0, z);
    this.mesh.rotation.set(0, yaw, 0);
    if (this.turret) {
      this.turret.rotation.y = 0;
    }
    this.mesh.visible = true;
  }

  reset() {
    this.owned = false;
    this.speed = 0;
    this.yaw = 0;
    this.turretWorldYaw = 0;
    this.fuel = this.maxFuel;
    this.health = this.maxHealth;
    this.mesh.visible = false;
  }

  isNear(pos, maxDist = 4.0) {
    if (!this.owned) return false;
    const dx = pos.x - this.mesh.position.x;
    const dz = pos.z - this.mesh.position.z;
    return dx * dx + dz * dz <= maxDist * maxDist;
  }

  getExitPosition(getMaxRadius = null) {
    const sideX = -Math.cos(this.yaw) * 2.8;
    const sideZ = Math.sin(this.yaw) * 2.8;
    const tx = this.mesh.position.x + sideX;
    const tz = this.mesh.position.z + sideZ;
    const maxR = getMaxRadius ? getMaxRadius(tx, tz, 0.8) : GAME_SETTINGS.world.playBoundary;
    const clamped = clampToIsland(tx, tz, maxR);
    return new THREE.Vector3(clamped.x, 0, clamped.z);
  }

  getMuzzleWorldPosition(out = new THREE.Vector3()) {
    this.mesh.updateMatrixWorld(true);
    if (this.muzzle) {
      this.muzzle.getWorldPosition(out);
    } else {
      out.set(this.mesh.position.x, 1.45, this.mesh.position.z);
    }
    return out;
  }

  update(dt, input, aimYaw, obstacles, getFloorY = null, getMaxRadius = null) {
    if (!this.owned) return;

    const { forward, right } = input.getMoveAxes();
    const limpFactor = Math.min(this.fuel <= 0 ? 0.35 : 1.0, this.health <= 0 ? 0.38 : 1.0);
    const maxForward = this.maxForwardSpeed * limpFactor;
    const maxReverse = -Math.max(3, maxForward * 0.54);
    const accel = maxForward * 1.38;
    const brake = 32;
    const drag = 14;

    if (Math.abs(this.speed) > 0.25) {
      const moveRatio = Math.min(1, Math.abs(this.speed) / Math.max(1, this.maxForwardSpeed));
      this.fuel = Math.max(0, this.fuel - 0.58 * (0.4 + 0.6 * moveRatio) * dt);
    }

    if (input.isDown('Space')) {
      if (this.speed > 0) this.speed = Math.max(0, this.speed - brake * dt);
      else if (this.speed < 0) this.speed = Math.min(0, this.speed + brake * dt);
    } else if (forward > 0) {
      this.speed = Math.min(maxForward, this.speed + accel * dt);
    } else if (forward < 0) {
      this.speed = Math.max(maxReverse, this.speed - accel * 0.85 * dt);
    } else {
      if (this.speed > 0) this.speed = Math.max(0, this.speed - drag * dt);
      else if (this.speed < 0) this.speed = Math.min(0, this.speed + drag * dt);
    }

    // Tanks can pivot-turn in place using treads
    if (right !== 0) {
      this.yaw += -right * 1.45 * dt;
    }

    const vx = -Math.sin(this.yaw) * this.speed * dt;
    const vz = -Math.cos(this.yaw) * this.speed * dt;
    const boundary = GAME_SETTINGS.world.playBoundary - 1.8;

    const nextX = this.mesh.position.x + vx;
    const nextZ = this.mesh.position.z + vz;

    if (!this._collides(nextX, this.mesh.position.z, obstacles)) {
      this.mesh.position.x = nextX;
    } else {
      this.speed *= 0.2;
    }

    if (!this._collides(this.mesh.position.x, nextZ, obstacles)) {
      this.mesh.position.z = nextZ;
    } else {
      this.speed *= 0.2;
    }

    const maxR = getMaxRadius
      ? getMaxRadius(this.mesh.position.x, this.mesh.position.z, 1.8)
      : boundary;
    const clamped = clampToIsland(this.mesh.position.x, this.mesh.position.z, maxR);
    this.mesh.position.x = clamped.x;
    this.mesh.position.z = clamped.z;
    if (getFloorY) {
      this.mesh.position.y = Math.max(-0.25, getFloorY(this.mesh.position.x, this.mesh.position.z));
    }

    this.mesh.rotation.y = this.yaw;

    // Smoothly slew turret toward player's aim yaw
    if (this.turret) {
      const diff = shortestAngleDiff(this.turretWorldYaw, aimYaw);
      const maxStep = 2.8 * dt;
      this.turretWorldYaw += THREE.MathUtils.clamp(diff, -maxStep, maxStep);
      this.turret.rotation.y = this.turretWorldYaw - this.yaw;
    }
  }

  _collides(x, z, obstacles) {
    for (const obs of obstacles) {
      if (obs.radius <= 0) continue;
      const dx = x - obs.x;
      const dz = z - obs.z;
      const minDist = this.radius + obs.radius;
      if (dx * dx + dz * dz < minDist * minDist) {
        return true;
      }
    }
    return false;
  }
}
