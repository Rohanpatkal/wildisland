import * as THREE from 'three';
import { GAME_SETTINGS } from '../config/settings.js';
import { STORAGE_SPOT } from '../entities/FarmStorage.js';
import { ResourceDrop, ResourceNode } from '../entities/ResourceNode.js';
import { createHealthBarWidget } from '../lib/HealthBarWidget.js';
import { SpatialGrid } from '../lib/SpatialGrid.js';
import { createRock, createTree } from './Environment.js';
import { OceanShaderSystem } from './OceanShaderSystem.js';
import {
  createIslandTerrainMesh,
  createOceanVisuals,
  createVolcanoTerrainMesh,
  getCoastRadius,
  getFarmRoadWeight,
  getTerrainHeight,
  getVolcanoLandHeight,
  VOLCANO_ISLAND,
} from './IslandTerrain.js';

const VOLCANO_QUARRY_ROCKS = [
  // Big Hero Quarry Boulders
  [42.2, -16.8, 1.55],
  [44.5, -2.5, 1.48],
  [51.5, -24.5, 1.60],
  // Medium Quarry Boulders
  [39.8, -12.6, 1.12],
  [41.4, -6.2, 1.05],
  [47.0, -22.2, 1.18],
  [56.8, -24.0, 1.10],
  [61.5, -21.2, 1.15],
  // Small Harvestable Quarry Rocks
  [43.8, -11.5, 0.72],
  [45.6, -7.8, 0.76],
  [48.5, -20.0, 0.70],
  [38.4, -15.2, 0.74],
];

// Matches Blender stream_angles [-132, -52, +26] converted to Three glTF (+X = X, +Z = -Y)
const VOLCANO_LAVA_ANGLES = [
  (132 * Math.PI) / 180,
  (52 * Math.PI) / 180,
  (-26 * Math.PI) / 180,
];

const TREE_SPOTS = [
  [-8, -7, 1.1],
  [9, -10, 1.2],
  [-14, 6, 1.0],
  [12, 8, 1.3],
  [-12.2, 19.6, 0.95],
  [16, -3, 1.15],
  [-18, -12, 1.25],
  [4, -18, 1.05],
  [2, 16, 1.1],
];

const ROCK_SPOTS = [
  [15, -9, 0.9],
  [6, -4, 1.1],
  [11, 13, 1.0],
  [-12, -3, 1.2],
];

const GOLD_SPOTS = [
  [11, -13, 1.05],
  [-11, 13, 1.1],
  [14, 14, 1.0],
];

export const STORE_SPOT = {
  x: -20,
  z: -6,
  yaw: -Math.PI / 2,
  counterX: -17.0,
  counterZ: -6,
  interactRadius: 3.0,
};

export const PARKING_SPOT = {
  x: -19.5,
  z: 0.4,
  yaw: -Math.PI / 2,
};

export const TANK_PARKING_SPOT = {
  x: -19.5,
  z: 5.6,
  yaw: -Math.PI / 2,
};

export const PARKING_BAYS = [PARKING_SPOT, TANK_PARKING_SPOT];

export const UNIFIED_PARKING = {
  x: -19.5,
  z: 3.0,
  yaw: -Math.PI / 2,
  width: 11.4,
  length: 6.4,
};

export const WATER_POOL_SPOT = {
  x: 19,
  z: 7,
  radiusX: 4.6,
  radiusZ: 3.6,
};

export const BARN_SPOT = {
  x: -16.0,
  z: 12.6,
  yaw: 0.72,
};

export const FUEL_SPOT = {
  x: -15.0,
  z: -2.0,
  interactRadius: 4.5,
};

export const REPAIR_SPOT = {
  x: -12.6,
  z: -2.0,
  interactRadius: 4.5,
};

export const DOCK_SPOT = {
  x: -2.0,
  z: 27.5,
};

export const WATCHTOWER_SPOT = {
  x: -7.5,
  z: 18.8,
  deckHeight: 3.24,
};

export const ALARM_BELL_SPOT = {
  x: -13.8,
  z: 5.2,
  interactRadius: 3.2,
};

/**
 * Owns terrain, ocean, store house, parking bays, water pool, harvestable resources, and pickups.
 */
export class World {
  constructor(scene, assets = null) {
    this.scene = scene;
    this.assets = assets;
    this.islandRadius = GAME_SETTINGS.world.islandRadius;
    this.expansions = [];
    this.obstacles = [];
    this.obstacleMeshes = [];
    this.resourceNodes = [];
    this.drops = [];
    this.fences = [];
    this.saplings = [];
    this.decoStones = [];
    this.rockPlatforms = [];
    this.silos = [];
    this.nextFenceId = 1;
    this.nextDecoId = 1;
    this.nextSiloId = 1;
    this.waterMesh = null;
    this.waterBaseY = null;
    this.islandMesh = null;
    this.volcanoTerrainMesh = null;
    this.volcanoGroup = null;
    this.volcanoSmokeMeshes = [];
    this.volcanoSteamMeshes = [];
    this.volcanoLavaMaterials = [];
    this.volcanoLavaMeshes = [];
    this.volcanoLavaZones = [];
    this.volcanoLavaGlobs = [];
    this.volcanoOceanPuffs = [];
    this.volcanoBoilRings = [];
    this.volcanoLight = null;
    this.dockTorchFlames = [];
    this.dockTorchLights = [];
    this.dockSparks = [];
    this.seabedMesh = null;
    this.oceanMesh = null;
    this.oceanBaseY = null;
    this.oceanShader = null;
    this.foamMesh = null;
    this.obstacleGrid = new SpatialGrid(8);
    this._waterNormalTick = 0;

    this._addLights();
    this._rebuildTerrainMeshes();
    this._populateProps();
    this._populateStoreAndParking();
    this._populateWaterPool();
    this._populateDefenses();
    this._populateVolcano();
    this.rebuildObstacleGrid();
  }

  rebuildObstacleGrid() {
    this.obstacleGrid.rebuild(this.obstacles);
  }

  queryNearbyObstacles(x, z, radius, out = []) {
    return this.obstacleGrid.queryRadius(x, z, radius, out);
  }

  _addLights() {
    this.hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x3f6212, 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfffbeb, 1.48);
    this.sunLight.position.set(18, 28, 14);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 130;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.02;
    const extent = 72;
    this.sunLight.shadow.camera.left = -extent;
    this.sunLight.shadow.camera.right = extent;
    this.sunLight.shadow.camera.top = extent;
    this.sunLight.shadow.camera.bottom = -extent;
    this.scene.add(this.sunLight);
  }

  setSunAtmosphere(sunDir, stormMix = 0) {
    if (this.sunLight && sunDir) {
      this.sunLight.position.copy(sunDir).multiplyScalar(36);
      this.sunLight.intensity = 1.48 - stormMix * 0.45;
      this.sunLight.color.setHex(0xfffbeb).lerp(new THREE.Color(0xcbd5e1), stormMix * 0.65);
    }
    if (this.hemiLight) {
      this.hemiLight.intensity = 0.92 - stormMix * 0.18;
      this.hemiLight.color.setHex(0xdbeafe).lerp(new THREE.Color(0x94a3b8), stormMix * 0.55);
    }
  }

  setShadowEnabled(enabled) {
    if (this.sunLight) {
      this.sunLight.castShadow = Boolean(enabled);
    }
  }

  _rebuildTerrainMeshes() {
    for (const oldMesh of [
      this.islandMesh,
      this.volcanoTerrainMesh,
      this.seabedMesh,
      this.oceanMesh,
      this.foamMesh,
    ]) {
      if (oldMesh) {
        this.scene.remove(oldMesh);
        oldMesh.geometry?.dispose();
      }
    }

    this.islandMesh = createIslandTerrainMesh(
      this.islandRadius,
      GAME_SETTINGS.world.beachWidth,
      WATER_POOL_SPOT,
      this.expansions
    );
    this.scene.add(this.islandMesh);

    this.volcanoTerrainMesh = createVolcanoTerrainMesh(
      this.islandRadius,
      GAME_SETTINGS.world.beachWidth
    );
    this.scene.add(this.volcanoTerrainMesh);

    const { seabedMesh, oceanMesh, oceanBaseY, foamMesh } = createOceanVisuals(
      this.islandRadius,
      GAME_SETTINGS.world.beachWidth,
      GAME_SETTINGS.world.oceanRadius,
      GAME_SETTINGS.world.oceanLevel,
      this.expansions
    );
    this.seabedMesh = seabedMesh;
    this.oceanMesh = oceanMesh;
    this.oceanBaseY = oceanBaseY;
    this.foamMesh = foamMesh;
    this.oceanShader?.dispose?.();
    this.oceanShader = new OceanShaderSystem(this.oceanMesh, this.oceanBaseY);
    this.scene.add(seabedMesh);
    this.scene.add(oceanMesh);
    this.scene.add(foamMesh);
  }

  expandIsland(expansion) {
    if (expansion?.key) {
      const existing = this.expansions.find((e) => e.key && e.key === expansion.key);
      if (existing) {
        existing.boost = Number(expansion.boost) || existing.boost;
        existing.width = Number(expansion.width || existing.width || 0.48);
        existing.level = Number(expansion.level || existing.level || 1);
        this._rebuildTerrainMeshes();
        return;
      }
    }
    this.expansions.push(expansion);
    this._rebuildTerrainMeshes();
  }

  applyProgressiveExpansion(expansion) {
    return this.expandIsland(expansion);
  }

  _populateProps() {
    for (const [x, z, scale] of TREE_SPOTS) {
      const y = this.getFloorY(x, z);
      const mesh = this.assets?.clone('pineTree') || createTree(x, z, scale).mesh;
      mesh.position.set(x, y, z);
      mesh.scale.setScalar(scale);
      this.scene.add(mesh);
      this._registerObstacleMeshes(mesh);

      const node = new ResourceNode('tree', x, y, z, mesh, 0.55 * scale);
      this.resourceNodes.push(node);
      this.obstacles.push(node.collider);
    }

    for (const [x, z, scale] of ROCK_SPOTS) {
      const y = this.getFloorY(x, z);
      const mesh = this.assets?.clone('rock') || createRock(x, z, scale).mesh;
      mesh.position.set(x, y, z);
      mesh.scale.setScalar(scale);
      mesh.rotation.y = x * 0.7;
      this.scene.add(mesh);
      this._registerObstacleMeshes(mesh);

      const node = new ResourceNode('stone', x, y, z, mesh, 0.9 * scale);
      this.resourceNodes.push(node);
      this.obstacles.push(node.collider);
      this.rockPlatforms.push(node.collider);
    }

    for (const [x, z, scale] of GOLD_SPOTS) {
      const y = this.getFloorY(x, z);
      const mesh = this.assets?.clone('goldRock') || createRock(x, z, scale).mesh;
      mesh.position.set(x, y, z);
      mesh.scale.setScalar(scale);
      mesh.rotation.y = z * 0.6;
      this.scene.add(mesh);
      this._registerObstacleMeshes(mesh);

      const node = new ResourceNode('gold', x, y, z, mesh, 0.9 * scale);
      this.resourceNodes.push(node);
      this.obstacles.push(node.collider);
      this.rockPlatforms.push(node.collider);
    }

    this._populateCoastalNature();
  }

  _populateCoastalNature() {
    const rockAngles = [0.22, 0.72, 1.35, 1.85, 2.55, 3.65, 4.15, 4.82, 5.45, 5.95];
    for (let i = 0; i < rockAngles.length; i += 1) {
      const a = rockAngles[i];
      const rad = getCoastRadius(a, this.islandRadius) + (i % 2 === 0 ? 0.4 : 1.1);
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      const y = this.getFloorY(x, z);
      const scale = 0.65 + (i % 3) * 0.28;
      const model = this.assets?.clone('rock');
      if (model) {
        model.position.set(x, y - 0.08, z);
        model.scale.setScalar(scale);
        model.rotation.y = a * 2.1;
        this.scene.add(model);
        this._registerObstacleMeshes(model);
        const coastCol = {
          x,
          z,
          radius: 0.75 * scale,
          rockTopY: Number((y + 0.68 * scale).toFixed(2)),
          ignoreVehicleCollision: true,
        };
        this.obstacles.push(coastCol);
        this.rockPlatforms.push(coastCol);
      }
    }

    const tuftGeo = new THREE.ConeGeometry(0.14, 0.44, 5);
    const tuftMats = [
      new THREE.MeshStandardMaterial({ color: 0x417c2f, roughness: 0.88 }),
      new THREE.MeshStandardMaterial({ color: 0x579438, roughness: 0.88 }),
    ];
    const flowerGeo = new THREE.DodecahedronGeometry(0.085, 0);
    const flowerMats = [
      new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.65 }),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.65 }),
    ];
    const tuftTransforms = [[], []];
    const tuftMeta = [[], []];
    const flowerTransforms = [[], []];
    const flowerMeta = [[], []];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < 64; i += 1) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const rad = 4.2 + ((i * 3.7) % (this.islandRadius - 6.8));
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      if (Math.hypot(x - -19.2, z) < 7.5) continue;
      const nx = (x - WATER_POOL_SPOT.x) / (WATER_POOL_SPOT.radiusX + 1.8);
      const nz = (z - WATER_POOL_SPOT.z) / (WATER_POOL_SPOT.radiusZ + 1.8);
      if (nx * nx + nz * nz <= 1.0) continue;
      if (getFarmRoadWeight(x, z) > 0.25) continue;

      const y = this.getFloorY(x, z);
      const tBucket = i % tuftMats.length;
      for (let b = 0; b < 4; b += 1) {
        const tx = x + (b - 1.5) * 0.11;
        const tz = z + ((b % 2) - 0.5) * 0.14;
        dummy.position.set(tx, y + 0.2, tz);
        dummy.rotation.set(0.18 * (b - 1.5), b * 0.9, 0.14 * (1 - b));
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        const m = dummy.matrix.clone();
        tuftTransforms[tBucket].push(m);
        tuftMeta[tBucket].push({ x: tx, z: tz, baseMatrix: m });
      }
      if (i % 3 === 0) {
        const fBucket = i % flowerMats.length;
        const fx = x + 0.12;
        const fz = z - 0.06;
        dummy.position.set(fx, y + 0.36, fz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        const m = dummy.matrix.clone();
        flowerTransforms[fBucket].push(m);
        flowerMeta[fBucket].push({ x: fx, z: fz, baseMatrix: m });
      }
    }

    this._foliageInstances = [];
    tuftTransforms.forEach((mats, idx) => {
      if (mats.length === 0) return;
      const inst = new THREE.InstancedMesh(tuftGeo, tuftMats[idx], mats.length);
      mats.forEach((m, k) => {
        inst.setMatrixAt(k, m);
        this._foliageInstances.push({
          mesh: inst,
          index: k,
          x: tuftMeta[idx][k].x,
          z: tuftMeta[idx][k].z,
          baseMatrix: tuftMeta[idx][k].baseMatrix,
          hidden: false,
        });
      });
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);
    });
    flowerTransforms.forEach((mats, idx) => {
      if (mats.length === 0) return;
      const inst = new THREE.InstancedMesh(flowerGeo, flowerMats[idx], mats.length);
      mats.forEach((m, k) => {
        inst.setMatrixAt(k, m);
        this._foliageInstances.push({
          mesh: inst,
          index: k,
          x: flowerMeta[idx][k].x,
          z: flowerMeta[idx][k].z,
          baseMatrix: flowerMeta[idx][k].baseMatrix,
          hidden: false,
        });
      });
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);
    });
  }

  _registerObstacleMeshes(root) {
    root.traverse((child) => {
      if (child.isMesh) {
        this.obstacleMeshes.push(child);
      }
    });
  }

  _populateStoreAndParking() {
    const storeModel = this.assets?.clone('storeHouse');
    this.storeModel = storeModel || null;
    if (storeModel) {
      storeModel.position.set(STORE_SPOT.x, 0, STORE_SPOT.z);
      storeModel.rotation.y = STORE_SPOT.yaw;
      this.scene.add(storeModel);
      this._registerObstacleMeshes(storeModel);
    } else {
      const fallback = new THREE.Mesh(
        new THREE.BoxGeometry(4.2, 2.6, 3.4),
        new THREE.MeshStandardMaterial({ color: 0xd9c7a3, roughness: 0.85 })
      );
      fallback.position.set(STORE_SPOT.x, 1.3, STORE_SPOT.z);
      fallback.castShadow = true;
      this.scene.add(fallback);
      this.obstacleMeshes.push(fallback);
    }
    this.obstacles.push({ x: STORE_SPOT.x, z: STORE_SPOT.z, radius: 2.55 });

    const padGeo = new THREE.RingGeometry(0.9, 1.35, 24);
    const padMat = new THREE.MeshStandardMaterial({
      color: 0x4ade80,
      emissive: 0x22c55e,
      emissiveIntensity: 0.65,
      side: THREE.DoubleSide,
    });
    const shopPad = new THREE.Mesh(padGeo, padMat);
    shopPad.rotation.x = -Math.PI / 2;
    shopPad.position.set(STORE_SPOT.counterX, 0.03, STORE_SPOT.counterZ);
    this.scene.add(shopPad);
    this.shopPad = shopPad;
    this.storePadMat = padMat;
    this.storeLevel = 1;
    this.setStoreLevel(1);

    // One spacious unified Vehicle Parking Pad for Buggy & Tank
    this._createParkingBay(
      UNIFIED_PARKING.x,
      UNIFIED_PARKING.z,
      UNIFIED_PARKING.yaw,
      UNIFIED_PARKING.width,
      UNIFIED_PARKING.length,
      0xfacc15
    );

    // Grain Silo is purchased from the Store and placed freely anywhere by the player.

    // Realistic post-and-rail Countryside Farm Paddock enclosure (North edge open for tractor & foot entry)
    const woodPostMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.88 });
    const postGeo = new THREE.CylinderGeometry(0.075, 0.09, 0.96, 6);
    const addFarmRailSegment = (ax, az, bx, bz) => {
      const len = Math.hypot(bx - ax, bz - az);
      const midX = (ax + bx) * 0.5;
      const midZ = (az + bz) * 0.5;
      const midY = this.getFloorY(midX, midZ);
      const ang = Math.atan2(bx - ax, bz - az);
      for (const h of [0.38, 0.68]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.065, 0.075, len), woodPostMat);
        rail.position.set(midX, midY + h, midZ);
        rail.rotation.y = ang;
        rail.castShadow = true;
        this.scene.add(rail);
      }
    };
    const farmPostsWest = [[-2.0, 4.4], [-2.0, 7.9], [-2.0, 11.4], [-2.0, 15.0]];
    const farmPostsSouth = [[-2.0, 15.0], [1.9, 15.0], [5.8, 15.0], [10.4, 15.0]];
    const farmPostsEast = [[10.4, 15.0], [10.4, 11.4], [10.4, 7.9], [10.4, 4.4]];
    const allPostLists = [farmPostsWest, farmPostsSouth, farmPostsEast];
    for (const chain of allPostLists) {
      for (let i = 0; i < chain.length; i += 1) {
        const [px, pz] = chain[i];
        const py = this.getFloorY(px, pz);
        const post = new THREE.Mesh(postGeo, woodPostMat);
        post.position.set(px, py + 0.48, pz);
        post.castShadow = true;
        this.scene.add(post);
        if (i > 0) {
          addFarmRailSegment(chain[i - 1][0], chain[i - 1][1], px, pz);
        }
      }
    }
    // Small North entrance gate posts framing the open farm lane
    for (const [gx, gz, rx] of [[-2.0, 4.4, 0.55], [10.4, 4.4, -0.55]]) {
      const gy = this.getFloorY(gx, gz);
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.08, 0.07), woodPostMat);
      topBar.position.set(gx + rx, gy + 0.68, gz);
      topBar.castShadow = true;
      this.scene.add(topBar);
    }

    // Wooden Scarecrow standing guard at the South-East field corner
    const scX = 9.9;
    const scZ = 14.3;
    const scY = this.getFloorY(scX, scZ);
    const scarecrow = new THREE.Group();
    scarecrow.position.set(scX, scY, scZ);
    const scPole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.95, 6), woodPostMat);
    scPole.position.y = 0.97;
    const scArms = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.07, 0.07), woodPostMat);
    scArms.position.y = 1.48;
    const scShirt = new THREE.Mesh(
      new THREE.BoxGeometry(0.44, 0.62, 0.28),
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.85 })
    );
    scShirt.position.y = 1.38;
    const scHead = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.2, 0),
      new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.9 })
    );
    scHead.position.y = 1.84;
    const scHat = new THREE.Mesh(
      new THREE.ConeGeometry(0.32, 0.24, 6),
      new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.9 })
    );
    scHat.position.y = 2.04;
    scarecrow.add(scPole, scArms, scShirt, scHead, scHat);
    scarecrow.traverse((c) => { if (c.isMesh) c.castShadow = true; });
    this.scene.add(scarecrow);

    // Countryside Red Barn & Hay Bales in the Farmstead Courtyard beside Grain Silo
    this._createCountrysideFarmstead();
  }

  _createCountrysideFarmstead() {
    // Golden round Hay Bales & Water Barrel grouped beside South Farm Field
    const strawMat = new THREE.MeshStandardMaterial({ color: 0xd9a738, roughness: 0.92 });
    const baleGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.85, 10);
    for (const [bx, bz, rot] of [
      [11.2, 5.2, 1.1],
      [11.8, 6.2, 0.35],
    ]) {
      const by = this.getFloorY(bx, bz);
      const bale = new THREE.Mesh(baleGeo, strawMat);
      bale.rotation.set(Math.PI * 0.5, rot, 0);
      bale.position.set(bx, by + 0.46, bz);
      bale.castShadow = true;
      bale.receiveShadow = true;
      this.scene.add(bale);
      this.obstacles.push({ x: bx, z: bz, radius: 0.62 });
    }
    const barrelY = this.getFloorY(11.1, 7.3);
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.3, 0.72, 8),
      new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.86 })
    );
    barrel.position.set(11.1, barrelY + 0.36, 7.3);
    barrel.castShadow = true;
    this.scene.add(barrel);
    this.obstacles.push({ x: 11.1, z: 7.3, radius: 0.42 });

    // Diesel Fuel Pump station between Store & Unified Parking
    const fy = this.getFloorY(FUEL_SPOT.x, FUEL_SPOT.z);
    const fuelStation = new THREE.Group();
    fuelStation.position.set(FUEL_SPOT.x, fy, FUEL_SPOT.z);
    const plinth = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.16, 1.1),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 })
    );
    plinth.position.y = 0.08;
    const dispenser = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 1.35, 0.45),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45, metalness: 0.25 })
    );
    dispenser.position.y = 0.78;
    dispenser.castShadow = true;
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.28, 0.48),
      new THREE.MeshStandardMaterial({ color: 0xa3e635, emissive: 0x65a30d, emissiveIntensity: 0.55 })
    );
    screen.position.y = 1.05;
    fuelStation.add(plinth, dispenser, screen);
    this.scene.add(fuelStation);
    this.obstacles.push({ x: FUEL_SPOT.x, z: FUEL_SPOT.z, radius: 0.85 });

    // Vehicle Repair Box Station beside Diesel Fuel Pump
    const ry = this.getFloorY(REPAIR_SPOT.x, REPAIR_SPOT.z);
    const repairStation = new THREE.Group();
    repairStation.position.set(REPAIR_SPOT.x, ry, REPAIR_SPOT.z);
    const rPlinth = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.16, 1.1),
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 })
    );
    rPlinth.position.y = 0.08;
    const rBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.58, 1.35, 0.46),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.42, metalness: 0.28 })
    );
    rBox.position.y = 0.78;
    rBox.castShadow = true;
    const rCap = new THREE.Mesh(
      new THREE.BoxGeometry(0.64, 0.14, 0.52),
      new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 })
    );
    rCap.position.y = 1.48;
    const rScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.40, 0.30, 0.49),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0ea5e9, emissiveIntensity: 0.65 })
    );
    rScreen.position.y = 1.05;
    repairStation.add(rPlinth, rBox, rCap, rScreen);
    this.scene.add(repairStation);
    this.obstacles.push({ x: REPAIR_SPOT.x, z: REPAIR_SPOT.z, radius: 0.85 });
  }

  _createParkingBay(x, z, yaw, width, length, stripeColor) {
    const parkGroup = new THREE.Group();
    parkGroup.position.set(x, 0.02, z);
    parkGroup.rotation.y = yaw;

    const asphalt = new THREE.Mesh(
      new THREE.PlaneGeometry(width, length),
      new THREE.MeshStandardMaterial({ color: 0x2b313a, roughness: 0.92 })
    );
    asphalt.rotation.x = -Math.PI / 2;
    asphalt.receiveShadow = true;
    parkGroup.add(asphalt);

    const lineMat = new THREE.MeshBasicMaterial({ color: stripeColor });
    const halfW = width / 2 - 0.14;
    const halfL = length / 2 - 0.14;

    const leftLine = new THREE.Mesh(new THREE.PlaneGeometry(0.14, length - 0.3), lineMat);
    leftLine.rotation.x = -Math.PI / 2;
    leftLine.position.set(-halfW, 0.01, 0);
    const rightLine = leftLine.clone();
    rightLine.position.set(halfW, 0.01, 0);
    const backLine = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.16, 0.14), lineMat);
    backLine.rotation.x = -Math.PI / 2;
    backLine.position.set(0, 0.01, halfL);

    const centerDivider = new THREE.Mesh(new THREE.PlaneGeometry(0.10, length - 0.8), lineMat);
    centerDivider.rotation.x = -Math.PI / 2;
    centerDivider.position.set(0, 0.01, 0);

    const pVert = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 1.2), lineMat);
    pVert.rotation.x = -Math.PI / 2;
    pVert.position.set(-0.32, 0.01, 0);
    const pTop = new THREE.Mesh(new THREE.PlaneGeometry(0.65, 0.2), lineMat);
    pTop.rotation.x = -Math.PI / 2;
    pTop.position.set(-0.08, 0.01, -0.5);
    const pMid = pTop.clone();
    pMid.position.set(-0.08, 0.01, 0.02);
    const pSide = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.65), lineMat);
    pSide.rotation.x = -Math.PI / 2;
    pSide.position.set(0.22, 0.01, -0.24);

    parkGroup.add(leftLine, rightLine, backLine, centerDivider, pVert, pTop, pMid, pSide);

    // Decorative little wooden fences on the sides & back of parking (never on the open front side)
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.88 });
    const postGeo = new THREE.BoxGeometry(0.10, 0.62, 0.10);
    const addFenceRun = (x1, z1, x2, z2, segments) => {
      const dx = x2 - x1;
      const dz = z2 - z1;
      const runLen = Math.hypot(dx, dz);
      const yawAngle = Math.atan2(dx, dz);

      for (let i = 0; i <= segments; i += 1) {
        const t = i / segments;
        const post = new THREE.Mesh(postGeo, fenceMat);
        post.position.set(x1 + dx * t, 0.31, z1 + dz * t);
        post.castShadow = true;
        post.receiveShadow = true;
        parkGroup.add(post);
      }

      const railGeo = new THREE.BoxGeometry(0.055, 0.065, runLen);
      for (const railY of [0.24, 0.48]) {
        const rail = new THREE.Mesh(railGeo, fenceMat);
        rail.position.set((x1 + x2) * 0.5, railY, (z1 + z2) * 0.5);
        rail.rotation.y = yawAngle;
        rail.castShadow = true;
        parkGroup.add(rail);
      }
    };

    const fenceOffX = width / 2 + 0.18;
    const fenceOffZ = length / 2 + 0.18;
    const frontZ = -length / 2 + 0.2;
    addFenceRun(-fenceOffX, frontZ, -fenceOffX, fenceOffZ, 3);
    addFenceRun(fenceOffX, frontZ, fenceOffX, fenceOffZ, 3);
    addFenceRun(-fenceOffX, fenceOffZ, fenceOffX, fenceOffZ, 5);

    this.scene.add(parkGroup);
  }

  isNearStore(pos, extraRadius = 0) {
    const r = STORE_SPOT.interactRadius + extraRadius;
    const dx = pos.x - STORE_SPOT.counterX;
    const dz = pos.z - STORE_SPOT.counterZ;
    return dx * dx + dz * dz <= r * r;
  }

  _populateWaterPool() {
    const poolModel = this.assets?.clone('waterPool');
    if (poolModel) {
      poolModel.position.set(WATER_POOL_SPOT.x, 0, WATER_POOL_SPOT.z);
      this.scene.add(poolModel);

      const surface = poolModel.getObjectByName('WaterSurface');
      if (surface && surface.isMesh && surface.geometry?.attributes?.position) {
        this.waterMesh = surface;
        const posAttr = surface.geometry.attributes.position;
        this.waterBaseY = new Float32Array(posAttr.count);
        for (let i = 0; i < posAttr.count; i += 1) {
          this.waterBaseY[i] = posAttr.getY(i);
        }
      }
    }
  }

  _populateDefenses() {
    // 1. Coastal Wooden Dock extending seaward (+Z) on South Cove Beach
    const dockMesh = this.assets?.clone('woodenDock');
    if (dockMesh) {
      dockMesh.position.set(DOCK_SPOT.x, 0, DOCK_SPOT.z);
      const seenTorchMats = new Set();
      const bowlCenters = [];
      dockMesh.traverse((child) => {
        if (!child.isMesh || !child.name) return;
        const name = child.name;
        if (name.startsWith('DockBrazierBowl_')) {
          child.geometry?.computeBoundingBox?.();
          if (child.geometry?.boundingBox) {
            const c = new THREE.Vector3();
            child.geometry.boundingBox.getCenter(c);
            c.applyMatrix4(child.matrix);
            bowlCenters.push({ x: c.x, y: c.y, z: c.z, phase: name.includes('-1') ? 0.0 : 2.1 });
          }
        } else if (
          name.startsWith('DockBrazierFlame_') ||
          name.startsWith('DockBrazierFlameTip_') ||
          name.startsWith('DockBrazierCore_')
        ) {
          if (child.material && !seenTorchMats.has(child.material)) {
            child.material = child.material.clone();
            seenTorchMats.add(child.material);
          }
          this.dockTorchFlames.push({
            mesh: child,
            basePos: child.position.clone(),
            baseScale: child.scale.clone(),
            mat: child.material,
            baseEmissive: child.material?.emissiveIntensity || 3.4,
            isTip: name.startsWith('DockBrazierFlameTip_'),
            isCore: name.startsWith('DockBrazierCore_'),
            phase: name.includes('-1') ? 0.0 : 2.35,
          });
        }
      });

      const sparkGeo = new THREE.SphereGeometry(0.036, 4, 4);
      const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffb732 });
      const sparkAnchors =
        bowlCenters.length > 0
          ? bowlCenters
          : [
              { x: -1.45, y: 1.72, z: -4.2, phase: 0.0 },
              { x: 1.45, y: 1.72, z: -4.2, phase: 2.1 },
            ];
      for (const anchor of sparkAnchors) {
        const torchLight = new THREE.PointLight(0xff8c24, 2.2, 12.5, 1.5);
        torchLight.position.set(anchor.x, anchor.y + 0.65, anchor.z);
        dockMesh.add(torchLight);
        this.dockTorchLights.push({ light: torchLight, baseIntensity: 2.2, phase: anchor.phase });

        for (let k = 0; k < 4; k += 1) {
          const spark = new THREE.Mesh(sparkGeo, sparkMat);
          spark.position.set(anchor.x, anchor.y + 0.22 + k * 0.22, anchor.z);
          dockMesh.add(spark);
          this.dockSparks.push({
            mesh: spark,
            baseX: anchor.x,
            baseY: anchor.y + 0.22,
            baseZ: anchor.z,
            phase: anchor.phase + k * 0.92,
            speed: 0.72 + (k % 3) * 0.22,
          });
        }
      }
      this.scene.add(dockMesh);
    }

    // 2. Climbable Wooden Defense Watchtower facing South Sea (+Z) with North (-Z) entry ramp
    // Sample base terrain height directly so Watchtower sits grounded rather than floating by +3.24m deckHeight.
    const towerY = getTerrainHeight(
      WATCHTOWER_SPOT.x,
      WATCHTOWER_SPOT.z,
      this.islandRadius,
      GAME_SETTINGS.world.beachWidth,
      WATER_POOL_SPOT,
      this.expansions
    );
    const towerMesh = this.assets?.clone('watchtower');
    if (towerMesh) {
      towerMesh.position.set(WATCHTOWER_SPOT.x, towerY, WATCHTOWER_SPOT.z);
      // Match North (-Z) left & right parapet guardrails on either side of the 1.15m stair opening
      const railMat = new THREE.MeshStandardMaterial({ color: 0x6b4221, roughness: 0.84 });
      const midRailMat = new THREE.MeshStandardMaterial({ color: 0xa36e38, roughness: 0.78 });
      for (const sx of [-1.06, 1.06]) {
        for (const [ry, mat] of [
          [4.02, railMat],
          [3.58, midRailMat],
        ]) {
          const bar = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.16, 0.14), mat);
          bar.position.set(sx, ry, -1.48);
          bar.castShadow = true;
          towerMesh.add(bar);
        }
      }
      this.scene.add(towerMesh);
      this._registerObstacleMeshes(towerMesh);
    }
    this.watchtowerBaseY = towerY;
    for (const sx of [-1.38, 1.38]) {
      for (const sz of [-1.38, 1.38]) {
        this.obstacles.push({ x: WATCHTOWER_SPOT.x + sx, z: WATCHTOWER_SPOT.z + sz, radius: 0.28 });
      }
    }

    // 3. Village Brass Alarm Bell post
    const bellY = this.getFloorY(ALARM_BELL_SPOT.x, ALARM_BELL_SPOT.z);
    const bellMesh = this.assets?.clone('alarmBell');
    if (bellMesh) {
      bellMesh.position.set(ALARM_BELL_SPOT.x, bellY, ALARM_BELL_SPOT.z);
      this.scene.add(bellMesh);
      this._registerObstacleMeshes(bellMesh);
    }
    this.obstacles.push({ x: ALARM_BELL_SPOT.x, z: ALARM_BELL_SPOT.z, radius: 0.45 });
  }

  isNearAlarmBell(pos) {
    if (!pos) return false;
    const dx = pos.x - ALARM_BELL_SPOT.x;
    const dz = pos.z - ALARM_BELL_SPOT.z;
    return dx * dx + dz * dz <= ALARM_BELL_SPOT.interactRadius * ALARM_BELL_SPOT.interactRadius;
  }

  _sampleLavaChannelPoint(streamIdx, u) {
    const t = Math.max(0, Math.min(1, u));
    const y = 12.25 * (1 - t) + -0.52 * t;
    const zNorm = Math.max(0, Math.min(1, (y + 1.0) / 14.6));
    const baseR = 11.4 * Math.pow(1 - zNorm, 0.76) + 2.45 * zNorm;
    const wiggle = Math.sin(t * Math.PI * 2 * 1.15 + streamIdx * 1.8) * (0.16 * Math.sin(t * Math.PI));
    const threeAng = VOLCANO_LAVA_ANGLES[streamIdx] - wiggle;
    const eastShelf = 1.85 * Math.max(0, Math.cos(-threeAng + 0.25)) * Math.pow(1 - zNorm, 1.35);
    const r = Math.max(1.45, baseR + eastShelf + 0.16 + 0.18 * t);
    return {
      x: VOLCANO_ISLAND.peakX + Math.cos(threeAng) * r,
      y: y + 0.18,
      z: VOLCANO_ISLAND.peakZ + Math.sin(threeAng) * r,
      ang: threeAng,
    };
  }

  _populateVolcano() {
    this.volcanoSmokeMeshes = [];
    this.volcanoSteamMeshes = [];
    this.volcanoLavaMaterials = [];
    this.volcanoLavaMeshes = [];
    this.volcanoLavaZones = [];
    this.volcanoLavaGlobs = [];
    this.volcanoOceanPuffs = [];
    this.volcanoBoilRings = [];

    let vGroup = this.assets?.clone('volcanoIsland');
    if (!vGroup) {
      vGroup = new THREE.Group();
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(11.4, 13.6, 12),
        new THREE.MeshStandardMaterial({ color: 0x3b383d, roughness: 0.92 })
      );
      cone.position.y = 6.2;
      const crater = new THREE.Mesh(
        new THREE.CylinderGeometry(1.7, 1.7, 0.4, 12),
        new THREE.MeshStandardMaterial({
          color: 0xffb319,
          emissive: new THREE.Color(0xff5a00),
          emissiveIntensity: 3.0,
        })
      );
      crater.name = 'LavaCrater';
      crater.position.y = 12.2;
      vGroup.add(cone, crater);
    }

    vGroup.position.set(VOLCANO_ISLAND.peakX, 0.05, VOLCANO_ISLAND.peakZ);
    this.scene.add(vGroup);
    this.volcanoGroup = vGroup;

    vGroup.traverse((child) => {
      if (!child.isMesh) return;
      const name = child.name || '';
      if (name.startsWith('CraterSmoke_')) {
        this.volcanoSmokeMeshes.push({
          mesh: child,
          basePos: child.position.clone(),
          baseScale: child.scale.clone(),
          idx: this.volcanoSmokeMeshes.length,
        });
        return;
      }
      if (name.startsWith('OceanSteam_')) {
        this.volcanoSteamMeshes.push({
          mesh: child,
          basePos: child.position.clone(),
          baseScale: child.scale.clone(),
          idx: this.volcanoSteamMeshes.length,
        });
        return;
      }
      if (name.startsWith('Lava')) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        const cloned = mats.map((m) => (m ? m.clone() : m));
        child.material = Array.isArray(child.material) ? cloned : cloned[0];
        for (const mat of cloned) {
          if (mat && 'emissiveIntensity' in mat) {
            this.volcanoLavaMaterials.push({
              mat,
              baseIntensity: mat.emissiveIntensity || 2.8,
            });
          }
        }
        if ((name.startsWith('LavaStream_') || name.startsWith('LavaDelta_')) && child.geometry?.attributes?.position) {
          const geo = child.geometry.clone();
          child.geometry = geo;
          const posAttr = geo.attributes.position;
          this.volcanoLavaMeshes.push({
            mesh: child,
            isDelta: name.startsWith('LavaDelta_'),
            basePos: new Float32Array(posAttr.array),
          });
        }
      }
      this.obstacleMeshes.push(child);
    });

    // Main mountain cone collider + rim buffer
    this.obstacles.push({
      x: VOLCANO_ISLAND.peakX,
      z: VOLCANO_ISLAND.peakZ,
      radius: VOLCANO_ISLAND.peakRadius,
    });

    // Warm volcanic caldera + ocean-lava glow light
    const light = new THREE.PointLight(0xff6b1a, 3.4, 38, 1.5);
    light.position.set(VOLCANO_ISLAND.peakX, 14.2, VOLCANO_ISLAND.peakZ);
    this.scene.add(light);
    this.volcanoLight = light;

    // Register active burn hazard zones (shoreline deltas & lower lava cove mouths)
    const forkMouth = {
      x: VOLCANO_ISLAND.peakX + Math.cos((105 * Math.PI) / 180) * 12.2,
      z: VOLCANO_ISLAND.peakZ + Math.sin((105 * Math.PI) / 180) * 12.2,
      radius: 1.95,
    };
    this.volcanoLavaZones.push(forkMouth);

    // Flush molten surge ripples sliding smoothly down channel contours into bubbling ocean mouths
    const surgeGeo = new THREE.ConeGeometry(0.46, 1.35, 5);
    surgeGeo.rotateX(Math.PI / 2);
    const hotMat = new THREE.MeshStandardMaterial({
      color: 0xffe44d,
      emissive: new THREE.Color(0xff6a00),
      emissiveIntensity: 3.2,
      roughness: 0.2,
      flatShading: true,
    });
    const edgeMat = new THREE.MeshStandardMaterial({
      color: 0xff5a12,
      emissive: new THREE.Color(0xe62e00),
      emissiveIntensity: 2.3,
      roughness: 0.3,
      flatShading: true,
    });
    const boilRingGeo = new THREE.RingGeometry(1.15, 2.55, 16);
    boilRingGeo.rotateX(-Math.PI / 2);

    for (let sIdx = 0; sIdx < VOLCANO_LAVA_ANGLES.length; sIdx += 1) {
      const mouth = this._sampleLavaChannelPoint(sIdx, 0.96);
      this.volcanoLavaZones.push({
        x: mouth.x,
        z: mouth.z,
        radius: 2.35,
      });

      const boilMat = new THREE.MeshBasicMaterial({
        color: 0xff7b29,
        transparent: true,
        opacity: 0.55,
        side: THREE.DoubleSide,
      });
      const boilRing = new THREE.Mesh(boilRingGeo, boilMat);
      boilRing.position.set(mouth.x, GAME_SETTINGS.world.oceanLevel + 0.04, mouth.z);
      this.scene.add(boilRing);
      this.volcanoBoilRings.push({ mesh: boilRing, mat: boilMat, idx: sIdx });

      for (let g = 0; g < 7; g += 1) {
        const mesh = new THREE.Mesh(surgeGeo, g % 2 === 0 ? hotMat : edgeMat);
        const phase = g / 7;
        const p = this._sampleLavaChannelPoint(sIdx, phase);
        mesh.position.set(p.x, p.y, p.z);
        this.scene.add(mesh);
        this.volcanoLavaGlobs.push({
          mesh,
          streamIdx: sIdx,
          u: phase,
          speed: 0.24 + (sIdx % 2) * 0.04,
          baseScale: 0.78 + (g % 3) * 0.22,
        });
      }

      // Rising ocean-entry steam clouds where hot lava hits ocean water
      const puffGeo = new THREE.IcosahedronGeometry(0.82, 1);
      for (let k = 0; k < 5; k += 1) {
        const mat = new THREE.MeshStandardMaterial({
          color: k === 0 ? 0xffedd5 : 0xf1f5f9,
          emissive: k === 0 ? new THREE.Color(0xff7b29) : new THREE.Color(0x000000),
          emissiveIntensity: k === 0 ? 0.32 : 0,
          roughness: 0.95,
          transparent: true,
          opacity: 0.72,
          depthWrite: false,
          flatShading: true,
        });
        const mesh = new THREE.Mesh(puffGeo, mat);
        mesh.position.set(mouth.x, GAME_SETTINGS.world.oceanLevel + 0.38, mouth.z);
        this.scene.add(mesh);
        this.volcanoOceanPuffs.push({
          mesh,
          mat,
          baseX: mouth.x,
          baseZ: mouth.z,
          phase: k / 5 + sIdx * 0.19,
          speed: 0.28 + (k % 2) * 0.05,
        });
      }
    }

    // Natural scattered small coastal pebbles & basalt chips around Volcano Quarry floor (InstancedMesh batched)
    const pebbleGeo = new THREE.DodecahedronGeometry(0.26, 0);
    const pebbleMats = [
      new THREE.MeshStandardMaterial({ color: 0x52525b, roughness: 0.92, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x71717a, roughness: 0.88, flatShading: true }),
      new THREE.MeshStandardMaterial({ color: 0x5c473e, roughness: 0.90, flatShading: true }),
    ];
    const pebbleBuckets = [[], [], []];
    const pebbleDummy = new THREE.Object3D();
    for (let i = 0; i < 24; i += 1) {
      const ang = (i * 2.39996) % (Math.PI * 2);
      const rad = VOLCANO_ISLAND.peakRadius + 1.4 + ((i * 2.9) % 7.5);
      const px = VOLCANO_ISLAND.peakX + Math.cos(ang) * rad;
      const pz = VOLCANO_ISLAND.peakZ + Math.sin(ang) * rad;
      const py = this.getFloorY(px, pz);
      if (py < 0.15) continue;
      for (let c = 0; c < 3; c += 1) {
        const bucketIdx = (i + c) % pebbleMats.length;
        pebbleDummy.position.set(px + (c - 1) * 0.24, py + 0.08, pz + ((c % 2) - 0.5) * 0.22);
        pebbleDummy.scale.set(0.6 + c * 0.28, 0.42 + (c % 2) * 0.18, 0.65 + (2 - c) * 0.22);
        pebbleDummy.rotation.set(c * 0.4, i * 0.9, c * 0.3);
        pebbleDummy.updateMatrix();
        pebbleBuckets[bucketIdx].push(pebbleDummy.matrix.clone());
      }
    }
    pebbleBuckets.forEach((mats, idx) => {
      if (mats.length === 0) return;
      const inst = new THREE.InstancedMesh(pebbleGeo, pebbleMats[idx], mats.length);
      mats.forEach((m, k) => inst.setMatrixAt(k, m));
      inst.instanceMatrix.needsUpdate = true;
      this.scene.add(inst);
    });

    // Infinite Volcano Quarry stones: Big Hero Boulders, Medium Rocks & Small Quarry Stones
    for (const [x, z, scale] of VOLCANO_QUARRY_ROCKS) {
      const y = this.getFloorY(x, z);
      const mesh = this.assets?.clone('rock') || createRock(x, z, scale).mesh;
      mesh.position.set(x, y - 0.04, z);
      mesh.scale.set(scale, scale * (scale > 1.3 ? 1.08 : 0.92), scale);
      mesh.rotation.y = (x * 1.3 + z * 0.7) % (Math.PI * 2);
      this.scene.add(mesh);
      this._registerObstacleMeshes(mesh);

      const node = new ResourceNode('stone', x, y, z, mesh, 0.9 * scale, {
        respawnTime: 9,
        quarry: true,
        maxHealth: scale >= 1.4 ? 50 : scale <= 0.8 ? 20 : undefined,
        dropCount: scale >= 1.4 ? 4 : scale <= 0.8 ? 1 : 2,
      });
      if (y < 0.35) {
        node.collider.ignoreVehicleCollision = true;
      }
      this.resourceNodes.push(node);
      this.obstacles.push(node.collider);
      this.rockPlatforms.push(node.collider);
    }
  }

  _updateVolcanoEffects(dt, elapsed, reducedMotion) {
    if (!this.volcanoGroup) return;

    const craterPulse = 1 + Math.sin(elapsed * 4.5) * 0.24 + Math.cos(elapsed * 9.2) * 0.12;
    if (this.volcanoLight) {
      this.volcanoLight.intensity = 3.2 * craterPulse;
    }
    for (const entry of this.volcanoLavaMaterials) {
      entry.mat.emissiveIntensity = entry.baseIntensity * (0.92 + 0.26 * craterPulse);
    }

    if (reducedMotion) return;

    // Continuous molten surface flow waves directly deforming Blender lava channels & shoreline deltas
    for (const lm of this.volcanoLavaMeshes) {
      const posAttr = lm.mesh.geometry.attributes.position;
      const base = lm.basePos;
      for (let i = 0; i < posAttr.count; i += 1) {
        const bx = base[i * 3];
        const by = base[i * 3 + 1];
        const bz = base[i * 3 + 2];
        if (lm.isDelta) {
          const boil = Math.sin(bx * 1.7 + elapsed * 4.2 + bz * 1.5) * 0.065;
          posAttr.setY(i, by + boil);
        } else {
          const wave =
            Math.sin(by * 1.65 + elapsed * 5.2 + bx * 0.8) * 0.08 +
            Math.cos(by * 3.1 + elapsed * 8.0) * 0.035;
          posAttr.setXYZ(i, bx + wave * 0.35, by + wave, bz + wave * 0.35);
        }
      }
      posAttr.needsUpdate = true;
      lm.mesh.geometry.computeVertexNormals();
    }

    // Sliding molten cascade chevrons hugging the lava slope down into the ocean
    for (const glob of this.volcanoLavaGlobs) {
      glob.u = (glob.u + dt * glob.speed) % 1.0;
      const p = this._sampleLavaChannelPoint(glob.streamIdx, glob.u);
      const next = this._sampleLavaChannelPoint(glob.streamIdx, Math.min(1, glob.u + 0.04));
      glob.mesh.position.set(p.x, p.y - 0.04, p.z);
      glob.mesh.lookAt(next.x, next.y - 0.04, next.z);
      const sinkFade = glob.u > 0.88 ? Math.max(0.2, 1 - (glob.u - 0.88) / 0.12) : 1;
      const pulse = 1 + Math.sin(elapsed * 7 + glob.u * 10) * 0.14;
      glob.mesh.scale.set(
        glob.baseScale * sinkFade * 1.05,
        glob.baseScale * sinkFade * 0.32,
        glob.baseScale * pulse * sinkFade * 1.35
      );
    }

    // Boiling glowing ocean surf rings where lava merges into sea
    for (const ring of this.volcanoBoilRings) {
      const pulse = 1 + Math.sin(elapsed * 3.8 + ring.idx * 2.1) * 0.18;
      ring.mesh.scale.set(pulse, 1, pulse);
      ring.mat.opacity = 0.32 + Math.sin(elapsed * 4.5 + ring.idx) * 0.18;
    }

    for (const puff of this.volcanoOceanPuffs) {
      puff.phase = (puff.phase + dt * puff.speed) % 1.0;
      const t = puff.phase;
      const rise = t * 3.4;
      const driftX = Math.sin(t * 5.2 + puff.baseZ) * 0.62;
      const driftZ = Math.cos(t * 4.4 + puff.baseX) * 0.62;
      puff.mesh.position.set(
        puff.baseX + driftX,
        GAME_SETTINGS.world.oceanLevel + 0.38 + rise,
        puff.baseZ + driftZ
      );
      const sc = 0.72 + t * 1.25;
      puff.mesh.scale.set(sc, sc * 0.85, sc);
      puff.mat.opacity = Math.sin(t * Math.PI) * 0.68;
    }

    for (const sm of this.volcanoSmokeMeshes) {
      const bob = Math.sin(elapsed * 1.4 + sm.idx * 1.1) * 0.28;
      const swayX = Math.cos(elapsed * 0.9 + sm.idx * 0.8) * 0.24;
      sm.mesh.position.set(
        sm.basePos.x + swayX,
        sm.basePos.y + bob,
        sm.basePos.z + swayX * 0.5
      );
      const pulse = 1 + Math.sin(elapsed * 1.8 + sm.idx) * 0.09;
      sm.mesh.scale.set(sm.baseScale.x * pulse, sm.baseScale.y * pulse, sm.baseScale.z * pulse);
    }

    for (const st of this.volcanoSteamMeshes) {
      const bob = Math.sin(elapsed * 2.2 + st.idx * 0.9) * 0.24;
      const sc = 1 + Math.sin(elapsed * 2.6 + st.idx) * 0.14;
      st.mesh.position.set(st.basePos.x, st.basePos.y + bob, st.basePos.z);
      st.mesh.scale.set(st.baseScale.x * sc, st.baseScale.y * sc, st.baseScale.z * sc);
    }
  }

  _updateDockTorches(dt, elapsed, reducedMotion) {
    if (this.dockTorchFlames.length === 0) return;
    if (reducedMotion) {
      for (const f of this.dockTorchFlames) {
        f.mesh.position.copy(f.basePos);
        f.mesh.scale.copy(f.baseScale);
      }
      for (const l of this.dockTorchLights) {
        l.light.intensity = l.baseIntensity;
      }
      return;
    }

    for (const f of this.dockTorchFlames) {
      const waveA = Math.sin(elapsed * 9.5 + f.phase);
      const waveB = Math.cos(elapsed * 14.2 + f.phase * 1.4);
      const stretchY = 1.0 + waveA * (f.isTip ? 0.22 : f.isCore ? 0.10 : 0.16) + waveB * 0.08;
      const squashXZ = 1.0 - waveA * 0.08;
      f.mesh.scale.set(f.baseScale.x * squashXZ, f.baseScale.y * stretchY, f.baseScale.z * squashXZ);
      f.mesh.position.set(
        f.basePos.x + waveB * (f.isTip ? 0.032 : 0.016),
        f.basePos.y + Math.max(0, waveA) * (f.isTip ? 0.048 : 0.025),
        f.basePos.z + waveA * (f.isTip ? 0.024 : 0.012)
      );
      f.mesh.rotation.y += dt * (f.isTip ? 2.4 : -1.5);
      f.mesh.rotation.z = waveB * (f.isTip ? 0.14 : 0.06);
      if (f.mat && f.mat.emissiveIntensity !== undefined) {
        f.mat.emissiveIntensity = f.baseEmissive * (0.88 + 0.26 * (0.5 + 0.5 * waveA));
      }
    }

    for (const l of this.dockTorchLights) {
      const flicker = Math.sin(elapsed * 10.5 + l.phase) * 0.35 + Math.cos(elapsed * 17.0 + l.phase) * 0.2;
      l.light.intensity = l.baseIntensity + flicker;
    }

    for (const s of this.dockSparks) {
      const cycle = ((elapsed * s.speed + s.phase) % 1 + 1) % 1;
      const sway = Math.sin(elapsed * 6.0 + s.phase * 2.0) * 0.12 * cycle;
      s.mesh.position.set(
        s.baseX + sway,
        s.baseY + cycle * 1.05,
        s.baseZ + Math.cos(elapsed * 5.2 + s.phase) * 0.10 * cycle
      );
      const sc = Math.max(0.05, 1.0 - cycle * 0.85);
      s.mesh.scale.setScalar(sc);
    }
  }

  isInLava(pos) {
    if (!pos) return false;
    for (const zone of this.volcanoLavaZones) {
      const dx = pos.x - zone.x;
      const dz = pos.z - zone.z;
      if (dx * dx + dz * dz <= zone.radius * zone.radius && pos.y <= 1.8) {
        return true;
      }
    }
    const peakDist = Math.hypot(pos.x - VOLCANO_ISLAND.peakX, pos.z - VOLCANO_ISLAND.peakZ);
    if (peakDist <= VOLCANO_ISLAND.peakRadius + 2.6 && pos.y >= 0.05) {
      const ang = Math.atan2(pos.z - VOLCANO_ISLAND.peakZ, pos.x - VOLCANO_ISLAND.peakX);
      for (const la of VOLCANO_LAVA_ANGLES) {
        const diff = Math.abs(((ang - la + Math.PI) % (Math.PI * 2)) - Math.PI);
        if (diff <= 0.18 && peakDist >= 7.2) {
          return true;
        }
      }
    }
    return false;
  }

  isInWater(pos) {
    if (pos.y > 0.35) return false;
    const nx = (pos.x - WATER_POOL_SPOT.x) / WATER_POOL_SPOT.radiusX;
    const nz = (pos.z - WATER_POOL_SPOT.z) / WATER_POOL_SPOT.radiusZ;
    return nx * nx + nz * nz <= 1.0;
  }

  getFloorY(x, z, refY = null) {
    let baseH = getTerrainHeight(
      x,
      z,
      this.islandRadius,
      GAME_SETTINGS.world.beachWidth,
      WATER_POOL_SPOT,
      this.expansions
    );

    // Walkable Coastal Wooden Dock deck
    if (Math.abs(x - DOCK_SPOT.x) <= 1.72 && z >= DOCK_SPOT.z - 5.2 && z <= DOCK_SPOT.z + 4.8) {
      baseH = Math.max(baseH, 0.66);
    }

    // Climbable Watchtower North ramp (-Z in Three.js) & elevated 3.24m sniper deck.
    // When refY is provided (player/entity height), require being near deck/ramp height
    // so walking underneath or against outer sides never teleports straight onto the roof.
    const tBaseY = this.watchtowerBaseY || 0;
    const deckY = tBaseY + WATCHTOWER_SPOT.deckHeight;
    if (
      Math.abs(x - WATCHTOWER_SPOT.x) <= 1.66 &&
      Math.abs(z - WATCHTOWER_SPOT.z) <= 1.66
    ) {
      if (refY === null || refY >= deckY - 1.35) {
        baseH = Math.max(baseH, deckY);
      }
    } else if (
      Math.abs(x - WATCHTOWER_SPOT.x) <= 0.72 &&
      z >= WATCHTOWER_SPOT.z - 4.95 &&
      z < WATCHTOWER_SPOT.z - 1.5
    ) {
      const u = Math.max(0, Math.min(1, (z - (WATCHTOWER_SPOT.z - 4.95)) / 3.45));
      const rampY = tBaseY + u * WATCHTOWER_SPOT.deckHeight;
      if (refY === null || refY >= rampY - 0.85) {
        baseH = Math.max(baseH, rampY);
      }
    }

    if (refY !== null) {
      for (let i = 0; i < this.rockPlatforms.length; i += 1) {
        const rp = this.rockPlatforms[i];
        if (!rp || rp.radius <= 0 || rp.rockTopY === undefined) continue;
        const dx = x - rp.x;
        const dz = z - rp.z;
        const standR = rp.radius * 0.95;
        if (dx * dx + dz * dz <= standR * standR && refY >= rp.rockTopY - 0.56) {
          baseH = Math.max(baseH, rp.rockTopY);
        }
      }
    }

    return baseH;
  }

  /**
   * Returns ground surface material type ('wood' | 'stone' | 'sand' | 'grass') at world XZ/Y.
   */
  getSurfaceAt(x, z, y = 0) {
    if (Math.abs(x - DOCK_SPOT.x) <= 1.72 && z >= DOCK_SPOT.z - 5.2 && z <= DOCK_SPOT.z + 4.8) {
      return 'wood';
    }
    const tBaseY = this.watchtowerBaseY || 0;
    if (y >= tBaseY + 0.35 && Math.hypot(x - WATCHTOWER_SPOT.x, z - WATCHTOWER_SPOT.z) <= 5.2) {
      return 'wood';
    }
    if (Math.hypot(x - VOLCANO_ISLAND.centerX, z - VOLCANO_ISLAND.centerZ) <= VOLCANO_ISLAND.baseRadius + 1.5) {
      return 'stone';
    }
    const distCenter = Math.hypot(x, z);
    const angle = Math.atan2(z, x);
    const coastR = getCoastRadius(angle, this.islandRadius);
    if (distCenter >= coastR - GAME_SETTINGS.world.beachWidth - 1.2) {
      return 'sand';
    }
    return 'grass';
  }

  /**
   * Prevents grounded players on top of the Watchtower deck or upper stairs from falling off edges
   * without jumping; leaves the North (-Z) stair doorway open to walk down, and lifts when airborne.
   */
  clampWatchtowerBarrier(prevX, prevZ, prevY, nextX, nextZ, onGround) {
    if (!onGround) return { x: nextX, z: nextZ };
    const tx = WATCHTOWER_SPOT.x;
    const tz = WATCHTOWER_SPOT.z;
    const tBaseY = this.watchtowerBaseY || 0;
    const deckY = tBaseY + WATCHTOWER_SPOT.deckHeight;

    // On elevated sniper deck: keep inside parapet rails unless walking into North stair doorway
    if (
      prevY >= deckY - 0.45 &&
      prevY <= deckY + 0.35 &&
      Math.abs(prevX - tx) <= 1.72 &&
      Math.abs(prevZ - tz) <= 1.72
    ) {
      let cx = Math.max(tx - 1.34, Math.min(tx + 1.34, nextX));
      let cz = Math.min(tz + 1.34, nextZ);
      if (cz < tz - 1.34 && Math.abs(cx - tx) > 0.56) {
        cz = tz - 1.34;
      }
      return { x: cx, z: cz };
    }

    // On elevated section of North stairs: keep between stair side rails until near ground foot
    if (
      prevY >= tBaseY + 0.55 &&
      prevZ < tz - 1.34 &&
      prevZ >= tz - 4.95 &&
      Math.abs(prevX - tx) <= 0.85
    ) {
      const cx = Math.max(tx - 0.54, Math.min(tx + 0.54, nextX));
      return { x: cx, z: nextZ };
    }

    return { x: nextX, z: nextZ };
  }

  getCoastRadiusAt(angle) {
    return getCoastRadius(angle, this.islandRadius, this.expansions);
  }

  getRoadWeightAt(x, z) {
    return getFarmRoadWeight(x, z);
  }

  getWalkBoundaryAt(x, z, margin = 0) {
    const angle = Math.atan2(z, x);
    const mainMax = this.getCoastRadiusAt(angle) + 2.0 - margin;
    if (Math.abs(x - DOCK_SPOT.x) <= 1.72 && z >= DOCK_SPOT.z - 5.2 && z <= DOCK_SPOT.z + 4.8) {
      return Math.max(mainMax, Math.hypot(x, z) + 2.0);
    }
    if (getVolcanoLandHeight(x, z) > -0.25 - margin * 0.25) {
      return Math.max(mainMax, Math.hypot(x, z) + 2.0);
    }
    return mainMax;
  }

  /**
   * Stricter land-only outer radius for vehicles so cars, tanks, and tractors stop at dry sand
   * rather than entering the ocean, while allowing traversal onto dry Volcano Island bridge terrain.
   */
  getVehicleBoundaryAt(x, z, margin = 0) {
    const angle = Math.atan2(z, x);
    const mainMax = this.getCoastRadiusAt(angle) - 0.65 - margin;
    const volcanoH = getVolcanoLandHeight(x, z);
    if (volcanoH > GAME_SETTINGS.world.oceanLevel + 0.14) {
      return Math.max(mainMax, Math.hypot(x, z) + 2.0);
    }
    return mainMax;
  }

  canFarmAt(x, z) {
    const angle = Math.atan2(z, x);
    if (Math.hypot(x, z) > this.getCoastRadiusAt(angle) - 1.2) return false;
    if (Math.hypot(x - -19.2, z) < 9.5) return false;
    for (const s of this.silos) {
      if (Math.hypot(x - s.x, z - s.z) < 2.8) return false;
    }

    const nx = (x - WATER_POOL_SPOT.x) / (WATER_POOL_SPOT.radiusX + 1.5);
    const nz = (z - WATER_POOL_SPOT.z) / (WATER_POOL_SPOT.radiusZ + 1.5);
    if (nx * nx + nz * nz <= 1.0) return false;

    // Prevent tilling on or under the Watchtower deck and its North stairs/ramp
    if (
      Math.abs(x - WATCHTOWER_SPOT.x) <= 3.1 &&
      z >= WATCHTOWER_SPOT.z - 6.4 &&
      z <= WATCHTOWER_SPOT.z + 3.1
    ) {
      return false;
    }

    for (const obs of this.obstacles) {
      if (obs.radius <= 0) continue;
      const dx = x - obs.x;
      const dz = z - obs.z;
      const minDist = obs.radius + 1.1;
      if (dx * dx + dz * dz < minDist * minDist) return false;
    }
    return true;
  }

  clearFoliageInBounds(cx, cz, halfExtent = 1.45) {
    if (!this._foliageInstances || this._foliageInstances.length === 0) return;
    const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
    const dirtyMeshes = new Set();
    for (const entry of this._foliageInstances) {
      if (entry.hidden) continue;
      if (Math.abs(entry.x - cx) <= halfExtent && Math.abs(entry.z - cz) <= halfExtent) {
        entry.mesh.setMatrixAt(entry.index, zeroMat);
        entry.hidden = true;
        dirtyMeshes.add(entry.mesh);
      }
    }
    for (const m of dirtyMeshes) {
      m.instanceMatrix.needsUpdate = true;
    }
  }

  restoreFoliageInBounds(cx, cz, halfExtent = 1.45) {
    if (!this._foliageInstances || this._foliageInstances.length === 0) return;
    const dirtyMeshes = new Set();
    for (const entry of this._foliageInstances) {
      if (!entry.hidden) continue;
      if (Math.abs(entry.x - cx) <= halfExtent && Math.abs(entry.z - cz) <= halfExtent) {
        entry.mesh.setMatrixAt(entry.index, entry.baseMatrix);
        entry.hidden = false;
        dirtyMeshes.add(entry.mesh);
      }
    }
    for (const m of dirtyMeshes) {
      m.instanceMatrix.needsUpdate = true;
    }
  }

  getSwimBoundary() {
    return GAME_SETTINGS.world.swimBoundary;
  }

  findHarvestableNear(pos, toolId, maxDist = 3.2) {
    let best = null;
    let bestDistSq = maxDist * maxDist;
    for (const node of this.resourceNodes) {
      if (!node.canHarvestWith(toolId)) continue;
      const dx = pos.x - node.x;
      const dz = pos.z - node.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = node;
      }
    }
    return best;
  }

  spawnDrop(itemId, count, x, z, uid = null, opts = null) {
    const y = this.getFloorY(x, z);
    const drop = new ResourceDrop(itemId, count, x, y, z, uid, opts);
    this.scene.add(drop.mesh);
    this.drops.push(drop);
    return drop;
  }

  removeDropByUid(uid) {
    if (!uid) return false;
    const idx = this.drops.findIndex((d) => d.uid === uid);
    if (idx === -1) return false;
    this.scene.remove(this.drops[idx].mesh);
    this.drops.splice(idx, 1);
    return true;
  }

  findNodeNear(x, z, maxDist = 0.8) {
    let best = null;
    let bestDSq = maxDist * maxDist;
    for (const node of this.resourceNodes) {
      const dx = node.x - x;
      const dz = node.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDSq) {
        bestDSq = dSq;
        best = node;
      }
    }
    return best;
  }

  canPlaceFenceAt(x, z) {
    const onVolcano =
      getVolcanoLandHeight(x, z) > 0.16 &&
      Math.hypot(x - VOLCANO_ISLAND.peakX, z - VOLCANO_ISLAND.peakZ) > VOLCANO_ISLAND.peakRadius + 1.2;
    if (onVolcano) return true;
    const angle = Math.atan2(z, x);
    if (Math.hypot(x, z) > this.getCoastRadiusAt(angle) - 0.6) return false;
    if (Math.hypot(x - -19.2, z) < 7.5) return false;
    const nx = (x - WATER_POOL_SPOT.x) / (WATER_POOL_SPOT.radiusX + 1.0);
    const nz = (z - WATER_POOL_SPOT.z) / (WATER_POOL_SPOT.radiusZ + 1.0);
    if (nx * nx + nz * nz <= 1.0) return false;
    return true;
  }

  placeFence(x, z, yaw = 0) {
    if (!this.canPlaceFenceAt(x, z)) return null;
    const id = this.nextFenceId++;
    const y = this.getFloorY(x, z);
    let mesh = this.assets?.clone('woodenFence');
    if (!mesh) {
      mesh = new THREE.Group();
      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(2.35, 1.3, 0.25),
        new THREE.MeshStandardMaterial({ color: 0x7c4d27, roughness: 0.85 })
      );
      beam.position.y = 0.65;
      mesh.add(beam);
    }
    mesh.position.set(x, y, z);
    mesh.rotation.y = yaw;
    this.scene.add(mesh);

    const meshChildren = [];
    mesh.traverse((child) => {
      if (child.isMesh) {
        if (child.material) {
          child.material = child.material.clone();
        }
        child.userData = { ...(child.userData || {}), fenceId: id };
        meshChildren.push(child);
        this.obstacleMeshes.push(child);
      }
    });

    // Overhead 3D health bar sharing unit billboard geometry via HealthBarWidget
    const hpWidget = createHealthBarWidget({
      width: 1.22,
      height: 0.12,
      yOffset: 1.72,
      bgColor: 0x0f172a,
      fillColor: 0x22c55e,
    });
    const hpGroup = hpWidget.group;
    const hpFill = hpWidget.fillMesh;
    hpWidget.setVisible(false);
    mesh.add(hpGroup);

    // 3 tight colliders along fence width (local X axis) so Zombies cannot walk through
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const colliders = [];
    for (const lx of [-0.75, 0, 0.75]) {
      const col = {
        x: x + lx * cosY,
        z: z - lx * sinY,
        radius: 0.56,
        fenceId: id,
      };
      this.obstacles.push(col);
      this.obstacleGrid.insert(col);
      colliders.push(col);
    }

    const fence = {
      id,
      x,
      z,
      yaw,
      tier: 'wood',
      mesh,
      colliders,
      meshChildren,
      maxHealth: 150,
      health: 150,
      hitShake: 0,
      hpGroup,
      hpFill,
      hpWidget,
    };
    this.fences.push(fence);
    return fence;
  }

  upgradeFenceToStone(fenceId) {
    const fence = this.fences.find((f) => f.id === fenceId);
    if (!fence || fence.tier === 'stone') return false;
    fence.tier = 'stone';
    fence.maxHealth = 360;
    fence.health = 360;

    for (const child of fence.meshChildren) {
      if (child.material?.color) {
        child.material.color.setHex(0x64748b);
        child.material.roughness = 0.88;
      }
    }
    const stoneCap = new THREE.Mesh(
      new THREE.BoxGeometry(2.38, 0.24, 0.34),
      new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.82 })
    );
    stoneCap.position.set(0, 1.32, 0);
    stoneCap.castShadow = true;
    stoneCap.userData = { ...(stoneCap.userData || {}), fenceId: fence.id };
    fence.mesh.add(stoneCap);
    fence.meshChildren.push(stoneCap);
    this.obstacleMeshes.push(stoneCap);

    fence.hpWidget.setVisible(true);
    fence.hpWidget.setProgress(1);
    fence.hpWidget.setColor(0x38bdf8);
    return true;
  }

  repairFence(fenceId, healAmount = 100) {
    const fence = this.fences.find((f) => f.id === fenceId);
    if (!fence || fence.health >= fence.maxHealth || healAmount <= 0) return false;
    fence.health = Math.min(fence.maxHealth, fence.health + healAmount);
    const ratio = fence.health / fence.maxHealth;
    if (ratio >= 1) {
      fence.hpWidget.setVisible(false);
    } else {
      fence.hpWidget.setVisible(true);
      fence.hpWidget.setProgress(ratio);
      fence.hpWidget.setColor(ratio > 0.6 ? 0x22c55e : ratio > 0.3 ? 0xf59e0b : 0xef4444);
    }
    return true;
  }

  _removeFenceByIndex(idx) {
    const fence = this.fences[idx];
    this.scene.remove(fence.mesh);
    fence.colliders?.forEach((c) => this.obstacleGrid.remove(c));
    fence.hpWidget?.dispose?.();
    this.obstacles = this.obstacles.filter((o) => o.fenceId !== fence.id);
    const removedSet = new Set(fence.meshChildren);
    this.obstacleMeshes = this.obstacleMeshes.filter((m) => !removedSet.has(m));
    this.fences.splice(idx, 1);
    return fence;
  }

  damageFence(fenceId, amount = 15) {
    const idx = this.fences.findIndex((f) => f.id === fenceId);
    if (idx === -1 || amount <= 0) return null;

    const fence = this.fences[idx];
    fence.health = Math.max(0, fence.health - amount);
    fence.hitShake = 0.22;

    if (fence.health <= 0) {
      this._removeFenceByIndex(idx);
      return { damaged: true, destroyed: true, x: fence.x, z: fence.z };
    }

    const ratio = Math.max(0.01, fence.health / fence.maxHealth);
    const color = ratio > 0.6 ? 0x22c55e : ratio > 0.3 ? 0xf59e0b : 0xef4444;
    fence.hpWidget.setVisible(true);
    fence.hpWidget.setProgress(ratio);
    fence.hpWidget.setColor(color);
    return { damaged: true, destroyed: false, health: fence.health };
  }

  findNearestFence(pos, maxDist = 3.2) {
    let best = null;
    let bestDistSq = maxDist * maxDist;
    for (const f of this.fences) {
      const dx = f.x - pos.x;
      const dz = f.z - pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        best = f;
      }
    }
    return best;
  }

  removeNearestFence(pos, maxDist = 4.2) {
    let bestIdx = -1;
    let bestDistSq = maxDist * maxDist;
    for (let i = 0; i < this.fences.length; i += 1) {
      const f = this.fences[i];
      const dx = f.x - pos.x;
      const dz = f.z - pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) return false;

    this._removeFenceByIndex(bestIdx);
    return true;
  }

  canPlacePropAt(x, z) {
    return this.canPlaceFenceAt(x, z);
  }

  canPlaceBuilding(kind, x, z) {
    if (!this.canPlaceFenceAt(x, z)) return { valid: false, reason: 'Stay on island land away from water and parking.' };
    for (const node of this.resourceNodes) {
      if (node.depleted) continue;
      if (Math.hypot(node.x - x, node.z - z) < 1.25) {
        return { valid: false, reason: 'Blocked by a Tree or Boulder!' };
      }
    }
    if (kind === 'fence') {
      for (const f of this.fences) {
        if (Math.hypot(f.x - x, f.z - z) < 0.85) {
          return { valid: false, reason: 'Blocked: another Wall/Fence is already here!' };
        }
      }
    } else if (kind === 'silo') {
      for (const s of this.silos) {
        if (Math.hypot(s.x - x, s.z - z) < 2.6) {
          return { valid: false, reason: 'Blocked: too close to another Grain Silo!' };
        }
      }
    } else if (kind === 'decostone') {
      for (const d of this.decoStones) {
        if (Math.hypot(d.x - x, d.z - z) < 1.1) {
          return { valid: false, reason: 'Blocked: Decorative Stone already here!' };
        }
      }
    }
    return { valid: true, reason: '' };
  }

  setTreeGrowthDuration(seconds) {
    this.treeGrowthDuration = Math.max(10, Number(seconds) || GAME_SETTINGS.tuning.treeGrowthSeconds);
  }

  plantSapling(x, z, customDuration = null) {
    if (!this.canPlacePropAt(x, z)) return null;
    const y = this.getFloorY(x, z);
    const mesh = this.assets?.clone('pineTree') || createTree(x, z, 1.0).mesh;
    mesh.position.set(x, y, z);
    // Stage 0 Minecraft-style sapling scale (stays sapling until budding stage & full tree pop)
    mesh.scale.setScalar(0.22);
    this.scene.add(mesh);
    const baseDur = this.treeGrowthDuration || GAME_SETTINGS.tuning.treeGrowthSeconds || 300;
    const duration =
      customDuration !== null
        ? Math.max(5, Number(customDuration))
        : baseDur * (0.75 + Math.random() * 0.55);
    const sapling = { x, y, z, mesh, age: 0, duration, stage: 0 };
    this.saplings.push(sapling);
    return sapling;
  }

  placeDecoStone(x, z, scale = 0.85) {
    if (!this.canPlacePropAt(x, z)) return null;
    const id = this.nextDecoId++;
    const y = this.getFloorY(x, z);
    const mesh = this.assets?.clone('rock') || createRock(x, z, scale).mesh;
    mesh.position.set(x, y - 0.05, z);
    mesh.scale.setScalar(scale);
    mesh.rotation.y = (x + z) * 0.75;
    this.scene.add(mesh);

    const meshChildren = [];
    mesh.traverse((child) => {
      if (child.isMesh) {
        meshChildren.push(child);
        this.obstacleMeshes.push(child);
      }
    });
    const col = {
      x,
      z,
      radius: 0.72 * scale,
      rockTopY: Number((y + 0.68 * scale).toFixed(2)),
      decoStoneId: id,
    };
    this.obstacles.push(col);
    this.rockPlatforms.push(col);
    this.obstacleGrid.insert(col);
    const stone = { id, x, z, mesh, col, meshChildren };
    this.decoStones.push(stone);
    return stone;
  }

  placeSilo(x, z, yaw = 0) {
    if (!this.canPlacePropAt(x, z)) return null;
    const id = this.nextSiloId++;
    const y = this.getFloorY(x, z);
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const model = this.assets?.clone('storageSilo');
    if (model) {
      model.rotation.y = yaw;
      group.add(model);
    } else {
      const box = new THREE.Mesh(
        new THREE.CylinderGeometry(1.0, 1.0, 2.8, 12),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.6 })
      );
      box.position.y = 1.4;
      group.add(box);
    }

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(1.9, 2.25, 24),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xeab308,
        emissiveIntensity: 0.55,
        side: THREE.DoubleSide,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(0, 0.03, 0);
    group.add(ring);

    this.scene.add(group);
    const meshChildren = [];
    group.traverse((child) => {
      if (child.isMesh && child !== ring) {
        meshChildren.push(child);
        this.obstacleMeshes.push(child);
      }
    });
    const col = { x, z, radius: 1.75, siloId: id };
    this.obstacles.push(col);
    this.obstacleGrid.insert(col);
    const silo = { id, x, z, yaw, mesh: group, col, meshChildren };
    this.silos.push(silo);
    return silo;
  }

  removeNearestSilo(pos, maxDist = 5.5) {
    let bestIdx = -1;
    let bestDistSq = maxDist * maxDist;
    for (let i = 0; i < this.silos.length; i += 1) {
      const s = this.silos[i];
      const dx = s.x - pos.x;
      const dz = s.z - pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) return false;
    const silo = this.silos[bestIdx];
    this.scene.remove(silo.mesh);
    this.obstacleGrid.remove(silo.col);
    this.obstacles = this.obstacles.filter((o) => o.siloId !== silo.id);
    const removedSet = new Set(silo.meshChildren);
    this.obstacleMeshes = this.obstacleMeshes.filter((m) => !removedSet.has(m));
    this.silos.splice(bestIdx, 1);
    return true;
  }

  isNearSilo(pos, maxDist = 4.5) {
    if (!pos) return false;
    const maxSq = maxDist * maxDist;
    for (const s of this.silos) {
      const dx = pos.x - s.x;
      const dz = pos.z - s.z;
      if (dx * dx + dz * dz <= maxSq) return true;
    }
    return false;
  }

  removeNearestDecoStone(pos, maxDist = 4.2) {
    let bestIdx = -1;
    let bestDistSq = maxDist * maxDist;
    for (let i = 0; i < this.decoStones.length; i += 1) {
      const s = this.decoStones[i];
      const dx = s.x - pos.x;
      const dz = s.z - pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq <= bestDistSq) {
        bestDistSq = dSq;
        bestIdx = i;
      }
    }
    if (bestIdx === -1) return false;
    const stone = this.decoStones[bestIdx];
    this.scene.remove(stone.mesh);
    this.obstacleGrid.remove(stone.col);
    this.obstacles = this.obstacles.filter((o) => o.decoStoneId !== stone.id);
    const removedSet = new Set(stone.meshChildren);
    this.obstacleMeshes = this.obstacleMeshes.filter((m) => !removedSet.has(m));
    this.rockPlatforms = this.rockPlatforms.filter((rp) => rp !== stone.col);
    this.decoStones.splice(bestIdx, 1);
    return true;
  }

  update(dt, elapsed, playerPos, reducedMotion, cameraPos = null, options = null) {
    if (!reducedMotion) {
      this._waterNormalTick += 1;
      if (this.waterMesh && this.waterBaseY) {
        const posAttr = this.waterMesh.geometry.attributes.position;
        for (let i = 0; i < posAttr.count; i += 1) {
          const x = posAttr.getX(i);
          const z = posAttr.getZ(i);
          const wave =
            Math.sin(x * 1.3 + elapsed * 2.2) * 0.025 +
            Math.cos(z * 1.6 - elapsed * 1.8) * 0.02;
          posAttr.setY(i, this.waterBaseY[i] + wave);
        }
        posAttr.needsUpdate = true;
        if (this._waterNormalTick % 2 === 0) {
          this.waterMesh.geometry.computeVertexNormals();
        }
      }
      this.oceanShader?.update(elapsed, reducedMotion);
    } else {
      this.oceanShader?.update(elapsed, true);
    }

    for (const node of this.resourceNodes) {
      node.update(dt, elapsed);
    }

    this._updateVolcanoEffects(dt, elapsed, reducedMotion);
    this._updateDockTorches(dt, elapsed, reducedMotion);

    for (const fence of this.fences) {
      if (fence.hpGroup?.visible && cameraPos) {
        fence.hpGroup.lookAt(cameraPos);
      }
      if (fence.hitShake > 0) {
        fence.hitShake = Math.max(0, fence.hitShake - dt);
        fence.mesh.rotation.z = Math.sin(elapsed * 50) * 0.05 * (fence.hitShake / 0.22);
        if (fence.hitShake === 0) fence.mesh.rotation.z = 0;
      }
    }

    for (let i = this.saplings.length - 1; i >= 0; i -= 1) {
      const s = this.saplings[i];
      s.age += dt;
      const t = Math.min(1, s.age / Math.max(1, s.duration));
      if (t >= 1) {
        // Sudden Minecraft-style pop from sapling into full harvestable tree
        s.mesh.scale.setScalar(1.0);
        this._registerObstacleMeshes(s.mesh);
        const node = new ResourceNode('tree', s.x, s.y, s.z, s.mesh, 0.55);
        node.planted = true;
        node.collider.planted = true;
        this.resourceNodes.push(node);
        this.obstacles.push(node.collider);
        this.saplings.splice(i, 1);
      } else {
        const nextStage = t >= 0.55 ? 1 : 0;
        if (nextStage !== s.stage) {
          s.stage = nextStage;
        }
        s.mesh.scale.setScalar(s.stage === 1 ? 0.35 : 0.22);
      }
    }

    const collected = [];
    for (let i = this.drops.length - 1; i >= 0; i -= 1) {
      const drop = this.drops[i];
      const picked = drop.update(dt, elapsed, playerPos, reducedMotion, Boolean(options?.canCollectDrops ?? true));
      if (picked) {
        collected.push({ uid: drop.uid, id: drop.itemId, count: drop.count });
        this.scene.remove(drop.mesh);
        this.drops.splice(i, 1);
      } else if (drop.expired) {
        this.scene.remove(drop.mesh);
        this.drops.splice(i, 1);
      }
    }
    return collected;
  }

  setStoreLevel(level = 1) {
    const lv = Math.max(1, Math.min(3, Math.floor(Number(level) || 1)));
    this.storeLevel = lv;
    if (this.storePadMat) {
      const palette =
        lv === 1
          ? [0x4ade80, 0x22c55e]
          : lv === 2
            ? [0xfbbf24, 0xd97706]
            : [0x38bdf8, 0x0284c7];
      this.storePadMat.color.setHex(palette[0]);
      this.storePadMat.emissive.setHex(palette[1]);
    }
    if (this.storeModel) {
      const s = lv === 1 ? 1.0 : lv === 2 ? 1.04 : 1.08;
      this.storeModel.scale.set(s, s, s);
    }
  }

  reset() {
    this.expansions = [];
    this.setStoreLevel?.(1);
    this._rebuildTerrainMeshes();
    for (let i = this.resourceNodes.length - 1; i >= 0; i -= 1) {
      const node = this.resourceNodes[i];
      if (node.planted) {
        this.scene.remove(node.mesh);
        this.resourceNodes.splice(i, 1);
      } else {
        node.reset();
      }
    }
    this.obstacles = this.obstacles.filter((o) => !o.planted && !o.fenceId && !o.decoStoneId && !o.siloId);
    for (const s of this.saplings) {
      this.scene.remove(s.mesh);
    }
    this.saplings = [];
    for (const drop of this.drops) {
      this.scene.remove(drop.mesh);
    }
    this.drops = [];
    for (const fence of this.fences) {
      this.scene.remove(fence.mesh);
      const removedSet = new Set(fence.meshChildren);
      this.obstacleMeshes = this.obstacleMeshes.filter((m) => !removedSet.has(m));
    }
    this.fences = [];
    for (const stone of this.decoStones) {
      this.scene.remove(stone.mesh);
      const removedSet = new Set(stone.meshChildren);
      this.obstacleMeshes = this.obstacleMeshes.filter((m) => !removedSet.has(m));
    }
    this.decoStones = [];
    this.rockPlatforms = this.rockPlatforms.filter((rp) => rp.decoStoneId === undefined);
    for (const silo of this.silos) {
      this.scene.remove(silo.mesh);
      const removedSet = new Set(silo.meshChildren);
      this.obstacleMeshes = this.obstacleMeshes.filter((m) => !removedSet.has(m));
    }
    this.silos = [];
  }

  exportState() {
    const starterNodes = [];
    const plantedTrees = [];
    for (const node of this.resourceNodes) {
      const entry = {
        x: node.x,
        z: node.z,
        health: node.health,
        depleted: Boolean(node.depleted),
      };
      if (node.planted) plantedTrees.push(entry);
      else if (!node.quarry) starterNodes.push(entry);
    }
    return {
      expansions: this.expansions.map((e) => ({
        key: e.key || null,
        angle: Number(e.angle),
        boost: Number(e.boost),
        width: Number(e.width || 0.48),
        level: Number(e.level || 1),
      })),
      starterNodes,
      plantedTrees,
      saplings: this.saplings.map((s) => ({ x: s.x, z: s.z, age: s.age, duration: s.duration })),
      fences: this.fences.map((f) => ({ x: f.x, z: f.z, yaw: f.yaw, health: f.health, tier: f.tier || 'wood' })),
      decoStones: this.decoStones.map((d) => ({ x: d.x, z: d.z })),
      silos: this.silos.map((s) => ({ x: s.x, z: s.z, yaw: s.yaw })),
      drops: this.drops
        .filter((d) => !d.collected && !d.expired)
        .map((d) => ({
          itemId: d.itemId,
          count: d.count,
          x: d.mesh.position.x,
          z: d.mesh.position.z,
          ttl: d.ttl > 0 ? Number(d.ttl.toFixed(1)) : 0,
        })),
    };
  }

  importState(state = {}) {
    this.reset();

    if (Array.isArray(state.expansions) && state.expansions.length > 0) {
      this.expansions = state.expansions.map((e) => ({
        key: e.key || null,
        angle: Number(e.angle) || 0,
        boost: Number(e.boost) || 6.0,
        width: Number(e.width) || 0.48,
        level: Number(e.level) || 1,
      }));
      this._rebuildTerrainMeshes();
    }

    if (Array.isArray(state.starterNodes)) {
      const starterList = this.resourceNodes.filter((n) => !n.planted && !n.quarry);
      for (let i = 0; i < Math.min(starterList.length, state.starterNodes.length); i += 1) {
        const node = starterList[i];
        const saved = state.starterNodes[i];
        if (!saved) continue;
        if (saved.depleted) {
          node.health = 0;
          node.depleted = true;
          node.mesh.visible = false;
          node.collider.radius = 0;
        } else {
          node.health = Math.min(node.spec.maxHealth, Math.max(1, Number(saved.health) || node.spec.maxHealth));
          node.depleted = false;
          node.mesh.visible = true;
          node.collider.radius = node.radius;
        }
      }
    }

    if (Array.isArray(state.plantedTrees)) {
      for (const t of state.plantedTrees) {
        if (t?.depleted) continue;
        const y = this.getFloorY(t.x, t.z);
        const mesh = this.assets?.clone('pineTree') || createTree(t.x, t.z, 1.0).mesh;
        mesh.position.set(t.x, y, t.z);
        this.scene.add(mesh);
        this._registerObstacleMeshes(mesh);
        const node = new ResourceNode('tree', t.x, y, t.z, mesh, 0.55);
        node.planted = true;
        node.collider.planted = true;
        node.health = Math.min(node.spec.maxHealth, Math.max(1, Number(t.health) || node.spec.maxHealth));
        this.resourceNodes.push(node);
        this.obstacles.push(node.collider);
      }
    }

    if (Array.isArray(state.saplings)) {
      for (const s of state.saplings) {
        const sap = this.plantSapling(Number(s.x), Number(s.z), s.duration ?? null);
        if (sap) {
          sap.age = Math.max(0, Number(s.age) || 0);
          const ratio = Math.min(1, sap.age / Math.max(1, sap.duration));
          sap.stage = ratio >= 0.55 ? 1 : 0;
          sap.mesh.scale.setScalar(sap.stage === 1 ? 0.35 : 0.22);
        }
      }
    }

    if (Array.isArray(state.fences)) {
      for (const f of state.fences) {
        const placed = this.placeFence(Number(f.x), Number(f.z), Number(f.yaw) || 0);
        if (placed) {
          if (f.tier === 'stone') {
            this.upgradeFenceToStone(placed.id);
          }
          if (f.health !== undefined && f.health < placed.maxHealth) {
            this.damageFence(placed.id, placed.maxHealth - Math.max(1, Number(f.health)));
          }
        }
      }
    }

    if (Array.isArray(state.decoStones)) {
      for (const d of state.decoStones) {
        this.placeDecoStone(Number(d.x), Number(d.z));
      }
    }

    if (Array.isArray(state.silos)) {
      for (const s of state.silos) {
        this.placeSilo(Number(s.x), Number(s.z), Number(s.yaw) || 0);
      }
    }

    if (Array.isArray(state.drops)) {
      for (const dr of state.drops) {
        if (dr?.itemId && dr.count > 0) {
          const ttl = Number(dr.ttl) > 0 ? Number(dr.ttl) : 0;
          this.spawnDrop(dr.itemId, Number(dr.count), Number(dr.x), Number(dr.z), null, ttl > 0 ? { ttl } : null);
        }
      }
    }
    this.rebuildObstacleGrid();
  }
}
