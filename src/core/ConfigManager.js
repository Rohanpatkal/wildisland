import { clamp, parseHexColor } from '../lib/MathUtils.js';
import gameDefaults from '../../config/game.config.json' with { type: 'json' };
import playerDefaults from '../../config/player.config.json' with { type: 'json' };
import survivalDefaults from '../../config/survival.config.json' with { type: 'json' };
import vehiclesDefaults from '../../config/vehicles.config.json' with { type: 'json' };
import farmingDefaults from '../../config/farming.config.json' with { type: 'json' };
import buildingDefaults from '../../config/building.config.json' with { type: 'json' };
import worldDefaults from '../../config/world.config.json' with { type: 'json' };
import piratesDefaults from '../../config/pirates.config.json' with { type: 'json' };
import performanceDefaults from '../../config/performance.config.json' with { type: 'json' };
import graphicsDefaults from '../../config/graphics.config.json' with { type: 'json' };
import uiDefaults from '../../config/ui.config.json' with { type: 'json' };
import difficultyDefaults from '../../config/difficulty.config.json' with { type: 'json' };

const BUNDLED_DEFAULTS = {
  game: gameDefaults,
  player: playerDefaults,
  survival: survivalDefaults,
  vehicles: vehiclesDefaults,
  farming: farmingDefaults,
  building: buildingDefaults,
  world: worldDefaults,
  pirates: piratesDefaults,
  performance: performanceDefaults,
  graphics: graphicsDefaults,
  ui: uiDefaults,
  difficulty: difficultyDefaults,
};

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Validates and sanitizes an untrusted config object against a field schema.
 * Falls back cleanly to `default` on missing or invalid types and clamps bounds.
 * @param {object} raw
 * @param {Record<string, { type: string, default: *, min?: number, max?: number, enum?: Array }>} schema
 * @returns {object}
 */
export function sanitizeConfig(raw, schema) {
  const source = isPlainObject(raw) ? raw : {};
  const result = {};

  for (const [key, rule] of Object.entries(schema)) {
    let val = source[key];

    if (rule.type === 'number') {
      if (typeof val !== 'number' || !Number.isFinite(val)) {
        val = rule.default;
      } else {
        const min = rule.min ?? -Infinity;
        const max = rule.max ?? Infinity;
        val = clamp(val, min, max);
      }
    } else if (rule.type === 'boolean') {
      if (typeof val !== 'boolean') {
        val = rule.default;
      }
    } else if (rule.type === 'string') {
      if (typeof val !== 'string' || (Array.isArray(rule.enum) && !rule.enum.includes(val))) {
        val = rule.default;
      }
    } else if (rule.type === 'object') {
      if (!isPlainObject(val)) {
        val = cloneJson(rule.default);
      }
    } else {
      val = val === undefined ? rule.default : val;
    }

    result[key] = val;
  }

  return result;
}

const DOMAIN_SCHEMAS = {
  world: {
    islandRadius: { type: 'number', default: worldDefaults.islandRadius, min: 10, max: 200 },
    beachWidth: { type: 'number', default: worldDefaults.beachWidth, min: 1, max: 40 },
    oceanRadius: { type: 'number', default: worldDefaults.oceanRadius, min: 100, max: 2000 },
    oceanLevel: { type: 'number', default: worldDefaults.oceanLevel, min: -10, max: 10 },
    swimBoundary: { type: 'number', default: worldDefaults.swimBoundary, min: 30, max: 1000 },
    playBoundary: { type: 'number', default: worldDefaults.playBoundary, min: 15, max: 500 },
    fogNear: { type: 'number', default: worldDefaults.fogNear, min: 5, max: 500 },
    fogFar: { type: 'number', default: worldDefaults.fogFar, min: 30, max: 1000 },
  },
  performance: {
    aiNearDistance: { type: 'number', default: performanceDefaults.aiNearDistance, min: 8, max: 150 },
    aiMidDistance: { type: 'number', default: performanceDefaults.aiMidDistance, min: 16, max: 250 },
    aiFarUpdateHz: { type: 'number', default: performanceDefaults.aiFarUpdateHz, min: 1, max: 60 },
    hpBarVisibleDistance: { type: 'number', default: performanceDefaults.hpBarVisibleDistance, min: 5, max: 150 },
    maxParticles: { type: 'number', default: performanceDefaults.maxParticles, min: 10, max: 1000 },
    shadowDistance: { type: 'number', default: performanceDefaults.shadowDistance, min: 16, max: 256 },
    spatialCellSize: { type: 'number', default: performanceDefaults.spatialCellSize, min: 2, max: 64 },
  },
};

function deepMerge(base, patch) {
  const out = isPlainObject(base) ? { ...base } : {};
  if (!isPlainObject(patch)) return out;
  for (const [key, val] of Object.entries(patch)) {
    if (isPlainObject(val) && isPlainObject(out[key])) {
      out[key] = deepMerge(out[key], val);
    } else if (val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}

/**
 * Centralized JSON configuration manager with synchronous bundled defaults,
 * validation, optional runtime HTTP overrides, and backward-compatible GAME_SETTINGS synthesis.
 */
export class ConfigManager {
  /**
   * @param {{ eventManager?: import('./EventManager.js').EventManager | null, overrides?: Record<string, object> }} [options]
   */
  constructor({ eventManager = null, overrides = null } = {}) {
    this.eventManager = eventManager;
    this.domains = {};
    this._resetToDefaults();
    if (isPlainObject(overrides)) {
      for (const [domain, patch] of Object.entries(overrides)) {
        this.applyPatch(domain, patch);
      }
    }
  }

  _resetToDefaults() {
    for (const [domain, defaults] of Object.entries(BUNDLED_DEFAULTS)) {
      const copy = cloneJson(defaults);
      this.domains[domain] = DOMAIN_SCHEMAS[domain]
        ? { ...copy, ...sanitizeConfig(copy, DOMAIN_SCHEMAS[domain]) }
        : copy;
    }
  }

  /**
   * Returns the complete validated config object for a domain.
   * @param {string} domain
   * @returns {object}
   */
  getDomain(domain) {
    return this.domains[domain] || {};
  }

  /**
   * Reads a single property (supports dot-paths like `'camera.distance'`) with fallback.
   * @param {string} domain
   * @param {string} path
   * @param {*} [fallback]
   * @returns {*}
   */
  get(domain, path, fallback = undefined) {
    let cur = this.domains[domain];
    if (!cur) return fallback;
    if (!path) return cur;
    const parts = path.split('.');
    for (let i = 0; i < parts.length; i += 1) {
      if (cur == null || typeof cur !== 'object') return fallback;
      cur = cur[parts[i]];
    }
    return cur === undefined ? fallback : cur;
  }

  /**
   * Merges and re-validates partial settings for `domain`, emitting `config:changed`.
   * @param {string} domain
   * @param {object} patch
   * @returns {object}
   */
  applyPatch(domain, patch) {
    const base = this.domains[domain] || {};
    let merged = deepMerge(base, patch);
    if (DOMAIN_SCHEMAS[domain]) {
      merged = { ...merged, ...sanitizeConfig(merged, DOMAIN_SCHEMAS[domain]) };
    }
    this.domains[domain] = merged;
    this.eventManager?.emit('config:changed', { domain, config: merged });
    return merged;
  }

  /**
   * Optionally loads `./config/<domain>.config.json` overrides in browser environments.
   * Fails gracefully when offline or running headless in Node.
   * @param {string} [baseUrl='./config']
   * @returns {Promise<{ loaded: string[], failed: string[] }>}
   */
  async loadRuntimeOverrides(baseUrl = './config') {
    const loaded = [];
    const failed = [];
    if (typeof globalThis.fetch !== 'function') {
      return { loaded, failed };
    }

    const domainNames = Object.keys(BUNDLED_DEFAULTS);
    await Promise.all(
      domainNames.map(async (domain) => {
        try {
          const res = await globalThis.fetch(`${baseUrl}/${domain}.config.json`, { cache: 'no-store' });
          if (!res || !res.ok) {
            failed.push(domain);
            return;
          }
          const json = await res.json();
          if (isPlainObject(json)) {
            this.applyPatch(domain, json);
            loaded.push(domain);
          }
        } catch {
          failed.push(domain);
        }
      })
    );
    return { loaded, failed };
  }

  /**
   * Builds a `GAME_SETTINGS`-shaped compatibility snapshot for un-migrated callers.
   * @returns {object}
   */
  toLegacyGameSettings() {
    const world = this.getDomain('world');
    const player = this.getDomain('player');
    const survival = this.getDomain('survival');
    const game = this.getDomain('game');
    const vehicles = this.getDomain('vehicles');
    const farming = this.getDomain('farming');

    return {
      world: {
        islandRadius: world.islandRadius,
        beachWidth: world.beachWidth,
        oceanRadius: world.oceanRadius,
        oceanLevel: world.oceanLevel,
        swimBoundary: world.swimBoundary,
        playBoundary: world.playBoundary,
        skyColor: parseHexColor(world.skyColor, 0x87ceeb),
        fogNear: world.fogNear,
        fogFar: world.fogFar,
      },
      player: {
        moveSpeed: player.moveSpeed,
        swimSpeed: player.swimSpeed,
        sprintMultiplier: player.sprintMultiplier,
        jumpSpeed: player.jumpSpeed,
        gravity: player.gravity,
        radius: player.radius,
        maxHealth: survival.maxHealth,
        maxEnergy: survival.maxEnergy,
        maxOxygen: survival.maxOxygen,
        oxygenDrainPerSec: survival.oxygenDrainPerSec,
        oxygenRegenPerSec: survival.oxygenRegenPerSec,
        drownDamagePerSec: survival.drownDamagePerSec,
        startEnergy: survival.startEnergy,
        boostDecayPerSec: survival.boostDecayPerSec,
        startPosition: { ...player.startPosition },
      },
      inventory: {
        ...(game.inventory || { hotbarSize: 9, backpackSize: 9 }),
      },
      camera: {
        ...(player.camera || {}),
      },
      accessibility: {
        ...(game.accessibility || { reducedMotion: false, highContrast: false }),
      },
      tuning: {
        tractorSpeed: vehicles.tractor?.maxRoadSpeed ?? 4.6,
        buggySpeed: vehicles.buggy?.maxForwardSpeed ?? 20,
        tankSpeed: vehicles.tank?.maxForwardSpeed ?? 13,
        wheatGrowthSeconds: farming.wheatGrowthSeconds ?? game.wheatGrowthSeconds ?? 240,
        treeGrowthSeconds: game.treeGrowthSeconds ?? 300,
        zombieMinDelayMin: game.zombieMinDelayMin ?? 5,
        zombieMaxDelayMin: game.zombieMaxDelayMin ?? 15,
        zombieWaveSeconds: game.zombieWaveSeconds ?? 120,
      },
    };
  }
}

export const defaultConfigManager = new ConfigManager();
