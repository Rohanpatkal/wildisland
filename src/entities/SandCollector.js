import * as THREE from 'three';
import { bindAnimationClips, playClipState } from '../lib/AnimationUtils.js';
import { shortestAngleDiff } from '../lib/MathUtils.js';

export const SAND_EXPANSION_STEPS = 8;
export const SAND_STEP_BOOST = 0.75; // 8 * 0.75m = +6.0m total per cycle

export const SAND_COLLECTOR_LEVELS = {
  1: {
    level: 1,
    name: 'Timber Steam Dredger',
    maxFuel: 100, // 2 Wood logs (50% per Wood) — fills entire 75s cycle at once
    cycleSeconds: 75, // 1 min 15 sec exciting coastal reclaim cycle
    animSpeedMult: 1.0,
    upgradeCost: { wood: 4, stone: 3 },
    accentHex: 0xb87333,
  },
  2: {
    level: 2,
    name: 'Copper-Plated Dredger',
    maxFuel: 200, // 4 Wood logs storage
    cycleSeconds: 52, // ~52 sec (1.45x faster)
    animSpeedMult: 1.38,
    upgradeCost: { stone: 5, gold: 2 },
    accentHex: 0x38bdf8,
  },
  3: {
    level: 3,
    name: 'Turbo Titan Dredger',
    maxFuel: 300, // 6 Wood logs storage
    cycleSeconds: 34, // 34 sec turbo dredging
    animSpeedMult: 1.85,
    upgradeCost: null,
    accentHex: 0xfacc15,
  },
};

export function getSandCollectorLevelSpec(level = 1) {
  const clean = Math.max(1, Math.min(3, Math.floor(Number(level) || 1)));
  return SAND_COLLECTOR_LEVELS[clean];
}

/**
 * Coastal ocean Sand Collector machine.
 * Burns Wood in its furnace to dredge ocean sand gradually over 2-5 minutes,
 * expanding the island step-by-step (+0.75m x 8 = +6.0m tile) with upgradeable Levels 1-3.
 */
export class SandCollector {
  constructor(angle, model = null, animations = []) {
    this.angle = angle;
    this.level = 1;
    this.fuel = 0;
    this.sandProgress = 0;
    this.completed = false;
    this.expansionsDone = 0;
    this.maxExpansions = 3;
    this.appliedSteps = 0;
    this.activeExpansionKey = null;

    this.mesh = model || this._createFallbackMesh();
    this.drum = this.mesh.getObjectByName('CollectorDrum') || null;
    this.mainGear = this.mesh.getObjectByName('DriveGearMain') || null;
    this.upperGear = this.mesh.getObjectByName('DriveGearUpper') || null;
    this.chuteGear = this.mesh.getObjectByName('DriveGearChute') || null;
    this.beacon = this.mesh.getObjectByName('CollectorBeacon') || null;
    this.sandHeap = this.mesh.getObjectByName('SandHeap') || null;
    this.chimneyMouth = this.mesh.getObjectByName('ChimneyMouth') || null;
    this.chuteMouth = this.mesh.getObjectByName('SandChuteMouth') || null;
    this.fireMeshes = [];
    this.copperBands = [];
    this.mesh.traverse((child) => {
      if (!child.isMesh) return;
      const name = String(child.name || '');
      if (name.startsWith('FurnaceFire')) this.fireMeshes.push(child);
      if (name.startsWith('BoilerBand')) this.copperBands.push(child);
    });

    this.x = 0;
    this.z = 0;
    this._vfxClock = 0;

    // Bind Blender GLB NLA animations ('Idle', 'Operate') when present
    this.animRig = { mixer: null, actions: {}, currentState: null };
    this.mixer = null;
    this.actions = {};
    this._setupAnimations(animations);

    // Lightweight pooled gameplay VFX + continuous growing shore sandbank preview
    this._vfxGroup = new THREE.Group();
    this.mesh.add(this._vfxGroup);
    this._smokePool = [];
    this._splashPool = [];
    this._sandPool = [];
    this._sandBankMesh = null;
    this._initVfxPools();

    this.setLevel(1);
    this._syncBeaconColor();
    this._syncVisualState(0, false);
  }

  _setupAnimations(animations) {
    if (!Array.isArray(animations) || animations.length === 0) return;
    this.animRig = bindAnimationClips(this.mesh, animations, new Set());
    this.mixer = this.animRig.mixer;
    this.actions = this.animRig.actions;
    if (this.actions.Idle) {
      playClipState(this.animRig, 'Idle', 0.1);
    } else if (this.actions.Operate) {
      playClipState(this.animRig, 'Operate', 0.1);
    }
  }

  _initVfxPools() {
    const smokeGeo = new THREE.IcosahedronGeometry(0.16, 0);
    const splashGeo = new THREE.BoxGeometry(0.08, 0.08, 0.08);
    const sandGeo = new THREE.BoxGeometry(0.065, 0.065, 0.065);

    for (let i = 0; i < 8; i += 1) {
      const m = new THREE.Mesh(
        smokeGeo,
        new THREE.MeshBasicMaterial({ color: 0xcbd5e1, transparent: true, opacity: 0.7 })
      );
      m.visible = false;
      this._vfxGroup.add(m);
      this._smokePool.push({ mesh: m, phase: i / 8 });
    }
    for (let i = 0; i < 10; i += 1) {
      const m = new THREE.Mesh(
        splashGeo,
        new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0xe0f2fe : 0x38bdf8, transparent: true, opacity: 0.85 })
      );
      m.visible = false;
      this._vfxGroup.add(m);
      this._splashPool.push({ mesh: m, phase: i / 10, side: (i % 5) - 2 });
    }
    for (let i = 0; i < 10; i += 1) {
      const m = new THREE.Mesh(
        sandGeo,
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9 })
      );
      m.visible = false;
      this._vfxGroup.add(m);
      this._sandPool.push({ mesh: m, phase: i / 10, jitter: ((i * 37) % 10) / 10 - 0.5 });
    }

    // Visual rising wet-sand bar on ocean side so continuous progress is visible between mesh steps
    const bankGeo = new THREE.CylinderGeometry(1.15, 1.45, 0.36, 10);
    const bankMat = new THREE.MeshStandardMaterial({ color: 0xebd18c, roughness: 0.94, transparent: true, opacity: 0.88 });
    this._sandBankMesh = new THREE.Mesh(bankGeo, bankMat);
    this._sandBankMesh.position.set(0, -0.08, -1.65);
    this._sandBankMesh.visible = false;
    this._vfxGroup.add(this._sandBankMesh);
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

  setLevel(level = 1) {
    const spec = getSandCollectorLevelSpec(level);
    this.level = spec.level;
    this.maxFuel = spec.maxFuel;
    this.cycleSeconds = spec.cycleSeconds;
    this.collectRatePerSec = 100 / this.cycleSeconds;
    this.fuelDrainPerSec = 100 / this.cycleSeconds; // 100 fuel (2 Wood) always runs 1 complete cycle
    this.animSpeedMult = spec.animSpeedMult;

    for (const band of this.copperBands) {
      if (band.material?.color) {
        band.material.color.setHex(spec.accentHex);
      }
    }
    return spec;
  }

  getLevelSpec() {
    return getSandCollectorLevelSpec(this.level);
  }

  canUpgrade() {
    return this.level < 3;
  }

  getNextUpgradeSpec() {
    if (!this.canUpgrade()) return null;
    const cur = this.getLevelSpec();
    const next = getSandCollectorLevelSpec(this.level + 1);
    return {
      nextLevel: next.level,
      name: next.name,
      cost: cur.upgradeCost,
      nextMaxFuel: next.maxFuel,
      nextCycleSeconds: next.cycleSeconds,
    };
  }

  upgrade() {
    if (!this.canUpgrade()) return false;
    this.setLevel(this.level + 1);
    return true;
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

  _syncBeaconColor() {
    if (!this.beacon?.material) return;
    const hex = this.completed ? 0xfacc15 : this.isRunning() ? 0x22c55e : 0xef4444;
    this.beacon.material.color?.setHex?.(hex);
    this.beacon.material.emissive?.setHex?.(hex);
    this.beacon.material.emissiveIntensity = this.completed ? 0.9 : this.isRunning() ? 0.65 : 0.35;
  }

  _syncVisualState(dt, running) {
    // Furnace firebox emissive glow when burning wood
    const fireGlow = running ? 2.1 + Math.sin(this._vfxClock * 11.0) * 0.45 : this.fuel > 0 ? 0.55 : 0.1;
    for (const fm of this.fireMeshes) {
      if (fm.material && fm.material.emissiveIntensity !== undefined) {
        fm.material.emissiveIntensity = fireGlow;
      }
    }

    // Dynamic sand mound scale growing with sandProgress
    if (this.sandHeap) {
      const fill = this.completed ? 1.0 : Math.min(1, Math.max(0.18, 0.18 + (this.sandProgress / 100) * 0.82));
      this.sandHeap.scale.set(0.65 + fill * 0.4, fill, 0.65 + fill * 0.4);
    }

    // Continuous growing wet-sand deposit bank in front of ocean scoop between terrain rebuild steps
    if (this._sandBankMesh) {
      const stepFrac = (this.sandProgress % (100 / SAND_EXPANSION_STEPS)) / (100 / SAND_EXPANSION_STEPS);
      if (running || (!this.completed && this.sandProgress > 0)) {
        this._sandBankMesh.visible = true;
        const grow = 0.25 + stepFrac * 0.85;
        this._sandBankMesh.scale.set(grow, 0.4 + stepFrac * 0.7, grow);
      } else {
        this._sandBankMesh.visible = false;
      }
    }

    // Hide pooled particles when idle or reducedMotion active
    if (!running || dt <= 0) {
      for (const p of this._smokePool) p.mesh.visible = false;
      for (const p of this._splashPool) p.mesh.visible = false;
      for (const p of this._sandPool) p.mesh.visible = false;
      return;
    }

    const chimPos = this.chimneyMouth?.position;
    const cx = chimPos ? chimPos.x : 0;
    const cy = chimPos ? chimPos.y : 2.46;
    const cz = chimPos ? chimPos.z : 0.48;

    for (const p of this._smokePool) {
      const t = (this._vfxClock * 0.68 * this.animSpeedMult + p.phase) % 1;
      p.mesh.visible = true;
      p.mesh.position.set(
        cx + Math.sin(t * 5.2 + p.phase * 6) * 0.12,
        cy + t * 1.45,
        cz - t * 0.35
      );
      p.mesh.scale.setScalar(0.65 + t * 1.35);
      p.mesh.material.opacity = Math.max(0.05, (1 - t) * 0.62);
    }

    const drumPos = this.drum?.position;
    const dx = drumPos ? drumPos.x : 0;
    const dy = drumPos ? drumPos.y : -0.18;
    const dz = drumPos ? drumPos.z : -2.52;

    for (const p of this._splashPool) {
      const t = (this._vfxClock * 1.35 * this.animSpeedMult + p.phase) % 1;
      const archY = Math.sin(t * Math.PI) * 0.58;
      p.mesh.visible = true;
      p.mesh.position.set(
        dx + p.side * (0.22 + t * 0.25),
        Math.max(-0.08, dy + 0.12 + archY),
        dz + (t - 0.5) * 0.65
      );
      p.mesh.scale.setScalar(0.75 + Math.sin(t * Math.PI) * 0.6);
      p.mesh.material.opacity = Math.max(0.1, (1 - t) * 0.85);
    }

    const mouthPos = this.chuteMouth?.position;
    const sx = mouthPos ? mouthPos.x : 0;
    const sy = mouthPos ? mouthPos.y : 0.84;
    const sz = mouthPos ? mouthPos.z : 1.78;

    for (const p of this._sandPool) {
      const t = (this._vfxClock * 1.55 * this.animSpeedMult + p.phase) % 1;
      p.mesh.visible = true;
      p.mesh.position.set(
        sx + p.jitter * (0.28 + t * 0.32),
        sy - t * t * 0.82,
        sz + t * 0.36
      );
      p.mesh.rotation.y += dt * 4;
      p.mesh.material.opacity = Math.max(0.2, 1 - t * 0.65);
    }
  }

  getRemainingSeconds() {
    if (this.completed || this.sandProgress >= 100) return 0;
    return Math.max(1, Math.ceil((100 - this.sandProgress) / Math.max(0.01, this.collectRatePerSec)));
  }

  formatRemainingTime() {
    const secs = this.getRemainingSeconds();
    if (secs <= 0) return 'Done';
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
  }

  canStartNextCycle(worldExpansions = []) {
    if (!this.completed) return false;
    let sectorCount = 0;
    for (const exp of worldExpansions || []) {
      if (Math.abs(shortestAngleDiff(this.angle, exp.angle)) < (exp.width || 0.48) * 0.72) {
        sectorCount += 1;
      }
    }
    return sectorCount < this.maxExpansions;
  }

  restartCycle() {
    if (!this.completed) return false;
    this.completed = false;
    this.sandProgress = 0;
    this.appliedSteps = 0;
    this.activeExpansionKey = null;
    this._syncBeaconColor();
    return true;
  }

  addFuel(availableWood = 1) {
    if (this.completed || this.fuel >= this.maxFuel || availableWood <= 0) return 0;
    const fuelPerWood = 50;
    const neededWood = Math.min(availableWood, Math.ceil((this.maxFuel - this.fuel) / fuelPerWood));
    if (neededWood <= 0) return 0;
    this.fuel = Math.min(this.maxFuel, this.fuel + neededWood * fuelPerWood);
    this._syncBeaconColor();
    return neededWood;
  }

  isRunning() {
    return !this.completed && this.fuel > 0 && this.sandProgress < 100;
  }

  canExpand() {
    return !this.completed && this.sandProgress >= 100;
  }

  _ensureCycleKey() {
    if (!this.activeExpansionKey) {
      this.activeExpansionKey = `sc_${this.angle.toFixed(3)}_${this.expansionsDone + 1}`;
    }
    return this.activeExpansionKey;
  }

  triggerExpand() {
    if (!this.canExpand()) return false;
    const key = this._ensureCycleKey();
    this.completed = true;
    this.expansionsDone += 1;
    this.appliedSteps = SAND_EXPANSION_STEPS;
    this.activeExpansionKey = null;
    this._syncBeaconColor();
    return {
      key,
      angle: this.angle,
      boost: SAND_EXPANSION_STEPS * SAND_STEP_BOOST,
      width: 0.48,
      level: Math.min(3, this.expansionsDone),
    };
  }

  reset(world) {
    this.level = 1;
    this.setLevel(1);
    this.fuel = 0;
    this.sandProgress = 0;
    this.completed = false;
    this.expansionsDone = 0;
    this.appliedSteps = 0;
    this.activeExpansionKey = null;
    this._syncBeaconColor();
    this._syncVisualState(0, false);
    if (world) {
      this.placeOnShore(world);
    }
  }

  update(dt, reducedMotion = false) {
    let justFinished = false;
    let stepExpansion = null;
    let dredgingLoot = null;

    if (!this.completed && this.fuel > 0 && this.sandProgress < 100) {
      this.fuel = Math.max(0, this.fuel - this.fuelDrainPerSec * dt);
      this.sandProgress = Math.min(100, this.sandProgress + this.collectRatePerSec * dt);

      const stepPct = 100 / SAND_EXPANSION_STEPS;
      const reachedStep = Math.min(SAND_EXPANSION_STEPS, Math.floor((this.sandProgress + 1e-6) / stepPct));
      if (reachedStep > this.appliedSteps && reachedStep < SAND_EXPANSION_STEPS) {
        this.appliedSteps = reachedStep;
        stepExpansion = {
          key: this._ensureCycleKey(),
          angle: this.angle,
          boost: Number((reachedStep * SAND_STEP_BOOST).toFixed(2)),
          stepBoost: SAND_STEP_BOOST,
          step: reachedStep,
          totalSteps: SAND_EXPANSION_STEPS,
          width: 0.48,
          level: Math.min(3, this.expansionsDone + 1),
        };
        if (reachedStep === 2) {
          dredgingLoot = { itemId: 'coin', count: 3 + this.level, label: 'Sea Coins Washed Ashore!' };
        } else if (reachedStep === 4) {
          dredgingLoot = { itemId: 'stone', count: 2, label: 'Dredged Sea Boulders!' };
        } else if (reachedStep === 6) {
          dredgingLoot = { itemId: 'wheatseed', count: 1, label: 'Watertight Seed Crate Found!' };
        }
      }

      if (this.sandProgress >= 100) {
        justFinished = true;
      }
    }

    const running = this.isRunning();
    this._syncBeaconColor();

    if (!reducedMotion && dt > 0) {
      this._vfxClock += dt;
      if (this.mixer) {
        const targetState = running && this.actions.Operate ? 'Operate' : 'Idle';
        if (this.actions[targetState] && this.animRig.currentState !== targetState) {
          playClipState(this.animRig, targetState, 0.22);
        }
        this.mixer.update(dt * (running ? 1.15 * this.animSpeedMult : 0.75));
      } else if (running) {
        if (this.drum) this.drum.rotation.x += dt * 2.6 * this.animSpeedMult;
        if (this.mainGear) this.mainGear.rotation.x -= dt * 2.2 * this.animSpeedMult;
        if (this.upperGear) this.upperGear.rotation.x -= dt * 3.4 * this.animSpeedMult;
        if (this.chuteGear) this.chuteGear.rotation.x += dt * 3.4 * this.animSpeedMult;
      }
      if (this.beacon) {
        this.beacon.rotation.y += dt * (this.completed ? 5.5 : running ? 2.2 * this.animSpeedMult : 0.4);
      }
      this._syncVisualState(dt, running);
    } else {
      this._syncVisualState(0, false);
    }
    return { justFinished, stepExpansion, dredgingLoot };
  }
}

export { shortestAngleDiff };
