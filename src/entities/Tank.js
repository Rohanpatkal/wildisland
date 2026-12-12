import * as THREE from 'three';
import { defaultConfigManager } from '../core/ConfigManager.js';
import { clamp, clampToIsland, shortestAngleDiff } from '../lib/MathUtils.js';
import { BaseVehicle } from '../systems/vehicles/BaseVehicle.js';

/**
 * Drivable heavy battle tank with rotatable Blender turret and 120mm cannon muzzle.
 */
export class Tank extends BaseVehicle {
  constructor(model = null, options = {}) {
    const configManager = options.configManager || defaultConfigManager;
    const spec = configManager.get('vehicles', 'tank', {});

    super({
      configManager,
      radius: Number(spec.radius ?? 2.15),
      maxFuel: Number(spec.maxFuel ?? 100),
      maxHealth: Number(spec.maxHealth ?? 100),
      exitOffset: 2.8,
      nearDistance: 4.0,
      boundaryMargin: 1.8,
    });

    this.mesh = model || this._createFallbackMesh();
    this.mesh.visible = false;

    this.turret = this.mesh.getObjectByName('TankTurret') || null;
    this.muzzle = this.mesh.getObjectByName('TankMuzzle') || null;

    this.turretWorldYaw = 0;
    this.maxForwardSpeed = Number(spec.maxForwardSpeed ?? 13);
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

    if (Math.abs(this.speed) > 0.25) {
      const moveRatio = Math.min(1, Math.abs(this.speed) / Math.max(1, this.maxForwardSpeed));
      this.fuel = Math.max(0, this.fuel - 0.58 * (0.4 + 0.6 * moveRatio) * dt);
    }

    this.stepLongitudinalSpeed(dt, {
      forward,
      braking: input.isDown('Space'),
      maxForward,
      maxReverse,
      accel,
      reverseAccel: accel * 0.85,
      brake: 32,
      drag: 14,
    });

    if (right !== 0) {
      this.yaw += -right * 1.45 * dt;
    }

    const vx = -Math.sin(this.yaw) * this.speed * dt;
    const vz = -Math.cos(this.yaw) * this.speed * dt;
    const boundary = Number(this.configManager.get('world', 'playBoundary', 29.8)) - this.boundaryMargin;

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
      ? getMaxRadius(this.mesh.position.x, this.mesh.position.z, this.boundaryMargin)
      : boundary;
    clampToIsland(this.mesh.position.x, this.mesh.position.z, maxR, this._clampedPos);
    this.mesh.position.x = this._clampedPos.x;
    this.mesh.position.z = this._clampedPos.z;
    if (getFloorY) {
      this.mesh.position.y = Math.max(-0.25, getFloorY(this.mesh.position.x, this.mesh.position.z));
    }

    this.mesh.rotation.y = this.yaw;

    if (this.turret) {
      const diff = shortestAngleDiff(this.turretWorldYaw, aimYaw);
      const maxStep = 2.8 * dt;
      this.turretWorldYaw += clamp(diff, -maxStep, maxStep);
      this.turret.rotation.y = this.turretWorldYaw - this.yaw;
    }
  }
}
