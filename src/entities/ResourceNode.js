import * as THREE from 'three';
import { defaultDataRegistry } from '../core/DataRegistry.js';

const RESOURCE_SPECS = defaultDataRegistry.getAll('resources');

const DROP_COLORS = {
  wood: 0x8b5a2b,
  stone: 0x94a3b8,
  gold: 0xfacc15,
  coin: 0xfbbf24,
  sapling: 0x22c55e,
};

const sharedDropGeos = {};
const sharedDropMats = {};

function getSharedDropGeo(itemId) {
  const key = itemId === 'wood' ? 'wood' : itemId === 'sapling' ? 'sapling' : 'default';
  if (!sharedDropGeos[key]) {
    sharedDropGeos[key] =
      key === 'wood'
        ? new THREE.CylinderGeometry(0.14, 0.14, 0.46, 7)
        : key === 'sapling'
          ? new THREE.ConeGeometry(0.18, 0.44, 6)
          : new THREE.DodecahedronGeometry(0.24, 0);
  }
  return sharedDropGeos[key];
}

function getSharedDropMat(itemId) {
  if (!sharedDropMats[itemId]) {
    const glowing = itemId === 'gold' || itemId === 'coin';
    sharedDropMats[itemId] = new THREE.MeshStandardMaterial({
      color: DROP_COLORS[itemId] || 0xfacc15,
      emissive: glowing ? 0xb45309 : 0x000000,
      emissiveIntensity: glowing ? 0.35 : 0,
      roughness: 0.45,
    });
  }
  return sharedDropMats[itemId];
}

/**
 * Harvestable tree, stone boulder, or gold ore node with hit-shake and regrowth.
 */
export class ResourceNode {
  constructor(type, x, y, z, mesh, radius, options = {}) {
    this.type = type;
    this.spec = RESOURCE_SPECS[type];
    this.x = x;
    this.y = y;
    this.z = z;
    this.mesh = mesh;
    this.radius = radius;
    this.respawnTime = options.respawnTime !== undefined ? options.respawnTime : this.spec.respawnTime;
    this.quarry = Boolean(options.quarry);
    this.maxHealth = options.maxHealth !== undefined ? options.maxHealth : this.spec.maxHealth;
    this.dropCount = options.dropCount !== undefined ? options.dropCount : this.spec.dropCount;

    this.health = this.maxHealth;
    this.depleted = false;
    this.respawnTimer = 0;
    this.shakeTimer = 0;
    this.baseRotZ = mesh.rotation.z;
    this.collider = { x, z, radius };
    if (type === 'stone' || type === 'gold') {
      const rockScale = Math.max(0.5, radius / 0.9);
      this.collider.rockTopY = Number((y + 0.72 * rockScale).toFixed(2));
    }
  }

  canHarvestWith(toolId) {
    return !this.depleted && toolId === this.spec.tool;
  }

  hit(damage = 25) {
    if (this.depleted) return null;
    this.health = Math.max(0, this.health - damage);
    this.shakeTimer = 0.22;

    if (this.health <= 0) {
      this.depleted = true;
      this.respawnTimer = this.respawnTime ?? 0;
      this.mesh.visible = false;
      this.collider.radius = 0;
      const saplingCount = this.type === 'tree' ? Math.floor(Math.random() * 3) : 0;
      return {
        destroyed: true,
        dropId: this.spec.dropId,
        dropCount: this.dropCount,
        saplingCount,
        x: this.x,
        y: this.y,
        z: this.z,
      };
    }

    return { destroyed: false, x: this.x, y: this.y, z: this.z };
  }

  update(dt, elapsed) {
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      this.mesh.rotation.z = this.baseRotZ + Math.sin(elapsed * 45) * 0.08 * (this.shakeTimer / 0.22);
      if (this.shakeTimer === 0) {
        this.mesh.rotation.z = this.baseRotZ;
      }
    }

    if (this.depleted && this.respawnTime !== null) {
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.reset();
      }
    }
  }

  reset() {
    this.health = this.maxHealth;
    this.depleted = false;
    this.respawnTimer = 0;
    this.shakeTimer = 0;
    this.mesh.visible = true;
    this.mesh.rotation.z = this.baseRotZ;
    this.collider.radius = this.radius;
  }
}

let nextDropUid = 1;

/**
 * Ground pickup for Wood, Stone, Gold, or Coins.
 */
export class ResourceDrop {
  constructor(itemId, count, x, y, z, uid = null, opts = null) {
    this.uid = uid || `d${nextDropUid++}`;
    this.itemId = itemId;
    this.count = count;
    this.baseY = y + 0.42;
    this.targetX = x;
    this.targetZ = z;
    this.collected = false;
    this.expired = false;
    this.ttl = Number(opts?.ttl) > 0 ? Number(opts.ttl) : 0;
    this.phase = Math.random() * Math.PI * 2;
    this.pickupDelay = Number(opts?.pickupDelay || 0);
    this.throwElapsed = 0;
    this.throwDuration = opts?.throwFrom ? 0.34 : 0;
    this.throwFrom = opts?.throwFrom || null;

    const geo = getSharedDropGeo(itemId);
    const mat = getSharedDropMat(itemId);
    this.mesh = new THREE.Mesh(geo, mat);
    if (itemId === 'wood') {
      this.mesh.rotation.z = Math.PI / 2;
    }
    if (this.throwFrom) {
      this.mesh.position.set(this.throwFrom.x, this.throwFrom.y, this.throwFrom.z);
    } else {
      this.mesh.position.set(x, this.baseY, z);
    }
    this.mesh.castShadow = true;
  }

  update(dt, elapsed, playerPos, reducedMotion, canCollect = true) {
    if (this.collected || this.expired) return false;
    if (this.ttl > 0) {
      this.ttl = Math.max(0, this.ttl - dt);
      if (this.ttl <= 0) {
        this.expired = true;
        return false;
      }
      if (this.ttl < 20 && !reducedMotion) {
        const pulse = 0.68 + 0.32 * Math.abs(Math.sin(elapsed * 8));
        this.mesh.scale.setScalar(pulse);
      }
    }
    if (this.pickupDelay > 0) {
      this.pickupDelay = Math.max(0, this.pickupDelay - dt);
    }
    if (this.throwDuration > 0 && this.throwElapsed < this.throwDuration && this.throwFrom) {
      this.throwElapsed = Math.min(this.throwDuration, this.throwElapsed + dt);
      const t = this.throwElapsed / this.throwDuration;
      const arc = Math.sin(t * Math.PI) * 0.72;
      this.mesh.position.x = this.throwFrom.x + (this.targetX - this.throwFrom.x) * t;
      this.mesh.position.z = this.throwFrom.z + (this.targetZ - this.throwFrom.z) * t;
      this.mesh.position.y = this.throwFrom.y + (this.baseY - this.throwFrom.y) * t + arc;
    } else if (!reducedMotion) {
      this.mesh.rotation.y += dt * 2.2;
      this.mesh.position.y = this.baseY + Math.sin(elapsed * 3.0 + this.phase) * 0.1;
    }
    if (this.pickupDelay > 0 || !canCollect || !playerPos) return false;
    const dx = playerPos.x - this.mesh.position.x;
    const dz = playerPos.z - this.mesh.position.z;
    if (dx * dx + dz * dz <= 1.65 * 1.65) {
      this.collected = true;
      return true;
    }
    return false;
  }
}
