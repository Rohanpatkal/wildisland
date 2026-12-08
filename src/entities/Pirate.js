import * as THREE from 'three';
import { PIRATE_ROLES } from '../config/pirateFactions.js';

function shortestAngleDiff(from, to) {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

/**
 * Animated low-poly Pirate enemy supporting 5 AI roles:
 * scout, looter, fighter, guard, and captain.
 */
export class Pirate {
  constructor(x, z, model = null, animations = [], floorY = 0, options = {}) {
    this.netId = options.netId ?? null;
    this.role = PIRATE_ROLES[options.role] ? options.role : 'fighter';
    this.roleSpec = PIRATE_ROLES[this.role];
    this.faction = options.faction || { id: 'coastal_raiders', clothHex: 0xdc2626 };

    this.mesh = model || this._createFallbackMesh();
    this.mesh.position.set(x, floorY, z);
    this.mesh.scale.setScalar(this.roleSpec.scale || 1.0);

    const tierScale = 1 + Math.max(0, (this.faction.tier || 1) - 1) * 0.18;
    this.maxHealth = Math.round(this.roleSpec.maxHealth * tierScale);
    this.health = this.maxHealth;
    this.damage = Math.round(this.roleSpec.damage * (1 + Math.max(0, (this.faction.tier || 1) - 1) * 0.14));
    this.speed = this.roleSpec.speed;
    this.attackRange = this.roleSpec.attackRange;
    this.detectRange = this.roleSpec.detectRange;

    this.dead = false;
    this.deathTimer = 0;
    this.readyToRemove = false;
    this.boarded = false;

    this.attackCooldown = 0.6 + Math.random() * 0.6;
    this.lootCooldown = 0;
    this.carriedLoot = {}; // { crop: N, wood: N, ... }
    this.carriedTotal = 0;
    this.returningLoot = false;
    this.targetSpot = null;
    this.flashTimer = 0;
    this.knockback = new THREE.Vector3();
    this.radius = 0.55;
    this.yaw = Math.random() * Math.PI * 2;
    this.hitMeshes = [];
    this.fenceAttackEvent = null;
    this.aiState = 'Invasion';

    this.mixer = null;
    this.actions = {};
    this.currentState = null;

    this._applyRoleAndFactionVisuals(options.cutlassModel || null);
    this._tagHitMeshes();
    this._createHealthBar();
    this._setupAnimations(animations);
  }

  _createFallbackMesh() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.36, 0.88, 6, 10),
      new THREE.MeshStandardMaterial({ color: this.faction.clothHex || 0xdc2626, roughness: 0.78 })
    );
    body.name = 'PTorsoShirt';
    body.position.y = 0.9;
    const head = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.36, 0.36),
      new THREE.MeshStandardMaterial({ color: 0xd9a173, roughness: 0.65 })
    );
    head.name = 'PHeadMesh';
    head.position.y = 1.56;
    g.add(body, head);
    return g;
  }

  _applyRoleAndFactionVisuals(cutlassModel) {
    const clothColor = new THREE.Color(this.faction.clothHex || 0xdc2626);
    const showHat = Boolean(this.roleSpec.hasHat);

    this.mesh.traverse((child) => {
      if (child.name && child.name.startsWith('CaptainHat')) {
        child.visible = showHat;
      }
      if (child.isMesh && child.material) {
        const cloned = child.material.clone();
        if (cloned.name === 'PirateFactionCloth' || cloned.name === 'PirateSash') {
          cloned.color.copy(clothColor);
        }
        child.material = cloned;
      }
    });

    if (cutlassModel) {
      const socket = this.mesh.getObjectByName('HandSocket_R');
      if (socket) {
        cutlassModel.position.set(0, 0, 0);
        cutlassModel.rotation.set(0, 0, 0);
        socket.add(cutlassModel);
      }
    }
  }

  _tagHitMeshes() {
    this.mesh.traverse((child) => {
      if (child.isMesh) {
        const isHead =
          child.name.includes('Head') ||
          child.name.includes('Bandana') ||
          child.name.includes('CaptainHat') ||
          child.name.includes('Beard');
        child.userData = { pirate: this, pirateNetId: this.netId, isHead };
        this.hitMeshes.push(child);
      }
    });
  }

  _createHealthBar() {
    const roleColors = {
      captain: 0xfacc15,
      guard: 0x38bdf8,
      looter: 0xf59e0b,
      scout: 0xa78bfa,
      fighter: 0xef4444,
    };
    this.hpGroup = new THREE.Group();
    this.hpGroup.position.set(0, 2.2, 0);

    const bg = new THREE.Mesh(
      new THREE.PlaneGeometry(0.95, 0.13),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
    );
    const fill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.88, 0.08),
      new THREE.MeshBasicMaterial({ color: roleColors[this.role] || 0xef4444, side: THREE.DoubleSide })
    );
    fill.position.z = 0.01;
    this.hpFill = fill;
    this.hpGroup.add(bg, fill);
    this.hpGroup.visible = false;
    this.mesh.add(this.hpGroup);
  }

  _setupAnimations(animations) {
    if (!animations || animations.length === 0) return;
    this.mixer = new THREE.AnimationMixer(this.mesh);
    for (const clip of animations) {
      const action = this.mixer.clipAction(clip);
      if (clip.name === 'Death' || clip.name === 'Attack' || clip.name === 'Celebrate') {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      this.actions[clip.name] = action;
    }
    this._playState('Idle', 0.05);
  }

  _playState(name, fade = 0.18, force = false) {
    const next = this.actions[name];
    if (!next) return;
    if (!force && this.currentState === name) return;
    const prev = this.currentState ? this.actions[this.currentState] : null;
    if (prev && prev !== next) prev.fadeOut(fade);
    next.reset();
    next.fadeIn(fade);
    next.play();
    this.currentState = name;
  }

  takeDamage(amount, isHeadshot = false, knockDir = null) {
    if (this.dead) return { killed: false, headshot: false, damage: 0 };
    const finalDmg = isHeadshot ? amount * 2 : amount;
    this.health = Math.max(0, this.health - finalDmg);
    this.flashTimer = 0.14;

    if (knockDir) {
      this.knockback.copy(knockDir).setY(0).normalize().multiplyScalar(isHeadshot ? 5.2 : 3.2);
    }

    if (this.hpGroup) {
      this.hpGroup.visible = this.health > 0 && this.health < this.maxHealth;
      const ratio = Math.max(0.01, this.health / Math.max(1, this.maxHealth));
      this.hpFill.scale.x = ratio;
      this.hpFill.position.x = -(1 - ratio) * 0.44;
    }

    if (this.health <= 0) {
      this.dead = true;
      this.deathTimer = 2.6;
      this.hpGroup.visible = false;
      this._playState('Death', 0.12, true);
      return { killed: true, headshot: isHeadshot, damage: finalDmg };
    }
    return { killed: false, headshot: isHeadshot, damage: finalDmg };
  }

  _moveTowardPoint(tx, tz, dt, obstacles, peers, speedMult = 1) {
    const dx = tx - this.mesh.position.x;
    const dz = tz - this.mesh.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.05) return null;

    const nx = dx / dist;
    const nz = dz / dist;
    let sepX = 0;
    let sepZ = 0;
    for (const p of peers) {
      if (p === this || p.dead) continue;
      const sx = this.mesh.position.x - p.mesh.position.x;
      const sz = this.mesh.position.z - p.mesh.position.z;
      const d = Math.hypot(sx, sz);
      if (d > 0.001 && d < 1.15) {
        const push = (1.15 - d) * 1.7;
        sepX += (sx / d) * push;
        sepZ += (sz / d) * push;
      }
    }

    const step = this.speed * speedMult * dt;
    let nextX = this.mesh.position.x + (nx * this.speed * speedMult + sepX) * dt;
    let nextZ = this.mesh.position.z + (nz * this.speed * speedMult + sepZ) * dt;
    if (!Number.isFinite(nextX)) nextX = this.mesh.position.x + nx * step;
    if (!Number.isFinite(nextZ)) nextZ = this.mesh.position.z + nz * step;

    let blockedFenceId = null;
    for (const obs of obstacles) {
      if (!obs || obs.radius <= 0) continue;
      const ox = nextX - obs.x;
      const oz = nextZ - obs.z;
      const minD = this.radius + obs.radius;
      const dSq = ox * ox + oz * oz;
      if (dSq < minD * minD) {
        if (obs.fenceId) {
          blockedFenceId = obs.fenceId;
        }
        const d = Math.sqrt(dSq) || 0.001;
        // Gently slide tangentially around solid obstacles so pirates don't get stuck on houses/rocks
        nextX = obs.x + (ox / d) * minD;
        nextZ = obs.z + (oz / d) * minD;
      }
    }

    this.mesh.position.x = nextX;
    this.mesh.position.z = nextZ;
    const targetYaw = Math.atan2(-nx, -nz);
    this.yaw += shortestAngleDiff(this.yaw, targetYaw) * Math.min(1, dt * 8);
    this.mesh.rotation.y = this.yaw;
    this._playState('Walk', 0.16);
    return blockedFenceId;
  }

  /**
   * Executes one AI step for this Pirate based on raid phase & modular role.
   */
  update(dt, {
    raidPhase,
    playerPos,
    obstacles = [],
    peers = [],
    boatPos,
    getFloorY = null,
    lootTargets = [],
    onStealLoot = null,
    attackRangeOverride = 0,
    cameraPos = null,
    reducedMotion = false,
  }) {
    this.fenceAttackEvent = null;
    if (this.mixer) this.mixer.update(dt);

    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      const emissiveHex = this.flashTimer > 0 ? 0xff4500 : 0x000000;
      for (const m of this.hitMeshes) {
        if (m.material?.emissive) m.material.emissive.setHex(emissiveHex);
      }
    }

    if (this.dead) {
      this.deathTimer -= dt;
      if (this.deathTimer <= 0) this.readyToRemove = true;
      return { playerDamage: 0 };
    }

    if (this.hpGroup?.visible && cameraPos) {
      this.hpGroup.lookAt(cameraPos);
    }

    if (this.knockback.lengthSq() > 0.01) {
      this.mesh.position.x += this.knockback.x * dt;
      this.mesh.position.z += this.knockback.z * dt;
      this.knockback.multiplyScalar(Math.max(0, 1 - dt * 10));
    }

    if (this.attackCooldown > 0) this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    if (this.lootCooldown > 0) this.lootCooldown = Math.max(0, this.lootCooldown - dt);

    const floorY = getFloorY ? getFloorY(this.mesh.position.x, this.mesh.position.z) : 0;
    this.mesh.position.y = Math.max(-0.26, floorY);

    // Phase 1: Escape back to home boat cleanly
    if (raidPhase === 'Escape' || this.returningLoot) {
      this.aiState = 'Escape';
      const distToBoat = Math.hypot(boatPos.x - this.mesh.position.x, boatPos.z - this.mesh.position.z);
      if (distToBoat <= 2.4) {
        this.boarded = true;
        return { playerDamage: 0 };
      }
      this._moveTowardPoint(boatPos.x, boatPos.z, dt, obstacles, peers, 1.08);
      return { playerDamage: 0 };
    }

    const dxP = playerPos.x - this.mesh.position.x;
    const dzP = playerPos.z - this.mesh.position.z;
    const distP = Math.hypot(dxP, dzP);
    const meleeReach = Math.max(this.attackRange, attackRangeOverride || 0);
    const hasLootCapacity = this.roleSpec.carryCapacity && this.carriedTotal < this.roleSpec.carryCapacity;

    // Close-quarters melee combat overrides all non-escaping roles
    if (distP <= meleeReach) {
      this.aiState = 'Combat';
      const faceYaw = Math.atan2(-dxP, -dzP);
      this.yaw += shortestAngleDiff(this.yaw, faceYaw) * Math.min(1, dt * 12);
      this.mesh.rotation.y = this.yaw;
      if (this.attackCooldown <= 0) {
        this.attackCooldown = 1.35;
        this._playState('Attack', 0.1, true);
        return { playerDamage: this.damage };
      }
      return { playerDamage: 0 };
    }

    // Role-specific target selection
    if (this.role === 'looter' && hasLootCapacity && lootTargets.length > 0 && distP > 5.5) {
      this.aiState = 'Looting';
      // Pick closest rich loot target (Silo, Ripe Crops, Drops)
      let best = lootTargets[0];
      let bestDistSq = Infinity;
      for (const lt of lootTargets) {
        const dSq = (lt.x - this.mesh.position.x) ** 2 + (lt.z - this.mesh.position.z) ** 2;
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          best = lt;
        }
      }
      if (bestDistSq <= 2.4 * 2.4) {
        this._playState('Idle', 0.15);
        if (this.lootCooldown <= 0 && onStealLoot) {
          this.lootCooldown = 2.6;
          const stolen = onStealLoot(this, best);
          if (stolen > 0) {
            this._playState('Celebrate', 0.1, true);
            if (this.carriedTotal >= (this.roleSpec.carryCapacity || 5)) {
              this.returningLoot = true;
            }
          }
        }
      } else {
        const blockedFenceId = this._moveTowardPoint(best.x, best.z, dt, obstacles, peers, 1.0);
        if (blockedFenceId && this.attackCooldown <= 0) {
          this.attackCooldown = 1.4;
          this._playState('Attack', 0.1, true);
          this.fenceAttackEvent = { fenceId: blockedFenceId, damage: Math.round(this.damage * 1.1) };
        }
      }
      return { playerDamage: 0 };
    }

    // Guard sticks near nearest active Looter unless Player closes within 12m
    if (this.role === 'guard' && distP > 12) {
      const activeLooter = peers.find((p) => !p.dead && p.role === 'looter' && !p.boarded);
      if (activeLooter) {
        this.aiState = 'Guarding';
        const dLooter = Math.hypot(activeLooter.mesh.position.x - this.mesh.position.x, activeLooter.mesh.position.z - this.mesh.position.z);
        if (dLooter > 3.2) {
          this._moveTowardPoint(activeLooter.mesh.position.x, activeLooter.mesh.position.z, dt, obstacles, peers, 0.95);
        } else {
          this._playState('Idle', 0.2);
        }
        return { playerDamage: 0 };
      }
    }

    // Fighter, Captain, Scout, or alerted Guard engage Player (or island core if far)
    const targetX = distP <= this.detectRange || this.health < this.maxHealth ? playerPos.x : 0;
    const targetZ = distP <= this.detectRange || this.health < this.maxHealth ? playerPos.z : 0;
    this.aiState = distP <= this.detectRange ? 'Combat' : 'Invasion';
    const blockedFenceId = this._moveTowardPoint(targetX, targetZ, dt, obstacles, peers, this.aiState === 'Combat' ? 1.05 : 0.92);
    if (blockedFenceId && this.attackCooldown <= 0) {
      this.attackCooldown = 1.3;
      this._playState('Attack', 0.1, true);
      this.fenceAttackEvent = { fenceId: blockedFenceId, damage: Math.round(this.damage * 1.4) };
    }

    return { playerDamage: 0 };
  }
}
