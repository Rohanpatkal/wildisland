import * as THREE from 'three';

function shortestAngleDiff(from, to) {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

/**
 * Animated Zombie enemy with chase, attack, hit-flash, 3D health bar, and death collapse.
 */
export class Zombie {
  constructor(x, z, model = null, animations = [], floorY = 0) {
    this.mesh = model || this._createFallbackMesh();
    this.mesh.position.set(x, floorY, z);

    this.maxHealth = 100;
    this.health = this.maxHealth;
    this.dead = false;
    this.deathTimer = 0;
    this.readyToRemove = false;

    this.speed = 3.2 + Math.random() * 0.7;
    this.attackRange = 1.65;
    this.attackCooldown = 0;
    this.flashTimer = 0;
    this.knockback = new THREE.Vector3();
    this.radius = 0.55;
    this.yaw = Math.random() * Math.PI * 2;
    this.hitMeshes = [];

    this.mixer = null;
    this.actions = {};
    this.currentState = null;

    this._tagHitMeshes();
    this._createHealthBar();
    this._setupAnimations(animations);
  }

  _createFallbackMesh() {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.4, 0.9, 6, 12),
      new THREE.MeshStandardMaterial({ color: 0x4d7c3f, roughness: 0.8 })
    );
    body.position.y = 0.85;
    body.castShadow = true;
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.42, 0.42),
      new THREE.MeshStandardMaterial({ color: 0x5f8f4e, roughness: 0.75 })
    );
    head.name = 'ZHead';
    head.position.y = 1.55;
    group.add(body, head);
    return group;
  }

  _tagHitMeshes() {
    this.mesh.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        // Clone material per zombie so hit-flash only affects the struck zombie
        if (child.material) {
          child.material = child.material.clone();
        }
        const isHead = child.name.includes('ZHead') || child.name.includes('ZEye');
        child.userData = { zombie: this, isHead };
        this.hitMeshes.push(child);
      }
    });
  }

  _createHealthBar() {
    this.hpGroup = new THREE.Group();
    this.hpGroup.position.set(0, 2.05, 0);
    this.hpGroup.visible = false;

    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.9, 0.12),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
    );
    this.hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.84, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xef4444, side: THREE.DoubleSide })
    );
    this.hpFill.position.z = 0.01;
    this.hpGroup.add(bg, this.hpFill);
    this.mesh.add(this.hpGroup);
  }

  _setupAnimations(animations) {
    if (!animations || animations.length === 0) return;
    this.mixer = new THREE.AnimationMixer(this.mesh);
    for (const clip of animations) {
      const action = this.mixer.clipAction(clip);
      if (clip.name === 'Attack' || clip.name === 'Death') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      } else {
        action.setLoop(THREE.LoopRepeat, Infinity);
      }
      this.actions[clip.name] = action;
    }
    this._playState('Walk', 0);
  }

  _playState(name, fade = 0.14, force = false) {
    const next = this.actions[name];
    if (!next) return;
    const prev = this.currentState ? this.actions[this.currentState] : null;
    if (prev === next && !force) return;
    next.reset();
    if (prev && prev !== next && fade > 0) {
      next.play();
      prev.crossFadeTo(next, fade, false);
    } else {
      if (prev && prev !== next) prev.stop();
      next.fadeIn(fade).play();
    }
    this.currentState = name;
  }

  getHitMeshes() {
    return this.dead ? [] : this.hitMeshes;
  }

  takeDamage(amount, isHead = false, fromPos = null) {
    if (this.dead) return null;

    const finalDmg = Math.round(isHead ? amount * 2 : amount);
    this.health = Math.max(0, this.health - finalDmg);
    this.flashTimer = 0.15;

    for (const m of this.hitMeshes) {
      if (m.material?.emissive) {
        m.material.emissive.setHex(isHead ? 0xfacc15 : 0xdc2626);
        m.material.emissiveIntensity = 0.75;
      }
    }

    if (fromPos) {
      const push = this.mesh.position.clone().sub(fromPos).setY(0);
      if (push.lengthSq() > 0.001) {
        push.normalize().multiplyScalar(isHead ? 5.5 : 3.5);
        this.knockback.copy(push);
      }
    }

    this.hpGroup.visible = this.health < this.maxHealth && this.health > 0;
    const ratio = Math.max(0.01, this.health / this.maxHealth);
    this.hpFill.scale.x = ratio;
    this.hpFill.position.x = -(1 - ratio) * 0.42;

    if (this.health <= 0) {
      this.dead = true;
      this.deathTimer = 2.4;
      this.hpGroup.visible = false;
      this._playState('Death', 0.1, true);
      return { damage: finalDmg, isHead, killed: true };
    }

    return { damage: finalDmg, isHead, killed: false };
  }

  update(dt, playerPos, cameraPos, obstacles, getFloorY, otherZombies, reducedMotion = false) {
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      if (this.flashTimer === 0) {
        for (const m of this.hitMeshes) {
          if (m.material?.emissive) {
            m.material.emissive.setHex(0x000000);
            m.material.emissiveIntensity = 0;
          }
        }
      }
    }

    if (this.dead) {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) {
        this.readyToRemove = true;
      }
      if (this.mixer && !reducedMotion) this.mixer.update(dt);
      return 0;
    }

    if (this.hpGroup.visible && cameraPos) {
      this.hpGroup.lookAt(cameraPos);
    }

    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    }

    // Apply knockback decay
    if (this.knockback.lengthSq() > 0.01) {
      this.mesh.position.x += this.knockback.x * dt;
      this.mesh.position.z += this.knockback.z * dt;
      this.knockback.multiplyScalar(Math.exp(-10 * dt));
    }

    const dx = playerPos.x - this.mesh.position.x;
    const dz = playerPos.z - this.mesh.position.z;
    const dist = Math.hypot(dx, dz);

    let dealtDamage = 0;
    if (dist <= this.attackRange) {
      const targetYaw = Math.atan2(-dx, -dz);
      this.yaw += shortestAngleDiff(this.yaw, targetYaw) * Math.min(1, dt * 10);
      this.mesh.rotation.y = this.yaw;

      if (this.attackCooldown <= 0) {
        this.attackCooldown = 1.35;
        this._playState('Attack', 0.08, true);
        dealtDamage = 12;
      } else if (this.currentState !== 'Attack') {
        this._playState('Idle', 0.15);
      }
    } else if (dist < 42) {
      const dirX = dx / dist;
      const dirZ = dz / dist;

      // Soft separation from other zombies
      let sepX = 0;
      let sepZ = 0;
      for (const other of otherZombies) {
        if (other === this || other.dead) continue;
        const ox = this.mesh.position.x - other.mesh.position.x;
        const oz = this.mesh.position.z - other.mesh.position.z;
        const dSq = ox * ox + oz * oz;
        if (dSq > 0.0001 && dSq < 1.6 * 1.6) {
          const d = Math.sqrt(dSq);
          sepX += (ox / d) * (1.6 - d);
          sepZ += (oz / d) * (1.6 - d);
        }
      }

      const moveX = dirX * this.speed + sepX * 2.5;
      const moveZ = dirZ * this.speed + sepZ * 2.5;
      const nextX = this.mesh.position.x + moveX * dt;
      const nextZ = this.mesh.position.z + moveZ * dt;

      if (!this._collides(nextX, this.mesh.position.z, obstacles)) {
        this.mesh.position.x = nextX;
      }
      if (!this._collides(this.mesh.position.x, nextZ, obstacles)) {
        this.mesh.position.z = nextZ;
      }

      const targetYaw = Math.atan2(-dirX, -dirZ);
      this.yaw += shortestAngleDiff(this.yaw, targetYaw) * Math.min(1, dt * 8);
      this.mesh.rotation.y = this.yaw;
      this._playState('Walk', 0.15);
    } else {
      this._playState('Idle', 0.2);
    }

    if (getFloorY) {
      this.mesh.position.y = getFloorY(this.mesh.position.x, this.mesh.position.z);
    }

    if (this.mixer && !reducedMotion) {
      this.mixer.update(dt);
    }

    return dealtDamage;
  }

  _collides(x, z, obstacles) {
    for (const obs of obstacles) {
      const dx = x - obs.x;
      const dz = z - obs.z;
      const minDist = this.radius + obs.radius;
      if (dx * dx + dz * dz < minDist * minDist) return true;
    }
    return false;
  }
}

/**
 * Automatically spawns and manages zombies around the island.
 */
export class ZombieManager {
  constructor(scene, assets) {
    this.scene = scene;
    this.assets = assets;
    this.zombies = [];
    this.kills = 0;
    this.spawnTimer = 5.0; // Initial grace period
  }

  getHitMeshes() {
    const meshes = [];
    for (const z of this.zombies) {
      meshes.push(...z.getHitMeshes());
    }
    return meshes;
  }

  reset() {
    for (const z of this.zombies) {
      this.scene.remove(z.mesh);
    }
    this.zombies = [];
    this.kills = 0;
    this.spawnTimer = 5.0;
  }

  update(dt, playerPos, cameraPos, world, reducedMotion = false) {
    const maxAlive = Math.min(9, 4 + Math.floor(this.kills / 3));
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.zombies.filter((z) => !z.dead).length < maxAlive) {
      this._spawnZombie(playerPos, world);
      this.spawnTimer = Math.max(4.0, 8.5 - this.kills * 0.2);
    }

    let playerDamage = 0;
    for (let i = this.zombies.length - 1; i >= 0; i -= 1) {
      const z = this.zombies[i];
      const dmg = z.update(
        dt,
        playerPos,
        cameraPos,
        world.obstacles,
        (x, zz) => world.getFloorY(x, zz),
        this.zombies,
        reducedMotion
      );
      if (dmg > 0) playerDamage += dmg;

      if (z.readyToRemove) {
        this.scene.remove(z.mesh);
        this.zombies.splice(i, 1);
      }
    }

    return playerDamage;
  }

  _spawnZombie(playerPos, world) {
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const angle = Math.random() * Math.PI * 2;
      const rad = 16 + Math.random() * (world.islandRadius - 18);
      const x = Math.cos(angle) * rad;
      const z = Math.sin(angle) * rad;

      if (Math.hypot(x - playerPos.x, z - playerPos.z) < 11) continue;
      if (world.isInWater({ x, y: 0, z })) continue;

      const { model, animations } = this.assets.createInstance('zombie');
      const floorY = world.getFloorY(x, z);
      const zombie = new Zombie(x, z, model, animations, floorY);
      this.scene.add(zombie.mesh);
      this.zombies.push(zombie);
      return;
    }
  }
}
