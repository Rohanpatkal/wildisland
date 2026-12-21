import * as THREE from 'three';
import { bindAnimationClips, playClipState } from '../lib/AnimationUtils.js';
import { circleIntersectsObstacleXZ, resolveCircleObstacles } from '../lib/CollisionUtils.js';
import { createHealthBarWidget } from '../lib/HealthBarWidget.js';
import { shortestAngleDiff } from '../lib/MathUtils.js';
import { stepPirateAI } from '../systems/pirates/PirateAI.js';
import { PIRATE_ROLES } from '../systems/pirates/PirateConfig.js';

const PIRATE_LOOP_ONCE = new Set(['Death', 'Attack', 'Celebrate']);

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
    const diffHp = Math.max(0.25, Number(options.difficulty?.enemyHealthMult ?? 1.0));
    const diffDmg = Math.max(0.25, Number(options.difficulty?.enemyDamageMult ?? 1.0));
    const diffSpd = Math.max(0.25, Number(options.difficulty?.enemySpeedMult ?? 1.0));
    this.maxHealth = Math.round(this.roleSpec.maxHealth * tierScale * diffHp);
    this.health = this.maxHealth;
    this.damage = Math.round(
      this.roleSpec.damage * (1 + Math.max(0, (this.faction.tier || 1) - 1) * 0.14) * diffDmg
    );
    this.speed = this.roleSpec.speed * diffSpd;
    this.attackRange = this.roleSpec.attackRange;
    this.detectRange = this.roleSpec.detectRange;

    this.dead = false;
    this.deathTimer = 0;
    this.readyToRemove = false;
    this.boarded = false;

    this.attackCooldown = 0.6 + Math.random() * 0.6;
    this._wasInMeleeRange = false;
    this.lootCooldown = 0;
    this.carriedLoot = {};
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
    this.inSwimWater = false;
    this._swimClock = Math.random() * Math.PI * 2;
    this._movePush = { x: 0, z: 0 };
    this._localDisposables = [];

    this.animRig = { mixer: null, actions: {}, currentState: null };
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
        this._localDisposables.push(cloned);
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
    this.hpWidget = createHealthBarWidget({
      width: 0.88,
      height: 0.12,
      yOffset: 2.2,
      bgColor: 0x0f172a,
      fillColor: roleColors[this.role] || 0xef4444,
    });
    this.hpGroup = this.hpWidget.group;
    this.hpFill = this.hpWidget.fillMesh;
    this.hpWidget.setVisible(false);
    this.mesh.add(this.hpGroup);
  }

  _setupAnimations(animations) {
    this.animRig = bindAnimationClips(this.mesh, animations, PIRATE_LOOP_ONCE);
    this.mixer = this.animRig.mixer;
    this.actions = this.animRig.actions;
    this.currentState = this.animRig.currentState;
    if (this.actions.Idle) {
      this._playState('Idle', 0.05);
    }
  }

  _playState(name, fade = 0.18, force = false) {
    if (playClipState(this.animRig, name, fade, force)) {
      this.currentState = this.animRig.currentState;
    }
  }

  takeDamage(amount, isHeadshot = false, knockDir = null) {
    if (this.dead) return { killed: false, headshot: false, damage: 0 };
    const finalDmg = isHeadshot ? amount * 2 : amount;
    this.health = Math.max(0, this.health - finalDmg);
    this.flashTimer = 0.14;

    if (knockDir) {
      this.knockback.copy(knockDir).setY(0).normalize().multiplyScalar(isHeadshot ? 5.2 : 3.2);
    }

    if (this.hpWidget) {
      this.hpWidget.setVisible(this.health > 0 && this.health < this.maxHealth);
      this.hpWidget.setProgress(Math.max(0.01, this.health / Math.max(1, this.maxHealth)));
    }

    if (this.health <= 0) {
      this.dead = true;
      this.deathTimer = 2.6;
      this.hpWidget?.setVisible(false);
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

    const effMult = this.inSwimWater ? speedMult * 0.72 : speedMult;
    const step = this.speed * effMult * dt;
    let nextX = this.mesh.position.x + (nx * this.speed * effMult + sepX) * dt;
    let nextZ = this.mesh.position.z + (nz * this.speed * effMult + sepZ) * dt;
    if (!Number.isFinite(nextX)) nextX = this.mesh.position.x + nx * step;
    if (!Number.isFinite(nextZ)) nextZ = this.mesh.position.z + nz * step;

    let blockedFenceId = null;
    if (Array.isArray(obstacles)) {
      for (let i = 0; i < obstacles.length; i += 1) {
        const obs = obstacles[i];
        if (!obs?.fenceId) continue;
        if (circleIntersectsObstacleXZ(nextX, nextZ, this.radius + 0.1, obs)) {
          blockedFenceId = obs.fenceId;
          break;
        }
      }
    }
    const resolved = resolveCircleObstacles(nextX, nextZ, this.radius, obstacles, this._movePush);
    nextX = resolved.x;
    nextZ = resolved.z;

    this.mesh.position.x = nextX;
    this.mesh.position.z = nextZ;
    const targetYaw = Math.atan2(-nx, -nz);
    this.yaw += shortestAngleDiff(this.yaw, targetYaw) * Math.min(1, dt * 8);
    this.mesh.rotation.y = this.yaw;
    const moveState = this.inSwimWater && this.actions.Swim ? 'Swim' : 'Walk';
    this._playState(moveState, 0.16);
    if (moveState === 'Swim' && this.actions.Swim) {
      this.actions.Swim.timeScale = 1.1;
    }
    return blockedFenceId;
  }

  update(dt, context) {
    return stepPirateAI(this, dt, context);
  }

  dispose() {
    this.hpWidget?.dispose?.();
    for (let i = 0; i < this._localDisposables.length; i += 1) {
      this._localDisposables[i]?.dispose?.();
    }
    this._localDisposables.length = 0;
  }
}
