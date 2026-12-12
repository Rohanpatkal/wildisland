const GRID_OFFSET = 32768;
const GRID_STRIDE = 65536;

/**
 * Packed integer key for XZ cell indices to avoid string allocations on hot queries.
 */
function cellKey(ix, iz) {
  return (ix + GRID_OFFSET) * GRID_STRIDE + (iz + GRID_OFFSET);
}

/**
 * 2D XZ spatial hash grid for fast obstacle and nearby-entity queries without O(N) scans.
 */
export class SpatialGrid {
  /**
   * @param {number} [cellSize=8]
   */
  constructor(cellSize = 8) {
    this.cellSize = Math.max(1, Number(cellSize) || 8);
    this.cells = new Map();
    this._itemBounds = new Map();
    this._seen = new Set();
  }

  clear() {
    this.cells.clear();
    this._itemBounds.clear();
    this._seen.clear();
  }

  _extractBounds(item) {
    const x = Number.isFinite(item.x) ? item.x : item.position?.x ?? 0;
    const z = Number.isFinite(item.z) ? item.z : item.position?.z ?? 0;
    const halfW = Number.isFinite(item.halfW) ? item.halfW : Number.isFinite(item.radius) ? item.radius : 0;
    const halfD = Number.isFinite(item.halfD) ? item.halfD : Number.isFinite(item.radius) ? item.radius : 0;

    return {
      minX: Math.floor((x - halfW) / this.cellSize),
      maxX: Math.floor((x + halfW) / this.cellSize),
      minZ: Math.floor((z - halfD) / this.cellSize),
      maxZ: Math.floor((z + halfD) / this.cellSize),
    };
  }

  /**
   * Inserts an obstacle or entity descriptor `{ x, z, radius? | halfW?, halfD? }`.
   * @param {object} item
   */
  insert(item) {
    if (!item) return;
    if (this._itemBounds.has(item)) {
      this.remove(item);
    }

    const bounds = this._extractBounds(item);
    this._itemBounds.set(item, bounds);

    for (let ix = bounds.minX; ix <= bounds.maxX; ix += 1) {
      for (let iz = bounds.minZ; iz <= bounds.maxZ; iz += 1) {
        const key = cellKey(ix, iz);
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        bucket.push(item);
      }
    }
  }

  /**
   * Removes an item from all grid cells it occupies.
   * @param {object} item
   * @returns {boolean}
   */
  remove(item) {
    const bounds = this._itemBounds.get(item);
    if (!bounds) return false;

    for (let ix = bounds.minX; ix <= bounds.maxX; ix += 1) {
      for (let iz = bounds.minZ; iz <= bounds.maxZ; iz += 1) {
        const key = cellKey(ix, iz);
        const bucket = this.cells.get(key);
        if (!bucket) continue;
        const idx = bucket.indexOf(item);
        if (idx !== -1) {
          bucket.splice(idx, 1);
          if (bucket.length === 0) {
            this.cells.delete(key);
          }
        }
      }
    }
    this._itemBounds.delete(item);
    return true;
  }

  /**
   * Rebuilds the grid from an array or iterable of items.
   * @param {Iterable<object>} items
   */
  rebuild(items) {
    this.clear();
    if (!items) return;
    for (const item of items) {
      this.insert(item);
    }
  }

  /**
   * Collects candidate items overlapping cells within `radius` around (x, z).
   * Clears and reuses `out` array to avoid per-frame allocations.
   * @param {number} x
   * @param {number} z
   * @param {number} radius
   * @param {Array<object>} [out]
   * @returns {Array<object>}
   */
  queryRadius(x, z, radius, out = []) {
    out.length = 0;
    this._seen.clear();

    const r = Math.max(0, radius);
    const minX = Math.floor((x - r) / this.cellSize);
    const maxX = Math.floor((x + r) / this.cellSize);
    const minZ = Math.floor((z - r) / this.cellSize);
    const maxZ = Math.floor((z + r) / this.cellSize);

    for (let ix = minX; ix <= maxX; ix += 1) {
      for (let iz = minZ; iz <= maxZ; iz += 1) {
        const bucket = this.cells.get(cellKey(ix, iz));
        if (!bucket) continue;
        for (let k = 0; k < bucket.length; k += 1) {
          const item = bucket[k];
          if (!this._seen.has(item)) {
            this._seen.add(item);
            out.push(item);
          }
        }
      }
    }

    this._seen.clear();
    return out;
  }
}
