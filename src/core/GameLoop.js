/**
 * Clamped delta-time loop driver separating browser RAF scheduling from deterministic `step(dt)`.
 */
export class GameLoop {
  /**
   * @param {{ maxDt?: number, onFrame?: Function | null }} [options]
   */
  constructor({ maxDt = 0.05, onFrame = null } = {}) {
    this.maxDt = Math.max(0.001, maxDt);
    this.onFrame = onFrame;
    this.running = false;
    this.paused = false;
    this.elapsed = 0;
    this.lastTimestamp = 0;
    this._rafId = null;
    this._boundTick = (ts) => this._tickRaf(ts);
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.lastTimestamp = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (typeof globalThis.requestAnimationFrame === 'function') {
      this._rafId = globalThis.requestAnimationFrame(this._boundTick);
    }
  }

  stop() {
    this.running = false;
    if (this._rafId !== null && typeof globalThis.cancelAnimationFrame === 'function') {
      globalThis.cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
  }

  setPaused(paused) {
    this.paused = Boolean(paused);
  }

  isPaused() {
    return this.paused;
  }

  /**
   * Executes one deterministic frame step with `dt` clamped to `[0, maxDt]`.
   * Safe for headless Node unit tests without scheduling RAF.
   * @param {number} dt
   */
  step(dt) {
    if (this.paused) return;
    const clamped = Math.min(Math.max(0, Number(dt) || 0), this.maxDt);
    this.elapsed += clamped;
    if (typeof this.onFrame === 'function') {
      this.onFrame(clamped, this.elapsed);
    }
  }

  _tickRaf(now) {
    if (!this.running) return;
    const rawDt = Math.max(0, (now - this.lastTimestamp) / 1000);
    this.lastTimestamp = now;
    this.step(rawDt);
    if (this.running && typeof globalThis.requestAnimationFrame === 'function') {
      this._rafId = globalThis.requestAnimationFrame(this._boundTick);
    }
  }
}
