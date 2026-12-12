const TWO_PI = Math.PI * 2;

/**
 * Clamps a numeric value to the inclusive range [min, max].
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
export function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Linearly interpolates between a and b by t.
 * @param {number} a
 * @param {number} b
 * @param {number} t
 * @returns {number}
 */
export function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Smooth Hermite interpolation between edge0 and edge1.
 * Guards against division by zero when edge0 === edge1.
 * @param {number} edge0
 * @param {number} edge1
 * @param {number} x
 * @returns {number}
 */
export function smoothstep(edge0, edge1, x) {
  if (edge1 === edge0) {
    return x < edge0 ? 0 : 1;
  }
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Wraps an angle in radians to the range [-PI, PI).
 * @param {number} angle
 * @returns {number}
 */
export function normalizeAngle(angle) {
  let wrapped = (angle + Math.PI) % TWO_PI;
  if (wrapped < 0) wrapped += TWO_PI;
  return wrapped - Math.PI;
}

/**
 * Returns the signed shortest angular delta (toAngle - fromAngle) in [-PI, PI).
 * @param {number} fromAngle
 * @param {number} toAngle
 * @returns {number}
 */
export function shortestAngleDiff(fromAngle, toAngle) {
  return normalizeAngle(toAngle - fromAngle);
}

/**
 * Clamps an (x, z) coordinate inside a circular island radius.
 * Optionally writes into an existing `out` object to avoid per-frame allocations.
 * @param {number} x
 * @param {number} z
 * @param {number} maxRadius
 * @param {{ x: number, z: number } | null} [out]
 * @returns {{ x: number, z: number }}
 */
export function clampToIsland(x, z, maxRadius, out = null) {
  const target = out || { x, z };
  const dist = Math.hypot(x, z);
  if (dist > maxRadius && dist > 0.0001) {
    const scale = maxRadius / dist;
    target.x = x * scale;
    target.z = z * scale;
  } else {
    target.x = x;
    target.z = z;
  }
  return target;
}

/**
 * Computes squared distance between two points on the XZ plane.
 * @param {number} ax
 * @param {number} az
 * @param {number} bx
 * @param {number} bz
 * @returns {number}
 */
export function distSqXZ(ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  return dx * dx + dz * dz;
}

/**
 * Parses a hex color string ("#87ceeb" / "0x87ceeb") or numeric color into a 24-bit integer.
 * @param {string | number} value
 * @param {number} [fallback=0xffffff]
 * @returns {number}
 */
export function parseHexColor(value, fallback = 0xffffff) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value >>> 0;
  }
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(/^#|^0x/i, '');
    const parsed = Number.parseInt(cleaned, 16);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallback;
}
