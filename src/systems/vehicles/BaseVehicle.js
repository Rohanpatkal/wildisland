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
      if (!obs || obs.ignoreVehicleCollision || (obs.radius !== undefined && obs.radius <= 0)) continue;
      if (circleIntersectsObstacleXZ(x, z, this.radius, obs)) {
        return true;
      }
    }
    return false;
  }

  _isWaterBlocked(x, z, getFloorY, minLandY) {
    if (!getFloorY) return false;
    const y = getFloorY(x, z, this.mesh ? this.mesh.position.y : 0);
    return y < minLandY;
  }

  /**
   * Resolves XZ vehicle translation against obstacles, coastline boundary, and ocean water
   * with slide-along axes and depenetration so vehicles never jam on rocks or drive into the sea.
   */
  resolveStepMovement(vx, vz, obstacles, getFloorY, getMaxRadius, boundary) {
    let curX = this.mesh.position.x;
    let curZ = this.mesh.position.z;
    const oceanLevel = Number(this.configManager.get('world', 'oceanLevel', -0.25));
    const minLandY = oceanLevel + 0.08;

    // If vehicle is slightly overlapping an obstacle (e.g. near edge clamp), gently depenetrate first
    if (Array.isArray(obstacles)) {
      for (let i = 0; i < obstacles.length; i += 1) {
        const obs = obstacles[i];
        if (!obs || obs.ignoreVehicleCollision || (obs.radius !== undefined && obs.radius <= 0)) continue;
        if (circleIntersectsObstacleXZ(curX, curZ, this.radius, obs)) {
          const dx = curX - obs.x;
          const dz = curZ - obs.z;
          const d = Math.hypot(dx, dz);
          const minDist = this.radius + (obs.radius ?? 0.7) + 0.04;
          if (d > 0.0001 && d < minDist) {
            const push = Math.min(0.25, minDist - d);
            const px = curX + (dx / d) * push;
            const pz = curZ + (dz / d) * push;
            if (!this._isWaterBlocked(px, pz, getFloorY, minLandY)) {
              curX = px;
              curZ = pz;
            }
          }
        }
      }
    }

    const nextX = curX + vx;
    const nextZ = curZ + vz;
    let collided = false;
    let blockedWater = false;

    if (this._isWaterBlocked(nextX, curZ, getFloorY, minLandY)) {
      blockedWater = true;
    } else if (!this._collides(nextX, curZ, obstacles)) {
      curX = nextX;
    } else {
      this.speed *= 0.25;
      collided = true;
    }

    if (this._isWaterBlocked(curX, nextZ, getFloorY, minLandY)) {
      blockedWater = true;
    } else if (!this._collides(curX, nextZ, obstacles)) {
      curZ = nextZ;
    } else {
      this.speed *= 0.25;
      collided = true;
    }

    const maxR = getMaxRadius
      ? getMaxRadius(curX, curZ, this.boundaryMargin)
      : boundary;
    clampToIsland(curX, curZ, maxR, this._clampedPos);
    let finalX = this._clampedPos.x;
    let finalZ = this._clampedPos.z;

    if (this._isWaterBlocked(finalX, finalZ, getFloorY, minLandY)) {
      // Keep on dry land if clamp shifted onto shallow/water edge
      if (!this._isWaterBlocked(this.mesh.position.x, this.mesh.position.z, getFloorY, minLandY)) {
        finalX = this.mesh.position.x;
        finalZ = this.mesh.position.z;
      }
      blockedWater = true;
    }

    if (blockedWater) {
      this.speed *= 0.2;
    }

    this.mesh.position.x = finalX;
    this.mesh.position.z = finalZ;
    return collided;
  }
}

/**
 * Computes the local seat offset relative to a vehicle's SeatBase node (when present).
 * @param {THREE.Object3D} mesh
 * @param {THREE.Vector3} defaultPos
 * @returns {{ seatNode: THREE.Object3D | null, seatLocalPos: THREE.Vector3 }}
 */
export function computeSeatLocalOffset(mesh, defaultPos) {
  const seatNode = mesh?.getObjectByName?.('SeatBase') || null;
  const seatLocalPos = defaultPos.clone();
  if (seatNode?.geometry) {
    seatNode.geometry.computeBoundingBox();
    const bb = seatNode.geometry.boundingBox;
    if (bb) {
      seatLocalPos.set(
        (bb.min.x + bb.max.x) * 0.5,
        bb.max.y,
        (bb.min.z + bb.max.z) * 0.5
      );
    }
  }
  return { seatNode, seatLocalPos };
}

/**
 * Wraps matching tire/rim pairs into steerable knuckles and spin pivots, plus rigs SteeringWheel.
 * @param {THREE.Object3D} mesh
 */
export function rigVehicleControls(mesh) {
  const frontKnuckles = [];
  const frontWheelSpins = [];
  const rearKnuckles = [];
  const rearWheelSpins = [];
  let steeringWheelPivot = null;

  const wrapWheelPair = (tireName, rimName) => {
    const tire = mesh?.getObjectByName?.(tireName);
    const rim = mesh?.getObjectByName?.(rimName);
    if (!tire || !tire.parent) return null;

    const parent = tire.parent;
    const hubPos = tire.position.clone();
    const knuckle = new THREE.Group();
    knuckle.position.copy(hubPos);

    const spin = new THREE.Group();
    knuckle.add(spin);
    parent.add(knuckle);

    tire.position.set(0, 0, 0);
    spin.add(tire);
    if (rim) {
      rim.position.sub(hubPos);
      spin.add(rim);
    }
    return { knuckle, spin };
  };

  for (const side of ['-1', '1']) {
    const front = wrapWheelPair(`FrontTire_${side}`, `FrontRim_${side}`);
    if (front) {
      frontKnuckles.push(front.knuckle);
      frontWheelSpins.push(front.spin);
    }
    const rear = wrapWheelPair(`RearTire_${side}`, `RearRim_${side}`);
    if (rear) {
      rearKnuckles.push(rear.knuckle);
      rearWheelSpins.push(rear.spin);
    }
  }

  const sw = mesh?.getObjectByName?.('SteeringWheel');
  if (sw && sw.parent) {
    const parent = sw.parent;
    const pivot = new THREE.Group();
    pivot.position.copy(sw.position);
    pivot.quaternion.copy(sw.quaternion);
    parent.add(pivot);

    const roller = new THREE.Group();
    pivot.add(roller);

    const pivotInv = pivot.quaternion.clone().invert();
    for (const partName of ['SteeringWheel', 'SteeringSpoke_0', 'SteeringSpoke_1']) {
      const part = mesh.getObjectByName(partName);
      if (!part) continue;
      part.position.sub(pivot.position);
      part.quaternion.premultiply(pivotInv);
      roller.add(part);
    }
    steeringWheelPivot = roller;
  }

  return {
    frontKnuckles,
    frontWheelSpins,
    rearKnuckles,
    rearWheelSpins,
    steeringWheelPivot,
  };
}
