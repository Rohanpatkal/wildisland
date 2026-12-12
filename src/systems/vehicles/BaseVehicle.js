import * as THREE from 'three';
import { defaultConfigManager } from '../../core/ConfigManager.js';
import { circleIntersectsObstacleXZ } from '../../lib/CollisionUtils.js';
import { clampToIsland } from '../../lib/MathUtils.js';

/**
 * Shared vehicle foundation providing fuel, health, repair, damage,
 * interaction range, island-clamped exit positioning, longitudinal physics, and XZ collision.
 */
export class BaseVehicle {
  constructor({
    configManager = defaultConfigManager,
    radius = 1.4,
    maxFuel = 100,
    maxHealth = 100,
    exitOffset = 2.0,
    nearDistance = 3.2,
    boundaryMargin = 1.2,
  } = {}) {
    this.configManager = configManager || defaultConfigManager;
    this.owned = false;
    this.mesh = null;
    this.speed = 0;
    this.yaw = 0;
    this.radius = radius;
    this.maxFuel = maxFuel;
    this.fuel = maxFuel;
    this.maxHealth = maxHealth;
    this.health = maxHealth;
    this.exitOffset = exitOffset;
    this.nearDistance = nearDistance;
    this.boundaryMargin = boundaryMargin;
    this._clampedPos = { x: 0, z: 0 };
  }

  refuel(amount = this.maxFuel) {
    if (this.fuel >= this.maxFuel || amount <= 0) return false;
    this.fuel = Math.min(this.maxFuel, this.fuel + amount);
    return true;
  }

  repair(amount = this.maxHealth) {
    if (this.health >= this.maxHealth || amount <= 0) return false;
    this.health = Math.min(this.maxHealth, this.health + amount);
    return true;
  }

  damageVehicle(amount = 0) {
    if (this.health <= 0 || amount <= 0) return 0;
    const before = this.health;
    this.health = Math.max(0, this.health - amount);
    return before - this.health;
  }

  isNear(pos, maxDist = this.nearDistance) {
    if (!this.owned || !this.mesh || !pos) return false;
    const dx = pos.x - this.mesh.position.x;
    const dz = pos.z - this.mesh.position.z;
    return dx * dx + dz * dz <= maxDist * maxDist;
  }

  getExitPosition(getMaxRadius = null) {
    const playBoundary = Number(this.configManager.get('world', 'playBoundary', 29.8));
    const sideX = -Math.cos(this.yaw) * this.exitOffset;
    const sideZ = Math.sin(this.yaw) * this.exitOffset;
    const tx = this.mesh.position.x + sideX;
    const tz = this.mesh.position.z + sideZ;
    const maxR = getMaxRadius ? getMaxRadius(tx, tz, 0.8) : playBoundary;
    clampToIsland(tx, tz, maxR, this._clampedPos);
    return new THREE.Vector3(this._clampedPos.x, 0, this._clampedPos.z);
  }

  stepLongitudinalSpeed(dt, { forward, braking, maxForward, maxReverse, accel, reverseAccel = accel * 0.85, brake, drag, overspeedDrag = drag }) {
    if (braking) {
      if (this.speed > 0) this.speed = Math.max(0, this.speed - brake * dt);
      else if (this.speed < 0) this.speed = Math.min(0, this.speed + brake * dt);
    } else if (forward > 0) {
      if (this.speed > maxForward) {
        this.speed = Math.max(maxForward, this.speed - overspeedDrag * dt);
      } else {
        this.speed = Math.min(maxForward, this.speed + accel * dt);
      }
    } else if (forward < 0) {
      this.speed = Math.max(maxReverse, this.speed - reverseAccel * dt);
    } else {
      if (this.speed > 0) this.speed = Math.max(0, this.speed - drag * dt);
      else if (this.speed < 0) this.speed = Math.min(0, this.speed + drag * dt);
    }
    return this.speed;
  }

  _collides(x, z, obstacles) {
    if (!Array.isArray(obstacles)) return false;
    for (let i = 0; i < obstacles.length; i += 1) {
      const obs = obstacles[i];
      if (!obs || (obs.radius !== undefined && obs.radius <= 0)) continue;
      if (circleIntersectsObstacleXZ(x, z, this.radius, obs)) {
        return true;
      }
    }
    return false;
  }
}
