import * as THREE from 'three';

function shortestAngleDiff(from, to) {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

/**
 * Coastal ocean Sand Collector machine.
 * Burns Wood as fuel to dredge ocean sand, expands the island by 1 tile at its sector,
 * then stops until picked up and relocated to another coastal spot.
 */
export class SandCollector {
  constructor(angle, model = null) {
    this.angle = angle;
    this.fuel = 0;
    this.maxFuel = 100;
    this.fuelDrainPerSec = 5.0; // Burns 50% fuel (~1 Wood log) in 10s
    this.sandProgress = 0;
    this.collectRatePerSec = 6.5; // Reaches 100% in ~15.4s (requires ~2 Wood logs)
    this.completed = false;
    this.expansionsDone = 0;
    this.maxExpansions = 1;

    this.mesh = model || this._createFallbackMesh();
    this.drum = this.mesh.getObjectByName('CollectorDrum') || null;
    this.beacon = this.mesh.getObjectByName('CollectorBeacon') || null;
    this.x = 0;
    this.z = 0;
  }

  _createFallbackMesh() {
    const group = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1.8, 1.3, 2.2),
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.5 })
    );
    box.position.y = 0.65;
    box.castShadow = true;
    group.add(box);
    return group;
  }

  placeOnShore(world) {
    const coastR = world.getCoastRadiusAt(this.angle);
    const rad = coastR + 0.35;
    this.x = Math.cos(this.angle) * rad;
    this.z = Math.sin(this.angle) * rad;
    const y = world.getFloorY(this.x, this.z);
    this.mesh.position.set(this.x, Math.max(-0.15, y), this.z);
    // Point +Y (-Z in glTF) outward toward the ocean
    const outwardYaw = Math.atan2(-Math.cos(this.angle), -Math.sin(this.angle));
    this.mesh.rotation.y = outwardYaw;
  }

  isNear(pos, maxDist = 4.2) {
    const dx = pos.x - this.x;
    const dz = pos.z - this.z;
    return dx * dx + dz * dz <= maxDist * maxDist;
  }

  addFuel(availableWood = 1) {
    if (this.completed || this.fuel >= this.maxFuel || availableWood <= 0) return 0;
    const fuelPerWood = 50;
    const neededWood = Math.min(availableWood, Math.ceil((this.maxFuel - this.fuel) / fuelPerWood));
    if (neededWood <= 0) return 0;
    this.fuel = Math.min(this.maxFuel, this.fuel + neededWood * fuelPerWood);
    return neededWood;
  }

  isRunning() {
    return !this.completed && this.fuel > 0 && this.sandProgress < 100;
  }

  canExpand() {
    return !this.completed && this.sandProgress >= 100;
  }

  triggerExpand() {
    if (!this.canExpand()) return false;
    this.completed = true;
    this.fuel = 0;
    this.expansionsDone = 1;
    return { angle: this.angle, boost: 6.0, width: 0.48, level: 1 };
  }

  reset(world) {
    this.fuel = 0;
    this.sandProgress = 0;
    this.completed = false;
    this.expansionsDone = 0;
    if (world) {
      this.placeOnShore(world);
    }
  }

  update(dt, reducedMotion = false) {
    let justFinished = false;
    if (!this.completed && this.fuel > 0 && this.sandProgress < 100) {
      this.fuel = Math.max(0, this.fuel - this.fuelDrainPerSec * dt);
      this.sandProgress = Math.min(100, this.sandProgress + this.collectRatePerSec * dt);
      if (this.sandProgress >= 100) {
        justFinished = true;
      }
    }

    if (!reducedMotion) {
      if (this.drum && this.isRunning()) {
        this.drum.rotation.x += dt * 2.6;
      }
      if (this.beacon) {
        this.beacon.rotation.y += dt * (this.completed ? 5.5 : this.isRunning() ? 2.2 : 0.4);
      }
    }
    return { justFinished };
  }
}

export { shortestAngleDiff };
