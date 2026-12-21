import * as THREE from 'three';

const _euler = new THREE.Euler(0, 0, 0, 'XYZ');
const _deltaQuat = new THREE.Quaternion();
const _targetQuat = new THREE.Quaternion();

function smoothStep01(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function lerpPose(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

/**
 * Computes windup -> strike -> recover interpolation weights for melee tools.
 */
function sampleSwingPhase(u, ready, peak, hit) {
  if (u < 0.30) {
    const t = smoothStep01(u / 0.30);
    return lerpPose(ready, peak, t);
  }
  if (u < 0.64) {
    const s = (u - 0.30) / 0.34;
    const fast = 1 - (1 - s) * (1 - s);
    return lerpPose(peak, hit, fast);
  }
  const r = smoothStep01((u - 0.64) / 0.36);
  return lerpPose(hit, ready, r);
}

/**
 * Shared upper-body bone controller + right-hand socket attachment for Player & RemotePlayer.
 * Layers rifle/pistol holding + shooting recoil and pickaxe/axe ready + swing poses over locomotion.
 */
export class CharacterWeaponPose {
  constructor(rootMesh, weaponMount) {
    this.rootMesh = rootMesh;
    this.weaponMount = weaponMount;
    this.handSocket = rootMesh?.getObjectByName('HandSocket_R') || null;
    this.hasSocket = Boolean(this.handSocket);

    if (this.hasSocket) {
      this.weaponMount.position.set(0, 0, 0);
      this.weaponMount.rotation.set(0, 0, 0);
      this.handSocket.add(this.weaponMount);
    } else {
      this.weaponMount.position.set(0.35, 0.94, -0.16);
      this.rootMesh?.add(this.weaponMount);
    }

    this.bones = {};
    this._restQuats = {};
    for (const name of [
      'Pelvis',
      'Torso',
      'Arm_R',
      'Forearm_R',
      'Arm_L',
      'Forearm_L',
      'Leg_L',
      'Shin_L',
      'Leg_R',
      'Shin_R',
    ]) {
      const node = rootMesh?.getObjectByName(name) || null;
      if (node) {
        this.bones[name] = node;
        this._restQuats[name] = node.quaternion.clone();
      }
    }

    this.poseBlend = 0;
  }

  /**
   * Aligns the weapon/tool grip inside HandSocket_R (when available).
   */
  syncWeaponMountGrip(equippedId) {
    if (!this.hasSocket) return;
    if (equippedId === 'rifle') {
      this.weaponMount.position.set(0, 0.06, 0.01);
    } else if (equippedId === 'pistol') {
      this.weaponMount.position.set(0, 0.055, 0.0);
    } else if (equippedId === 'axe' || equippedId === 'pickaxe' || equippedId === 'hoe' || equippedId === 'wateringcan' || equippedId === 'sickle' || equippedId === 'hammer') {
      this.weaponMount.position.set(0, 0.02, -0.02);
    } else {
      this.weaponMount.position.set(0, 0, 0);
    }
    this.weaponMount.rotation.set(0, 0, 0);
  }

  _blendBone(boneName, rotXYZ, weight) {
    if (weight <= 0.001) return;
    const bone = this.bones[boneName];
    const rest = this._restQuats[boneName];
    if (!bone || !rest) return;

    _euler.set(rotXYZ[0], rotXYZ[1], rotXYZ[2], 'XYZ');
    _deltaQuat.setFromEuler(_euler);
    _targetQuat.copy(rest).multiply(_deltaQuat);
    if (weight >= 0.999) {
      bone.quaternion.copy(_targetQuat);
    } else {
      bone.quaternion.slerp(_targetQuat, weight);
    }
  }

  /**
   * Poses legs and hands on the tractor seat and steering wheel while driving.
   * @param {number} steerAngle
   */
  applyDrivingPose(steerAngle = 0) {
    if (Object.keys(this.bones).length === 0) return;
    const turn = Math.max(-0.55, Math.min(0.55, steerAngle)) * 0.45;
    this._blendBone('Pelvis', [0, 0, 0], 1);
    this._blendBone('Torso', [-0.12, -turn * 0.35, turn * 0.15], 1);
    this._blendBone('Leg_L', [1.28, 0.08, -0.08], 1);
    this._blendBone('Shin_L', [-1.22, 0, 0], 1);
    this._blendBone('Leg_R', [1.28, -0.08, 0.08], 1);
    this._blendBone('Shin_R', [-1.22, 0, 0], 1);
    this._blendBone('Arm_L', [1.04 + turn * 0.32, 0, 0.16], 1);
    this._blendBone('Forearm_L', [0.56 - turn * 0.25, 0, 0.20], 1);
    this._blendBone('Arm_R', [1.04 - turn * 0.32, 0, -0.16], 1);
    this._blendBone('Forearm_R', [0.56 + turn * 0.25, 0, -0.20], 1);
  }

  /**
   * Restores skeleton bones back to resting pose when exiting a vehicle.
   */
  clearDrivingPose() {
    for (const [name, bone] of Object.entries(this.bones)) {
      const rest = this._restQuats[name];
      if (bone && rest) bone.quaternion.copy(rest);
    }
    this.poseBlend = 0;
  }

  /**
   * Applies upper-body bone pose right after AnimationMixer.update(), or drives fallback weaponMount rotation.
   */
  apply({
    dt = 0,
    equippedId = null,
    aimPitch = 0,
    swingTimer = 0,
    swingDuration = 0.34,
    recoilTimer = 0,
    recoilDuration = 0.12,
    celebrating = false,
    sprinting = false,
  } = {}) {
    const isGun = equippedId === 'rifle' || equippedId === 'pistol';
    const isTool = equippedId === 'axe' || equippedId === 'pickaxe' || equippedId === 'hoe' || equippedId === 'wateringcan' || equippedId === 'sickle' || equippedId === 'hammer';
    const isPunch = !isGun && !isTool && swingTimer > 0;
    const active = !celebrating && (isGun || isTool || isPunch);

    if (dt > 0) {
      const target = active ? 1 : 0;
      const step = Math.min(1, dt * 14);
      this.poseBlend += (target - this.poseBlend) * step;
    }

    if (!this.hasSocket || Object.keys(this.bones).length === 0) {
      const swingOffset =
        swingTimer > 0 && swingDuration > 0
          ? -Math.sin((swingTimer / swingDuration) * Math.PI) * 0.95
          : 0;
      const recoilOffset =
        recoilTimer > 0 && recoilDuration > 0
          ? Math.sin((recoilTimer / recoilDuration) * Math.PI) * 0.22
          : 0;
      this.weaponMount.rotation.x = aimPitch + swingOffset + recoilOffset;
      return;
    }

    const blend = active ? Math.max(this.poseBlend, swingTimer > 0 || recoilTimer > 0 ? 1 : 0) : this.poseBlend;
    if (blend <= 0.01) return;

    const kick =
      recoilTimer > 0 && recoilDuration > 0
        ? Math.sin((recoilTimer / recoilDuration) * Math.PI)
        : 0;

    if (equippedId === 'rifle') {
      if (sprinting && kick === 0) {
        // Two-handed tactical sprint cradle across chest (matches shooter locomotion)
        this._blendBone('Torso', [0.14, -0.26, 0], blend * 0.78);
        this._blendBone('Arm_R', [0.78, -0.24, 0.34], blend);
        this._blendBone('Forearm_R', [0.84, 0.08, 0.12], blend);
        this._blendBone('Arm_L', [0.92, 0.34, -0.66], blend);
        this._blendBone('Forearm_L', [0.94, 0.36, -0.28], blend);
        return;
      }
      this._blendBone('Torso', [-0.10 - aimPitch * 0.22 + 0.09 * kick, -0.16, 0], blend * 0.72);
      this._blendBone('Arm_R', [0.96 + aimPitch * 0.72 + 0.20 * kick, 0.06, 0.18], blend);
      this._blendBone('Forearm_R', [0.61 + aimPitch * 0.12 + 0.16 * kick, 0, 0], blend);
      this._blendBone('Arm_L', [0.88 + aimPitch * 0.65 + 0.14 * kick, 0, -0.52], blend);
      this._blendBone('Forearm_L', [0.74, 0.28, -0.34], blend);
      return;
    }

    if (equippedId === 'pistol') {
      this._blendBone('Torso', [-0.06 - aimPitch * 0.18 + 0.07 * kick, -0.12, 0], blend * 0.62);
      this._blendBone('Arm_R', [1.38 + aimPitch * 0.85 + 0.34 * kick, 0.04, 0.16], blend);
      this._blendBone('Forearm_R', [0.19 + 0.24 * kick, 0, 0], blend);
      this._blendBone('Arm_L', [1.20 + aimPitch * 0.75 + 0.20 * kick, 0, -0.56], blend);
      this._blendBone('Forearm_L', [0.42, 0.18, -0.30], blend);
      return;
    }

    if (isTool) {
      const torsoReady = [-0.05, 0.08, 0];
      const armRReady = [0.48 + aimPitch * 0.35, 0, -0.10];
      const foreRReady = [0.56, 0, 0.08];
      const armLReady = [0.22, 0, 0.08];
      const foreLReady = [0.45, 0, 0];

      if (swingTimer > 0 && swingDuration > 0) {
        const u = Math.max(0, Math.min(1, 1 - swingTimer / swingDuration));
        if (equippedId === 'pickaxe') {
          this._blendBone(
            'Torso',
            sampleSwingPhase(u, torsoReady, [0.16, 0.22, 0], [-0.34, -0.18, 0]),
            blend * 0.9
          );
          this._blendBone(
            'Arm_R',
            sampleSwingPhase(u, armRReady, [2.05, 0, 0.14], [0.28, 0, 0.04]),
            blend
          );
          this._blendBone(
            'Forearm_R',
            sampleSwingPhase(u, foreRReady, [0.65, 0, 0], [0.16, 0, 0]),
            blend
          );
          this._blendBone(
            'Arm_L',
            sampleSwingPhase(u, armLReady, [0.42, 0, 0.22], [0.15, 0, 0.12]),
            blend * 0.85
          );
          this._blendBone(
            'Forearm_L',
            sampleSwingPhase(u, foreLReady, [0.55, 0, 0.10], [0.40, 0, 0.06]),
            blend * 0.85
          );
        } else if (equippedId === 'hoe') {
          // Natural overhead-to-ground tilling chop (no crossed arms)
          this._blendBone(
            'Torso',
            sampleSwingPhase(u, torsoReady, [0.10, 0.14, 0], [-0.28, -0.10, 0]),
            blend * 0.88
          );
          this._blendBone(
            'Arm_R',
            sampleSwingPhase(u, armRReady, [1.68, 0, 0.16], [0.24, 0, 0.04]),
            blend
          );
          this._blendBone(
            'Forearm_R',
            sampleSwingPhase(u, foreRReady, [0.48, 0, 0], [0.15, 0, 0]),
            blend
          );
          this._blendBone(
            'Arm_L',
            sampleSwingPhase(u, armLReady, [0.36, 0, 0.18], [0.12, 0, 0.10]),
            blend * 0.85
          );
          this._blendBone(
            'Forearm_L',
            sampleSwingPhase(u, foreLReady, [0.52, 0, 0.08], [0.36, 0, 0.06]),
            blend * 0.85
          );
        } else if (equippedId === 'sickle') {
          // Horizontal reaping sweep
          this._blendBone(
            'Torso',
            sampleSwingPhase(u, torsoReady, [0.05, 0.34, 0], [-0.14, -0.36, 0]),
            blend * 0.85
          );
          this._blendBone(
            'Arm_R',
            sampleSwingPhase(u, armRReady, [0.85, -0.45, 0.42], [0.70, 0.50, -0.05]),
            blend
          );
          this._blendBone(
            'Forearm_R',
            sampleSwingPhase(u, foreRReady, [0.42, 0, 0], [0.28, 0, 0]),
            blend
          );
          this._blendBone(
            'Arm_L',
            sampleSwingPhase(u, armLReady, [0.30, 0, 0.22], [0.14, 0, 0.14]),
            blend * 0.8
          );
          this._blendBone(
            'Forearm_L',
            sampleSwingPhase(u, foreLReady, [0.48, 0, 0.08], [0.38, 0, 0.06]),
            blend * 0.8
          );
        } else if (equippedId === 'wateringcan') {
          // Gentle forward pour tilt
          this._blendBone(
            'Torso',
            sampleSwingPhase(u, torsoReady, [-0.08, 0.06, 0], [-0.18, 0.04, 0]),
            blend * 0.75
          );
          this._blendBone(
            'Arm_R',
            sampleSwingPhase(u, armRReady, [0.68, 0, 0.10], [1.02, 0, 0.06]),
            blend
          );
          this._blendBone(
            'Forearm_R',
            sampleSwingPhase(u, foreRReady, [0.46, 0, 0], [0.22, 0, 0]),
            blend
          );
          this._blendBone(
            'Arm_L',
            sampleSwingPhase(u, armLReady, [0.24, 0, 0.14], [0.20, 0, 0.14]),
            blend * 0.8
          );
        } else {
          // Axe diagonal cleave (right shoulder outward -> down-left, left arm balanced)
          this._blendBone(
            'Torso',
            sampleSwingPhase(u, torsoReady, [0.12, 0.34, 0], [-0.26, -0.36, 0]),
            blend * 0.9
          );
          this._blendBone(
            'Arm_R',
            sampleSwingPhase(u, armRReady, [1.62, 0, 0.34], [0.38, 0, -0.06]),
            blend
          );
          this._blendBone(
            'Forearm_R',
            sampleSwingPhase(u, foreRReady, [0.58, 0, 0], [0.20, 0, 0]),
            blend
          );
          this._blendBone(
            'Arm_L',
            sampleSwingPhase(u, armLReady, [0.38, 0, 0.24], [0.16, 0, 0.16]),
            blend * 0.85
          );
          this._blendBone(
            'Forearm_L',
            sampleSwingPhase(u, foreLReady, [0.52, 0, 0.08], [0.38, 0, 0.06]),
            blend * 0.85
          );
        }
      } else {
        this._blendBone('Torso', torsoReady, blend * 0.28);
        this._blendBone('Arm_R', armRReady, blend * 0.96);
        this._blendBone('Forearm_R', foreRReady, blend * 0.96);
      }
      return;
    }

    if (isPunch && swingDuration > 0) {
      const u = Math.max(0, Math.min(1, 1 - swingTimer / swingDuration));
      this._blendBone(
        'Torso',
        sampleSwingPhase(u, [0, 0, 0], [0.06, 0.26, 0], [-0.14, -0.35, 0]),
        blend
      );
      this._blendBone(
        'Arm_R',
        sampleSwingPhase(u, [0.35, 0, 0], [-0.32, 0, -0.18], [1.65 + aimPitch * 0.6, 0.12, -0.08]),
        blend
      );
      this._blendBone(
        'Forearm_R',
        sampleSwingPhase(u, [0.45, 0, 0], [1.35, 0, 0], [0.12, 0, 0]),
        blend
      );
      this._blendBone(
        'Arm_L',
        sampleSwingPhase(u, [0.25, 0, 0], [0.65, -0.1, 0.2], [0.85, -0.15, 0.25]),
        blend * 0.9
      );
      this._blendBone('Forearm_L', [0.85, 0, 0.18], blend * 0.9);
    }
  }
}
