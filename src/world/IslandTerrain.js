import * as THREE from 'three';

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Computes an organic, wavy coastline radius (in meters) at a given angle,
 * including directional Sand Collector expansions.
 */
export function getCoastRadius(angle, baseRadius = 27, expansions = []) {
  const wave =
    Math.sin(angle * 3 + 0.5) * 2.1 +
    Math.cos(angle * 5 - 0.9) * 1.3 +
    Math.sin(angle * 8 + 1.4) * 0.65;
  let total = baseRadius + wave;

  if (expansions && expansions.length > 0) {
    for (const exp of expansions) {
      let diff = (angle - exp.angle + Math.PI) % (Math.PI * 2);
      if (diff < 0) diff += Math.PI * 2;
      diff -= Math.PI;
      const w = exp.width || 0.48;
      total += exp.boost * Math.exp(-(diff * diff) / (2 * w * w));
    }
  }

  return total;
}

function distToSegment(px, pz, ax, az, bx, bz) {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 0.0001) return Math.hypot(px - ax, pz - az);
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / lenSq));
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}

const FARM_ROAD_SEGMENTS = [
  [-16.5, -5.8, -14.2, 2.5],  // Store entrance down alongside Unified Parking
  [-14.2, 2.5, -5.2, 2.8],    // Parking apron to Island Center Yard
  [-5.2, 2.8, -10.5, 11.2],   // Center Yard to Grain Silo / Red Barn courtyard
  [-5.2, 2.8, 4.0, 3.8],      // Center Yard to North edge of South Farm Field
  [-5.2, 2.8, 13.8, 6.2],     // Center Yard to East Oasis Water Pool
];

/**
 * Computes dirt/gravel farm lane weight [0..1] for realistic countryside paths.
 */
export function getFarmRoadWeight(x, z) {
  let minDist = Infinity;
  for (const [ax, az, bx, bz] of FARM_ROAD_SEGMENTS) {
    const d = distToSegment(x, z, ax, az, bx, bz);
    if (d < minDist) minDist = d;
  }
  return 1 - smoothstep(0.85, 1.85, minDist);
}

/**
 * Returns a flattening weight [0..1] near man-made structures (Store, Parking, Pool, Spawn)
 * so buildings and pads rest cleanly without clipping.
 */
function getFlatPadFactor(x, z, poolSpot) {
  const distStore = Math.hypot(x - -19.2, z - 0.0);
  const storeFlat = 1 - smoothstep(6.2, 10.2, distStore);

  const distSiloBarn = Math.hypot(x - -13.5, z - 11.8);
  const barnFlat = 1 - smoothstep(3.5, 6.8, distSiloBarn);

  const distSpawn = Math.hypot(x, z);
  const spawnFlat = 1 - smoothstep(3.5, 7.0, distSpawn);

  const nxPool = (x - poolSpot.x) / (poolSpot.radiusX + 2.8);
  const nzPool = (z - poolSpot.z) / (poolSpot.radiusZ + 2.8);
  const poolFlat = 1 - smoothstep(0.85, 1.35, Math.hypot(nxPool, nzPool));

  const dxFarm = Math.max(0, -1.2 - x, x - 9.6);
  const dzFarm = Math.max(0, 4.5 - z, z - 14.6);
  const farmFlat = 1 - smoothstep(0.2, 3.0, Math.hypot(dxFarm, dzFarm));

  return Math.max(storeFlat, barnFlat, spawnFlat, poolFlat, farmFlat);
}

export const VOLCANO_BRIDGE = {
  ax: 23.0,
  az: -5.2,
  bx: 38.5,
  bz: -9.0,
  halfWidth: 3.3,
};

export const VOLCANO_ISLAND = {
  x: 52.0,
  z: -10.5,
  peakX: 55.0,
  peakZ: -11.5,
  peakRadius: 8.6,
  quarryRadius: 19.5,
};

export function getVolcanoIslandRadius(angle) {
  return (
    VOLCANO_ISLAND.quarryRadius +
    Math.sin(angle * 4 + 0.6) * 1.15 +
    Math.cos(angle * 7 - 0.8) * 0.58 +
    Math.sin(angle * 3 + 2.1) * 0.75
  );
}

export function getVolcanoLandHeight(x, z) {
  // 1. Sandy causeway connecting East shore of main island to Volcano Island
  const dBridge = distToSegment(
    x,
    z,
    VOLCANO_BRIDGE.ax,
    VOLCANO_BRIDGE.az,
    VOLCANO_BRIDGE.bx,
    VOLCANO_BRIDGE.bz
  );
  const organicHalfW = VOLCANO_BRIDGE.halfWidth + Math.sin(x * 0.32 + z * 0.24) * 0.45;
  const bridgeMaxSpan = organicHalfW + 3.8;
  let bridgeY = -2.0;
  if (dBridge <= bridgeMaxSpan) {
    if (dBridge <= organicHalfW) {
      const crown = Math.cos((dBridge / organicHalfW) * (Math.PI * 0.5));
      bridgeY = 0.22 + 0.18 * crown;
    } else {
      const t = smoothstep(organicHalfW, bridgeMaxSpan, dBridge);
      bridgeY = THREE.MathUtils.lerp(0.22, -1.25, t);
    }
  }

  // 2. Volcano Quarry shelf + foothills rising around volcano cone
  const vx = x - VOLCANO_ISLAND.x;
  const vz = z - VOLCANO_ISLAND.z;
  const distV = Math.hypot(vx, vz);
  const angV = Math.atan2(vz, vx);
  const rimR = getVolcanoIslandRadius(angV);
  const outerR = rimR + 4.2;

  let islandY = -2.0;
  if (distV <= outerR) {
    const peakDist = Math.hypot(x - VOLCANO_ISLAND.peakX, z - VOLCANO_ISLAND.peakZ);
    const foothill = peakDist < 12.0 ? Math.pow(1 - peakDist / 12.0, 1.35) * 2.45 : 0;
    const micro = Math.sin(x * 0.34) * Math.cos(z * 0.31) * 0.11;
    const interiorY = 0.36 + micro + foothill;
    if (distV <= rimR - 1.6) {
      islandY = interiorY;
    } else {
      const t = smoothstep(rimR - 1.6, outerR, distV);
      islandY = THREE.MathUtils.lerp(interiorY, -1.25, t);
    }
  }

  return Math.max(bridgeY, islandY);
}

/**
 * Natural height (y) at any world (x, z) including rolling meadow, sandy beach slope,
 * deep ocean seabed, freshwater pool basin, and the connected Volcano Island.
 */
export function getTerrainHeight(x, z, baseRadius, beachWidth, poolSpot, expansions = []) {
  const volcanoY = getVolcanoLandHeight(x, z);
  const nx = (x - poolSpot.x) / poolSpot.radiusX;
  const nz = (z - poolSpot.z) / poolSpot.radiusZ;
  const rPool = Math.hypot(nx, nz);
  if (rPool < 1.0) {
    if (rPool <= 0.65) return -1.1;
    return -1.1 * ((1.0 - rPool) / 0.35);
  }

  const dist = Math.hypot(x, z);
  const angle = Math.atan2(z, x);
  const coastR = getCoastRadius(angle, baseRadius, expansions);

  // Rolling natural meadow interior
  const rawHills =
    Math.sin(x * 0.14 + 0.3) * Math.cos(z * 0.13 - 0.5) * 0.42 +
    Math.sin((x + z) * 0.24) * 0.18 +
    Math.cos(x * 0.36 - z * 0.28) * 0.08;

  const flatFactor = getFlatPadFactor(x, z, poolSpot);
  const meadowFade = 1 - smoothstep(coastR - 6.0, coastR - 1.2, dist);
  const interiorY = Math.max(-0.08, rawHills * (1 - flatFactor) * meadowFade);

  // Smooth natural sandy beach slope into shallow water, then deeper ocean floor
  const sandStart = coastR - 2.2;
  const sandEnd = coastR + beachWidth;
  let mainY;
  if (dist <= sandStart) {
    mainY = interiorY;
  } else if (dist <= sandEnd) {
    const t = smoothstep(sandStart, sandEnd, dist);
    const beachCrest = 0.08 * (1 - flatFactor);
    mainY = THREE.MathUtils.lerp(interiorY + beachCrest * (1 - t), -1.15, t);
  } else {
    // Deep ocean shelf sloping from -1.15m down to -6.5m deep
    const deepT = smoothstep(sandEnd, coastR + 36, dist);
    mainY = THREE.MathUtils.lerp(-1.15, -6.5, deepT);
  }

  return Math.max(mainY, volcanoY);
}

/**
 * Builds the upward-facing (+Y) vertex-colored island mesh (lush grass -> dry grass -> natural sand)
 * with a cut-out hole for the recessed oasis water pool.
 */
export function createIslandTerrainMesh(baseRadius, beachWidth, poolSpot, expansions = []) {
  const angularSegs = 96;
  const radialSegs = 28;

  const positions = [];
  const colors = [];
  const meta = [];

  const grassRich = new THREE.Color(0x4b8f36);
  const grassWarm = new THREE.Color(0x6da843);
  const farmMeadowTint = new THREE.Color(0x558734);
  const grassDry = new THREE.Color(0x9cb158);
  const gravelRoad = new THREE.Color(0x9d825b);
  const gravelTrack = new THREE.Color(0x7c6241);
  const sandDry = new THREE.Color(0xe3d2a4);
  const sandWet = new THREE.Color(0xb69c6d);
  const tempColor = new THREE.Color();

  for (let rIdx = 0; rIdx <= radialSegs; rIdx += 1) {
    const rFrac = rIdx / radialSegs;
    for (let aIdx = 0; aIdx <= angularSegs; aIdx += 1) {
      const angle = (aIdx / angularSegs) * Math.PI * 2;
      const coastR = getCoastRadius(angle, baseRadius, expansions);
      const localMaxR = coastR + beachWidth;
      const rad = rFrac * localMaxR;
      const x = Math.cos(angle) * rad;
      const z = Math.sin(angle) * rad;
      const y = getTerrainHeight(x, z, baseRadius, beachWidth, poolSpot, expansions);

      positions.push(x, y, z);
      meta.push({ x, z, rad, coastR });

      const patchNoise =
        0.5 +
        0.3 * Math.sin(x * 0.22 + z * 0.17) +
        0.2 * Math.cos(x * 0.45 - z * 0.39);
      tempColor.copy(grassRich).lerp(grassWarm, Math.max(0, Math.min(1, patchNoise)));

      const dxFarm = Math.max(0, -1.2 - x, x - 9.6);
      const dzFarm = Math.max(0, 4.5 - z, z - 14.6);
      const farmTintW = 1 - smoothstep(0.0, 2.2, Math.hypot(dxFarm, dzFarm));
      if (farmTintW > 0.01) {
        tempColor.lerp(farmMeadowTint, farmTintW * 0.45);
      }

      // Paint packed countryside dirt & gravel lane corridors inside the grassy island
      const roadW = getFarmRoadWeight(x, z) * (1 - smoothstep(coastR - 4.0, coastR - 1.5, rad));
      if (roadW > 0.01) {
        const trackNoise = 0.5 + 0.5 * Math.sin(x * 0.9 - z * 0.7);
        const roadTone = gravelRoad.clone().lerp(gravelTrack, trackNoise * 0.42);
        tempColor.lerp(roadTone, roadW * 0.88);
      }

      const grassToDry = smoothstep(coastR - 4.8, coastR - 1.6, rad);
      tempColor.lerp(grassDry, grassToDry * 0.75);

      const dryToSand = smoothstep(coastR - 2.3, coastR + 0.5, rad);
      tempColor.lerp(sandDry, dryToSand);

      // Blend sandy causeway mouth naturally into the East shore grass/beach
      const dBridge = distToSegment(
        x,
        z,
        VOLCANO_BRIDGE.ax,
        VOLCANO_BRIDGE.az,
        VOLCANO_BRIDGE.bx,
        VOLCANO_BRIDGE.bz
      );
      const bridgeMouthW =
        (1 - smoothstep(VOLCANO_BRIDGE.halfWidth - 0.4, VOLCANO_BRIDGE.halfWidth + 3.0, dBridge)) *
        smoothstep(coastR - 5.5, coastR - 1.8, rad);
      if (bridgeMouthW > 0.01) {
        tempColor.lerp(sandDry, bridgeMouthW * 0.92);
      }

      const wetFactor = smoothstep(-0.08, -0.55, y);
      tempColor.lerp(sandWet, wetFactor * 0.85);

      colors.push(tempColor.r, tempColor.g, tempColor.b);
    }
  }

  const indices = [];
  const stride = angularSegs + 1;
  const isInsidePool = (idx) => {
    const { x, z } = meta[idx];
    const nx = (x - poolSpot.x) / (poolSpot.radiusX - 0.15);
    const nz = (z - poolSpot.z) / (poolSpot.radiusZ - 0.15);
    return nx * nx + nz * nz < 1.0;
  };

  for (let rIdx = 0; rIdx < radialSegs; rIdx += 1) {
    for (let aIdx = 0; aIdx < angularSegs; aIdx += 1) {
      const a = rIdx * stride + aIdx;
      const b = a + 1;
      const c = (rIdx + 1) * stride + aIdx;
      const d = c + 1;

      // Positive +Y upward winding order for (cos(a)*r, y, sin(a)*r)
      if (!(isInsidePool(a) && isInsidePool(b) && isInsidePool(c))) {
        indices.push(a, b, c);
      }
      if (!(isInsidePool(b) && isInsidePool(c) && isInsidePool(d))) {
        indices.push(b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.02,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds a sloped underwater seabed, translucent multi-depth ocean surface (visible from above and below),
 * and a soft sea-foam shoreline ribbon.
 */
export function createOceanVisuals(baseRadius, beachWidth, oceanRadius, oceanLevel = -0.26, expansions = []) {
  const angularSegs = 96;
  const radialSegs = 22;
  const stride = angularSegs + 1;

  // 1. Sloped underwater Seabed beneath the translucent ocean
  const bedPositions = [];
  const bedColors = [];
  const bedIndices = [];
  const bedSand = new THREE.Color(0xb0996c);
  const bedShelf = new THREE.Color(0x3a6468);
  const bedAbyss = new THREE.Color(0x0b2233);
  const bedColor = new THREE.Color();

  for (let rIdx = 0; rIdx <= radialSegs; rIdx += 1) {
    const t = Math.pow(rIdx / radialSegs, 1.75);
    for (let aIdx = 0; aIdx <= angularSegs; aIdx += 1) {
      const angle = (aIdx / angularSegs) * Math.PI * 2;
      const coastR = getCoastRadius(angle, baseRadius, expansions);
      const startR = coastR + beachWidth - 0.4;
      const rad = THREE.MathUtils.lerp(startR, oceanRadius, t);
      const x = Math.cos(angle) * rad;
      const z = Math.sin(angle) * rad;

      const deepT = smoothstep(coastR + beachWidth, coastR + 36, rad);
      const y = THREE.MathUtils.lerp(-1.1, -6.5, deepT);
      bedPositions.push(x, y, z);

      if (deepT < 0.35) {
        bedColor.copy(bedSand).lerp(bedShelf, deepT / 0.35);
      } else {
        bedColor.copy(bedShelf).lerp(bedAbyss, (deepT - 0.35) / 0.65);
      }
      bedColors.push(bedColor.r, bedColor.g, bedColor.b);
    }
  }

  for (let rIdx = 0; rIdx < radialSegs; rIdx += 1) {
    for (let aIdx = 0; aIdx < angularSegs; aIdx += 1) {
      const a = rIdx * stride + aIdx;
      const b = a + 1;
      const c = (rIdx + 1) * stride + aIdx;
      const d = c + 1;
      bedIndices.push(a, b, c, b, d, c);
    }
  }

  const bedGeo = new THREE.BufferGeometry();
  bedGeo.setAttribute('position', new THREE.Float32BufferAttribute(bedPositions, 3));
  bedGeo.setAttribute('color', new THREE.Float32BufferAttribute(bedColors, 3));
  bedGeo.setIndex(bedIndices);
  bedGeo.computeVertexNormals();
  const seabedMesh = new THREE.Mesh(
    bedGeo,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
  );
  seabedMesh.receiveShadow = true;

  // 2. Translucent Ocean Surface (DoubleSide so underwater look-up works cleanly!)
  const positions = [];
  const colors = [];
  const baseY = [];

  const shallowColor = new THREE.Color(0x28bfd4);
  const midColor = new THREE.Color(0x0b7599);
  const deepColor = new THREE.Color(0x052d49);
  const temp = new THREE.Color();

  for (let rIdx = 0; rIdx <= radialSegs; rIdx += 1) {
    const t = Math.pow(rIdx / radialSegs, 1.85);
    for (let aIdx = 0; aIdx <= angularSegs; aIdx += 1) {
      const angle = (aIdx / angularSegs) * Math.PI * 2;
      const coastR = getCoastRadius(angle, baseRadius, expansions);
      const innerR = coastR + 0.6;
      const rad = THREE.MathUtils.lerp(innerR, oceanRadius, t);
      const x = Math.cos(angle) * rad;
      const z = Math.sin(angle) * rad;

      positions.push(x, 0, z);
      baseY.push(0);

      const distFromShore = rad - innerR;
      if (distFromShore < 18) {
        temp.copy(shallowColor).lerp(midColor, distFromShore / 18);
      } else {
        temp.copy(midColor).lerp(deepColor, Math.min(1, (distFromShore - 18) / 70));
      }
      colors.push(temp.r, temp.g, temp.b);
    }
  }

  const indices = [];
  for (let rIdx = 0; rIdx < radialSegs; rIdx += 1) {
    for (let aIdx = 0; aIdx < angularSegs; aIdx += 1) {
      const a = rIdx * stride + aIdx;
      const b = a + 1;
      const c = (rIdx + 1) * stride + aIdx;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const oceanGeo = new THREE.BufferGeometry();
  oceanGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  oceanGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  oceanGeo.setIndex(indices);
  oceanGeo.computeVertexNormals();

  const oceanMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.1,
    metalness: 0.15,
    transparent: true,
    opacity: 0.72,
    side: THREE.DoubleSide,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = oceanLevel;
  oceanMesh.receiveShadow = true;

  // 3. Organic sea-foam shoreline ribbon
  const foamPositions = [];
  const foamIndices = [];
  for (let ring = 0; ring < 2; ring += 1) {
    const offset = ring === 0 ? 1.35 : 2.05;
    for (let aIdx = 0; aIdx <= angularSegs; aIdx += 1) {
      const angle = (aIdx / angularSegs) * Math.PI * 2;
      const rad = getCoastRadius(angle, baseRadius, expansions) + offset;
      foamPositions.push(Math.cos(angle) * rad, 0, Math.sin(angle) * rad);
    }
  }
  for (let aIdx = 0; aIdx < angularSegs; aIdx += 1) {
    const a = aIdx;
    const b = a + 1;
    const c = stride + aIdx;
    const d = c + 1;
    foamIndices.push(a, b, c, b, d, c);
  }
  const foamGeo = new THREE.BufferGeometry();
  foamGeo.setAttribute('position', new THREE.Float32BufferAttribute(foamPositions, 3));
  foamGeo.setIndex(foamIndices);
  foamGeo.computeVertexNormals();
  const foamMat = new THREE.MeshBasicMaterial({
    color: 0xf0f9ff,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
  });
  const foamMesh = new THREE.Mesh(foamGeo, foamMat);
  foamMesh.position.y = oceanLevel + 0.03;

  return { seabedMesh, oceanMesh, oceanBaseY: new Float32Array(baseY), foamMesh };
}

/**
 * Builds the connected sandy causeway + Volcano Island apron mesh (beach -> mossy grass -> volcanic basalt floor).
 */
export function createVolcanoTerrainMesh(baseRadius = 27, beachWidth = 5.5) {
  const minX = 20;
  const maxX = 78;
  const minZ = -35;
  const maxZ = 15;
  const nx = 68;
  const nz = 58;
  const stride = nx + 1;

  const positions = [];
  const colors = [];
  const heights = [];

  const sandColor = new THREE.Color(0xe3d2a4);
  const wetSandColor = new THREE.Color(0xb69c6d);
  const grassColor = new THREE.Color(0x5eb338);
  const mossColor = new THREE.Color(0x3f8829);
  const basaltColor = new THREE.Color(0x524c58);
  const scorchedColor = new THREE.Color(0x6e3a2c);
  const darkAshColor = new THREE.Color(0x312e36);
  const color = new THREE.Color();

  for (let iz = 0; iz <= nz; iz += 1) {
    const z = THREE.MathUtils.lerp(minZ, maxZ, iz / nz);
    for (let ix = 0; ix <= nx; ix += 1) {
      const x = THREE.MathUtils.lerp(minX, maxX, ix / nx);
      let y = getVolcanoLandHeight(x, z);

      // Sink volcano mesh slightly underneath the main island shore footprint to eliminate Z-fighting
      const mainRad = Math.hypot(x, z);
      const mainCoastR = getCoastRadius(Math.atan2(z, x), baseRadius);
      const overlapT = 1 - smoothstep(mainCoastR + beachWidth - 2.2, mainCoastR + beachWidth - 0.1, mainRad);
      if (overlapT > 0.001) {
        y -= 0.18 * overlapT;
      }

      heights.push(y);
      positions.push(x, y, z);

      const dBridge = distToSegment(
        x,
        z,
        VOLCANO_BRIDGE.ax,
        VOLCANO_BRIDGE.az,
        VOLCANO_BRIDGE.bx,
        VOLCANO_BRIDGE.bz
      );
      const peakDist = Math.hypot(x - VOLCANO_ISLAND.peakX, z - VOLCANO_ISLAND.peakZ);
      const westDist = Math.hypot(x - 40.5, z - (-9.5));

      if (y < 0.04) {
        const wetT = smoothstep(-1.1, 0.04, y);
        color.copy(wetSandColor).lerp(sandColor, wetT);
      } else if (dBridge <= VOLCANO_BRIDGE.halfWidth + 1.6 || westDist < 5.6) {
        const grassBlend = smoothstep(37.0, 44.5, x) * 0.85;
        color.copy(sandColor).lerp(grassColor, grassBlend);
      } else if (peakDist < 12.2) {
        const lavaDarkT = smoothstep(12.2, 7.6, peakDist);
        const heatMix = Math.max(0, Math.cos(x * 0.45 - z * 0.4)) * 0.45;
        color.copy(basaltColor).lerp(scorchedColor, heatMix).lerp(darkAshColor, lavaDarkT);
      } else {
        const shoreSandT = smoothstep(0.05, 0.30, y);
        const mossWave = Math.max(0, Math.sin(x * 0.38 + z * 0.34)) * 0.62;
        color.copy(sandColor).lerp(basaltColor, shoreSandT);
        color.lerp(grassColor.clone().lerp(mossColor, 0.35), mossWave);
      }
      colors.push(color.r, color.g, color.b);
    }
  }

  const vertMap = new Int32Array(heights.length).fill(-1);
  const usedPos = [];
  const usedCol = [];
  const remap = (idx) => {
    if (vertMap[idx] === -1) {
      vertMap[idx] = usedPos.length / 3;
      usedPos.push(positions[idx * 3], positions[idx * 3 + 1], positions[idx * 3 + 2]);
      usedCol.push(colors[idx * 3], colors[idx * 3 + 1], colors[idx * 3 + 2]);
    }
    return vertMap[idx];
  };

  const indices = [];
  for (let iz = 0; iz < nz; iz += 1) {
    for (let ix = 0; ix < nx; ix += 1) {
      const a = iz * stride + ix;
      const b = a + 1;
      const c = (iz + 1) * stride + ix;
      const d = c + 1;
      // Cull submerged flat-abyss cells outside bridge + island footprint
      if (heights[a] <= -1.3 && heights[b] <= -1.3 && heights[c] <= -1.3 && heights[d] <= -1.3) {
        continue;
      }
      const ra = remap(a);
      const rb = remap(b);
      const rc = remap(c);
      const rd = remap(d);
      indices.push(ra, rc, rb, rb, rc, rd);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(usedPos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(usedCol, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0.03,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  return mesh;
}
