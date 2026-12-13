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
  hoe: './assets/models/hoe.glb',
  wateringCan: './assets/models/watering_can.glb',
  sickle: './assets/models/sickle.glb',
  hammer: './assets/models/hammer.glb',
  goldRock: './assets/models/gold_rock.glb',
  tractor: './assets/models/tractor.glb',
  tractor2: './assets/models/tractor_pro.glb',
  tractor3: './assets/models/tractor_turbo.glb',
  harvester: './assets/models/harvester_compact.glb',
  harvester2: './assets/models/harvester_mega.glb',
  tractorPlow: './assets/models/tractor_plow.glb',
  tractorSeeder: './assets/models/tractor_seeder.glb',
  tractorPump: './assets/models/tractor_pump.glb',
  sandCollector: './assets/models/sand_collector.glb',
  woodenFence: './assets/models/wooden_fence.glb',
  tractorTrailer: './assets/models/tractor_trailer.glb',
  tractorPlowMedium: './assets/models/tractor_plow_medium.glb',
  tractorSeederMedium: './assets/models/tractor_seeder_medium.glb',
  tractorPumpMedium: './assets/models/tractor_pump_medium.glb',
  tractorTrailerMedium: './assets/models/tractor_trailer_medium.glb',
  tractorPlowHigh: './assets/models/tractor_plow_high.glb',
  tractorSeederHigh: './assets/models/tractor_seeder_high.glb',
  tractorPumpHigh: './assets/models/tractor_pump_high.glb',
  tractorTrailerHigh: './assets/models/tractor_trailer_high.glb',
  storageSilo: './assets/models/storage_silo.glb',
  volcanoIsland: './assets/models/volcano_island.glb',
  pirateBoatSmall: './assets/models/pirate_boat_small.glb',
  pirateShipMedium: './assets/models/pirate_ship_medium.glb',
  pirateWarshipLarge: './assets/models/pirate_warship_large.glb',
  pirate: './assets/models/pirate.glb',
  cutlass: './assets/models/cutlass.glb',
  woodenDock: './assets/models/wooden_dock.glb',
  watchtower: './assets/models/watchtower.glb',
  treasureChest: './assets/models/treasure_chest.glb',
  alarmBell: './assets/models/alarm_bell.glb',
};

/**
 * Loads and caches GLB 3D assets and animations exported from Blender.
 */
export class AssetLoader {
  constructor() {
    this.loader = new GLTFLoader();
    this.assets = new Map();
    this._disposables = new Set();
  }

  /**
   * Loads an arbitrary key->url manifest alongside or instead of MODEL_MANIFEST.
   * @param {Record<string, string>} manifest
   */
  async loadFromManifest(manifest = MODEL_MANIFEST) {
    const entries = Object.entries(manifest || {});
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

  async loadAll() {
    return this.loadFromManifest(MODEL_MANIFEST);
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

  /**
   * Registers an explicit Three.js geometry/material/texture for cleanup during teardown.
   * @param {{ dispose?: Function }} resource
   */
  registerDisposable(resource) {
    if (resource && typeof resource.dispose === 'function') {
      this._disposables.add(resource);
    }
    return resource;
  }

  /**
   * Disposes registered resources and cached asset templates.
   */
  disposeAll() {
    this._disposables.forEach((res) => res.dispose?.());
    this._disposables.clear();
    this.assets.forEach((entry) => {
      entry.scene?.traverse?.((child) => {
        if (child.isMesh) {
          child.geometry?.dispose?.();
          if (Array.isArray(child.material)) {
            child.material.forEach((m) => m?.dispose?.());
          } else {
            child.material?.dispose?.();
          }
        }
      });
    });
    this.assets.clear();
  }
}

export { AssetLoader as AssetManager };
