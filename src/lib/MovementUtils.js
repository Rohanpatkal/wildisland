import { clamp, lerp, normalizeAngle, shortestAngleDiff } from './MathUtils.js';

/**
 * Smoothly rotates currentYaw toward targetYaw by at most maxDelta radians.
 * @param {number} currentYaw
 * @param {number} targetYaw
 * @param {number} maxDelta
 * @returns {number}
 */
export function steerYawToward(currentYaw, targetYaw, maxDelta) {
  const diff = shortestAngleDiff(currentYaw, targetYaw);
  const step = clamp(diff, -Math.abs(maxDelta), Math.abs(maxDelta));
  return normalizeAngle(currentYaw + step);
}

/**
 * Writes a unit XZ forward direction vector for yaw into `out`.
 * @param {number} yaw
 * @param {{ x: number, z: number }} [out]
 * @returns {{ x: number, z: number }}
 */
export function computeDirectionXZ(yaw, out = { x: 0, z: 0 }) {
  out.x = Math.sin(yaw);
  out.z = Math.cos(yaw);
  return out;
}

/**
 * Frame-rate independent exponential smoothing toward a scalar target.
 * @param {number} current
 * @param {number} target
 * @param {number} speed
 * @param {number} dt
 * @returns {number}
 */
export function applyDamping(current, target, speed, dt) {
  const factor = 1 - Math.exp(-Math.max(0, speed) * Math.max(0, dt));
  return lerp(current, target, factor);
}

/**
 * Frame-rate independent exponential smoothing for `{ x, z }` coordinates into `out`.
 * @param {{ x: number, z: number }} current
 * @param {{ x: number, z: number }} target
 * @param {number} speed
 * @param {number} dt
 * @param {{ x: number, z: number }} [out]
 * @returns {{ x: number, z: number }}
 */
export function applyDampingXZ(current, target, speed, dt, out = { x: 0, z: 0 }) {
  const factor = 1 - Math.exp(-Math.max(0, speed) * Math.max(0, dt));
  out.x = lerp(current.x, target.x, factor);
  out.z = lerp(current.z, target.z, factor);
  return out;
}
