import * as THREE from 'three';
import { clampToIsland, GAME_SETTINGS } from '../config/settings.js';

/**
 * Drivable PUBG-style off-road buggy spawned in the Store Parking Bay upon purchase.
 */
export class Vehicle {
  constructor(model = null) {
    this.mesh = model || this._createFallbackMesh();
    this.mesh.visible = false;
    this.owned = false;
    this.speed = 0;
    this.yaw = 0;
    this.radius = 1.4;
    this.maxForwardSpeed = GAME_SETTINGS.tuning.buggySpeed;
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
    this.maxForwardSpeed = Math.max(4, Number(speed) || 20);
  }

  _createFallbackMesh() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 0.9, 3.0),
      new THREE.MeshStandardMaterial({ color: 0x4d6b3c, roughness: 0.55 })
    );
    body.position.y = 0.65;
    body.castShadow = true;
    group.add(body);
    return group;
  }

  spawnInParking(x, z, yaw = 0) {
    this.owned = true;
    this.speed = 0;
    this.yaw = yaw;
    this.fuel = this.maxFuel;
    this.health = this.maxHealth;
    this.mesh.position.set(x, 0, z);
    this.mesh.rotation.set(0, yaw, 0);
    this.mesh.visible = true;
  }

  reset() {
    this.owned = false;
    this.speed = 0;
    this.yaw = 0;
    this.fuel = this.maxFuel;
    this.health = this.maxHealth;
    this.mesh.visible = false;
  }

  isNear(pos, maxDist = 3.2) {
    if (!this.owned) return false;
    const dx = pos.x - this.mesh.position.x;
    const dz = pos.z - this.mesh.position.z;
    return dx * dx + dz * dz <= maxDist * maxDist;
  }

  getExitPosition(getMaxRadius = null) {
    const sideX = -Math.cos(this.yaw) * 2.0;
    const sideZ = Math.sin(this.yaw) * 2.0;
    const tx = this.mesh.position.x + sideX;
    const tz = this.mesh.position.z + sideZ;
    const maxR = getMaxRadius ? getMaxRadius(tx, tz, 0.8) : GAME_SETTINGS.world.playBoundary;
    const clamped = clampToIsland(tx, tz, maxR);
    return new THREE.Vector3(clamped.x, 0, clamped.z);
  }

  update(dt, input, obstacles, getFloorY = null, getMaxRadius = null) {
    if (!this.owned) return;

    const { forward, right } = input.getMoveAxes();
    const limpFactor = Math.min(this.fuel <= 0 ? 0.35 : 1.0, this.health <= 0 ? 0.38 : 1.0);
    const maxForward = this.maxForwardSpeed * limpFactor;
    const maxReverse = -Math.max(4, maxForward * 0.45);
    const accel = maxForward * 1.3;
    const brake = 34;
    const drag = 10;

    if (Math.abs(this.speed) > 0.35) {
      const moveRatio = Math.min(1, Math.abs(this.speed) / Math.max(1, this.maxForwardSpeed));
      this.fuel = Math.max(0, this.fuel - 0.62 * (0.35 + 0.65 * moveRatio) * dt);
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

    if (Math.abs(this.speed) > 0.4 && right !== 0) {
      const steerDir = this.speed >= 0 ? -right : right;
      const speedFactor = Math.min(1, Math.abs(this.speed) / 6);
      this.yaw += steerDir * 2.2 * speedFactor * dt;
    }

    const vx = -Math.sin(this.yaw) * this.speed * dt;
    const vz = -Math.cos(this.yaw) * this.speed * dt;
    const boundary = GAME_SETTINGS.world.playBoundary - 1.2;

    const nextX = this.mesh.position.x + vx;
    const nextZ = this.mesh.position.z + vz;

    if (!this._collides(nextX, this.mesh.position.z, obstacles)) {
      this.mesh.position.x = nextX;
    } else {
      this.speed *= 0.25;
    }

    if (!this._collides(this.mesh.position.x, nextZ, obstacles)) {
      this.mesh.position.z = nextZ;
    } else {
      this.speed *= 0.25;
    }

    const maxR = getMaxRadius
      ? getMaxRadius(this.mesh.position.x, this.mesh.position.z, 1.2)
      : boundary;
    const clamped = clampToIsland(this.mesh.position.x, this.mesh.position.z, maxR);
    this.mesh.position.x = clamped.x;
    this.mesh.position.z = clamped.z;
    if (getFloorY) {
      this.mesh.position.y = Math.max(-0.25, getFloorY(this.mesh.position.x, this.mesh.position.z));
    }

    this.mesh.rotation.y = this.yaw;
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
