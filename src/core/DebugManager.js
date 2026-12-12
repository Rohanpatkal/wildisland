/**
 * Centralized diagnostics, inspector hooks, and verbose runtime logging utility.
 */
export class DebugManager {
  /**
   * @param {{ eventManager?: import('./EventManager.js').EventManager | null, performanceManager?: import('./PerformanceManager.js').PerformanceManager | null }} [options]
   */
  constructor({ eventManager = null, performanceManager = null } = {}) {
    this.eventManager = eventManager;
    this.performanceManager = performanceManager;
    this.inspectors = new Map();
    this.verbose = false;
  }

  /**
   * Registers a read-only state inspector callback for diagnostics snapshots.
   * @param {string} name
   * @param {Function} fn
   */
  registerInspector(name, fn) {
    if (name && typeof fn === 'function') {
      this.inspectors.set(name, fn);
    }
  }

  /**
   * Captures a safe JSON-friendly diagnostic snapshot across all registered systems.
   * @returns {object}
   */
  getSnapshot() {
    const snapshot = {};
    this.inspectors.forEach((fn, name) => {
      try {
        snapshot[name] = fn();
      } catch (err) {
        snapshot[name] = { error: err?.message || String(err) };
      }
    });
    if (this.performanceManager) {
      snapshot.performance = this.performanceManager.getMetrics();
    }
    return snapshot;
  }

  setVerbose(enabled) {
    this.verbose = Boolean(enabled);
  }

  log(tag, ...args) {
    if (this.verbose) {
      console.log(`[WildLand:${tag}]`, ...args);
    }
  }
}
