import { ConfigManager, defaultConfigManager } from './ConfigManager.js';
import { DataRegistry, defaultDataRegistry } from './DataRegistry.js';
import { DebugManager } from './DebugManager.js';
import { EventManager } from './EventManager.js';
import { GameLoop } from './GameLoop.js';
import { PerformanceManager } from './PerformanceManager.js';

/**
 * Layer 2/5 Core Framework Coordinator.
 * Wires ConfigManager, DataRegistry, EventManager, PerformanceManager, DebugManager,
 * and registered subsystem lifecycles cleanly without duplicating existing managers.
 */
export class GameManager {
  /**
   * @param {object} [services]
   */
  constructor({
    configManager = defaultConfigManager,
    dataRegistry = defaultDataRegistry,
    eventManager = new EventManager(),
    performanceManager = null,
    debugManager = null,
    sceneManager = null,
    assetManager = null,
    audioManager = null,
    saveManager = null,
  } = {}) {
    this.config = configManager || new ConfigManager({ eventManager });
    this.data = dataRegistry || new DataRegistry();
    this.events = eventManager;
    this.performance =
      performanceManager ||
      new PerformanceManager({
        configManager: this.config,
        renderer: sceneManager?.renderer || null,
      });
    this.debug =
      debugManager ||
      new DebugManager({
        eventManager: this.events,
        performanceManager: this.performance,
      });

    this.scene = sceneManager;
    this.assets = assetManager;
    this.audio = audioManager;
    this.save = saveManager;

    this.systems = new Map();
    this._initialized = false;
    this.loop = new GameLoop({
      maxDt: 0.05,
      onFrame: (dt, elapsed) => this.update(dt, elapsed),
    });

    if (this.audio && typeof this.audio.bindEvents === 'function') {
      this._audioUnbind = this.audio.bindEvents(this.events);
    }
  }

  /**
   * Registers an independent gameplay or UI subsystem `{ init?, update?, dispose? }`.
   * @param {string} name
   * @param {object} system
   * @returns {object}
   */
  registerSystem(name, system) {
    if (!name || !system) return system;
    this.systems.set(name, system);
    if (this._initialized && typeof system.init === 'function') {
      system.init(this);
    }
    return system;
  }

  /**
   * Retrieves a previously registered subsystem by name.
   * @param {string} name
   * @returns {object | null}
   */
  getSystem(name) {
    return this.systems.get(name) || null;
  }

  /**
   * Initializes all registered subsystems cleanly once.
   */
  init() {
    if (this._initialized) return;
    this._initialized = true;
    this.systems.forEach((system) => {
      if (typeof system.init === 'function') {
        system.init(this);
      }
    });
    this.events.emit('core:initialized', { systemCount: this.systems.size });
  }

  /**
   * Starts the frame loop after ensuring initialization.
   */
  start() {
    this.init();
    this.loop.start();
  }

  /**
   * Pauses or resumes simulation updates.
   * @param {boolean} paused
   */
  setPaused(paused) {
    this.loop.setPaused(paused);
    this.events.emit('core:pauseChanged', { paused: this.loop.isPaused() });
  }

  /**
   * Executes one coordinated frame update across all registered systems.
   * @param {number} dt
   * @param {number} [elapsed=0]
   */
  update(dt, elapsed = this.loop.elapsed) {
    this.performance.recordFrame(dt);
    this.systems.forEach((system) => {
      if (typeof system.update === 'function') {
        system.update(dt, elapsed, this);
      }
    });
    if (this.scene && typeof this.scene.render === 'function') {
      this.scene.render();
    }
  }

  /**
   * Tears down loops, registered systems, audio subscriptions, assets, and scene cleanly.
   */
  dispose() {
    this.loop.stop();
    if (typeof this._audioUnbind === 'function') {
      this._audioUnbind();
      this._audioUnbind = null;
    }
    const reversed = Array.from(this.systems.values()).reverse();
    for (let i = 0; i < reversed.length; i += 1) {
      if (typeof reversed[i].dispose === 'function') {
        reversed[i].dispose();
      }
    }
    this.systems.clear();
    this.assets?.disposeAll?.();
    this.scene?.dispose?.();
    this.events.clear();
    this._initialized = false;
  }
}
