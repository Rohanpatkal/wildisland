import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GAME_SETTINGS } from '../config/settings.js';

const PLOT_SIZE = 1.15;
const ROW_OFFSETS = [-0.34, 0, 0.34];

function buildPart(geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
  if (rx !== 0) g.rotateX(rx);
  if (ry !== 0) g.rotateY(ry);
  if (rz !== 0) g.rotateZ(rz);
  if (x !== 0 || y !== 0 || z !== 0) g.translate(x, y, z);
  return g;
}

function mergeParts(parts) {
  const merged = mergeGeometries(parts, false);
  for (const p of parts) p.dispose();
  return merged;
}

/**
 * Manages realistic furrowed farmland, closed seeded topsoil, irrigated trench moisture,
 * botanical 8-stage Minecraft-paced wheat growth, wind sway, and cut harvest stubble.
 */
export class FarmSystem {
  constructor(scene) {
    this.scene = scene;
    this.plots = new Map();
    this.particles = [];
    this.growthDuration = GAME_SETTINGS.tuning.wheatGrowthSeconds;

    // 1. Realistic Soil Materials (rough dry tilled clods -> smooth drilled bed -> glossy dark irrigated loam)
    this.tilledMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.96, metalness: 0.0 });
    this.seededMat = new THREE.MeshStandardMaterial({ color: 0x58361a, roughness: 0.90, metalness: 0.0 });
    this.wateredMat = new THREE.MeshStandardMaterial({ color: 0x2e1709, roughness: 0.34, metalness: 0.08 });
    this.trenchWaterMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      roughness: 0.08,
      metalness: 0.25,
      transparent: true,
      opacity: 0.42,
    });

    // 2. Crop & Seed Materials (Minecraft 8-stage green -> ripening gold)
    this.seedGrainMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.52 });
    this.stageSproutMats = [
      new THREE.MeshStandardMaterial({ color: 0x99e032, roughness: 0.78 }), // Stage 0: fresh lime coleoptile needles
      new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.74 }), // Stage 1: sprouting green blades
      new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.72 }), // Stage 2: leafy green grass tufts
      new THREE.MeshStandardMaterial({ color: 0x16a34a, roughness: 0.70 }), // Stage 3: dense tillering stems
      new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.68 }), // Stage 4: tall heading olive-green wheat
      new THREE.MeshStandardMaterial({ color: 0xc29315, roughness: 0.62 }), // Stage 5: ripening golden-olive heads
      new THREE.MeshStandardMaterial({ color: 0xdda822, roughness: 0.56 }), // Stage 6: almost ripe amber-gold
    ];
    this.stalkMat = new THREE.MeshStandardMaterial({ color: 0xd9a426, roughness: 0.66 });
    this.leafMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.64 });
    this.earMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.48 });
    this.stubbleMat = new THREE.MeshStandardMaterial({ color: 0xc89b3c, roughness: 0.84 });

    // 3. Shared Merged Template Geometries (zero per-plot allocation overhead)
    this.furrowSoilGeo = this._createFurrowSoilGeo();
    this.seededKernelsGeo = this._createSeededKernelsGeo();
    this.trenchWaterGeo = this._createTrenchWaterGeo();
    this.youngTuftGeo = this._createYoungTuftGeo();
    this.headingWheatGeo = this._createHeadingWheatGeo();
    this.ripeGeoSet = this._createRipeWheatGeos();
    this.stubbleGeo = this._createHarvestStubbleGeo();

    // 4. Compact Particle Geometries
    this.fxGeo = new THREE.DodecahedronGeometry(0.055, 0);
    this.seedDropGeo = new THREE.BoxGeometry(0.036, 0.082, 0.036);
    this.waterDropGeo = new THREE.SphereGeometry(0.042, 4, 4);
    this.dustGeo = new THREE.DodecahedronGeometry(0.075, 0);
    this.matCache = new Map();
    this.elapsed = 0;
  }

  _createFurrowSoilGeo() {
    const parts = [];
    const base = new THREE.BoxGeometry(1.12, 0.032, 1.12);
    parts.push(buildPart(base, 0, 0.01, 0));
    base.dispose();

    // Trapezoidal plowed soil ridges running along Z
    const ridgePrism = new THREE.CylinderGeometry(0.075, 0.145, 1.08, 4, 1);
    ridgePrism.rotateY(Math.PI * 0.25);
    ridgePrism.rotateX(Math.PI * 0.5);
    for (const rx of ROW_OFFSETS) {
      parts.push(buildPart(ridgePrism, rx, 0.036, 0, 0, 0, 0, 1.15, 0.48, 1.0));
    }
    ridgePrism.dispose();

    // Turned earth clods scattered naturally along ridges
    const clod = new THREE.DodecahedronGeometry(0.046, 0);
    for (let i = 0; i < 8; i += 1) {
      const rx = ROW_OFFSETS[i % 3] + Math.sin(i * 4.3) * 0.11;
      const rz = -0.44 + (i / 7) * 0.88;
      parts.push(buildPart(clod, rx, 0.058, rz, i * 0.6, i * 1.1, 0, 1.2, 0.72, 1.0));
    }
    clod.dispose();

    return mergeParts(parts);
  }

  _createSeededKernelsGeo() {
    const parts = [];
    const kernel = new THREE.BoxGeometry(0.036, 0.024, 0.058);
    for (const rx of ROW_OFFSETS) {
      for (const rz of [-0.36, -0.12, 0.12, 0.36]) {
        const jx = Math.sin(rx * 17 + rz * 9) * 0.03;
        parts.push(buildPart(kernel, rx + jx, 0.068, rz, 0.15, rx + rz, 0));
      }
    }
    kernel.dispose();
    return mergeParts(parts);
  }

  _createTrenchWaterGeo() {
    const parts = [];
    const strip = new THREE.BoxGeometry(0.11, 0.012, 1.04);
    for (const tx of [-0.17, 0.17]) {
      parts.push(buildPart(strip, tx, 0.028, 0));
    }
    strip.dispose();
    return mergeParts(parts);
  }

  _createYoungTuftGeo() {
    const parts = [];
    const blade = new THREE.ConeGeometry(0.022, 0.22, 4);
    blade.translate(0, 0.11, 0);
    for (const sx of ROW_OFFSETS) {
      for (const sz of ROW_OFFSETS) {
        for (let b = 0; b < 3; b += 1) {
          const ang = (b / 3) * Math.PI * 2 + sx * 2.1 + sz * 1.3;
          const jx = Math.cos(ang) * 0.032;
          const jz = Math.sin(ang) * 0.032;
          parts.push(
            buildPart(blade, sx + jx, 0.055, sz + jz, Math.sin(ang) * 0.28, ang, -Math.cos(ang) * 0.28)
          );
        }
      }
    }
    blade.dispose();
    return mergeParts(parts);
  }

  _createHeadingWheatGeo() {
    const parts = [];
    const stem = new THREE.CylinderGeometry(0.012, 0.018, 0.26, 4);
    stem.translate(0, 0.13, 0);
    const leaf = new THREE.BoxGeometry(0.022, 0.14, 0.008);
    leaf.translate(0, 0.07, 0);
    const head = new THREE.ConeGeometry(0.026, 0.095, 5);
    head.translate(0, 0.047, 0);

    for (const sx of ROW_OFFSETS) {
      for (const sz of ROW_OFFSETS) {
        for (let s = 0; s < 2; s += 1) {
          const ang = s * Math.PI + sx * 3.1 + sz * 2.7;
          const ox = sx + Math.cos(ang) * 0.042;
          const oz = sz + Math.sin(ang) * 0.042;
          const leanX = Math.sin(ang) * 0.09;
          const leanZ = Math.cos(ang) * 0.09;
          parts.push(buildPart(stem, ox, 0.055, oz, leanX, 0, leanZ));
          parts.push(buildPart(head, ox, 0.30, oz, leanX * 1.6, ang, leanZ * 1.6));
          parts.push(buildPart(leaf, ox, 0.14, oz, 0.55, ang, 0));
        }
      }
    }
    stem.dispose();
    leaf.dispose();
    head.dispose();
    return mergeParts(parts);
  }

  _createRipeWheatGeos() {
    const stalkParts = [];
    const earParts = [];
    const leafParts = [];

    const stem = new THREE.CylinderGeometry(0.013, 0.021, 0.62, 5);
    stem.translate(0, 0.31, 0);
    const leaf = new THREE.BoxGeometry(0.026, 0.22, 0.009);
    leaf.translate(0, 0.11, 0);
    const head = new THREE.CylinderGeometry(0.018, 0.034, 0.20, 5);
    head.translate(0, 0.10, 0);
    const awn = new THREE.ConeGeometry(0.016, 0.09, 4);
    awn.translate(0, 0.24, 0);

    for (const sx of ROW_OFFSETS) {
      for (const sz of ROW_OFFSETS) {
        for (let c = 0; c < 2; c += 1) {
          const seed = sx * 19.3 + sz * 11.7 + c * 3.1;
          const ox = sx + Math.sin(seed) * 0.055;
          const oz = sz + Math.cos(seed * 1.3) * 0.055;
          const hScale = 0.88 + (Math.abs(Math.sin(seed * 2.1)) * 0.26);
          const tiltX = Math.sin(seed) * 0.08;
          const tiltZ = Math.cos(seed) * 0.08;
          const topY = 0.05 + 0.60 * hScale;

          stalkParts.push(buildPart(stem, ox, 0.05, oz, tiltX, 0, tiltZ, 1, hScale, 1));
          leafParts.push(buildPart(leaf, ox, 0.22 * hScale, oz, 0.68, seed, 0));
          earParts.push(buildPart(head, ox + tiltZ * -0.18, topY, oz + tiltX * 0.18, tiltX * 2.2, seed, tiltZ * 2.2));
          earParts.push(buildPart(awn, ox + tiltZ * -0.18, topY, oz + tiltX * 0.18, tiltX * 2.2, seed, tiltZ * 2.2));
        }
      }
    }

    stem.dispose();
    leaf.dispose();
    head.dispose();
    awn.dispose();
    return {
      stalksGeo: mergeParts(stalkParts),
      earsGeo: mergeParts(earParts),
      leavesGeo: mergeParts(leafParts),
    };
  }

  _createHarvestStubbleGeo() {
    const parts = [];
    const stub = new THREE.CylinderGeometry(0.012, 0.020, 0.12, 4);
    stub.translate(0, 0.06, 0);
    for (const sx of ROW_OFFSETS) {
      for (const sz of ROW_OFFSETS) {
        for (let c = 0; c < 2; c += 1) {
          const seed = sx * 13 + sz * 17 + c * 2.7;
          const ox = sx + Math.sin(seed) * 0.05;
          const oz = sz + Math.cos(seed) * 0.05;
          parts.push(buildPart(stub, ox, 0.05, oz, Math.sin(seed) * 0.22, seed, Math.cos(seed) * 0.22));
        }
      }
    }
    stub.dispose();
    return mergeParts(parts);
  }

  _getParticleMat(colorHex) {
    let mat = this.matCache.get(colorHex);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ color: colorHex, transparent: true, opacity: 0.88 });
      this.matCache.set(colorHex, mat);
    }
    return mat;
  }

  _snap(val) {
    return Math.round(val / PLOT_SIZE) * PLOT_SIZE;
  }

  _key(gx, gz) {
    return `${gx.toFixed(2)},${gz.toFixed(2)}`;
  }

  applyEquipment(equipmentType, worldX, worldZ, world, tractorYaw = 0) {
    const gx = this._snap(worldX);
    const gz = this._snap(worldZ);

    if (!world.canFarmAt(gx, gz)) return null;

    const key = this._key(gx, gz);
    let plot = this.plots.get(key);

    if (equipmentType === 'restore') {
      return this.restoreGrassAt(gx, gz) ? 'restored' : null;
    }

    if (equipmentType === 'plow') {
      if (plot) return null;
      const y = world.getFloorY(gx, gz);
      const alignEW = Math.abs(Math.sin(tractorYaw)) > Math.abs(Math.cos(tractorYaw));
      plot = this._createPlot(key, gx, gz, y, alignEW);
      this.plots.set(key, plot);
      this._spawnBurst(gx, y + 0.12, gz, 0x6b4423, 10, 2.3);
      return 'tilled';
    }

    if (!plot) return null;

    if (equipmentType === 'seeder' && plot.stage === 'tilled') {
      plot.stage = 'seeded';
      plot.growth = 0;
      plot.growthStage = 0;
      this._setSoilMaterial(plot, this.seededMat);
      this._buildSeededVisual(plot);
      this._spawnBurst(gx, plot.y + 0.22, gz, 0xfde047, 8, 1.4);
      return 'seeded';
    }

    if (equipmentType === 'pump' && plot.stage === 'seeded') {
      plot.stage = 'watered';
      plot.growth = 0;
      this._setSoilMaterial(plot, this.wateredMat);
      this._buildGrowingVisual(plot, 0);
      this._applyGrowthStageVisual(plot, 0);
      this._spawnWaterSpray(gx, plot.y + 0.36, gz, 14, 2.1);
      return 'watered';
    }

    return null;
  }

  /**
   * Restores an accidentally plowed/seeded/unripe plot back into clean grass.
   */
  restoreGrassAt(worldX, worldZ) {
    const gx = this._snap(worldX);
    const gz = this._snap(worldZ);
    const key = this._key(gx, gz);
    const plot = this.plots.get(key);
    if (!plot || plot.stage === 'ripe') return false;

    this.scene.remove(plot.group);
    this.plots.delete(key);
    this._spawnBurst(gx, plot.y + 0.14, gz, 0x4ade80, 10, 1.8);
    return true;
  }

  _plotVariance(gx, gz) {
    const hash = Math.abs(Math.sin(gx * 12.9898 + gz * 78.233) * 43758.5453) % 1;
    return 0.8 + hash * 0.45;
  }

  _buildSeededVisual(plot) {
    plot.details.clear();
    plot.details.scale.set(1, 1, 1);
    plot.details.rotation.set(0, 0, 0);
    plot.sproutMesh = null;
    plot.waterPuddleMesh = null;

    const kernels = new THREE.Mesh(this.seededKernelsGeo, this.seedGrainMat);
    plot.details.add(kernels);
  }

  _buildGrowingVisual(plot, stageIndex) {
    plot.details.clear();
    plot.details.scale.set(1, 1, 1);
    plot.details.rotation.set(0, 0, 0);

    const puddle = new THREE.Mesh(this.trenchWaterGeo, this.trenchWaterMat);
    plot.details.add(puddle);
    plot.waterPuddleMesh = puddle;

    const useHeading = stageIndex >= 4;
    const mat = this.stageSproutMats[stageIndex] || this.stageSproutMats[0];
    const sproutMesh = new THREE.Mesh(useHeading ? this.headingWheatGeo : this.youngTuftGeo, mat);
    sproutMesh.castShadow = useHeading;
    plot.details.add(sproutMesh);
    plot.sproutMesh = sproutMesh;
    plot.usesHeadingMesh = useHeading;
  }

  _applyGrowthStageVisual(plot, stageIndex) {
    const idx = Math.max(0, Math.min(6, stageIndex));
    plot.growthStage = idx;

    const wantHeading = idx >= 4;
    if (!plot.sproutMesh || plot.usesHeadingMesh !== wantHeading) {
      this._buildGrowingVisual(plot, idx);
    }

    plot.sproutMesh.material = this.stageSproutMats[idx] || this.stageSproutMats[0];

    // Stages 0..3 grow from 0.32x -> 1.45x tufts; stages 4..6 scale heading stems 0.92x -> 1.38x
    const yScale = wantHeading
      ? [0.92, 1.14, 1.38][idx - 4]
      : [0.32, 0.62, 1.00, 1.42][idx];
    const xzScale = wantHeading
      ? [0.96, 1.04, 1.10][idx - 4]
      : [0.78, 0.90, 1.00, 1.08][idx];

    plot.sproutMesh.scale.set(xzScale, yScale, xzScale);
    if (plot.waterPuddleMesh) {
      plot.waterPuddleMesh.visible = idx <= 2;
    }
  }

  _buildRipeCrops(plot) {
    plot.details.clear();
    plot.details.scale.set(1, 1, 1);
    plot.details.rotation.set(0, 0, 0);
    plot.sproutMesh = null;
    plot.waterPuddleMesh = null;

    const stalks = new THREE.Mesh(this.ripeGeoSet.stalksGeo, this.stalkMat);
    stalks.castShadow = true;
    const leaves = new THREE.Mesh(this.ripeGeoSet.leavesGeo, this.leafMat);
    const ears = new THREE.Mesh(this.ripeGeoSet.earsGeo, this.earMat);
    ears.castShadow = true;

    plot.details.add(stalks, leaves, ears);
  }

  _buildHarvestStubble(plot) {
    plot.details.clear();
    plot.details.scale.set(1, 1, 1);
    plot.details.rotation.set(0, 0, 0);
    plot.sproutMesh = null;
    plot.waterPuddleMesh = null;

    const stubble = new THREE.Mesh(this.stubbleGeo, this.stubbleMat);
    plot.details.add(stubble);
  }

  _createPlot(key, gx, gz, y, alignEW = false) {
    const group = new THREE.Group();
    group.position.set(gx, y + 0.015, gz);

    const furrowGroup = new THREE.Group();
    if (alignEW) furrowGroup.rotation.y = Math.PI * 0.5;
    group.add(furrowGroup);

    const soilPad = new THREE.Mesh(this.furrowSoilGeo, this.tilledMat);
    soilPad.receiveShadow = true;
    furrowGroup.add(soilPad);

    const details = new THREE.Group();
    furrowGroup.add(details);
    this.scene.add(group);

    return {
      key,
      gx,
      gz,
      y,
      alignEW: Boolean(alignEW),
      stage: 'tilled',
      growth: 0,
      growthStage: 0,
      variance: this._plotVariance(gx, gz),
      group,
      soilPad,
      ridges: [],
      details,
      sproutMesh: null,
      waterPuddleMesh: null,
      usesHeadingMesh: false,
    };
  }

  exportPlots() {
    const out = [];
    for (const plot of this.plots.values()) {
      out.push({
        gx: plot.gx,
        gz: plot.gz,
        stage: plot.stage,
        growth: plot.growth,
        alignEW: Boolean(plot.alignEW),
      });
    }
    return out;
  }

  importPlots(list = [], world = null) {
    this.reset();
    if (!Array.isArray(list)) return;
    for (const item of list) {
      const gx = Number(item?.gx);
      const gz = Number(item?.gz);
      if (!Number.isFinite(gx) || !Number.isFinite(gz)) continue;
      const key = this._key(gx, gz);
      const y = world ? world.getFloorY(gx, gz) : 0;
      const plot = this._createPlot(key, gx, gz, y, Boolean(item.alignEW));
      plot.stage = item.stage || 'tilled';
      plot.growth = Number(item.growth) || 0;

      if (plot.stage === 'seeded') {
        this._setSoilMaterial(plot, this.seededMat);
        this._buildSeededVisual(plot);
      } else if (plot.stage === 'watered') {
        this._setSoilMaterial(plot, this.wateredMat);
        const plotDur = Math.max(3, this.growthDuration) * (plot.variance || 1);
        const progress = Math.min(1, plot.growth / plotDur);
        const stageIdx = Math.min(6, Math.floor(progress * 7));
        this._buildGrowingVisual(plot, stageIdx);
        this._applyGrowthStageVisual(plot, stageIdx);
      } else if (plot.stage === 'ripe') {
        this._setSoilMaterial(plot, this.wateredMat);
        this._buildRipeCrops(plot);
      }
      this.plots.set(key, plot);
    }
  }

  _setSoilMaterial(plot, mat) {
    plot.soilPad.material = mat;
  }

  _spawnBurst(x, y, z, color, count, speed) {
    if (this.particles.length > 110) return;
    const mat = this._getParticleMat(color);
    for (let i = 0; i < count; i += 1) {
      const p = new THREE.Mesh(this.fxGeo, mat);
      p.position.set(
        x + (Math.random() - 0.5) * 0.75,
        y,
        z + (Math.random() - 0.5) * 0.75
      );
      const a = Math.random() * Math.PI * 2;
      const horiz = (0.4 + Math.random() * 0.8) * speed;
      this.scene.add(p);
      this.particles.push({
        mesh: p,
        vx: Math.cos(a) * horiz,
        vy: 1.4 + Math.random() * 1.8,
        vz: Math.sin(a) * horiz,
        gravity: 7.5,
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
      });
    }
  }

  _spawnWaterSpray(x, y, z, count, speed) {
    if (this.particles.length > 110) return;
    const mat = this._getParticleMat(0x7dd3fc);
    for (let i = 0; i < count; i += 1) {
      const p = new THREE.Mesh(this.waterDropGeo, mat);
      p.position.set(x + (Math.random() - 0.5) * 0.9, y, z + (Math.random() - 0.5) * 0.9);
      const a = Math.random() * Math.PI * 2;
      const horiz = (0.35 + Math.random() * 0.75) * speed;
      this.scene.add(p);
      this.particles.push({
        mesh: p,
        vx: Math.cos(a) * horiz,
        vy: 0.6 + Math.random() * 1.2,
        vz: Math.sin(a) * horiz,
        gravity: 8.5,
        life: 0.36 + Math.random() * 0.18,
        maxLife: 0.54,
      });
    }
  }

  spawnTireDust(x, y, z, color = 0xb89b72) {
    if (this.particles.length > 110) return;
    const p = new THREE.Mesh(this.dustGeo, this._getParticleMat(color));
    p.position.set(x + (Math.random() - 0.5) * 0.28, y, z + (Math.random() - 0.5) * 0.28);
    this.scene.add(p);
    this.particles.push({
      mesh: p,
      vx: (Math.random() - 0.5) * 0.95,
      vy: 0.75 + Math.random() * 0.65,
      vz: (Math.random() - 0.5) * 0.95,
      gravity: 1.3,
      life: 0.44 + Math.random() * 0.22,
      maxLife: 0.66,
    });
  }

  spawnExhaustSmoke(x, y, z) {
    if (this.particles.length > 110) return;
    const p = new THREE.Mesh(this.dustGeo, this._getParticleMat(0x64748b));
    p.position.set(x, y, z);
    this.scene.add(p);
    this.particles.push({
      mesh: p,
      vx: (Math.random() - 0.5) * 0.35,
      vy: 1.6 + Math.random() * 0.55,
      vz: (Math.random() - 0.5) * 0.35,
      gravity: -0.35,
      life: 0.55,
      maxLife: 0.55,
    });
  }

  spawnSeederStream(x, y, z, yaw = 0) {
    if (this.particles.length > 110) return;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const mat = this._getParticleMat(0xfde047);
    for (const offset of [-0.36, 0, 0.36]) {
      const p = new THREE.Mesh(this.seedDropGeo, mat);
      p.position.set(x + cosY * offset, y + 0.46, z - sinY * offset);
      this.scene.add(p);
      this.particles.push({
        mesh: p,
        vx: (Math.random() - 0.5) * 0.28,
        vy: -0.55 - Math.random() * 0.5,
        vz: (Math.random() - 0.5) * 0.28,
        gravity: 8.5,
        life: 0.32,
        maxLife: 0.32,
      });
    }
  }

  spawnPumpSpray(x, y, z, yaw = 0) {
    if (this.particles.length > 110) return;
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const mat = this._getParticleMat(0x7dd3fc);
    for (const offset of [-0.54, -0.27, 0, 0.27, 0.54]) {
      const p = new THREE.Mesh(this.waterDropGeo, mat);
      p.position.set(x + cosY * offset, y + 0.42, z - sinY * offset);
      this.scene.add(p);
      this.particles.push({
        mesh: p,
        vx: cosY * offset * 0.6 + (Math.random() - 0.5) * 0.3,
        vy: -0.35 - Math.random() * 0.4,
        vz: -sinY * offset * 0.6 + (Math.random() - 0.5) * 0.3,
        gravity: 7.5,
        life: 0.30,
        maxLife: 0.30,
      });
    }
  }

  spawnWorkDust(equipmentType, x, y, z, yaw = 0) {
    if (equipmentType === 'restore') {
      return this.restoreGrassAt(gx, gz) ? 'restored' : null;
    }

    if (equipmentType === 'plow') {
      this._spawnBurst(x, y + 0.14, z, 0x7c5332, 5, 1.65);
      this.spawnTireDust(x, y + 0.16, z, 0x9c7b56);
    } else if (equipmentType === 'seeder') {
      this.spawnSeederStream(x, y, z, yaw);
    } else if (equipmentType === 'pump') {
      this.spawnPumpSpray(x, y, z, yaw);
    }
  }

  _harvestPlot(plot) {
    plot.stage = 'tilled';
    plot.growth = 0;
    plot.growthStage = 0;
    this._setSoilMaterial(plot, this.tilledMat);
    this._buildHarvestStubble(plot);
    this._spawnBurst(plot.gx, plot.y + 0.45, plot.gz, 0xfacc15, 9, 2.2);
  }

  harvestRipeAt(x, z, maxDist = 1.35) {
    let count = 0;
    for (const plot of this.plots.values()) {
      if (plot.stage !== 'ripe') continue;
      const dx = x - plot.gx;
      const dz = z - plot.gz;
      if (dx * dx + dz * dz <= maxDist * maxDist) {
        this._harvestPlot(plot);
        count += 1;
      }
    }
    return count;
  }

  setGrowthDuration(seconds) {
    this.growthDuration = Math.max(3, Number(seconds) || 240);
  }

  update(dt, playerPos, reducedMotion = false) {
    this.elapsed += dt;
    let newlyRipe = 0;
    let harvested = 0;

    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.scene.remove(pt.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      pt.vy -= (pt.gravity ?? 7.5) * dt;
      pt.mesh.position.x += pt.vx * dt;
      pt.mesh.position.y += pt.vy * dt;
      pt.mesh.position.z += pt.vz * dt;
      const ratio = Math.max(0.15, pt.life / pt.maxLife);
      pt.mesh.scale.setScalar(ratio);
    }

    for (const plot of this.plots.values()) {
      if (plot.stage === 'watered') {
        plot.growth += dt;
        const duration = Math.max(3, this.growthDuration) * (plot.variance || 1);
        const progress = Math.min(1, plot.growth / duration);
        if (progress >= 1) {
          plot.stage = 'ripe';
          plot.growthStage = 7;
          this._buildRipeCrops(plot);
          newlyRipe += 1;
        } else {
          const nextStage = Math.min(6, Math.floor(progress * 7));
          if (nextStage !== plot.growthStage) {
            this._applyGrowthStageVisual(plot, nextStage);
          }
          if (!reducedMotion && plot.sproutMesh && nextStage >= 2) {
            const swayAmp = 0.015 + ((nextStage - 2) / 4) * 0.025;
            plot.sproutMesh.rotation.z = Math.sin(this.elapsed * 2.1 + plot.gx * 0.9 + plot.gz * 0.7) * swayAmp;
          }
        }
      } else if (plot.stage === 'ripe') {
        if (!reducedMotion) {
          const wave = this.elapsed * 2.5 + plot.gx * 0.9 + plot.gz * 0.7;
          plot.details.rotation.z = Math.sin(wave) * 0.055;
          plot.details.rotation.x = Math.cos(wave * 0.8) * 0.022;
        }
        if (playerPos) {
          const dx = playerPos.x - plot.gx;
          const dz = playerPos.z - plot.gz;
          if (dx * dx + dz * dz <= 1.05 * 1.05) {
            this._harvestPlot(plot);
            harvested += 1;
          }
        }
      }
    }

    return { newlyRipe, harvested };
  }

  getStats() {
    let tilled = 0;
    let growing = 0;
    let ripe = 0;
    for (const plot of this.plots.values()) {
      if (plot.stage === 'tilled') tilled += 1;
      else if (plot.stage === 'seeded' || plot.stage === 'watered') growing += 1;
      else if (plot.stage === 'ripe') ripe += 1;
    }
    return { total: this.plots.size, tilled, growing, ripe };
  }

  reset() {
    for (const plot of this.plots.values()) {
      this.scene.remove(plot.group);
    }
    this.plots.clear();
    for (const pt of this.particles) {
      this.scene.remove(pt.mesh);
    }
    this.particles = [];
  }
}
