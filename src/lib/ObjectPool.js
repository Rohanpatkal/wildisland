/**
 * Generic object pool to reuse projectiles, particles, meshes, and HP bars without per-frame GC spikes.
 */
export class ObjectPool {
  /**
   * @param {object | Function} optionsOrCreate
   * @param {Function} [resetFn]
   * @param {Function} [disposeFn]
   */
  constructor(optionsOrCreate, resetFn = null, disposeFn = null) {
    if (typeof optionsOrCreate === 'function') {
      this._createFn = optionsOrCreate;
      this._resetFn = resetFn;
      this._disposeFn = disposeFn;
      this._maxSize = Infinity;
    } else {
      const opts = optionsOrCreate || {};
      this._createFn = opts.create;
      this._resetFn = opts.reset || null;
      this._disposeFn = opts.dispose || null;
      this._maxSize = Number.isFinite(opts.maxSize) ? Math.max(1, opts.maxSize) : Infinity;
    }

    if (typeof this._createFn !== 'function') {
      throw new TypeError('ObjectPool requires a create function');
    }

    this._free = [];
    this._active = new Set();

    const initialSize = typeof optionsOrCreate === 'object' ? Number(optionsOrCreate?.initialSize || 0) : 0;
    if (initialSize > 0) {
      this.prewarm(initialSize);
    }
  }

  /**
   * Pre-allocates `count` objects into the free list.
   * @param {number} count
   * @returns {ObjectPool}
   */
  prewarm(count) {
    const target = Math.min(this._maxSize, this._free.length + this._active.size + Math.max(0, count));
    while (this._free.length + this._active.size < target) {
      const item = this._createFn();
      if (this._resetFn) this._resetFn(item);
      this._free.push(item);
    }
    return this;
  }

  /**
   * Acquires an instance from the free list or constructs a new one.
   * @returns {*}
   */
  acquire() {
    const item = this._free.length > 0 ? this._free.pop() : this._createFn();
    this._active.add(item);
    return item;
  }

  /**
   * Resets and returns an active instance back to the free list (or disposes if over maxSize).
   * Safe against double-release.
   * @param {*} item
   * @returns {boolean}
   */
  release(item) {
    if (!item || !this._active.has(item)) {
      return false;
    }
    this._active.delete(item);
    if (this._resetFn) {
      this._resetFn(item);
    }
    if (this._free.length + this._active.size < this._maxSize) {
      this._free.push(item);
    } else if (this._disposeFn) {
      this._disposeFn(item);
    }
    return true;
  }

  /**
   * Iterates over every currently active pooled item.
   * @param {Function} callback
   */
  forEachActive(callback) {
    this._active.forEach(callback);
  }

  /**
   * Releases all currently active items back to the pool.
   * @returns {ObjectPool}
   */
  releaseAllActive() {
    const snapshot = Array.from(this._active);
    for (let i = 0; i < snapshot.length; i += 1) {
      this.release(snapshot[i]);
    }
    return this;
  }

  /**
   * Disposes all active and free instances and clears internal storage.
   * @returns {ObjectPool}
   */
  disposeAll() {
    this.releaseAllActive();
    if (this._disposeFn) {
      for (let i = 0; i < this._free.length; i += 1) {
        this._disposeFn(this._free[i]);
      }
    }
    this._free.length = 0;
    this._active.clear();
    return this;
  }

  /**
   * Returns current pool counts.
   * @returns {{ active: number, free: number, total: number }}
   */
  stats() {
    return {
      active: this._active.size,
      free: this._free.length,
      total: this._active.size + this._free.length,
    };
  }
}
