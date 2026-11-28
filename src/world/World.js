import * as THREE from 'three';
import { GAME_SETTINGS } from '../config/settings.js';
import { STORAGE_SPOT } from '../entities/FarmStorage.js';
import { ResourceDrop, ResourceNode } from '../entities/ResourceNode.js';
import { createRock, createTree } from './Environment.js';
import {
  createIslandTerrainMesh,
  createOceanVisuals,
  getCoastRadius,
  getTerrainHeight,
} from './IslandTerrain.js';

const TREE_SPOTS = [
  [-8, -7, 1.1],
  [9, -10, 1.2],
  [-14, 6, 1.0],
  [12, 8, 1.3],
  [-7, 18, 0.95],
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
    this.nextFenceId = 1;
    this.nextDecoId = 1;
    this.waterMesh = null;
    this.waterBaseY = null;
    this.islandMesh = null;
    this.seabedMesh = null;
    this.oceanMesh = null;
    this.oceanBaseY = null;
    this.foamMesh = null;

    this._addLights();
    this._rebuildTerrainMeshes();
    this._populateProps();
    this._populateStoreAndParking();
    this._populateWaterPool();
  }

  _addLights() {
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x3f6212, 0.85);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xfffbeb, 1.4);
    sun.position.set(18, 28, 14);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 80;
    const extent = 35;
    sun.shadow.camera.left = -extent;
    sun.shadow.camera.right = extent;
    sun.shadow.camera.top = extent;
    sun.shadow.camera.bottom = -extent;
    this.scene.add(sun);
  }

  _rebuildTerrainMeshes() {
    for (const oldMesh of [this.islandMesh, this.seabedMesh, this.oceanMesh, this.foamMesh]) {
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
    this.scene.add(seabedMesh);
    this.scene.add(oceanMesh);
    this.scene.add(foamMesh);
  }

  expandIsland(expansion) {
    this.expansions.push(expansion);
    this._rebuildTerrainMeshes();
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
        this.obstacles.push({ x, z, radius: 0.75 * scale });
      }
    }

    const tuftGeo = new THREE.ConeGeometry(0.18, 0.42, 5);
    const tuftMat = new THREE.MeshStandardMaterial({ color: 0x437c32, roughness: 0.9 });
    for (let i = 0; i < 36; i += 1) {
      const a = (i * 2.39996) % (Math.PI * 2);
      const rad = 4.5 + ((i * 3.7) % (this.islandRadius - 7.5));
      const x = Math.cos(a) * rad;
      const z = Math.sin(a) * rad;
      if (Math.hypot(x - -19.2, z) < 7.5) continue;
      const nx = (x - WATER_POOL_SPOT.x) / (WATER_POOL_SPOT.radiusX + 1.8);
      const nz = (z - WATER_POOL_SPOT.z) / (WATER_POOL_SPOT.radiusZ + 1.8);
      if (nx * nx + nz * nz <= 1.0) continue;

      const y = this.getFloorY(x, z);
      const cluster = new THREE.Group();
      for (let b = 0; b < 3; b += 1) {
        const blade = new THREE.Mesh(tuftGeo, tuftMat);
        blade.position.set((b - 1) * 0.14, 0.18, (b % 2) * 0.1);
        blade.rotation.set(0.15 * (b - 1), b * 1.1, 0.12 * (1 - b));
        cluster.add(blade);
      }
      cluster.position.set(x, y, z);
      this.scene.add(cluster);
    }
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

    // One spacious unified Vehicle Parking Pad for Buggy & Tank
    this._createParkingBay(
      UNIFIED_PARKING.x,
      UNIFIED_PARKING.z,
      UNIFIED_PARKING.yaw,
      UNIFIED_PARKING.width,
      UNIFIED_PARKING.length,
      0xfacc15
    );

    // Farm Grain Silo / Export Storage near the Farm Bay
    const siloModel = this.assets?.clone('storageSilo');
    const siloY = this.getFloorY(STORAGE_SPOT.x, STORAGE_SPOT.z);
    if (siloModel) {
      siloModel.position.set(STORAGE_SPOT.x, siloY, STORAGE_SPOT.z);
      siloModel.rotation.y = STORAGE_SPOT.yaw;
      this.scene.add(siloModel);
      this._registerObstacleMeshes(siloModel);
    } else {
      const box = new THREE.Mesh(
        new THREE.CylinderGeometry(1.0, 1.0, 2.8, 12),
        new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.6 })
      );
      box.position.set(STORAGE_SPOT.x, siloY + 1.4, STORAGE_SPOT.z);
      this.scene.add(box);
    }
    this.obstacles.push({ x: STORAGE_SPOT.x, z: STORAGE_SPOT.z, radius: 1.75 });

    const siloRing = new THREE.Mesh(
      new THREE.RingGeometry(1.9, 2.25, 24),
      new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xeab308,
        emissiveIntensity: 0.55,
        side: THREE.DoubleSide,
      })
    );
    siloRing.rotation.x = -Math.PI / 2;
    siloRing.position.set(STORAGE_SPOT.x + 2.2, siloY + 0.03, STORAGE_SPOT.z);
    this.scene.add(siloRing);

    // Wooden corner stakes framing the realistic South Farm Meadow
    const stakeGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.85, 6);
    const stakeMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.88 });
    for (const [sx, sz] of [
      [-1.0, 4.5],
      [9.5, 4.5],
      [-1.0, 14.5],
      [9.5, 14.5],
    ]) {
      const stake = new THREE.Mesh(stakeGeo, stakeMat);
      stake.position.set(sx, this.getFloorY(sx, sz) + 0.42, sz);
      stake.castShadow = true;
      this.scene.add(stake);
    }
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

  isInWater(pos) {
    if (pos.y > 0.35) return false;
    const nx = (pos.x - WATER_POOL_SPOT.x) / WATER_POOL_SPOT.radiusX;
    const nz = (pos.z - WATER_POOL_SPOT.z) / WATER_POOL_SPOT.radiusZ;
    return nx * nx + nz * nz <= 1.0;
  }

  getFloorY(x, z) {
    return getTerrainHeight(
      x,
      z,
      this.islandRadius,
      GAME_SETTINGS.world.beachWidth,
      WATER_POOL_SPOT,
      this.expansions
    );
  }

  getCoastRadiusAt(angle) {
    return getCoastRadius(angle, this.islandRadius, this.expansions);
  }

  getWalkBoundaryAt(x, z, margin = 0) {
    const angle = Math.atan2(z, x);
    return this.getCoastRadiusAt(angle) + 2.0 - margin;
  }

  canFarmAt(x, z) {
    const angle = Math.atan2(z, x);
    if (Math.hypot(x, z) > this.getCoastRadiusAt(angle) - 1.2) return false;
    if (Math.hypot(x - -19.2, z) < 9.5) return false;
    if (Math.hypot(x - STORAGE_SPOT.x, z - STORAGE_SPOT.z) < 2.8) return false;

    const nx = (x - WATER_POOL_SPOT.x) / (WATER_POOL_SPOT.radiusX + 1.5);
    const nz = (z - WATER_POOL_SPOT.z) / (WATER_POOL_SPOT.radiusZ + 1.5);
    if (nx * nx + nz * nz <= 1.0) return false;

    for (const obs of this.obstacles) {
      if (obs.radius <= 0) continue;
      const dx = x - obs.x;
      const dz = z - obs.z;
      const minDist = obs.radius + 1.1;
      if (dx * dx + dz * dz < minDist * minDist) return false;
    }
    return true;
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

  spawnDrop(itemId, count, x, z) {
    const y = this.getFloorY(x, z);
    const drop = new ResourceDrop(itemId, count, x, y, z);
    this.scene.add(drop.mesh);
    this.drops.push(drop);
  }

  canPlaceFenceAt(x, z) {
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

    // Overhead 3D health bar (appears once damaged by Zombies)
    const hpGroup = new THREE.Group();
    hpGroup.position.set(0, 1.72, 0);
    hpGroup.visible = false;
    const hpBg = new THREE.Mesh(
      new THREE.PlaneGeometry(1.3, 0.14),
      new THREE.MeshBasicMaterial({ color: 0x0f172a, side: THREE.DoubleSide })
    );
    const hpFill = new THREE.Mesh(
      new THREE.PlaneGeometry(1.22, 0.09),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, side: THREE.DoubleSide })
    );
    hpFill.position.z = 0.01;
    hpGroup.add(hpBg, hpFill);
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
      colliders.push(col);
    }

    const fence = {
      id,
      x,
      z,
      yaw,
      mesh,
      colliders,
      meshChildren,
      maxHealth: 150,
      health: 150,
      hitShake: 0,
      hpGroup,
      hpFill,
    };
    this.fences.push(fence);
    return fence;
  }

  _removeFenceByIndex(idx) {
    const fence = this.fences[idx];
    this.scene.remove(fence.mesh);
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
    fence.hpGroup.visible = true;
    fence.hpFill.scale.x = ratio;
    fence.hpFill.position.x = -(1 - ratio) * 0.61;
    fence.hpFill.material.color.setHex(
      ratio > 0.6 ? 0x22c55e : ratio > 0.3 ? 0xf59e0b : 0xef4444
    );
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

  plantSapling(x, z) {
    if (!this.canPlacePropAt(x, z)) return null;
    const y = this.getFloorY(x, z);
    const mesh = this.assets?.clone('pineTree') || createTree(x, z, 1.0).mesh;
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(0.25);
    this.scene.add(mesh);
    const sapling = { x, y, z, mesh, age: 0, duration: 20 };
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
    const col = { x, z, radius: 0.72 * scale, decoStoneId: id };
    this.obstacles.push(col);
    const stone = { id, x, z, mesh, col, meshChildren };
    this.decoStones.push(stone);
    return stone;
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
    this.obstacles = this.obstacles.filter((o) => o.decoStoneId !== stone.id);
    const removedSet = new Set(stone.meshChildren);
    this.obstacleMeshes = this.obstacleMeshes.filter((m) => !removedSet.has(m));
    this.decoStones.splice(bestIdx, 1);
    return true;
  }

  update(dt, elapsed, playerPos, reducedMotion, cameraPos = null) {
    if (!reducedMotion) {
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
        this.waterMesh.geometry.computeVertexNormals();
      }
      if (this.oceanMesh && this.oceanBaseY) {
        const posAttr = this.oceanMesh.geometry.attributes.position;
        for (let i = 0; i < posAttr.count; i += 1) {
          const x = posAttr.getX(i);
          const z = posAttr.getZ(i);
          const dist = Math.hypot(x, z);
          if (dist < 110) {
            const swell =
              Math.sin(dist * 0.25 - elapsed * 1.6) * 0.06 +
              Math.cos(x * 0.14 + z * 0.14 + elapsed * 1.1) * 0.04;
            posAttr.setY(i, this.oceanBaseY[i] + swell);
          }
        }
        posAttr.needsUpdate = true;
      }
    }

    for (const node of this.resourceNodes) {
      node.update(dt, elapsed);
    }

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
      const t = Math.min(1, s.age / s.duration);
      s.mesh.scale.setScalar(0.25 + t * 0.75);
      if (t >= 1) {
        this._registerObstacleMeshes(s.mesh);
        const node = new ResourceNode('tree', s.x, s.y, s.z, s.mesh, 0.55);
        node.planted = true;
        node.collider.planted = true;
        this.resourceNodes.push(node);
        this.obstacles.push(node.collider);
        this.saplings.splice(i, 1);
      }
    }

    const collected = [];
    for (let i = this.drops.length - 1; i >= 0; i -= 1) {
      const drop = this.drops[i];
      if (drop.update(dt, elapsed, playerPos, reducedMotion)) {
        collected.push({ id: drop.itemId, count: drop.count });
        this.scene.remove(drop.mesh);
        this.drops.splice(i, 1);
      }
    }
    return collected;
  }

  reset() {
    this.expansions = [];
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
    this.obstacles = this.obstacles.filter((o) => !o.planted && !o.fenceId && !o.decoStoneId);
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
  }
}
