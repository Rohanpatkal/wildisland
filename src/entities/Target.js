import * as THREE from 'three';

/**
 * PUBG-style pop-up training range target with body + 2x headshot plate.
 */
export class TrainingTarget {
  constructor(x, z, yaw = 0) {
    this.maxHealth = 100;
    this.health = this.maxHealth;
    this.knockedDown = false;
    this.respawnTimer = 0;
    this.flashTimer = 0;

    this.group = new THREE.Group();
    this.group.position.set(x, 0, z);
    this.group.rotation.y = yaw;

    // Base post (stays upright)
    const postGeo = new THREE.CylinderGeometry(0.08, 0.12, 0.55, 8);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.y = 0.275;
    post.castShadow = true;
    this.group.add(post);

    // Hinged target board pivot
    this.pivot = new THREE.Group();
    this.pivot.position.y = 0.55;
    this.group.add(this.pivot);

    this.bodyMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.55,
    });
    const bodyGeo = new THREE.BoxGeometry(0.9, 1.05, 0.12);
    this.bodyMesh = new THREE.Mesh(bodyGeo, this.bodyMat);
    this.bodyMesh.position.y = 0.55;
    this.bodyMesh.castShadow = true;
    this.bodyMesh.receiveShadow = true;
    this.bodyMesh.userData = { target: this, isHead: false };

    // Bullseye ring on chest
    const ringGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.14, 16);
    const ringMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.5 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(0, 0.62, 0);
    ring.userData = { target: this, isHead: false };

    this.headMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.45,
    });
    const headGeo = new THREE.CylinderGeometry(0.24, 0.24, 0.12, 16);
    this.headMesh = new THREE.Mesh(headGeo, this.headMat);
    this.headMesh.rotation.x = Math.PI / 2;
    this.headMesh.position.y = 1.32;
    this.headMesh.castShadow = true;
    this.headMesh.userData = { target: this, isHead: true };

    this.pivot.add(this.bodyMesh, ring, this.headMesh);
  }

  getHitMeshes() {
    if (this.knockedDown) return [];
    return [this.headMesh, this.bodyMesh];
  }

  hit(damage, isHead) {
    if (this.knockedDown) return null;

    const finalDamage = Math.round(isHead ? damage * 2 : damage);
    this.health = Math.max(0, this.health - finalDamage);
    this.flashTimer = 0.12;
    this.bodyMat.emissive.setHex(isHead ? 0xdc2626 : 0xf97316);
    this.bodyMat.emissiveIntensity = 0.65;

    let knocked = false;
    if (this.health <= 0) {
      this.knockedDown = true;
      this.respawnTimer = 4.5;
      knocked = true;
    }

    return { damage: finalDamage, isHead, knocked };
  }

  update(dt) {
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      if (this.flashTimer === 0) {
        this.bodyMat.emissive.setHex(0x000000);
        this.bodyMat.emissiveIntensity = 0;
      }
    }

    if (this.knockedDown) {
      this.pivot.rotation.x = THREE.MathUtils.lerp(this.pivot.rotation.x, -Math.PI / 2, Math.min(1, dt * 14));
      this.respawnTimer -= dt;
      if (this.respawnTimer <= 0) {
        this.reset();
      }
    } else {
      this.pivot.rotation.x = THREE.MathUtils.lerp(this.pivot.rotation.x, 0, Math.min(1, dt * 12));
    }
  }

  reset() {
    this.health = this.maxHealth;
    this.knockedDown = false;
    this.respawnTimer = 0;
    this.flashTimer = 0;
    this.pivot.rotation.x = 0;
    this.bodyMat.emissive.setHex(0x000000);
    this.bodyMat.emissiveIntensity = 0;
  }
}
