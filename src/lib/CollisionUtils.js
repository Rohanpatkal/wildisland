import { clamp, distSqXZ } from './MathUtils.js';

/**
 * Checks whether two circles overlap on the XZ plane.
 * @param {number} ax
 * @param {number} az
 * @param {number} ar
 * @param {number} bx
 * @param {number} bz
 * @param {number} br
 * @returns {boolean}
 */
export function circleIntersectsCircleXZ(ax, az, ar, bx, bz, br) {
  const rSum = ar + br;
  return distSqXZ(ax, az, bx, bz) < rSum * rSum;
}

/**
 * Checks whether a circle overlaps an axis-aligned rectangle on the XZ plane.
 * Obstacle expects `{ x, z, halfW, halfD }`.
 * @param {number} cx
 * @param {number} cz
 * @param {number} radius
 * @param {{ x: number, z: number, halfW: number, halfD: number }} obstacle
 * @returns {boolean}
 */
export function circleIntersectsRectXZ(cx, cz, radius, obstacle) {
  const closestX = clamp(cx, obstacle.x - obstacle.halfW, obstacle.x + obstacle.halfW);
  const closestZ = clamp(cz, obstacle.z - obstacle.halfD, obstacle.z + obstacle.halfD);
  return distSqXZ(cx, cz, closestX, closestZ) < radius * radius;
}

/**
 * Checks if a circle intersects either a circular or rectangular obstacle descriptor.
 * @param {number} cx
 * @param {number} cz
 * @param {number} radius
 * @param {{ x: number, z: number, radius?: number, halfW?: number, halfD?: number }} obstacle
 * @returns {boolean}
 */
export function circleIntersectsObstacleXZ(cx, cz, radius, obstacle) {
  if (!obstacle) return false;
  if (Number.isFinite(obstacle.halfW) && Number.isFinite(obstacle.halfD)) {
    return circleIntersectsRectXZ(cx, cz, radius, obstacle);
  }
  if (Number.isFinite(obstacle.radius)) {
    return circleIntersectsCircleXZ(cx, cz, radius, obstacle.x, obstacle.z, obstacle.radius);
  }
  return false;
}

/**
 * Pushes a moving circle out of overlapping circular and rectangular obstacles on the XZ plane.
 * Reuses `outPos` to avoid per-frame allocations.
 * @param {number} x
 * @param {number} z
 * @param {number} radius
 * @param {Array<object>} obstacles
 * @param {{ x: number, z: number }} [outPos]
 * @returns {{ x: number, z: number }}
 */
export function resolveCircleObstacles(x, z, radius, obstacles, outPos = { x: 0, z: 0 }) {
  let px = x;
  let pz = z;

  if (Array.isArray(obstacles)) {
    for (let i = 0; i < obstacles.length; i += 1) {
      const obs = obstacles[i];
      if (!obs) continue;

      if (Number.isFinite(obs.halfW) && Number.isFinite(obs.halfD)) {
        const closestX = clamp(px, obs.x - obs.halfW, obs.x + obs.halfW);
        const closestZ = clamp(pz, obs.z - obs.halfD, obs.z + obs.halfD);
        const dx = px - closestX;
        const dz = pz - closestZ;
        const dSq = dx * dx + dz * dz;

        if (dSq < radius * radius) {
          if (dSq > 1e-8) {
            const d = Math.sqrt(dSq);
            const push = radius - d;
            px += (dx / d) * push;
            pz += (dz / d) * push;
          } else {
            // Circle center lies inside the rectangle: push along nearest edge normal.
            const penX = obs.halfW + radius - Math.abs(px - obs.x);
            const penZ = obs.halfD + radius - Math.abs(pz - obs.z);
            if (penX < penZ) {
              px += px >= obs.x ? penX : -penX;
            } else {
              pz += pz >= obs.z ? penZ : -penZ;
            }
          }
        }
      } else if (Number.isFinite(obs.radius)) {
        const dx = px - obs.x;
        const dz = pz - obs.z;
        const minDist = radius + obs.radius;
        const dSq = dx * dx + dz * dz;
        if (dSq < minDist * minDist) {
          if (dSq > 1e-8) {
            const d = Math.sqrt(dSq);
            const push = minDist - d;
            px += (dx / d) * push;
            pz += (dz / d) * push;
          } else {
            px += minDist;
          }
        }
      }
    }
  }

  outPos.x = px;
  outPos.z = pz;
  return outPos;
}

/**
 * Accumulates soft peer separation steering vector for an entity at (x, z).
 * @param {number} x
 * @param {number} z
 * @param {number} selfRadius
 * @param {Array<{ x?: number, z?: number, radius?: number, position?: { x: number, z: number } }>} peers
 * @param {number} [padding=0.15]
 * @param {{ x: number, z: number }} [outVec]
 * @returns {{ x: number, z: number }}
 */
export function computeSeparationXZ(x, z, selfRadius, peers, padding = 0.15, outVec = { x: 0, z: 0 }) {
  let sx = 0;
  let sz = 0;

  if (Array.isArray(peers)) {
    for (let i = 0; i < peers.length; i += 1) {
      const peer = peers[i];
      if (!peer) continue;
      const px = Number.isFinite(peer.x) ? peer.x : peer.position?.x;
      const pz = Number.isFinite(peer.z) ? peer.z : peer.position?.z;
      if (!Number.isFinite(px) || !Number.isFinite(pz)) continue;

      const minSep = selfRadius + (Number.isFinite(peer.radius) ? peer.radius : selfRadius) + padding;
      const dx = x - px;
      const dz = z - pz;
      const dSq = dx * dx + dz * dz;
      if (dSq > 1e-8 && dSq < minSep * minSep) {
        const d = Math.sqrt(dSq);
        const strength = (minSep - d) / minSep;
        sx += (dx / d) * strength;
        sz += (dz / d) * strength;
      }
    }
  }

  outVec.x = sx;
  outVec.z = sz;
  return outVec;
}

/**
 * Checks whether line segment (ax, az)->(bx, bz) intersects a circle at (cx, cz) with radius `r`.
 */
export function segmentIntersectsCircleXZ(ax, az, bx, bz, cx, cz, r) {
  if (!(r > 0)) return false;
  const abx = bx - ax;
  const abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  let t = 0;
  if (abLenSq > 1e-8) {
    t = clamp(((cx - ax) * abx + (cz - az) * abz) / abLenSq, 0, 1);
  }
  const px = ax + abx * t;
  const pz = az + abz * t;
  return distSqXZ(px, pz, cx, cz) <= r * r;
}

/**
 * Checks whether line segment (ax, az)->(bx, bz) intersects an AABB rectangle on XZ using slab clipping.
 */
export function segmentIntersectsRectXZ(ax, az, bx, bz, rx, rz, halfW, halfD) {
  if (!(halfW > 0 && halfD > 0)) return false;
  const minX = rx - halfW;
  const maxX = rx + halfW;
  const minZ = rz - halfD;
  const maxZ = rz + halfD;
  let tMin = 0;
  let tMax = 1;
  const dx = bx - ax;
  const dz = bz - az;

  if (Math.abs(dx) < 1e-8) {
    if (ax < minX || ax > maxX) return false;
  } else {
    const invDx = 1 / dx;
    let t1 = (minX - ax) * invDx;
    let t2 = (maxX - ax) * invDx;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  if (Math.abs(dz) < 1e-8) {
    if (az < minZ || az > maxZ) return false;
  } else {
    const invDz = 1 / dz;
    let t1 = (minZ - az) * invDz;
    let t2 = (maxZ - az) * invDz;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return false;
  }

  return true;
}

/**
 * Returns the first obstacle intersecting the XZ line-of-sight segment (ax, az)->(bx, bz), or null.
 */
export function hasObstacleBetweenXZ(ax, az, bx, bz, obstacles, { padding = 0.05, ignoreFenceId = null } = {}) {
  if (!Array.isArray(obstacles) || obstacles.length === 0) return null;
  for (let i = 0; i < obstacles.length; i += 1) {
    const obs = obstacles[i];
    if (!obs) continue;
    if (ignoreFenceId && obs.fenceId === ignoreFenceId) continue;
    if (Number.isFinite(obs.halfW) && Number.isFinite(obs.halfD) && obs.halfW > 0 && obs.halfD > 0) {
      if (segmentIntersectsRectXZ(ax, az, bx, bz, obs.x, obs.z, obs.halfW + padding, obs.halfD + padding)) {
        return obs;
      }
    } else if (Number.isFinite(obs.radius) && obs.radius > 0) {
      if (segmentIntersectsCircleXZ(ax, az, bx, bz, obs.x, obs.z, obs.radius + padding)) {
        return obs;
      }
    }
  }
  return null;
}

/**
 * Evaluates fair melee attack eligibility: rejects attacks across large vertical height gaps
 * (e.g., player standing atop Watchtower) or through solid fences/buildings.
 * @returns {{ allowed: boolean, blockingObstacle: object | null, verticalBlocked: boolean }}
 */
export function canMeleeAttackTarget(attackerPos, targetPos, maxVertDiff = 2.25, obstacles = null) {
  const dy = Math.abs((targetPos?.y ?? 0) - (attackerPos?.y ?? 0));
  if (dy > maxVertDiff) {
    return { allowed: false, blockingObstacle: null, verticalBlocked: true };
  }
  const blockingObstacle = hasObstacleBetweenXZ(
    attackerPos?.x ?? 0,
    attackerPos?.z ?? 0,
    targetPos?.x ?? 0,
    targetPos?.z ?? 0,
    obstacles,
    { padding: 0.02 }
  );
  if (blockingObstacle) {
    return { allowed: false, blockingObstacle, verticalBlocked: false };
  }
  return { allowed: true, blockingObstacle: null, verticalBlocked: false };
}
