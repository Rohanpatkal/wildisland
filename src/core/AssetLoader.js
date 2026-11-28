import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

const MODEL_MANIFEST = {
  player: './assets/models/player.glb',
  pineTree: './assets/models/pine_tree.glb',
  rock: './assets/models/rock.glb',
  orb: './assets/models/orb.glb',
  rifle: './assets/models/rifle.glb',
  pistol: './assets/models/pistol.glb',
  storeHouse: './assets/models/store_house.glb',
  vehicle: './assets/models/vehicle.glb',
  tank: './assets/models/tank.glb',
  waterPool: './assets/models/water_pool.glb',
  zombie: './assets/models/zombie.glb',
  axe: './assets/models/axe.glb',
  pickaxe: './assets/models/pickaxe.glb',
  goldRock: './assets/models/gold_rock.glb',
  tractor: './assets/models/tractor.glb',
  tractorPlow: './assets/models/tractor_plow.glb',
  tractorSeeder: './assets/models/tractor_seeder.glb',
  tractorPump: './assets/models/tractor_pump.glb',
  sandCollector: './assets/models/sand_collector.glb',
  woodenFence: './assets/models/wooden_fence.glb',
  tractorTrailer: './assets/models/tractor_trailer.glb',
  storageSilo: './assets/models/storage_silo.glb',
};

/**
 * Loads and caches GLB 3D assets and animations exported from Blender.
 */
export class AssetLoader {
  constructor() {
    this.loader = new GLTFLoader();
    this.assets = new Map();
  }

  async loadAll() {
    const entries = Object.entries(MODEL_MANIFEST);
    await Promise.all(
      entries.map(async ([key, url]) => {
        try {
          const gltf = await this.loader.loadAsync(url);
          this._prepareShadows(gltf.scene);
          this.assets.set(key, {
            scene: gltf.scene,
            animations: gltf.animations || [],
          });
        } catch (err) {
          console.warn(`Could not load model "${key}" from ${url}; using fallback.`, err);
        }
      })
    );
  }

  clone(key) {
    const entry = this.assets.get(key);
    return entry ? SkeletonUtils.clone(entry.scene) : null;
  }

  createInstance(key) {
    const entry = this.assets.get(key);
    if (!entry) {
      return { model: null, animations: [] };
    }
    return {
      model: SkeletonUtils.clone(entry.scene),
      animations: entry.animations,
    };
  }

  _prepareShadows(root) {
    root.traverse((child) => {
      if (child.isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }
}
