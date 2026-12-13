import * as THREE from 'three';
import { defaultConfigManager } from '../../core/ConfigManager.js';

export function enhanceMachineryMaterials(root) {
  root?.traverse((child) => {
    if (!child.isMesh || !child.material) return;
    const mat = child.material;
    const n = (child.name || '').toLowerCase();
    if (n.includes('tire')) {
      mat.roughness = 0.92;
      mat.metalness = 0.04;
    } else if (n.includes('rim') || n.includes('exhaust') || n.includes('hitch') || n.includes('blade') || n.includes('share') || n.includes('nozzle')) {
      mat.roughness = 0.34;
      mat.metalness = 0.65;
    } else if (n.includes('headlight') || n.includes('lamp')) {
      mat.emissive = new THREE.Color(0xfef08a);
      mat.emissiveIntensity = 0.55;
    } else if (mat.isMeshStandardMaterial) {
      mat.roughness = Math.min(mat.roughness ?? 0.5, 0.44);
      mat.metalness = Math.max(mat.metalness ?? 0.15, 0.22);
    }
  });
}

/**
 * Hitchable farming implement (plow, seeder, water pump, or crop trolley) with rotating wheels.
 */
export class FarmEquipment {
  constructor(type, name, x, z, yaw, model = null, options = {}) {
    const cfg = options.configManager || defaultConfigManager;
    const defaultMaxSupply = Number(cfg.get('farming', 'equipmentMaxSupply', 60));

    this.type = type; // 'plow' | 'seeder' | 'pump' | 'trailer' | '*2' (medium) | '*3' (high)
    this.baseType = options.baseType || (/[23]$/.test(type) ? type.slice(0, -1) : type);
    this.tier = options.tier || (type.endsWith('3') ? 'high' : type.endsWith('2') ? 'medium' : 'basic');
    this.areaTiles = Number(
      options.areaTiles ?? (this.baseType === 'trailer' ? 1 : this.tier === 'high' ? 5 : this.tier === 'medium' ? 3 : 1)
    );
    this.harvestRadius = Number(
      options.harvestRadius ?? (this.type === 'trailer3' ? 3.6 : this.type === 'trailer2' ? 2.6 : 1.55)
    );
    this.workWidthLabel =
      options.workWidthLabel ||
      (this.tier === 'high'
        ? this.baseType === 'trailer'
          ? '3.6 m'
          : '3.5 m'
        : this.tier === 'medium'
          ? this.baseType === 'trailer'
            ? '2.6 m'
            : '2.4 m'
          : '1.15 m');
    const heavyDefaults = {
      plow3: 0.68,
      seeder3: 0.70,
      pump3: 0.70,
      trailer3: 0.66,
      plow2: 0.78,
      seeder2: 0.80,
      pump2: 0.80,
      trailer2: 0.76,
    };
    this.heavySpeedFactor = Number(options.heavySpeedFactor ?? heavyDefaults[this.type] ?? 1.0);
    this.fuelLoadMultiplier = Number(
      options.fuelLoadMultiplier ?? (this.tier === 'high' ? 1.65 : this.tier === 'medium' ? 1.42 : 1.0)
    );
    this.name = name;
    this.startX = x;
    this.startZ = z;
    this.startYaw = yaw;
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.attached = false;
    this.owned = true;
    const defaultCap =
      this.baseType === 'seeder' || this.baseType === 'pump'
        ? this.tier === 'high'
          ? 320
          : this.tier === 'medium'
            ? 150
            : defaultMaxSupply
        : this.baseType === 'trailer'
          ? this.tier === 'high'
            ? 128
            : this.tier === 'medium'
              ? 64
              : 24
          : 0;
    this.maxSupply = Number(options.maxSupply ?? defaultCap);
    this.supply = this.baseType === 'trailer' ? 0 : this.maxSupply;
    this.wheelSpins = [];
    this.wheelRadius =
      this.baseType === 'plow'
        ? this.tier === 'high'
          ? 0.19
          : this.tier === 'medium'
            ? 0.17
            : 0.15
        : this.baseType === 'trailer'
          ? this.tier === 'high'
            ? 0.27
            : this.tier === 'medium'
              ? 0.26
              : 0.24
          : this.tier === 'high'
            ? 0.26
            : this.tier === 'medium'
              ? 0.25
              : 0.22;

    this.mesh = model || this._createFallbackMesh(this.baseType);
    enhanceMachineryMaterials(this.mesh);
    this.cropHeap = this.mesh.getObjectByName('TrailerCropHeap') || null;
    this._setupWheelSpins();
    this._syncCargoVisual();
    this.mesh.position.set(x, 0, z);
    this.mesh.rotation.set(0, yaw, 0);
  }

  _createFallbackMesh(type) {
    const color =
      type === 'plow' ? 0xb91c1c : type === 'seeder' ? 0x16a34a : type === 'trailer' ? 0xd97706 : 0x0284c7;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.0, 0.55, 0.9),
      new THREE.MeshStandardMaterial({ color, roughness: 0.6 })
    );
    mesh.position.y = 0.32;
    return mesh;
  }

  _setupWheelSpins() {
    const prefix =
      this.baseType === 'plow'
        ? 'PlowWheel'
        : this.baseType === 'seeder'
          ? 'SeederWheel'
          : this.baseType === 'trailer'
            ? 'TrailerWheel'
            : 'PumpWheel';
    const prefixes =
      this.baseType === 'trailer'
        ? [prefix, `${prefix}2`, `${prefix}3`]
        : this.baseType === 'pump'
          ? [prefix, `${prefix}2`]
          : [prefix];
    for (const p of prefixes) {
      for (const side of ['-1', '1']) {
        const wheel = this.mesh.getObjectByName(`${p}_${side}`);
        if (wheel && wheel.parent) {
          const parent = wheel.parent;
          const spin = new THREE.Group();
          spin.position.copy(wheel.position);
          parent.add(spin);
          wheel.position.set(0, 0, 0);
          spin.add(wheel);
          this.wheelSpins.push(spin);
        }
      }
    }
  }

  _syncCargoVisual() {
    if (!this.cropHeap) return;
    if (this.supply <= 0) {
      this.cropHeap.visible = false;
      return;
    }
    this.cropHeap.visible = true;
    const ratio = Math.min(1, this.supply / Math.max(1, this.maxSupply));
    this.cropHeap.scale.set(1, 0.2 + ratio * 0.85, 1);
  }

  loadCargo(amount = 1) {
    if (this.baseType !== 'trailer' || amount <= 0) return 0;
    const space = Math.max(0, this.maxSupply - this.supply);
    const added = Math.min(space, amount);
    if (added > 0) {
      this.supply += added;
      this._syncCargoVisual();
    }
    return added;
  }

  unloadAllCargo() {
    if (this.baseType !== 'trailer') return 0;
    const qty = this.supply;
    this.supply = 0;
    this._syncCargoVisual();
    return qty;
  }

  spinWheels(distanceMoved) {
    if (!distanceMoved || this.wheelSpins.length === 0) return;
    const delta = distanceMoved / this.wheelRadius;
    for (const spin of this.wheelSpins) {
      spin.rotation.x -= delta;
    }
  }

  setOwned(owned) {
    this.owned = Boolean(owned);
    this.mesh.visible = this.owned && !this.attached;
    if (!this.owned) this.attached = false;
  }

  isNear(pos, maxDist = 3.6) {
    if (!this.owned || this.attached) return false;
    const dx = pos.x - this.x;
    const dz = pos.z - this.z;
    return dx * dx + dz * dz <= maxDist * maxDist;
  }

  hasSupply() {
    return this.maxSupply <= 0 || this.supply > 0;
  }

  consumeSupply(amount = 1) {
    if (this.maxSupply <= 0) return true;
    if (this.supply <= 0) return false;
    this.supply = Math.max(0, this.supply - amount);
    this._syncCargoVisual();
    return true;
  }

  refillSupply(amount = null) {
    if (this.maxSupply <= 0) return false;
    if (this.supply >= this.maxSupply) return false;
    if (amount === null || amount === undefined) {
      this.supply = this.maxSupply;
    } else {
      const add = Math.max(0, Math.floor(Number(amount) || 0));
      if (add <= 0) return false;
      this.supply = Math.min(this.maxSupply, this.supply + add);
    }
    this._syncCargoVisual();
    return true;
  }

  spawnAt(scene, x, z, yaw = 0, getFloorY = null) {
    if (scene && this.mesh.parent !== scene) {
      this.mesh.parent?.remove(this.mesh);
      scene.add(this.mesh);
    }
    this.attached = false;
    this.supply = this.baseType === 'trailer' ? 0 : this.maxSupply;
    this._syncCargoVisual();
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    const y = getFloorY ? getFloorY(this.x, this.z) : 0;
    this.mesh.position.set(this.x, y, this.z);
    this.mesh.rotation.set(0, this.yaw, 0);
  }

  reset(scene, getFloorY) {
    this.spawnAt(scene, this.startX, this.startZ, this.startYaw, getFloorY);
  }
}
