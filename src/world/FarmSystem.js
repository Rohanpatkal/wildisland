import * as THREE from 'three';
import { GAME_SETTINGS } from '../config/settings.js';

const PLOT_SIZE = 1.15;

/**
 * Manages compact realistic furrowed farmland, seeded rows, irrigated soil,
 * swaying wheat crops, particle bursts, and harvesting.
 */
export class FarmSystem {
  constructor(scene) {
    this.scene = scene;
    this.plots = new Map();
    this.particles = [];
    this.growthDuration = GAME_SETTINGS.tuning.wheatGrowthSeconds;

    this.soilPadGeo = new THREE.BoxGeometry(1.10, 0.035, 1.10);
    this.ridgeGeo = new THREE.BoxGeometry(0.24, 0.055, 1.06);
    this.tilledMat = new THREE.MeshStandardMaterial({ color: 0x6e4726, roughness: 0.96 });
    this.seededMat = new THREE.MeshStandardMaterial({ color: 0x5c3a1e, roughness: 0.90 });
    this.wateredMat = new THREE.MeshStandardMaterial({ color: 0x321a0b, roughness: 0.40, metalness: 0.05 });

    this.seedGrainGeo = new THREE.BoxGeometry(0.05, 0.035, 0.07);
    this.seedGrainMat = new THREE.MeshStandardMaterial({ color: 0xfde047, roughness: 0.55 });
    this.seedMoundGeo = new THREE.SphereGeometry(0.06, 5, 4);
    this.seedMoundMat = new THREE.MeshStandardMaterial({ color: 0x52341b, roughness: 0.9 });
    this.sproutGeo = new THREE.ConeGeometry(0.058, 0.21, 5);
    this.sproutMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, roughness: 0.72 });

    this.stalkGeo = new THREE.CylinderGeometry(0.022, 0.035, 0.62, 5);
    this.stalkMat = new THREE.MeshStandardMaterial({ color: 0xd9a426, roughness: 0.68 });
    this.earGeo = new THREE.ConeGeometry(0.052, 0.22, 5);
    this.earMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.52 });

    this.fxGeo = new THREE.BoxGeometry(0.075, 0.075, 0.075);
    this.seedDropGeo = new THREE.BoxGeometry(0.042, 0.088, 0.042);
    this.dustGeo = new THREE.DodecahedronGeometry(0.075, 0);
    this.matCache = new Map();
    this.elapsed = 0;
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

    if (equipmentType === 'plow') {
      if (plot) return null;
      const y = world.getFloorY(gx, gz);
      const alignEW = Math.abs(Math.sin(tractorYaw)) > Math.abs(Math.cos(tractorYaw));
      plot = this._createPlot(key, gx, gz, y, alignEW);
      this.plots.set(key, plot);
      this._spawnBurst(gx, y + 0.12, gz, 0x6b4423, 8, 2.2);
      return 'tilled';
    }

    if (!plot) return null;

    if (equipmentType === 'seeder' && plot.stage === 'tilled') {
      plot.stage = 'seeded';
      plot.growth = 0;
      this._setSoilMaterial(plot, this.seededMat);
      this._buildSprouts(plot.details);
      this._spawnBurst(gx, plot.y + 0.25, gz, 0xfde047, 8, 1.4);
      return 'seeded';
    }

    if (equipmentType === 'pump' && plot.stage === 'seeded') {
      plot.stage = 'watered';
      this._setSoilMaterial(plot, this.wateredMat);
      this._spawnBurst(gx, plot.y + 0.38, gz, 0x38bdf8, 12, 2.0);
      return 'watered';
    }

    return null;
  }

  _createPlot(key, gx, gz, y, alignEW = false) {
    const group = new THREE.Group();
    group.position.set(gx, y + 0.015, gz);

    const furrowGroup = new THREE.Group();
    if (alignEW) furrowGroup.rotation.y = Math.PI * 0.5;
    group.add(furrowGroup);

    const soilPad = new THREE.Mesh(this.soilPadGeo, this.tilledMat);
    soilPad.receiveShadow = true;
    furrowGroup.add(soilPad);

    const ridges = [];
    for (const rx of [-0.34, 0, 0.34]) {
      const ridge = new THREE.Mesh(this.ridgeGeo, this.tilledMat);
      ridge.position.set(rx, 0.035, 0);
      ridge.receiveShadow = true;
      furrowGroup.add(ridge);
      ridges.push(ridge);
    }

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
      group,
      soilPad,
      ridges,
      details,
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
        this._buildSprouts(plot.details);
      } else if (plot.stage === 'watered') {
        this._setSoilMaterial(plot, this.wateredMat);
        this._buildSprouts(plot.details);
        const progress = Math.min(1, plot.growth / Math.max(3, this.growthDuration));
        plot.details.scale.set(1 + progress * 0.25, 1 + progress * 1.35, 1 + progress * 0.25);
      } else if (plot.stage === 'ripe') {
        this._setSoilMaterial(plot, this.wateredMat);
        this._buildRipeCrops(plot.details);
      }
      this.plots.set(key, plot);
    }
  }

  _setSoilMaterial(plot, mat) {
    plot.soilPad.material = mat;
    for (const r of plot.ridges) {
      r.material = mat;
    }
  }

  _buildSprouts(container) {
    container.clear();
    for (const sx of [-0.34, 0, 0.34]) {
      for (const sz of [-0.34, 0, 0.34]) {
        const mound = new THREE.Mesh(this.seedMoundGeo, this.seedMoundMat);
        mound.position.set(sx, 0.06, sz);
        container.add(mound);

        const seedGrain = new THREE.Mesh(this.seedGrainGeo, this.seedGrainMat);
        seedGrain.position.set(sx + 0.05, 0.08, sz);
        container.add(seedGrain);

        const sprout = new THREE.Mesh(this.sproutGeo, this.sproutMat);
        sprout.position.set(sx, 0.16, sz);
        container.add(sprout);
      }
    }
  }

  _buildRipeCrops(container) {
    container.clear();
    for (const sx of [-0.34, 0, 0.34]) {
      for (const sz of [-0.34, 0, 0.34]) {
        const jx = (Math.sin(sx * 19 + sz * 7) * 0.035);
        const jz = (Math.cos(sx * 11 + sz * 23) * 0.035);

        const stalk = new THREE.Mesh(this.stalkGeo, this.stalkMat);
        stalk.position.set(sx + jx, 0.34, sz + jz);
        stalk.castShadow = true;
        container.add(stalk);

        const ear = new THREE.Mesh(this.earGeo, this.earMat);
        ear.position.set(sx + jx, 0.72, sz + jz);
        ear.castShadow = true;
        container.add(ear);
      }
    }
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
    for (const offset of [-0.42, 0, 0.42]) {
      const p = new THREE.Mesh(this.seedDropGeo, mat);
      p.position.set(x + cosY * offset, y + 0.52, z - sinY * offset);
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

  spawnWorkDust(equipmentType, x, y, z, yaw = 0) {
    if (equipmentType === 'plow') {
      this._spawnBurst(x, y + 0.14, z, 0x7c5332, 4, 1.55);
      this.spawnTireDust(x, y + 0.16, z, 0x9c7b56);
    } else if (equipmentType === 'seeder') {
      this.spawnSeederStream(x, y, z, yaw);
    } else if (equipmentType === 'pump') {
      this._spawnBurst(x, y + 0.36, z, 0x7dd3fc, 4, 1.25);
    }
  }

  harvestRipeAt(x, z, maxDist = 1.35) {
    let count = 0;
    for (const plot of this.plots.values()) {
      if (plot.stage !== 'ripe') continue;
      const dx = x - plot.gx;
      const dz = z - plot.gz;
      if (dx * dx + dz * dz <= maxDist * maxDist) {
        plot.stage = 'tilled';
        plot.growth = 0;
        plot.details.rotation.z = 0;
        this._setSoilMaterial(plot, this.tilledMat);
        plot.details.clear();
        this._spawnBurst(plot.gx, plot.y + 0.45, plot.gz, 0xfacc15, 9, 2.2);
        count += 1;
      }
    }
    return count;
  }

  setGrowthDuration(seconds) {
    this.growthDuration = Math.max(3, Number(seconds) || 45);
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
        const duration = Math.max(3, this.growthDuration);
        const progress = Math.min(1, plot.growth / duration);
        const scale = 1 + progress * 1.35;
        plot.details.scale.set(1 + progress * 0.25, scale, 1 + progress * 0.25);
        if (plot.growth >= duration) {
          plot.stage = 'ripe';
          plot.details.scale.set(1, 1, 1);
          this._buildRipeCrops(plot.details);
          newlyRipe += 1;
        }
      } else if (plot.stage === 'ripe') {
        if (!reducedMotion) {
          plot.details.rotation.z = Math.sin(this.elapsed * 2.5 + plot.gx * 0.9 + plot.gz * 0.7) * 0.055;
        }
        if (playerPos) {
          const dx = playerPos.x - plot.gx;
          const dz = playerPos.z - plot.gz;
          if (dx * dx + dz * dz <= 1.05 * 1.05) {
            plot.stage = 'tilled';
            plot.growth = 0;
            plot.details.rotation.z = 0;
            this._setSoilMaterial(plot, this.tilledMat);
            plot.details.clear();
            this._spawnBurst(plot.gx, plot.y + 0.45, plot.gz, 0xfacc15, 9, 2.2);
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
