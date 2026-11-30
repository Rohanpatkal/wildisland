import * as THREE from 'three';
import { clampToIsland, GAME_SETTINGS } from '../config/settings.js';

function enhanceMachineryMaterials(root) {
  root?.traverse((child) => {
    if (!child.isMesh || !child.material) return;
    const mat = child.material;
    const n = (child.name || '').toLowerCase();
    if (n.includes('tire')) {
      mat.roughness = 0.92;
      mat.metalness = 0.04;
    } else if (n.includes('rim') || n.includes('exhaust') || n.includes('hitch') || n.includes('blade') || n.includes('share') || n.includes('nozzle')) {
      mat.roughness = 0.34;
      mat.metalness = 0.65;
    } else if (n.includes('headlight') || n.includes('lamp')) {
      mat.emissive = new THREE.Color(0xfef08a);
      mat.emissiveIntensity = 0.55;
    } else if (mat.isMeshStandardMaterial) {
      mat.roughness = Math.min(mat.roughness ?? 0.5, 0.44);
      mat.metalness = Math.max(mat.metalness ?? 0.15, 0.22);
    }
  });
}

/**
 * Vintage drivable farm tractor with realistic slow diesel torque,
 * Ackermann front-wheel steering, spinning tires, suspension dynamics, and hitchable implements.
 */
export class Tractor {
  constructor(model = null) {
    this.mesh = model || this._createFallbackMesh();
    enhanceMachineryMaterials(this.mesh);
    this.hitchNode = this.mesh.getObjectByName('TractorHitch') || null;
    this.speed = 0;
    this.yaw = 0;
    this.steerAngle = 0;
    this.implementSway = 0;
    this.accelPitch = 0;
    this.steerRoll = 0;
    this.suspensionBob = 0;
    this.chugTime = 0;
    this.radius = 1.45;
    this.owned = true;
    this.toolActive = false;
    this.maxRoadSpeed = GAME_SETTINGS.tuning.tractorSpeed;
    this.attachedEquipment = null;

    this.frontKnuckles = [];
    this.frontWheelSpins = [];
    this.rearWheelSpins = [];
    this.steeringWheelPivot = null;
    this.engineHood = this.mesh.getObjectByName('EngineHood') || null;
    this.engineHoodBaseY = this.engineHood ? this.engineHood.position.y : 0;
    this.fuel = 300;
    this.maxFuel = 300;
    this.health = 100;
    this.maxHealth = 100;

    this._setupVisualRig();
    this.spawnAt(-7.5, 8.5, Math.PI * 0.5);
  }

  refuel(amount = 300) {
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

  isNear(pos, maxDist = 3.2) {
    if (!this.owned) return false;
    const dx = pos.x - this.mesh.position.x;
    const dz = pos.z - this.mesh.position.z;
    return dx * dx + dz * dz <= maxDist * maxDist;
  }

  getExitPosition(getMaxRadius = null) {
    const sideX = -Math.cos(this.yaw) * 2.1;
    const sideZ = Math.sin(this.yaw) * 2.1;
    const tx = this.mesh.position.x + sideX;
    const tz = this.mesh.position.z + sideZ;
    const maxR = getMaxRadius ? getMaxRadius(tx, tz, 0.8) : GAME_SETTINGS.world.playBoundary;
    const clamped = clampToIsland(tx, tz, maxR);
    return new THREE.Vector3(clamped.x, 0, clamped.z);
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
    const worldPos = new THREE.Vector3();
    eq.mesh.getWorldPosition(worldPos);

    eq.mesh.parent?.remove(eq.mesh);
    scene.add(eq.mesh);
    const y = getFloorY ? getFloorY(worldPos.x, worldPos.z) : 0;
    eq.mesh.position.set(worldPos.x, y, worldPos.z);
    eq.mesh.rotation.set(0, this.yaw + this.implementSway, 0);
    eq.x = worldPos.x;
    eq.z = worldPos.z;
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
    const brake = 12.0;
    const drag = 3.8;

    const prevSpeed = this.speed;
    if (Math.abs(this.speed) > 0.25) {
      const workLoad = this.toolActive ? 1.25 : 1.0;
      const moveRatio = Math.min(1, Math.abs(this.speed) / Math.max(1, this.maxRoadSpeed));
      this.fuel = Math.max(0, this.fuel - 0.55 * workLoad * (0.4 + 0.6 * moveRatio) * dt);
    }

    if (input.isDown('Space')) {
      if (this.speed > 0) this.speed = Math.max(0, this.speed - brake * dt);
      else if (this.speed < 0) this.speed = Math.min(0, this.speed + brake * dt);
    } else if (forward > 0) {
      if (this.speed > maxForward) {
        this.speed = Math.max(maxForward, this.speed - drag * 1.4 * dt);
      } else {
        this.speed = Math.min(maxForward, this.speed + accel * dt);
      }
    } else if (forward < 0) {
      this.speed = Math.max(maxReverse, this.speed - reverseAccel * dt);
    } else {
      if (this.speed > 0) this.speed = Math.max(0, this.speed - drag * dt);
      else if (this.speed < 0) this.speed = Math.min(0, this.speed + drag * dt);
    }

    // Real tractor front-wheel Ackermann steering (wheels turn smoothly and hold angle when parked)
    const maxSteer = 0.50;
    if (right !== 0) {
      this.steerAngle = THREE.MathUtils.clamp(
        this.steerAngle - right * 2.35 * dt,
        -maxSteer,
        maxSteer
      );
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

    // Slight implement lag, ground slope compensation & subtle working lower animation
    if (this.attachedEquipment) {
      this.implementSway = THREE.MathUtils.clamp(
        this.implementSway - yawDelta * 0.85,
        -0.28,
        0.28
      );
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
        terrainOffset = THREE.MathUtils.clamp(groundWork - groundTractor, -0.22, 0.22);
      }
      this.attachedEquipment.mesh.position.y = baseY + workingDrop + workBuzz + terrainOffset;
    }

    const vx = -Math.sin(this.yaw) * this.speed * dt;
    const vz = -Math.cos(this.yaw) * this.speed * dt;
    const boundary = GAME_SETTINGS.world.playBoundary - 1.5;

    const nextX = this.mesh.position.x + vx;
    const nextZ = this.mesh.position.z + vz;

    let collided = false;
    if (!this._collides(nextX, this.mesh.position.z, obstacles)) {
      this.mesh.position.x = nextX;
    } else {
      this.speed *= 0.2;
      collided = true;
    }
    if (!this._collides(this.mesh.position.x, nextZ, obstacles)) {
      this.mesh.position.z = nextZ;
    } else {
      this.speed *= 0.2;
      collided = true;
    }

    const maxR = getMaxRadius
      ? getMaxRadius(this.mesh.position.x, this.mesh.position.z, 1.5)
      : boundary;
    const clamped = clampToIsland(this.mesh.position.x, this.mesh.position.z, maxR);
    this.mesh.position.x = clamped.x;
    this.mesh.position.z = clamped.z;

    const accelRate = dt > 0 ? (this.speed - prevSpeed) / dt : 0;
    const speedRatio = Math.min(1, Math.abs(this.speed) / Math.max(1, this.maxRoadSpeed));
    const targetPitch = collided ? 0 : THREE.MathUtils.clamp(-accelRate * 0.0055, -0.036, 0.036);
    const targetRoll = collided ? 0 : THREE.MathUtils.clamp(-this.steerAngle * speedRatio * 0.055, -0.03, 0.03);
    this.accelPitch = THREE.MathUtils.lerp(this.accelPitch, targetPitch, 1 - Math.exp(-9 * dt));
    this.steerRoll = THREE.MathUtils.lerp(this.steerRoll, targetRoll, 1 - Math.exp(-10 * dt));
    this.chugTime += dt * (18 + Math.abs(this.speed) * 7.5);
    const bumpBounce = Math.sin(this.chugTime * 0.7) * (0.004 + speedRatio * 0.015);
    this.suspensionBob = THREE.MathUtils.lerp(this.suspensionBob, bumpBounce, 1 - Math.exp(-14 * dt));

    const floorY = getFloorY ? Math.max(-0.2, getFloorY(this.mesh.position.x, this.mesh.position.z)) : 0;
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

  _collides(x, z, obstacles) {
    for (const obs of obstacles) {
      if (obs.radius <= 0) continue;
      const dx = x - obs.x;
      const dz = z - obs.z;
      const minDist = this.radius + obs.radius;
      if (dx * dx + dz * dz < minDist * minDist) return true;
    }
    return false;
  }
}

/**
 * Hitchable farming implement (plow, seeder, water pump, or crop trolley) with rotating wheels.
 */
export class FarmEquipment {
  constructor(type, name, x, z, yaw, model = null) {
    this.type = type; // 'plow' | 'seeder' | 'pump' | 'trailer'
    this.name = name;
    this.startX = x;
    this.startZ = z;
    this.startYaw = yaw;
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.attached = false;
    this.owned = true;
    this.maxSupply = type === 'seeder' || type === 'pump' ? 60 : type === 'trailer' ? 24 : 0;
    this.supply = type === 'trailer' ? 0 : this.maxSupply;
    this.wheelSpins = [];
    this.wheelRadius = type === 'plow' ? 0.15 : type === 'trailer' ? 0.24 : 0.22;

    this.mesh = model || this._createFallbackMesh(type);
    enhanceMachineryMaterials(this.mesh);
    this.cropHeap = this.mesh.getObjectByName('TrailerCropHeap') || null;
    this._setupWheelSpins();
    this._syncCargoVisual();
    this.mesh.position.set(x, 0, z);
    this.mesh.rotation.set(0, yaw, 0);
  }

  _createFallbackMesh(type) {
    const color =
      type === 'plow' ? 0xb91c1c : type === 'seeder' ? 0x16a34a : type === 'trailer' ? 0xd97706 : 0x0284c7;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.55, 0.9),
      new THREE.MeshStandardMaterial({ color, roughness: 0.6 })
    );
    mesh.position.y = 0.32;
    return mesh;
  }

  _setupWheelSpins() {
    const prefix =
      this.type === 'plow'
        ? 'PlowWheel'
        : this.type === 'seeder'
          ? 'SeederWheel'
          : this.type === 'trailer'
            ? 'TrailerWheel'
            : 'PumpWheel';
    for (const side of ['-1', '1']) {
      const wheel = this.mesh.getObjectByName(`${prefix}_${side}`);
      if (wheel && wheel.parent) {
        const parent = wheel.parent;
        const spin = new THREE.Group();
        spin.position.copy(wheel.position);
        parent.add(spin);
        wheel.position.set(0, 0, 0);
        spin.add(wheel);
        this.wheelSpins.push(spin);
      }
    }
  }

  _syncCargoVisual() {
    if (!this.cropHeap) return;
    if (this.supply <= 0) {
      this.cropHeap.visible = false;
      return;
    }
    this.cropHeap.visible = true;
    const ratio = Math.min(1, this.supply / Math.max(1, this.maxSupply));
    this.cropHeap.scale.set(1, 0.2 + ratio * 0.85, 1);
  }

  loadCargo(amount = 1) {
    if (this.type !== 'trailer' || amount <= 0) return 0;
    const space = Math.max(0, this.maxSupply - this.supply);
    const added = Math.min(space, amount);
    if (added > 0) {
      this.supply += added;
      this._syncCargoVisual();
    }
    return added;
  }

  unloadAllCargo() {
    if (this.type !== 'trailer') return 0;
    const qty = this.supply;
    this.supply = 0;
    this._syncCargoVisual();
    return qty;
  }

  spinWheels(distanceMoved) {
    if (!distanceMoved || this.wheelSpins.length === 0) return;
    const delta = distanceMoved / this.wheelRadius;
    for (const spin of this.wheelSpins) {
      spin.rotation.x -= delta;
    }
  }

  setOwned(owned) {
    this.owned = Boolean(owned);
    this.mesh.visible = this.owned && !this.attached;
    if (!this.owned) this.attached = false;
  }

  isNear(pos, maxDist = 3.6) {
    if (!this.owned || this.attached) return false;
    const dx = pos.x - this.x;
    const dz = pos.z - this.z;
    return dx * dx + dz * dz <= maxDist * maxDist;
  }

  hasSupply() {
    return this.maxSupply <= 0 || this.supply > 0;
  }

  consumeSupply(amount = 1) {
    if (this.maxSupply <= 0) return true;
    if (this.supply <= 0) return false;
    this.supply = Math.max(0, this.supply - amount);
    this._syncCargoVisual();
    return true;
  }

  refillSupply() {
    if (this.maxSupply <= 0) return false;
    if (this.supply >= this.maxSupply) return false;
    this.supply = this.maxSupply;
    this._syncCargoVisual();
    return true;
  }

  reset(scene, getFloorY) {
    if (this.mesh.parent !== scene) {
      this.mesh.parent?.remove(this.mesh);
      scene.add(this.mesh);
    }
    this.attached = false;
    this.supply = this.type === 'trailer' ? 0 : this.maxSupply;
    this._syncCargoVisual();
    this.x = this.startX;
    this.z = this.startZ;
    this.yaw = this.startYaw;
    const y = getFloorY ? getFloorY(this.x, this.z) : 0;
    this.mesh.position.set(this.x, y, this.z);
    this.mesh.rotation.set(0, this.yaw, 0);
  }
}
