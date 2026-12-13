import * as THREE from 'three';
import { defaultConfigManager } from '../core/ConfigManager.js';
import { clamp, lerp } from '../lib/MathUtils.js';
import { BaseVehicle, computeSeatLocalOffset, rigVehicleControls } from '../systems/vehicles/BaseVehicle.js';
import { enhanceMachineryMaterials } from '../systems/vehicles/FarmEquipment.js';

/**
 * Self-propelled Combine Harvester extending BaseVehicle with a spinning front HeaderReel,
 * rear-wheel steering, onboard wheat grain hopper, and wide-swath harvesting.
 */
export class Harvester extends BaseVehicle {
  constructor(model = null, options = {}) {
    const configManager = options.configManager || defaultConfigManager;
    const variant = options.variant || 'harvester';
    const spec = configManager.get('vehicles', variant, {});

    super({
      configManager,
      radius: Number(options.radius ?? spec.radius ?? 1.75),
      maxFuel: Number(options.maxFuel ?? spec.maxFuel ?? 360),
      maxHealth: Number(options.maxHealth ?? spec.maxHealth ?? 150),
      exitOffset: 2.45,
      nearDistance: 3.6,
      boundaryMargin: 1.8,
    });

    this.id = options.id || variant;
    this.variant = variant;
    this.displayName = options.displayName || spec.name || 'Compact Harvester';
    this.maxForwardSpeed = Number(options.maxForwardSpeed ?? spec.maxForwardSpeed ?? 4.2);
    this.workSpeedFactor = Number(options.workSpeedFactor ?? spec.workSpeedFactor ?? 0.75);
    this.hopperCapacity = Math.max(8, Math.floor(Number(options.hopperCapacity ?? spec.hopperCapacity ?? 32)));
    this.cutWidth = Number(options.cutWidth ?? spec.cutWidth ?? 2.2);
    this.cutRadius = Number(options.cutRadius ?? spec.cutRadius ?? this.cutWidth * 0.65);
    this.bonusSeedChance = Math.max(0, Number(options.bonusSeedChance ?? spec.bonusSeedChance ?? 0));

    this.mesh = model || this._createFallbackMesh();
    enhanceMachineryMaterials(this.mesh);

    const { seatNode, seatLocalPos } = computeSeatLocalOffset(this.mesh, new THREE.Vector3(0, 1.46, -0.66));
    this.seatNode = seatNode;
    this.seatLocalPos = seatLocalPos;
    this._seatWorldPos = new THREE.Vector3();
    this._seatRootLocal = null;

    this.headerReel = this.mesh.getObjectByName('HeaderReel') || null;
    this.engineHood = this.mesh.getObjectByName('EngineHood') || null;
    this.engineHoodBaseY = this.engineHood ? this.engineHood.position.y : 0;

    const rig = rigVehicleControls(this.mesh);
    this.frontWheelSpins = rig.frontWheelSpins;
    this.rearKnuckles = rig.rearKnuckles;
    this.rearWheelSpins = rig.rearWheelSpins;
    this.steeringWheelPivot = rig.steeringWheelPivot;

    this.steerAngle = 0;
    this.accelPitch = 0;
    this.steerRoll = 0;
    this.suspensionBob = 0;
    this.chugTime = 0;
    this.reelAngle = 0;
    this.headerActive = false;
    this.hopper = 0;
    this.owned = false;

    this.spawnAt(-19.5, 0.4, -Math.PI * 0.5);
    this.setOwned(false);
  }

  _createFallbackMesh() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.5, 1.4, 2.7),
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.48 })
    );
    body.position.y = 1.0;
    body.castShadow = true;
    const header = new THREE.Mesh(
      new THREE.BoxGeometry(this.cutWidth, 0.45, 0.7),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5 })
    );
    header.position.set(0, 0.35, -1.75);
    group.add(body, header);
    return group;
  }

  setOwned(owned) {
    this.owned = Boolean(owned);
    this.mesh.visible = this.owned;
    if (!this.owned) {
      this.speed = 0;
      this.headerActive = false;
    }
  }

  spawnAt(x, z, yaw = 0) {
    this.speed = 0;
    this.yaw = yaw;
    this.steerAngle = 0;
    this.accelPitch = 0;
    this.steerRoll = 0;
    this.suspensionBob = 0;
    this.fuel = this.maxFuel;
    this.health = this.maxHealth;
    this.headerActive = false;
    this.hopper = 0;
    this.mesh.position.set(x, 0, z);
    this.mesh.rotation.set(0, yaw, 0);
    this._applyRigAnimations(0, 0);
  }

  toggleHeaderActive() {
    this.headerActive = !this.headerActive;
    return this.headerActive;
  }

  addGrain(amount) {
    const amt = Math.max(0, Math.floor(Number(amount) || 0));
    if (amt <= 0) return 0;
    const space = Math.max(0, this.hopperCapacity - this.hopper);
    const added = Math.min(space, amt);
    this.hopper += added;
    return added;
  }

  unloadGrain(maxAmount = Infinity) {
    if (this.hopper <= 0 || maxAmount <= 0) return 0;
    const removed = Math.min(this.hopper, Math.floor(maxAmount));
    this.hopper -= removed;
    return removed;
  }

  getDriverSeatWorldPosition(out = this._seatWorldPos) {
    if (!this._seatRootLocal) {
      this._seatRootLocal = this.seatLocalPos.clone();
      if (this.seatNode) {
        this.mesh.updateMatrixWorld(true);
        const tmp = this.seatLocalPos.clone();
        this.seatNode.localToWorld(tmp);
        this.mesh.worldToLocal(tmp);
        this._seatRootLocal.copy(tmp);
      }
    }
    return out.copy(this._seatRootLocal).applyQuaternion(this.mesh.quaternion).add(this.mesh.position);
  }

  getHeaderWorldPosition() {
    const frontOffset = 1.98;
    return {
      x: this.mesh.position.x - Math.sin(this.yaw) * frontOffset,
      z: this.mesh.position.z - Math.cos(this.yaw) * frontOffset,
    };
  }

  getExhaustWorldPosition() {
    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);
    const localX = 0.34;
    const localZ = 1.02;
    return {
      x: this.mesh.position.x + cosY * localX + sinY * localZ,
      y: this.mesh.position.y + 2.52,
      z: this.mesh.position.z - sinY * localX + cosY * localZ,
    };
  }

  getTireDustPositions() {
    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);
    const bx = sinY * 1.06;
    const bz = cosY * 1.06;
    return [
      {
        x: this.mesh.position.x - cosY * 0.72 + bx,
        y: this.mesh.position.y + 0.14,
        z: this.mesh.position.z + sinY * 0.72 + bz,
      },
      {
        x: this.mesh.position.x + cosY * 0.72 + bx,
        y: this.mesh.position.y + 0.14,
        z: this.mesh.position.z - sinY * 0.72 + bz,
      },
    ];
  }

  update(dt, input, obstacles, getFloorY = null, getMaxRadius = null) {
    const { forward, right } = input.getMoveAxes();
    const creep = Boolean(input.isSprinting?.());
    const limpFactor = Math.min(this.fuel <= 0 ? 0.35 : 1.0, this.health <= 0 ? 0.38 : 1.0);
    const maxForward =
      (creep
        ? this.maxForwardSpeed * 0.45
        : this.headerActive
          ? this.maxForwardSpeed * this.workSpeedFactor
          : this.maxForwardSpeed) * limpFactor;
    const maxReverse = (creep ? -this.maxForwardSpeed * 0.35 : -this.maxForwardSpeed * 0.48) * limpFactor;

    const prevSpeed = this.speed;
    if (Math.abs(this.speed) > 0.2 || this.headerActive) {
      const workLoad = this.headerActive ? 1.3 : 1.0;
      const moveRatio = Math.min(1, Math.abs(this.speed) / Math.max(1, this.maxForwardSpeed));
      this.fuel = Math.max(0, this.fuel - 0.58 * workLoad * (0.35 + 0.65 * moveRatio) * dt);
    }

    this.stepLongitudinalSpeed(dt, {
      forward,
      braking: input.isDown('Space'),
      maxForward,
      maxReverse,
      accel: Math.max(2.6, this.maxForwardSpeed * 1.15),
      reverseAccel: Math.max(2.0, this.maxForwardSpeed * 0.8),
      brake: 12.5,
      drag: 4.0,
      overspeedDrag: 5.5,
    });

    const maxSteer = 0.48;
    if (right !== 0) {
      this.steerAngle = clamp(this.steerAngle - right * 2.2 * dt, -maxSteer, maxSteer);
    } else if (Math.abs(this.speed) > 0.15) {
      const step = (0.45 + Math.abs(this.speed) * 0.8) * dt;
      if (this.steerAngle > 0) this.steerAngle = Math.max(0, this.steerAngle - step);
      else if (this.steerAngle < 0) this.steerAngle = Math.min(0, this.steerAngle + step);
    }

    const wheelbase = 1.9;
    if (Math.abs(this.speed) > 0.08 && Math.abs(this.steerAngle) > 0.005) {
      this.yaw += (this.speed / wheelbase) * Math.tan(this.steerAngle) * dt;
    }

    const vx = -Math.sin(this.yaw) * this.speed * dt;
    const vz = -Math.cos(this.yaw) * this.speed * dt;
    const boundary = Number(this.configManager.get('world', 'playBoundary', 29.8)) - this.boundaryMargin;
    const collided = this.resolveStepMovement(vx, vz, obstacles, getFloorY, getMaxRadius, boundary);

    const accelRate = dt > 0 ? (this.speed - prevSpeed) / dt : 0;
    const speedRatio = Math.min(1, Math.abs(this.speed) / Math.max(1, this.maxForwardSpeed));
    this.accelPitch = lerp(this.accelPitch, collided ? 0 : clamp(-accelRate * 0.005, -0.03, 0.03), 1 - Math.exp(-8 * dt));
    this.steerRoll = lerp(this.steerRoll, collided ? 0 : clamp(-this.steerAngle * speedRatio * 0.045, -0.025, 0.025), 1 - Math.exp(-9 * dt));
    this.chugTime += dt * (16 + Math.abs(this.speed) * 7.0);
    this.suspensionBob = lerp(this.suspensionBob, Math.sin(this.chugTime * 0.65) * (0.004 + speedRatio * 0.012), 1 - Math.exp(-12 * dt));

    const floorY = getFloorY ? Math.max(-0.15, getFloorY(this.mesh.position.x, this.mesh.position.z, this.mesh.position.y)) : 0;
    this.mesh.position.y = floorY + this.suspensionBob;
    this.mesh.rotation.set(this.accelPitch, this.yaw, this.steerRoll);
    this._applyRigAnimations(this.speed * dt, dt);
  }

  _applyRigAnimations(distanceMoved, dt = 0) {
    for (const knuckle of this.rearKnuckles) {
      knuckle.rotation.y = -this.steerAngle * 0.85;
    }
    for (const spin of this.frontWheelSpins) {
      spin.rotation.x -= distanceMoved / 0.56;
    }
    for (const spin of this.rearWheelSpins) {
      spin.rotation.x -= distanceMoved / 0.36;
    }
    if (this.steeringWheelPivot) {
      this.steeringWheelPivot.rotation.y = this.steerAngle * 2.4;
    }
    if (this.engineHood) {
      this.engineHood.position.y = this.engineHoodBaseY + Math.sin(this.chugTime) * 0.003;
    }
    if (this.headerReel && this.headerActive && dt > 0) {
      this.reelAngle -= dt * (6.2 + Math.abs(this.speed) * 1.4);
      this.headerReel.rotation.x = this.reelAngle;
    }
  }
}

/**
 * Transfers harvested wheat directly from a Harvester hopper into a Crop Trolley implement.
 * @param {Harvester|null|undefined} harvester
 * @param {{ baseType?: string, type?: string, supply?: number, maxSupply?: number, loadCargo?: Function }|null|undefined} trailer
 * @param {number} [maxAmount=Infinity]
 * @returns {number}
 */
export function transferHarvesterToTrailer(harvester, trailer, maxAmount = Infinity) {
  if (!harvester || !trailer) return 0;
  const trailerType = trailer.baseType || trailer.type;
  if (trailerType !== 'trailer' || typeof trailer.loadCargo !== 'function') return 0;
  const hopper = Math.max(0, Math.floor(Number(harvester.hopper) || 0));
  const freeSpace = Math.max(0, Math.floor((Number(trailer.maxSupply) || 0) - (Number(trailer.supply) || 0)));
  const limit = Math.min(hopper, freeSpace, Math.max(0, Math.floor(Number(maxAmount) || 0)));
  if (limit <= 0) return 0;
  const loaded = trailer.loadCargo(limit);
  if (loaded <= 0) return 0;
  harvester.unloadGrain(loaded);
  return loaded;
}
