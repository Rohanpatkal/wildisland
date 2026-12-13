import * as THREE from 'three';
import { defaultConfigManager } from './ConfigManager.js';
import { clamp, lerp, shortestAngleDiff } from '../lib/MathUtils.js';

/**
 * Manages third-person follow, free-look (Alt), ADS shoulder FOV/zoom,
 * tractor auto-centering camera, recoil kick, and ground collision push-in.
 */
export class CameraController {
  /**
   * @param {{ configManager?: import('./ConfigManager.js').ConfigManager | null }} [options]
   */
  constructor({ configManager = defaultConfigManager } = {}) {
    this.configManager = configManager || defaultConfigManager;
    this.cameraPivot = new THREE.Vector3(0, 0, 0);

    // Scratch vectors reused every frame to eliminate heap allocations.
    this._focusPoint = new THREE.Vector3();
    this._camOffset = new THREE.Vector3();
    this._camPos = new THREE.Vector3();

    this.reset();
  }

  _camCfg() {
    return this.configManager.getDomain('player').camera || {};
  }

  _worldCfg() {
    return this.configManager.getDomain('world') || {};
  }

  reset(pos = null) {
    const cam = this._camCfg();
    this.moveYaw = 0;
    this.freeYawOffset = 0;
    this.freePitchOffset = 0;
    this.cameraPitch = Number(cam.defaultPitch ?? 0.18);
    this.cameraDistance = Number(cam.distance ?? 4.6);
    this.currentFov = 60;
    this.tractorCamLookHoldTimer = 0;
    if (pos) {
      this.cameraPivot.copy(pos);
    } else {
      this.cameraPivot.set(0, 0, 0);
    }
  }

  snapPivot(pos) {
    if (pos) {
      this.cameraPivot.copy(pos);
    }
  }

  enterVehicle(vehicleYaw, mode) {
    if (Number.isFinite(vehicleYaw)) {
      this.moveYaw = vehicleYaw;
    }
    if (mode === 'tractor' || mode === 'harvester') {
      this.cameraPitch = clamp(this.cameraPitch, 0.24, 0.45);
      this.tractorCamLookHoldTimer = 0;
    }
  }

  applyRecoil(recoilPitch = 0, recoilYaw = 0) {
    const cam = this._camCfg();
    const minPitch = Number(cam.minPitch ?? -1.25);
    const maxPitch = Number(cam.maxPitch ?? 1.25);
    this.cameraPitch = clamp(this.cameraPitch - recoilPitch, minPitch, maxPitch);
    this.moveYaw += recoilYaw;
  }

  /**
   * Updates yaw/pitch/distance from mouse, keyboard look, free-look return, and tractor centering.
   */
  updateLook(
    dt,
    {
      mouseX = 0,
      mouseY = 0,
      zoomDelta = 0,
      turn = 0,
      freeLook = false,
      sens = { camera: 1, ads: 0.72, firing: 0.88, invertY: false },
      reducedMotion = false,
      drivingMode = null,
      tractor = null,
      celebratePressed = false,
    } = {}
  ) {
    const cam = this._camCfg();
    const minDist = Number(cam.minDistance ?? 2.8);
    const maxDist = Number(cam.maxDistance ?? 14);
    const minPitch = Number(cam.minPitch ?? -1.25);
    const maxPitch = Number(cam.maxPitch ?? 1.25);
    const mouseSensitivity = Number(cam.mouseSensitivity ?? 0.0022);
    const rotateSpeed = Number(cam.rotateSpeed ?? 2.0);
    const freeLookReturnSpeed = Number(cam.freeLookReturnSpeed ?? 12);

    const sensMult = sens.activeMult ?? sens.camera ?? 1;
    const invertSign = sens.invertY ? -1 : 1;

    const yawDelta = -mouseX * mouseSensitivity * sensMult + turn * rotateSpeed * dt;
    const pitchDelta = mouseY * mouseSensitivity * sensMult * invertSign;
    this.cameraDistance = clamp(this.cameraDistance + zoomDelta * 0.01, minDist, maxDist);

    if (freeLook) {
      this.freeYawOffset += yawDelta;
      this.freePitchOffset = clamp(this.cameraPitch + this.freePitchOffset + pitchDelta, minPitch, maxPitch) - this.cameraPitch;
    } else {
      this.moveYaw += yawDelta;
      this.cameraPitch = clamp(this.cameraPitch + pitchDelta, minPitch, maxPitch);
      if (reducedMotion || Math.abs(this.freeYawOffset) < 0.002) {
        this.freeYawOffset = 0;
      } else {
        this.freeYawOffset *= Math.exp(-freeLookReturnSpeed * dt);
      }
      if (reducedMotion || Math.abs(this.freePitchOffset) < 0.002) {
        this.freePitchOffset = 0;
      } else {
        this.freePitchOffset *= Math.exp(-freeLookReturnSpeed * dt);
      }
    }

    if ((drivingMode === 'tractor' || drivingMode === 'harvester') && tractor) {
      const userLooked = Math.abs(mouseX) > 1.2 || Math.abs(mouseY) > 1.2 || turn !== 0 || freeLook;
      if (userLooked) {
        this.tractorCamLookHoldTimer = 1.4;
      } else {
        this.tractorCamLookHoldTimer = Math.max(0, this.tractorCamLookHoldTimer - dt);
      }
      if (celebratePressed) {
        this.tractorCamLookHoldTimer = 0;
      }
      if (!freeLook && this.tractorCamLookHoldTimer <= 0) {
        const yawDiff = shortestAngleDiff(this.moveYaw, tractor.yaw);
        const speedAbs = Math.abs(tractor.speed);
        const followRate = speedAbs > 0.25 ? 3.8 : 2.4;
        const yawAlpha = reducedMotion ? 1 : 1 - Math.exp(-followRate * dt);
        this.moveYaw += yawDiff * yawAlpha;

        const targetDrivePitch = 0.28;
        const pitchAlpha = reducedMotion ? 1 : 1 - Math.exp(-1.6 * dt);
        this.cameraPitch = lerp(this.cameraPitch, targetDrivePitch, pitchAlpha);
      }
    } else {
      this.tractorCamLookHoldTimer = 0;
    }

    return this.moveYaw + this.freeYawOffset;
  }

  /**
   * Positions and orients `camera` cleanly around `followTarget` with zero per-frame Vector3 allocations.
   * @returns {{ camUnderwater: boolean }}
   */
  updateView(
    dt,
    {
      camera,
      followTarget,
      drivingMode = null,
      adsActive = false,
      hasWeapon = false,
      baseFov = 60,
      reducedMotion = false,
      getFloorY = null,
      playerUnderwater = false,
    } = {}
  ) {
    if (!camera || !followTarget) {
      return { camUnderwater: Boolean(playerUnderwater) };
    }

    const cam = this._camCfg();
    const targetHeight = Number(cam.targetHeight ?? 1.48);
    const followSmoothness = Number(cam.followSmoothness ?? 16);
    const minPitch = Number(cam.minPitch ?? -1.25);
    const maxPitch = Number(cam.maxPitch ?? 1.25);
    const oceanLevel = Number(this._worldCfg().oceanLevel ?? -0.26);

    const viewYaw = this.moveYaw + this.freeYawOffset;
    const viewPitch = clamp(this.cameraPitch + this.freePitchOffset, minPitch, maxPitch);

    const targetFov = adsActive ? Math.max(32, baseFov - 18) : baseFov;
    const fovAlpha = reducedMotion ? 1 : 1 - Math.exp(-12 * dt);
    this.currentFov = lerp(this.currentFov, targetFov, fovAlpha);
    if (Math.abs(camera.fov - this.currentFov) > 0.05) {
      camera.fov = this.currentFov;
      camera.updateProjectionMatrix();
    }

    if (reducedMotion) {
      this.cameraPivot.copy(followTarget);
    } else {
      const alpha = 1 - Math.exp(-followSmoothness * dt);
      this.cameraPivot.lerp(followTarget, alpha);
    }

    const activeDist =
      drivingMode === 'tank'
        ? Math.max(this.cameraDistance, 10.0)
        : drivingMode === 'harvester'
          ? Math.max(this.cameraDistance, 9.2)
          : drivingMode === 'tractor' || drivingMode === 'vehicle'
            ? Math.max(this.cameraDistance, 8.2)
            : adsActive
              ? Math.min(this.cameraDistance, 3.0)
              : this.cameraDistance;

    const shoulderOffset = !drivingMode ? (adsActive ? 0.62 : hasWeapon ? 0.48 : 0.32) : 0;
    const rightX = Math.cos(viewYaw) * shoulderOffset;
    const rightZ = -Math.sin(viewYaw) * shoulderOffset;

    this._focusPoint.set(
      this.cameraPivot.x + rightX,
      this.cameraPivot.y + (drivingMode ? 2.1 : adsActive ? 1.52 : targetHeight),
      this.cameraPivot.z + rightZ
    );

    const horizontalDist = Math.cos(viewPitch) * activeDist;
    const verticalOffset = Math.sin(viewPitch) * activeDist;
    this._camOffset.set(
      Math.sin(viewYaw) * horizontalDist,
      verticalOffset,
      Math.cos(viewYaw) * horizontalDist
    );

    this._camPos.copy(this._focusPoint).add(this._camOffset);

    const terrainFloor = getFloorY ? getFloorY(this._camPos.x, this._camPos.z) : 0;
    const minGroundY = terrainFloor + 0.35;
    if (this._camPos.y < minGroundY && this._camOffset.y < -0.001) {
      const scale = Math.max(0.2, (this._focusPoint.y - minGroundY) / -this._camOffset.y);
      this._camPos.copy(this._focusPoint).addScaledVector(this._camOffset, scale);
    }

    camera.position.copy(this._camPos);
    camera.lookAt(this._focusPoint);
    camera.updateMatrixWorld();

    const camUnderwater = this._camPos.y < oceanLevel || Boolean(playerUnderwater);
    return { camUnderwater };
  }
}
