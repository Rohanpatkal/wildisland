import * as THREE from 'three';

/**
 * Floating collectible orb powered by the Blender-exported model (with procedural fallback).
 */
export class Collectible {
  constructor(x, z, model = null, baseY = 1.1) {
    this.baseY = baseY;
    this.collected = false;
    this.phase = Math.random() * Math.PI * 2;

    this.mesh = model || this._createFallbackMesh();
    this.mesh.position.set(x, this.baseY, z);
  }

  _createFallbackMesh() {
    const geo = new THREE.OctahedronGeometry(0.45, 1);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0xca8a04,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.3,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = true;
    return mesh;
  }

  update(dt, elapsed, reducedMotion) {
    if (this.collected) return;

    if (reducedMotion) {
      this.mesh.position.y = this.baseY;
      return;
    }

    this.mesh.rotation.y += dt * 1.8;
    this.mesh.position.y = this.baseY + Math.sin(elapsed * 2.5 + this.phase) * 0.18;
  }

  checkPickup(playerPos, pickupRadius = 1.25) {
    if (this.collected) return false;
    const dx = playerPos.x - this.mesh.position.x;
    const dy = (playerPos.y + 0.9) - this.mesh.position.y;
    const dz = playerPos.z - this.mesh.position.z;
    if (dx * dx + dy * dy + dz * dz <= pickupRadius * pickupRadius) {
      this.collected = true;
      this.mesh.visible = false;
      return true;
    }
    return false;
  }

  reset() {
    this.collected = false;
    this.mesh.visible = true;
    this.mesh.position.y = this.baseY;
  }
}
