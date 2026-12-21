import * as THREE from 'three';
import { CharacterWeaponPose } from '../entities/CharacterWeaponPose.js';
import { bindAnimationClips, playClipState } from '../lib/AnimationUtils.js';
import { shortestAngleDiff } from '../lib/MathUtils.js';

const LOOP_ONCE_STATES = new Set(['Jump', 'Celebrate']);

/**
 * Renders and smoothly interpolates another connected survivor/opponent in 3D:
 * - Clones player rig + Blender animations + weapon/tool models
 * - Overhead canvas nameplate with HP bar and Co-op / PvP badge
 * - Invisible body & head capsule/sphere hitboxes for PvP shooting raycasts
 */
export class RemotePlayer {
  constructor(
    scene,
    { peerId, name = 'Survivor', color = '#38bdf8', isHost = false },
    model = null,
    animations = [],
    weaponModels = {}
  ) {
    this.scene = scene;
    this.peerId = peerId;
    this.name = name;
    this.color = color;
    this.isHost = isHost;

    this.mesh = model || this._createFallbackMesh(color);
    this.mesh.position.set(0, 0, 2);

    this.mixer = null;
    this.actions = {};
    this.currentState = null;

    this.weaponMount = new THREE.Group();
    this.poseController = new CharacterWeaponPose(this.mesh, this.weaponMount);

    this.weaponModels = {};
    if (weaponModels.rifle) this.weaponModels.rifle = weaponModels.rifle;
    if (weaponModels.pistol) this.weaponModels.pistol = weaponModels.pistol;
    if (weaponModels.axe) this.weaponModels.axe = weaponModels.axe;
    if (weaponModels.pickaxe) this.weaponModels.pickaxe = weaponModels.pickaxe;
    if (weaponModels.hoe) this.weaponModels.hoe = weaponModels.hoe;
    if (weaponModels.wateringcan) this.weaponModels.wateringcan = weaponModels.wateringcan;
    if (weaponModels.sickle) this.weaponModels.sickle = weaponModels.sickle;
    if (weaponModels.hammer) this.weaponModels.hammer = weaponModels.hammer;
    for (const wm of Object.values(this.weaponModels)) {
      wm.visible = false;
      this.weaponMount.add(wm);
    }

    const flashGeo = new THREE.SphereGeometry(0.11, 8, 8);
    const flashMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    this.muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
    this.muzzleFlash.visible = false;
    this.weaponMount.add(this.muzzleFlash);

    // Hitboxes for PvP raycasting (kept invisible, raycasted when Friendly Fire is ON)
    this.hitMeshes = [];
    const hitboxMat = new THREE.MeshBasicMaterial({ visible: false });
    const bodyHit = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.35, 8), hitboxMat);
    bodyHit.position.set(0, 0.72, 0);
    bodyHit.userData = { remotePlayerPeerId: peerId, isHead: false };
    const headHit = new THREE.Mesh(new THREE.SphereGeometry(0.32, 8, 8), hitboxMat);
    headHit.position.set(0, 1.56, 0);
    headHit.userData = { remotePlayerPeerId: peerId, isHead: true };
    this.mesh.add(bodyHit, headHit);
    this.hitMeshes.push(bodyHit, headHit);

    // Overhead nameplate + HP bar sprite
    this.labelCanvas = document.createElement('canvas');
    this.labelCanvas.width = 256;
    this.labelCanvas.height = 72;
    this.labelTex = new THREE.CanvasTexture(this.labelCanvas);
    this.labelTex.minFilter = THREE.LinearFilter;
    const spriteMat = new THREE.SpriteMaterial({
      map: this.labelTex,
      transparent: true,
      depthTest: true,
      depthWrite: false,
    });
    this.nameSprite = new THREE.Sprite(spriteMat);
    this.nameSprite.position.set(0, 2.32, 0);
    this.nameSprite.scale.set(2.35, 0.66, 1);
    this.mesh.add(this.nameSprite);

    this.targetPos = new THREE.Vector3(0, 0, 2);
    this.targetYaw = 0;
    this.targetAimPitch = 0;
    this.targetAnimState = 'Idle';
    this.equippedId = null;
    this.drivingMode = null;
    this.dead = false;
    this.health = 100;
    this.maxHealth = 100;
    this.friendlyFire = false;
    this.flashTimer = 0;
    this.swingTimer = 0;
    this.swingDuration = 0.34;
    this.recoilTimer = 0;
    this.recoilDuration = 0.12;
    this.muzzleTimer = 0;
    this._lastLabelKey = '';

    this._setupAnimations(animations);
    this._redrawLabel(true);
    this.scene.add(this.mesh);
  }

  _createFallbackMesh(colorHex) {
    const group = new THREE.Group();
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.45, 0.9, 8, 16),
      new THREE.MeshStandardMaterial({ color: colorHex, roughness: 0.45 })
    );
    body.position.y = 0.9;
    body.castShadow = true;
    const visor = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.2, 0.25),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.2 })
    );
    visor.position.set(0, 1.25, -0.38);
    group.add(body, visor);
    return group;
  }

  _setupAnimations(animations) {
    this.animRig = bindAnimationClips(this.mesh, animations, LOOP_ONCE_STATES);
    this.mixer = this.animRig.mixer;
    this.actions = this.animRig.actions;
    this.currentState = this.animRig.currentState;
    if (this.actions.Idle) {
      this._playState('Idle', 0);
    }
  }

  _playState(name, fadeDuration = 0.14) {
    if (playClipState(this.animRig, name, fadeDuration)) {
      this.currentState = this.animRig.currentState;
    }
  }

  _redrawLabel(force = false) {
    const hpPct = Math.max(0, Math.min(1, this.health / Math.max(1, this.maxHealth)));
    const key = `${this.name}|${Math.round(hpPct * 100)}|${this.isHost}|${this.friendlyFire}|${this.dead}|${this.drivingMode || ''}`;
    if (!force && key === this._lastLabelKey) return;
    this._lastLabelKey = key;

    const ctx = this.labelCanvas.getContext('2d');
    ctx.clearRect(0, 0, 256, 72);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.beginPath();
    ctx.roundRect(12, 6, 232, 58, 14);
    ctx.fill();

    ctx.strokeStyle = this.friendlyFire ? 'rgba(248, 113, 113, 0.85)' : 'rgba(56, 189, 248, 0.7)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const badge = this.dead ? '💀 ' : this.drivingMode ? '🚗 ' : this.isHost ? '👑 ' : this.friendlyFire ? '⚔️ ' : '';
    ctx.fillStyle = this.friendlyFire ? '#fecaca' : '#f8fafc';
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${badge}${this.name}`.slice(0, 18), 128, 27);

    // Health bar track
    ctx.fillStyle = 'rgba(2, 6, 23, 0.9)';
    ctx.fillRect(30, 44, 196, 10);
    ctx.fillStyle = this.friendlyFire ? '#ef4444' : hpPct > 0.5 ? '#22c55e' : hpPct > 0.25 ? '#f59e0b' : '#ef4444';
    ctx.fillRect(30, 44, Math.round(196 * hpPct), 10);

    this.labelTex.needsUpdate = true;
  }

  setFriendlyFire(enabled) {
    if (this.friendlyFire !== Boolean(enabled)) {
      this.friendlyFire = Boolean(enabled);
      this._redrawLabel(true);
    }
  }

  applyNetworkState(state) {
    if (!state) return;
    if (state.name) this.name = state.name;
    if (state.x !== undefined && state.y !== undefined && state.z !== undefined) {
      const nx = Number(state.x);
      const ny = Number(state.y);
      const nz = Number(state.z);
      const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (this._hasFirstPos && this._lastNetAtMs > 0) {
        const dtNet = Math.max(0.02, Math.min(0.45, (nowMs - this._lastNetAtMs) / 1000));
        const vx = (nx - this.targetPos.x) / dtNet;
        const vz = (nz - this.targetPos.z) / dtNet;
        const spd = Math.hypot(vx, vz);
        if (spd <= 22) {
          this._netVelX = vx;
          this._netVelZ = vz;
        } else {
          this._netVelX = 0;
          this._netVelZ = 0;
        }
      } else {
        this.mesh.position.set(nx, ny, nz);
        this._hasFirstPos = true;
      }
      this._lastNetAtMs = nowMs;
      this._netSinceUpdate = 0;
      this.targetPos.set(nx, ny, nz);
    }
    if (state.yaw !== undefined) this.targetYaw = Number(state.yaw) || 0;
    if (state.aimPitch !== undefined) this.targetAimPitch = Number(state.aimPitch) || 0;
    if (state.animState) this.targetAnimState = state.animState;
    if (state.health !== undefined) this.health = Number(state.health);
    if (state.maxHealth !== undefined) this.maxHealth = Math.max(1, Number(state.maxHealth));
    this.dead = Boolean(state.dead);
    this.drivingMode = state.drivingMode || null;

    if (state.equippedId !== this.equippedId) {
      this.equippedId = state.equippedId || null;
      for (const [id, model] of Object.entries(this.weaponModels)) {
        model.visible = id === this.equippedId;
      }
      this.poseController.syncWeaponMountGrip(this.equippedId);
      if (this.equippedId === 'rifle') {
        this.muzzleFlash.position.set(0, 0.03, -0.74);
      } else if (this.equippedId === 'pistol') {
        this.muzzleFlash.position.set(0, 0.04, -0.28);
      }
    }

    if (state.swinging) {
      this.swingTimer = this.swingDuration;
    }
    if (state.firing) {
      this.muzzleTimer = 0.07;
      this.recoilDuration = this.equippedId === 'pistol' ? 0.14 : 0.11;
      this.recoilTimer = this.recoilDuration;
    }

    this.mesh.visible = !this.drivingMode && !this.dead;
    this._redrawLabel();
  }

  flashDamage() {
    this.flashTimer = 0.14;
  }

  getMuzzleWorldPosition(out = new THREE.Vector3()) {
    this.mesh.updateMatrixWorld(true);
    this.muzzleFlash.getWorldPosition(out);
    return out;
  }

  update(dt, reducedMotion = false) {
    this._netSinceUpdate = (this._netSinceUpdate || 0) + dt;
    if (!reducedMotion && this._netSinceUpdate < 0.24 && (this._netVelX || this._netVelZ)) {
      const decay = Math.exp(-3.5 * this._netSinceUpdate);
      this.targetPos.x += this._netVelX * decay * dt;
      this.targetPos.z += this._netVelZ * decay * dt;
    }

    const alpha = reducedMotion ? 1 : Math.min(1, dt * 16);
    if (this.mesh.position.distanceToSquared(this.targetPos) > 100) {
      this.mesh.position.copy(this.targetPos);
    } else {
      this.mesh.position.lerp(this.targetPos, alpha);
    }

    this.mesh.rotation.y += shortestAngleDiff(this.mesh.rotation.y, this.targetYaw) * alpha;

    if (this.swingTimer > 0) this.swingTimer = Math.max(0, this.swingTimer - dt);
    if (this.recoilTimer > 0) this.recoilTimer = Math.max(0, this.recoilTimer - dt);

    if (this.muzzleTimer > 0) {
      this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);
      this.muzzleFlash.visible =
        this.muzzleTimer > 0 && (this.equippedId === 'rifle' || this.equippedId === 'pistol');
    } else {
      this.muzzleFlash.visible = false;
    }

    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
    }

    if (this.mixer && !reducedMotion) {
      if (this.actions[this.targetAnimState] && this.currentState !== this.targetAnimState) {
        this._playState(this.targetAnimState, 0.12);
      }
      this.mixer.update(dt);
    }

    this.poseController.apply({
      dt: reducedMotion ? 0 : dt,
      equippedId: this.equippedId,
      aimPitch: this.targetAimPitch,
      swingTimer: this.swingTimer,
      swingDuration: this.swingDuration,
      recoilTimer: this.recoilTimer,
      recoilDuration: this.recoilDuration,
      celebrating: this.targetAnimState === 'Celebrate',
      sprinting: this.targetAnimState === 'Run',
    });
  }

  dispose() {
    this.scene.remove(this.mesh);
    this.labelTex?.dispose();
    this.nameSprite?.material?.dispose();
  }
}
