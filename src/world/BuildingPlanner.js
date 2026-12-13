import { shortestAngleDiff } from '../lib/MathUtils.js';

export const BUILD_GRID_SIZE = 1.15;
export const FENCE_SEGMENT_LENGTH = 2.35;
export const MAX_SECTOR_EXPANSIONS = 3;
export const COLLECTOR_MIN_SPACING = 4.5;

export function snapToGrid(value, grid = BUILD_GRID_SIZE) {
  const g = Math.max(0.1, Number(grid) || BUILD_GRID_SIZE);
  return Math.round(value / g) * g;
}

export function normalizeYaw(yaw) {
  const tau = Math.PI * 2;
  let a = Number(yaw) || 0;
  a = ((a % tau) + tau) % tau;
  if (a > Math.PI) a -= tau;
  return a;
}

export function snapYaw45(yaw, rotationSteps = 0) {
  const step = Math.PI / 4;
  const snappedBase = Math.round((Number(yaw) || 0) / step) * step;
  return normalizeYaw(snappedBase + (Math.round(Number(rotationSteps) || 0) * step));
}

/**
 * Generates Raft-style collinear and 90-degree corner snap sockets around existing fences.
 * @param {Array<{ x: number, z: number, yaw?: number }>} fences
 * @returns {Array<{ x: number, z: number, yaw: number, kind: 'extend' | 'corner' }>}
 */
export function computeFenceSnapSockets(fences = []) {
  const sockets = [];
  const half = FENCE_SEGMENT_LENGTH * 0.5;

  for (const f of fences) {
    const yaw = Number(f.yaw) || 0;
    const axisX = Math.cos(yaw);
    const axisZ = -Math.sin(yaw);
    const perpX = Math.sin(yaw);
    const perpZ = Math.cos(yaw);

    // Straight end-to-end Raft wall continuations
    for (const dir of [-1, 1]) {
      sockets.push({
        x: f.x + axisX * FENCE_SEGMENT_LENGTH * dir,
        z: f.z + axisZ * FENCE_SEGMENT_LENGTH * dir,
        yaw: normalizeYaw(yaw),
        kind: 'extend',
      });
    }

    // 90-degree corner walls at both ends of an existing fence segment
    const cornerYaw = normalizeYaw(yaw + Math.PI * 0.5);
    for (const endDir of [-1, 1]) {
      for (const sideDir of [-1, 1]) {
        sockets.push({
          x: f.x + axisX * half * endDir + perpX * half * sideDir,
          z: f.z + axisZ * half * endDir + perpZ * half * sideDir,
          yaw: cornerYaw,
          kind: 'corner',
        });
      }
    }
  }

  return sockets;
}

function isSpotOccupiedByFence(x, z, fences = [], minDist = 0.85) {
  const sq = minDist * minDist;
  for (const f of fences) {
    const dx = f.x - x;
    const dz = f.z - z;
    if (dx * dx + dz * dz < sq) return true;
  }
  return false;
}

/**
 * Computes Minecraft/Raft-style grid & edge-snapped placement transform.
 * @param {{
 *   kind: string,
 *   rawX: number,
 *   rawZ: number,
 *   rawYaw: number,
 *   rotationSteps?: number,
 *   snapEnabled?: boolean,
 *   fences?: Array<{ x: number, z: number, yaw?: number }>
 * }} opts
 * @returns {{ x: number, z: number, yaw: number, snapMode: 'socket' | 'grid' | 'free', socketKind: string | null }}
 */
export function computePlacementTarget({
  kind = 'fence',
  rawX = 0,
  rawZ = 0,
  rawYaw = 0,
  rotationSteps = 0,
  snapEnabled = true,
  fences = [],
} = {}) {
  const stepAngle = Math.PI / 4;
  if (!snapEnabled) {
    return {
      x: rawX,
      z: rawZ,
      yaw: normalizeYaw((Number(rawYaw) || 0) + (Math.round(Number(rotationSteps) || 0) * stepAngle)),
      snapMode: 'free',
      socketKind: null,
    };
  }

  // Raft-style wall socket snap for defensive fences
  if (kind === 'fence' && Array.isArray(fences) && fences.length > 0) {
    const sockets = computeFenceSnapSockets(fences);
    let bestSocket = null;
    let bestDistSq = 1.65 * 1.65;
    for (const s of sockets) {
      if (isSpotOccupiedByFence(s.x, s.z, fences, 0.85)) continue;
      const dx = s.x - rawX;
      const dz = s.z - rawZ;
      const dSq = dx * dx + dz * dz;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestSocket = s;
      }
    }
    if (bestSocket) {
      const yaw =
        Math.round(Number(rotationSteps) || 0) % 4 === 0
          ? bestSocket.yaw
          : normalizeYaw(bestSocket.yaw + (Math.round(Number(rotationSteps) || 0) * stepAngle));
      return {
        x: bestSocket.x,
        z: bestSocket.z,
        yaw,
        snapMode: 'socket',
        socketKind: bestSocket.kind,
      };
    }
  }

  return {
    x: snapToGrid(rawX, BUILD_GRID_SIZE),
    z: snapToGrid(rawZ, BUILD_GRID_SIZE),
    yaw: snapYaw45(rawYaw, rotationSteps),
    snapMode: 'grid',
    socketKind: null,
  };
}

/**
 * Validates coastal Sand Collector placement: ensures shore proximity, avoids overlap with
 * existing collectors or Harbor Dock, and enforces per-sector expansion limit.
 */
export function validateSandCollectorPlacement({
  angle = 0,
  tx = 0,
  tz = 0,
  coastR = 27,
  baseRadius = 27,
  expansions = [],
  collectors = [],
  dockPos = { x: 0, z: 26 },
} = {}) {
  const radDist = Math.hypot(tx, tz);
  if (Math.abs(radDist - coastR) > 4.8) {
    return { valid: false, reason: 'Walk near the Ocean shore/beach to deploy the Sand Collector!' };
  }

  const sx = Math.cos(angle) * (coastR + 0.35);
  const sz = Math.sin(angle) * (coastR + 0.35);

  if (dockPos && Math.hypot(sx - dockPos.x, sz - dockPos.z) < 6.0) {
    return { valid: false, reason: 'Keep clear of the Wooden Harbor Dock!' };
  }

  for (const other of collectors || []) {
    if (!other) continue;
    const dist = Math.hypot(sx - (other.x ?? 0), sz - (other.z ?? 0));
    if (dist < COLLECTOR_MIN_SPACING) {
      return { valid: false, reason: 'Too close to another Sand Collector — spread along the shore!' };
    }
  }

  let sectorCount = 0;
  for (const exp of expansions || []) {
    const diff = Math.abs(shortestAngleDiff(angle, exp.angle));
    if (diff < (exp.width || 0.48) * 0.72) {
      sectorCount += 1;
    }
  }
  if (sectorCount >= MAX_SECTOR_EXPANSIONS || coastR >= baseRadius + MAX_SECTOR_EXPANSIONS * 6 + 1) {
    return { valid: false, reason: 'This shore sector has reached maximum land expansion (+3 tiles)!' };
  }

  return { valid: true, reason: '' };
}
