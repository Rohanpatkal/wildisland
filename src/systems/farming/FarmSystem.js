import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { defaultConfigManager } from '../../core/ConfigManager.js';
import { defaultDataRegistry } from '../../core/DataRegistry.js';
import { parseHexColor } from '../../lib/MathUtils.js';
import { ObjectPool } from '../../lib/ObjectPool.js';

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
 * botanical 8-stage wheat growth backed by JSON crop specs, wind sway, cut harvest stubble,
 * and pooled work particles.
 */
export class FarmSystem {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.configManager = options.configManager || defaultConfigManager;
    this.cropSpec = options.cropSpec || defaultDataRegistry.get('crops', 'wheat') || {};

    this.plotSize = Number(this.configManager.get('farming', 'plotSize', this.cropSpec.plotSize ?? 1.15));
    this.rowOffsets = Array.isArray(this.cropSpec.rowOffsets) ? this.cropSpec.rowOffsets : [-0.34, 0, 0.34];
    this.maxParticles = Math.min(72, Number(this.configManager.get('farming', 'workDustCap', 72)));
    this.earlyScales = this.cropSpec.earlyScales || { y: [0.32, 0.62, 1.0, 1.42], xz: [0.78, 0.9, 1.0, 1.08] };
    this.headingScales = this.cropSpec.headingScales || { y: [0.92, 1.14, 1.38], xz: [0.96, 1.04, 1.1] };

    this.plots = new Map();
    this.particles = [];
    this.growthDuration = Number(
      this.configManager.get('farming', 'wheatGrowthSeconds', this.configManager.get('game', 'wheatGrowthSeconds', 240))
    );

    // 1. Realistic Soil Materials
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

    // 2. Crop & Seed Materials loaded from data/crops/wheat.json
    const stageColorHexes = Array.isArray(this.cropSpec.stageColors)
      ? this.cropSpec.stageColors
      : ['#99e032', '#4ade80', '#22c55e', '#16a34a', '#65a30d', '#c29315', '#dda822'];
    const defaultRoughnesses = [0.78, 0.74, 0.72, 0.70, 0.68, 0.62, 0.56];
    this.seedGrainMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.52 });
    this.stageSproutMats = stageColorHexes.map(
      (hex, i) =>
        new THREE.MeshStandardMaterial({
          color: parseHexColor(hex, 0x22c55e),
          roughness: defaultRoughnesses[i] ?? 0.68,
        })
    );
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

    // 4. Compact Pooled Particle Geometries
    this.fxGeo = new THREE.DodecahedronGeometry(0.055, 0);
    this.seedDropGeo = new THREE.BoxGeometry(0.036, 0.082, 0.036);
    this.waterDropGeo = new THREE.SphereGeometry(0.042, 4, 4);
    this.dustGeo = new THREE.DodecahedronGeometry(0.075, 0);
    this.matCache = new Map();
    this.elapsed = 0;

    this.particlePool = new ObjectPool({
      create: () => {
        const mesh = new THREE.Mesh(this.fxGeo, this._getParticleMat(0x6b4423));
        mesh.visible = false;
        return {
          mesh,
          vx: 0,
          vy: 0,
          vz: 0,
          gravity: 7.5,
          life: 0,
          maxLife: 0.6,
        };
      },
      reset: (pt) => {
        pt.mesh.visible = false;
        pt.mesh.scale.setScalar(1);
        pt.mesh.position.set(0, -50, 0);
        pt.vx = 0;
        pt.vy = 0;
        pt.vz = 0;
        pt.gravity = 7.5;
        pt.life = 0;
        pt.maxLife = 0.6;
      },
      initialSize: 20,
      maxSize: this.maxParticles + 16,
    });
  }

  _createFurrowSoilGeo() {
    const parts = [];
    const base = new THREE.BoxGeometry(1.20, 0.042, 1.20);
    parts.push(buildPart(base, 0, 0.012, 0));
    base.dispose();

    const ridgePrism = new THREE.CylinderGeometry(0.082, 0.148, 1.19, 5, 1);
    ridgePrism.rotateY(Math.PI * 0.2);
    ridgePrism.rotateX(Math.PI * 0.5);
    for (const rx of [-0.41, -0.14, 0.14, 0.41]) {
      parts.push(buildPart(ridgePrism, rx, 0.040, 0, 0, 0, 0, 0.96, 0.52, 1.0));
    }
    ridgePrism.dispose();

    const clod = new THREE.DodecahedronGeometry(0.044, 0);
    for (let i = 0; i < 10; i += 1) {
      const rx = [-0.41, -0.14, 0.14, 0.41][i % 4] + Math.sin(i * 4.3) * 0.08;
      const rz = -0.48 + (i / 9) * 0.96;
      parts.push(buildPart(clod, rx, 0.062, rz, i * 0.6, i * 1.1, 0, 1.15, 0.72, 1.0));
    }
    clod.dispose();

    return mergeParts(parts);
  }

  _createSeededKernelsGeo() {
    const parts = [];
    const kernel = new THREE.BoxGeometry(0.036, 0.024, 0.058);
    for (const rx of this.rowOffsets) {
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
    const strip = new THREE.BoxGeometry(0.095, 0.014, 1.16);
    for (const tx of [-0.275, 0, 0.275]) {
      parts.push(buildPart(strip, tx, 0.032, 0));
    }
    strip.dispose();
    return mergeParts(parts);
  }

  _createYoungTuftGeo() {
    const parts = [];
    const blade = new THREE.ConeGeometry(0.022, 0.22, 4);
    blade.translate(0, 0.11, 0);
    for (const sx of this.rowOffsets) {
      for (const sz of this.rowOffsets) {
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

    for (const sx of this.rowOffsets) {
      for (const sz of this.rowOffsets) {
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

    for (const sx of [-0.38, 0, 0.38]) {
      for (const sz of [-0.38, 0, 0.38]) {
        for (let c = 0; c < 3; c += 1) {
          const seed = sx * 19.3 + sz * 11.7 + c * 3.1;
          const ox = sx + Math.sin(seed) * 0.055;
          const oz = sz + Math.cos(seed * 1.3) * 0.055;
          const hScale = 0.88 + Math.abs(Math.sin(seed * 2.1)) * 0.26;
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
    for (const sx of [-0.38, 0, 0.38]) {
      for (const sz of [-0.38, 0, 0.38]) {
        for (let c = 0; c < 3; c += 1) {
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

  _emitParticle(geo, colorHex, x, y, z, vx, vy, vz, gravity, life, maxLife) {
    if (this.particles.length >= this.maxParticles) return;
    const pt = this.particlePool.acquire();
    pt.mesh.geometry = geo;
    pt.mesh.material = this._getParticleMat(colorHex);
    pt.mesh.position.set(x, y, z);
    pt.mesh.scale.setScalar(1);
    pt.mesh.visible = true;
    pt.vx = vx;
    pt.vy = vy;
    pt.vz = vz;
    pt.gravity = gravity;
    pt.life = life;
    pt.maxLife = maxLife;
    if (!pt.mesh.parent) {
      this.scene?.add?.(pt.mesh);
    }
    this.particles.push(pt);
  }

  getPlotAt(worldX, worldZ) {
    const gx = this._snap(worldX);
    const gz = this._snap(worldZ);
    return this.plots.get(this._key(gx, gz)) || null;
  }

  _snap(val) {
    return Math.round(val / this.plotSize) * this.plotSize;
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
      return this.restoreGrassAt(gx, gz, world) ? 'restored' : null;
    }

    if (equipmentType === 'plow') {
      if (plot) return null;
      const y = world.getFloorY(gx, gz);
      const alignEW = Math.abs(Math.sin(tractorYaw)) > Math.abs(Math.cos(tractorYaw));
      plot = this._createPlot(key, gx, gz, y, alignEW);
      this.plots.set(key, plot);
      world?.clearFoliageInBounds?.(gx, gz, this.plotSize * 0.78);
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

  restoreGrassAt(worldX, worldZ, world = null) {
    const gx = this._snap(worldX);
    const gz = this._snap(worldZ);
    const key = this._key(gx, gz);
    const plot = this.plots.get(key);
    if (!plot || plot.stage === 'ripe') return false;

    this.scene?.remove?.(plot.group);
    this.plots.delete(key);
    const clearRadius = this.plotSize * 0.78;
    world?.restoreFoliageInBounds?.(gx, gz, clearRadius);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        if (dx === 0 && dz === 0) continue;
        const nx = gx + dx * this.plotSize;
        const nz = gz + dz * this.plotSize;
        if (this.plots.has(this._key(nx, nz))) {
          world?.clearFoliageInBounds?.(nx, nz, clearRadius);
        }
      }
    }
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

    const yScale = wantHeading
      ? this.headingScales.y[idx - 4]
      : this.earlyScales.y[idx];
    const xzScale = wantHeading
      ? this.headingScales.xz[idx - 4]
      : this.earlyScales.xz[idx];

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

  _refreshPlotVisual(plot) {
    if (!plot) return;
    if (plot.stage === 'seeded') {
      this._setSoilMaterial(plot, this.seededMat);
      this._buildSeededVisual(plot);
    } else if (plot.stage === 'watered' || plot.stage === 1) {
      this._setSoilMaterial(plot, this.wateredMat);
      this._applyGrowthStageVisual(plot, 1);
    }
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
    this.scene?.add?.(group);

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
      world?.clearFoliageInBounds?.(gx, gz, this.plotSize * 0.78);
    }
  }

  _setSoilMaterial(plot, mat) {
    plot.soilPad.material = mat;
  }

  _spawnBurst(x, y, z, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const horiz = (0.4 + Math.random() * 0.8) * speed;
      this._emitParticle(
        this.fxGeo,
        color,
        x + (Math.random() - 0.5) * 0.75,
        y,
        z + (Math.random() - 0.5) * 0.75,
        Math.cos(a) * horiz,
        1.4 + Math.random() * 1.8,
        Math.sin(a) * horiz,
        7.5,
        0.45 + Math.random() * 0.25,
        0.7
      );
    }
  }

  _spawnWaterSpray(x, y, z, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const horiz = (0.35 + Math.random() * 0.75) * speed;
      this._emitParticle(
        this.waterDropGeo,
        0x7dd3fc,
        x + (Math.random() - 0.5) * 0.9,
        y,
        z + (Math.random() - 0.5) * 0.9,
        Math.cos(a) * horiz,
        0.6 + Math.random() * 1.2,
        Math.sin(a) * horiz,
        8.5,
        0.36 + Math.random() * 0.18,
        0.54
      );
    }
  }

  spawnTireDust(x, y, z, color = 0xb89b72) {
    this._emitParticle(
      this.dustGeo,
      color,
      x + (Math.random() - 0.5) * 0.28,
      y,
      z + (Math.random() - 0.5) * 0.28,
      (Math.random() - 0.5) * 0.95,
      0.75 + Math.random() * 0.65,
      (Math.random() - 0.5) * 0.95,
      1.3,
      0.44 + Math.random() * 0.22,
      0.66
    );
  }

  spawnExhaustSmoke(x, y, z) {
    this._emitParticle(
      this.dustGeo,
      0x64748b,
      x,
      y,
      z,
      (Math.random() - 0.5) * 0.35,
      1.6 + Math.random() * 0.55,
      (Math.random() - 0.5) * 0.35,
      -0.35,
      0.55,
      0.55
    );
  }

  spawnSeederStream(x, y, z, yaw = 0) {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    for (const offset of [-0.36, 0, 0.36]) {
      this._emitParticle(
        this.seedDropGeo,
        0xfde047,
        x + cosY * offset,
        y + 0.46,
        z - sinY * offset,
        (Math.random() - 0.5) * 0.28,
        -0.55 - Math.random() * 0.5,
        (Math.random() - 0.5) * 0.28,
        8.5,
        0.32,
        0.32
      );
    }
  }

  spawnPumpSpray(x, y, z, yaw = 0) {
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    for (const offset of [-0.54, -0.27, 0, 0.27, 0.54]) {
      this._emitParticle(
        this.waterDropGeo,
        0x7dd3fc,
        x + cosY * offset,
        y + 0.42,
        z - sinY * offset,
        cosY * offset * 0.6 + (Math.random() - 0.5) * 0.3,
        -0.35 - Math.random() * 0.4,
        -sinY * offset * 0.6 + (Math.random() - 0.5) * 0.3,
        7.5,
        0.30,
        0.30
      );
    }
  }

  spawnWorkDust(equipmentType, x, y, z, yaw = 0) {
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

  harvestRipeAt(x, z, maxDist = 1.35, maxPlots = Infinity) {
    let count = 0;
    for (const plot of this.plots.values()) {
      if (count >= maxPlots) break;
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
        this.particlePool.release(pt);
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
      this.scene?.remove?.(plot.group);
    }
    this.plots.clear();
    for (let i = 0; i < this.particles.length; i += 1) {
      this.particlePool.release(this.particles[i]);
    }
    this.particles = [];
  }

  dispose() {
    this.reset();
    for (const pt of this.particlePool.pool || []) {
      this.scene?.remove?.(pt.mesh);
    }
    this.particlePool.disposeAll();
    this.furrowSoilGeo?.dispose?.();
    this.seededKernelsGeo?.dispose?.();
    this.trenchWaterGeo?.dispose?.();
    this.youngTuftGeo?.dispose?.();
    this.headingWheatGeo?.dispose?.();
    this.ripeGeoSet?.stalksGeo?.dispose?.();
    this.ripeGeoSet?.earsGeo?.dispose?.();
    this.ripeGeoSet?.leavesGeo?.dispose?.();
    this.stubbleGeo?.dispose?.();
    this.fxGeo?.dispose?.();
    this.seedDropGeo?.dispose?.();
    this.waterDropGeo?.dispose?.();
    this.dustGeo?.dispose?.();
    this.tilledMat?.dispose?.();
    this.seededMat?.dispose?.();
    this.wateredMat?.dispose?.();
    this.trenchWaterMat?.dispose?.();
    this.seedGrainMat?.dispose?.();
    this.stageSproutMats.forEach((m) => m.dispose?.());
    this.stalkMat?.dispose?.();
    this.leafMat?.dispose?.();
    this.earMat?.dispose?.();
    this.stubbleMat?.dispose?.();
    this.matCache.forEach((m) => m.dispose?.());
    this.matCache.clear();
  }
}
