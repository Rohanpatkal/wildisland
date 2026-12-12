/**
 * Monitors frame timing, object pool utilization, Three.js draw calls,
 * and computes distance-based AI & UI LOD update schedules.
 */
export class PerformanceManager {
  /**
   * @param {{ configManager?: import('./ConfigManager.js').ConfigManager | null, renderer?: THREE.WebGLRenderer | null }} [options]
   */
  constructor({ configManager = null, renderer = null } = {}) {
    this.configManager = configManager;
    this.renderer = renderer;
    this._pools = new Map();

    this.frameCount = 0;
    this.avgFrameMs = 16.67;
    this.fps = 60;
    this._refreshThresholds();
  }

  _refreshThresholds() {
    const cfg = this.configManager?.getDomain('performance') || {};
    const nearDist = Number(cfg.aiNearDistance ?? 28);
    const midDist = Number(cfg.aiMidDistance ?? 52);
    const hpDist = Number(cfg.hpBarVisibleDistance ?? 26);

    this.nearDistSq = nearDist * nearDist;
    this.midDistSq = midDist * midDist;
    this.hpDistSq = hpDist * hpDist;
    this.aiFarStride = Math.max(2, Math.round(60 / Math.max(1, Number(cfg.aiFarUpdateHz ?? 4))));
    this.maxParticles = Number(cfg.maxParticles ?? 110);
    this.spatialCellSize = Number(cfg.spatialCellSize ?? 8);
  }

  /**
   * Binds a WebGLRenderer so draw calls and geometry counts can be sampled.
   * @param {THREE.WebGLRenderer} renderer
   */
  setRenderer(renderer) {
    this.renderer = renderer;
  }

  /**
   * Registers a named ObjectPool for metrics visibility.
   * @param {string} name
   * @param {import('../lib/ObjectPool.js').ObjectPool} pool
   */
  registerPool(name, pool) {
    if (name && pool) {
      this._pools.set(name, pool);
    }
  }

  /**
   * Updates rolling frame telemetry cleanly once per frame.
   * @param {number} dtSeconds
   */
  recordFrame(dtSeconds) {
    this.frameCount += 1;
    const ms = Math.max(0.1, dtSeconds * 1000);
    this.avgFrameMs = this.avgFrameMs * 0.92 + ms * 0.08;
    this.fps = Math.round(1000 / Math.max(1, this.avgFrameMs));
  }

  /**
   * Classifies an entity's squared distance from player/camera into `'near' | 'mid' | 'far'`.
   * @param {number} distSq
   * @returns {'near' | 'mid' | 'far'}
   */
  getAiTier(distSq) {
    if (distSq <= this.nearDistSq) return 'near';
    if (distSq <= this.midDistSq) return 'mid';
    return 'far';
  }

  /**
   * Determines whether an entity at `distSq` should run full AI this frame.
   * Staggers `entityIndex` across frames to spread CPU load evenly.
   * @param {number} distSq
   * @param {number} [entityIndex=0]
   * @returns {boolean}
   */
  shouldUpdateAi(distSq, entityIndex = 0) {
    const tier = this.getAiTier(distSq);
    if (tier === 'near') return true;
    if (tier === 'mid') {
      return ((this.frameCount + entityIndex) % 2) === 0;
    }
    return ((this.frameCount + entityIndex) % this.aiFarStride) === 0;
  }

  /**
   * Returns true if a 3D health bar is within visible HUD distance.
   * @param {number} distSq
   * @returns {boolean}
   */
  shouldShowHpBar(distSq) {
    return distSq <= this.hpDistSq;
  }

  /**
   * Collects performance metrics snapshot without throwing in headless mode.
   * @returns {object}
   */
  getMetrics() {
    const pools = {};
    this._pools.forEach((pool, name) => {
      pools[name] = pool.stats();
    });

    const renderInfo = this.renderer?.info?.render;
    const memoryInfo = this.renderer?.info?.memory;

    return {
      fps: this.fps,
      avgFrameMs: Number(this.avgFrameMs.toFixed(2)),
      frameCount: this.frameCount,
      drawCalls: renderInfo?.calls ?? 0,
      triangles: renderInfo?.triangles ?? 0,
      geometries: memoryInfo?.geometries ?? 0,
      textures: memoryInfo?.textures ?? 0,
      pools,
    };
  }
}
