import * as THREE from 'three';
import { defaultConfigManager } from '../core/ConfigManager.js';
import { clamp, clampToIsland, lerp } from '../lib/MathUtils.js';
import { BaseVehicle } from '../systems/vehicles/BaseVehicle.js';
import { enhanceMachineryMaterials, FarmEquipment } from '../systems/vehicles/FarmEquipment.js';

/**
 * Vintage drivable farm tractor extending BaseVehicle with realistic slow diesel torque,
 * Ackermann front-wheel steering, spinning tires, suspension dynamics, and hitchable implements.
 */
export class Tractor extends BaseVehicle {
  constructor(model = null, options = {}) {
    const configManager = options.configManager || defaultConfigManager;
    const spec = configManager.get('vehicles', 'tractor', {});

    super({
      configManager,
      radius: Number(spec.radius ?? 1.45),
      maxFuel: Number(spec.maxFuel ?? 300),
      maxHealth: Number(spec.maxHealth ?? 100),
      exitOffset: 2.1,
      nearDistance: 3.2,
      boundaryMargin: 1.5,
    });

    this.mesh = model || this._createFallbackMesh();
    enhanceMachineryMaterials(this.mesh);
    this.hitchNode = this.mesh.getObjectByName('TractorHitch') || null;
    this.seatNode = this.mesh.getObjectByName('SeatBase') || null;
    this.seatLocalPos = new THREE.Vector3(0, 1.13, 0.78);
    if (this.seatNode?.geometry) {
      this.seatNode.geometry.computeBoundingBox();
      const bb = this.seatNode.geometry.boundingBox;
      if (bb) {
        this.seatLocalPos.set(
          (bb.min.x + bb.max.x) * 0.5,
          bb.max.y,
          (bb.min.z + bb.max.z) * 0.5
        );
      }
    }
    this._seatWorldPos = new THREE.Vector3();
    this._seatRootLocal = null;
    this.steerAngle = 0;
    this.implementSway = 0;
    this.accelPitch = 0;
    this.steerRoll = 0;
    this.suspensionBob = 0;
    this.chugTime = 0;
    this.owned = true;
    this.toolActive = false;
    this.maxRoadSpeed = Number(spec.maxRoadSpeed ?? 4.6);
    this.attachedEquipment = null;

    this.frontKnuckles = [];
    this.frontWheelSpins = [];
    this.rearWheelSpins = [];
    this.steeringWheelPivot = null;
    this.engineHood = this.mesh.getObjectByName('EngineHood') || null;
    this.engineHoodBaseY = this.engineHood ? this.engineHood.position.y : 0;

    this._detachWorldPos = new THREE.Vector3();

    this._setupVisualRig();
    this.spawnAt(-7.5, 8.5, Math.PI * 0.5);
  }

  _createFallbackMesh() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 1.1, 2.3),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.5 })
    );
    body.position.y = 0.7;
    body.castShadow = true;
    const hitch = new THREE.Object3D();
    hitch.name = 'TractorHitch';
    hitch.position.set(0, 0.42, 1.5);
    group.add(body, hitch);
    return group;
  }

  _setupVisualRig() {
    const wrapWheelPair = (tireName, rimName) => {
      const tire = this.mesh.getObjectByName(tireName);
      const rim = this.mesh.getObjectByName(rimName);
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
        this.frontKnuckles.push(front.knuckle);
        this.frontWheelSpins.push(front.spin);
      }
      const rear = wrapWheelPair(`RearTire_${side}`, `RearRim_${side}`);
      if (rear) {
        this.rearWheelSpins.push(rear.spin);
      }
    }

    const sw = this.mesh.getObjectByName('SteeringWheel');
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
        const part = this.mesh.getObjectByName(partName);
        if (!part) continue;
        part.position.sub(pivot.position);
        part.quaternion.premultiply(pivotInv);
        roller.add(part);
      }
      this.steeringWheelPivot = roller;
    }
  }

  setOwned(owned) {
    this.owned = Boolean(owned);
    this.mesh.visible = this.owned;
    if (!this.owned) {
      this.speed = 0;
      this.toolActive = false;
    }
  }

  setMaxSpeed(speed) {
    this.maxRoadSpeed = Math.max(1.2, Number(speed) || 4.6);
  }

  spawnAt(x, z, yaw = 0) {
    this.speed = 0;
    this.yaw = yaw;
    this.steerAngle = 0;
    this.implementSway = 0;
    this.accelPitch = 0;
    this.steerRoll = 0;
    this.suspensionBob = 0;
    this.fuel = this.maxFuel;
    this.health = this.maxHealth;
    this.toolActive = false;
    this.mesh.position.set(x, 0, z);
    this.mesh.rotation.set(0, yaw, 0);
    this._applyRigAnimations(0);
  }

  attach(equipment) {
    if (!equipment || this.attachedEquipment) return false;
    this.attachedEquipment = equipment;
    this.implementSway = 0;
    this.toolActive = false;
    equipment.attached = true;

    if (this.hitchNode) {
      this.hitchNode.add(equipment.mesh);
      equipment.mesh.position.set(0, -0.42, 0);
      equipment.mesh.rotation.set(0, 0, 0);
    } else {
      this.mesh.add(equipment.mesh);
      equipment.mesh.position.set(0, 0, 1.5);
      equipment.mesh.rotation.set(0, 0, 0);
    }
    return true;
  }

  detach(scene, getFloorY) {
    if (!this.attachedEquipment) return null;
    const eq = this.attachedEquipment;
    eq.mesh.getWorldPosition(this._detachWorldPos);

    eq.mesh.parent?.remove(eq.mesh);
    scene.add(eq.mesh);
    const y = getFloorY ? getFloorY(this._detachWorldPos.x, this._detachWorldPos.z) : 0;
    eq.mesh.position.set(this._detachWorldPos.x, y, this._detachWorldPos.z);
    eq.mesh.rotation.set(0, this.yaw + this.implementSway, 0);
    eq.x = this._detachWorldPos.x;
    eq.z = this._detachWorldPos.z;
    eq.yaw = this.yaw + this.implementSway;
    eq.attached = false;
    this.attachedEquipment = null;
    this.toolActive = false;
    this.implementSway = 0;
    return eq;
  }

  toggleToolActive() {
    if (!this.attachedEquipment) {
      this.toolActive = false;
      return false;
    }
    this.toolActive = !this.toolActive;
    return this.toolActive;
  }

  getGearLabel(input) {
    if (input?.isSprinting?.()) return 'Creep Gear';
    return this.attachedEquipment ? 'Work Gear' : 'Road Gear';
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

  getExhaustWorldPosition() {
    const sideX = Math.cos(this.yaw) * 0.24 - Math.sin(this.yaw) * 0.68;
    const sideZ = -Math.sin(this.yaw) * 0.24 - Math.cos(this.yaw) * 0.68;
    return {
      x: this.mesh.position.x + sideX,
      y: this.mesh.position.y + 1.98,
      z: this.mesh.position.z + sideZ,
    };
  }

  getTireDustPositions() {
    const cosY = Math.cos(this.yaw);
    const sinY = Math.sin(this.yaw);
    const bx = sinY * 0.72;
    const bz = cosY * 0.72;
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

  getWorkWorldPosition() {
    if (!this.attachedEquipment) {
      return { x: this.mesh.position.x, z: this.mesh.position.z };
    }
    const workYaw = this.yaw + this.implementSway * 0.7;
    const backX = Math.sin(workYaw) * 2.15;
    const backZ = Math.cos(workYaw) * 2.15;
    return {
      x: this.mesh.position.x + backX,
      z: this.mesh.position.z + backZ,
    };
  }

  update(dt, input, obstacles, getFloorY = null, getMaxRadius = null) {
    const { forward, right } = input.getMoveAxes();
    const creep = Boolean(input.isSprinting?.());
    const limpFactor = Math.min(this.fuel <= 0 ? 0.35 : 1.0, this.health <= 0 ? 0.38 : 1.0);
    const maxForward =
      (creep
        ? this.maxRoadSpeed * 0.40
        : this.attachedEquipment
          ? this.maxRoadSpeed * 0.62
          : this.maxRoadSpeed) * limpFactor;
    const maxReverse = (creep ? -this.maxRoadSpeed * 0.30 : -this.maxRoadSpeed * 0.46) * limpFactor;
    const accel = Math.max(2.5, this.maxRoadSpeed);
    const reverseAccel = Math.max(2.0, this.maxRoadSpeed * 0.78);
    const drag = 3.8;

    const prevSpeed = this.speed;
    if (Math.abs(this.speed) > 0.25) {
      const workLoad = this.toolActive ? 1.25 : 1.0;
      const moveRatio = Math.min(1, Math.abs(this.speed) / Math.max(1, this.maxRoadSpeed));
      this.fuel = Math.max(0, this.fuel - 0.55 * workLoad * (0.4 + 0.6 * moveRatio) * dt);
    }

    this.stepLongitudinalSpeed(dt, {
      forward,
      braking: input.isDown('Space'),
      maxForward,
      maxReverse,
      accel,
      reverseAccel,
      brake: 12.0,
      drag,
      overspeedDrag: drag * 1.4,
    });

    const maxSteer = 0.50;
    if (right !== 0) {
      this.steerAngle = clamp(this.steerAngle - right * 2.35 * dt, -maxSteer, maxSteer);
    } else if (Math.abs(this.speed) > 0.15) {
      const returnStep = (0.45 + Math.abs(this.speed) * 0.85) * dt;
      if (this.steerAngle > 0) this.steerAngle = Math.max(0, this.steerAngle - returnStep);
      else if (this.steerAngle < 0) this.steerAngle = Math.min(0, this.steerAngle + returnStep);
    }

    const wheelbase = 1.75;
    let yawDelta = 0;
    if (Math.abs(this.speed) > 0.08 && Math.abs(this.steerAngle) > 0.005) {
      yawDelta = (this.speed / wheelbase) * Math.tan(this.steerAngle) * dt;
      this.yaw += yawDelta;
    }

    if (this.attachedEquipment) {
      this.implementSway = clamp(this.implementSway - yawDelta * 0.85, -0.28, 0.28);
      const straighten = Math.abs(this.speed) * 1.6 + 0.4;
      this.implementSway *= Math.exp(-straighten * dt);
      this.attachedEquipment.mesh.rotation.y = this.implementSway;
      const workingDrop = this.toolActive ? -0.055 : 0;
      const baseY = this.hitchNode ? -0.42 : 0;
      const workBuzz = this.toolActive && Math.abs(this.speed) > 0.2 ? Math.sin(this.chugTime * 1.4) * 0.008 : 0;
      let terrainOffset = 0;
      if (getFloorY) {
        const wPos = this.getWorkWorldPosition();
        const groundWork = getFloorY(wPos.x, wPos.z);
        const groundTractor = getFloorY(this.mesh.position.x, this.mesh.position.z);
        terrainOffset = clamp(groundWork - groundTractor, -0.22, 0.22);
      }
      this.attachedEquipment.mesh.position.y = baseY + workingDrop + workBuzz + terrainOffset;
    }

    const vx = -Math.sin(this.yaw) * this.speed * dt;
    const vz = -Math.cos(this.yaw) * this.speed * dt;
    const boundary = Number(this.configManager.get('world', 'playBoundary', 29.8)) - this.boundaryMargin;
    const collided = this.resolveStepMovement(vx, vz, obstacles, getFloorY, getMaxRadius, boundary);

    const accelRate = dt > 0 ? (this.speed - prevSpeed) / dt : 0;
    const speedRatio = Math.min(1, Math.abs(this.speed) / Math.max(1, this.maxRoadSpeed));
    const targetPitch = collided ? 0 : clamp(-accelRate * 0.0055, -0.036, 0.036);
    const targetRoll = collided ? 0 : clamp(-this.steerAngle * speedRatio * 0.055, -0.03, 0.03);
    this.accelPitch = lerp(this.accelPitch, targetPitch, 1 - Math.exp(-9 * dt));
    this.steerRoll = lerp(this.steerRoll, targetRoll, 1 - Math.exp(-10 * dt));
    this.chugTime += dt * (18 + Math.abs(this.speed) * 7.5);
    const bumpBounce = Math.sin(this.chugTime * 0.7) * (0.004 + speedRatio * 0.015);
    this.suspensionBob = lerp(this.suspensionBob, bumpBounce, 1 - Math.exp(-14 * dt));

    const floorY = getFloorY ? Math.max(-0.15, getFloorY(this.mesh.position.x, this.mesh.position.z, this.mesh.position.y)) : 0;
    this.mesh.position.y = floorY + this.suspensionBob;
    this.mesh.rotation.set(this.accelPitch, this.yaw, this.steerRoll);
    this._applyRigAnimations(this.speed * dt);
  }

  _applyRigAnimations(distanceMoved) {
    for (const knuckle of this.frontKnuckles) {
      knuckle.rotation.y = this.steerAngle;
    }
    for (const spin of this.frontWheelSpins) {
      spin.rotation.x -= distanceMoved / 0.34;
    }
    for (const spin of this.rearWheelSpins) {
      spin.rotation.x -= distanceMoved / 0.58;
    }
    if (this.steeringWheelPivot) {
      this.steeringWheelPivot.rotation.y = this.steerAngle * 2.4;
    }
    if (this.engineHood) {
      this.engineHood.position.y = this.engineHoodBaseY + Math.sin(this.chugTime) * 0.0035;
    }
    if (this.attachedEquipment) {
      this.attachedEquipment.spinWheels(distanceMoved);
    }
  }
}

export { FarmEquipment };
