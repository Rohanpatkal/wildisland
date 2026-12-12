import * as THREE from 'three';
import { defaultConfigManager } from '../core/ConfigManager.js';
import { clampToIsland } from '../lib/MathUtils.js';
import { BaseVehicle } from '../systems/vehicles/BaseVehicle.js';

/**
 * Drivable PUBG-style off-road buggy spawned in the Store Parking Bay upon purchase.
 */
export class Vehicle extends BaseVehicle {
  constructor(model = null, options = {}) {
    const configManager = options.configManager || defaultConfigManager;
    const spec = configManager.get('vehicles', 'buggy', {});

    super({
      configManager,
      radius: Number(spec.radius ?? 1.4),
      maxFuel: Number(spec.maxFuel ?? 100),
      maxHealth: Number(spec.maxHealth ?? 100),
      exitOffset: 2.0,
      nearDistance: 3.2,
      boundaryMargin: 1.2,
    });

    this.mesh = model || this._createFallbackMesh();
    this.mesh.visible = false;
    this.maxForwardSpeed = Number(spec.maxForwardSpeed ?? 20);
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

  update(dt, input, obstacles, getFloorY = null, getMaxRadius = null) {
    if (!this.owned) return;

    const { forward, right } = input.getMoveAxes();
    const limpFactor = Math.min(this.fuel <= 0 ? 0.35 : 1.0, this.health <= 0 ? 0.38 : 1.0);
    const maxForward = this.maxForwardSpeed * limpFactor;
    const maxReverse = -Math.max(4, maxForward * 0.45);
    const accel = maxForward * 1.3;

    if (Math.abs(this.speed) > 0.35) {
      const moveRatio = Math.min(1, Math.abs(this.speed) / Math.max(1, this.maxForwardSpeed));
      this.fuel = Math.max(0, this.fuel - 0.62 * (0.35 + 0.65 * moveRatio) * dt);
    }

    this.stepLongitudinalSpeed(dt, {
      forward,
      braking: input.isDown('Space'),
      maxForward,
      maxReverse,
      accel,
      reverseAccel: accel * 0.85,
      brake: 34,
      drag: 10,
    });

    if (Math.abs(this.speed) > 0.4 && right !== 0) {
      const steerDir = this.speed >= 0 ? -right : right;
      const speedFactor = Math.min(1, Math.abs(this.speed) / 6);
      this.yaw += steerDir * 2.2 * speedFactor * dt;
    }

    const vx = -Math.sin(this.yaw) * this.speed * dt;
    const vz = -Math.cos(this.yaw) * this.speed * dt;
    const boundary = Number(this.configManager.get('world', 'playBoundary', 29.8)) - this.boundaryMargin;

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
      ? getMaxRadius(this.mesh.position.x, this.mesh.position.z, this.boundaryMargin)
      : boundary;
    clampToIsland(this.mesh.position.x, this.mesh.position.z, maxR, this._clampedPos);
    this.mesh.position.x = this._clampedPos.x;
    this.mesh.position.z = this._clampedPos.z;
    if (getFloorY) {
      this.mesh.position.y = Math.max(-0.25, getFloorY(this.mesh.position.x, this.mesh.position.z));
    }

    this.mesh.rotation.y = this.yaw;
  }
}
