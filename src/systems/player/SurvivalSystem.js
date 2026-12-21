import { defaultConfigManager } from '../../core/ConfigManager.js';

/**
 * Manages player survival vitals: PUBG-style 4-tier Boost Energy,
 * underwater Oxygen/drowning, Oasis cooling, and Volcanic Lava burn hazards.
 */
export class SurvivalSystem {
  /**
   * @param {{ configManager?: import('../../core/ConfigManager.js').ConfigManager | null, eventManager?: import('../../core/EventManager.js').EventManager | null }} [options]
   */
  constructor({ configManager = defaultConfigManager, eventManager = null } = {}) {
    this.configManager = configManager || defaultConfigManager;
    this.eventManager = eventManager;
  }

  _cfg() {
    return this.configManager.getDomain('survival');
  }

  /**
   * Computes passive HP regen and movement speed bonus from current boost energy (0-100).
   * @param {number} energy
   * @returns {{ tier: number, healPerSec: number, speedBonus: number }}
   */
  getBoostState(energy) {
    if (energy <= 0) return { tier: 0, healPerSec: 0, speedBonus: 1.0 };
    if (energy <= 20) return { tier: 1, healPerSec: 1.0, speedBonus: 1.0 };
    if (energy <= 60) return { tier: 2, healPerSec: 2.0, speedBonus: 1.0 };
    if (energy <= 90) return { tier: 3, healPerSec: 3.0, speedBonus: 1.06 };
    return { tier: 4, healPerSec: 4.0, speedBonus: 1.1 };
  }

  /**
   * Steps boost energy decay + passive heal, plus underwater oxygen drain or surface recovery.
   * @param {object} player
   * @param {boolean} underwater
   * @param {number} dt
   * @returns {{ tier: number, healPerSec: number, speedBonus: number }}
   */
  stepBoostAndOxygen(player, underwater, dt) {
    const cfg = this._cfg();
    const boostDecayPerSec = Number(cfg.boostDecayPerSec ?? 1.25);
    const oxygenDrainPerSec = Number(cfg.oxygenDrainPerSec ?? 11);
    const oxygenRegenPerSec = Number(cfg.oxygenRegenPerSec ?? 28);
    const drownDamagePerSec = Number(cfg.drownDamagePerSec ?? 14);

    const boost = this.getBoostState(player.energy);
    if (player.energy > 0) {
      player.heal(boost.healPerSec * dt, player.maxHealth);
      player.energy = Math.max(0, player.energy - boostDecayPerSec * dt);
    }

    if (underwater) {
      player.oxygen = Math.max(0, player.oxygen - oxygenDrainPerSec * dt);
      if (player.oxygen <= 0) {
        player.health = Math.max(0, player.health - drownDamagePerSec * dt);
        if (player.health <= 0) {
          player.dead = true;
          this.eventManager?.emit('player:died', { cause: 'drowning' });
        }
      }
    } else {
      player.oxygen = Math.min(player.maxOxygen, player.oxygen + oxygenRegenPerSec * dt);
    }

    return boost;
  }

  /**
   * Resolves lava burn and oasis pool cooling hazards around the player.
   * @param {object} player
   * @param {number} dt
   * @param {{ inLava?: boolean, inWater?: boolean, activeVehicle?: object | null, drivingMode?: string | null }} [ctx]
   * @returns {{ kind: 'lava' | 'oasis' | 'none', damaged: boolean, died: boolean, healed: number }}
   */
  stepEnvironmentHazards(player, dt, { inLava = false, inWater = false, activeVehicle = null, drivingMode = null } = {}) {
    if (inLava) {
      const damaged = Boolean(player.takeDamage(16));
      if (damaged) {
        if (drivingMode && activeVehicle) {
          activeVehicle.damageVehicle?.(drivingMode === 'tank' ? 2 : 4);
        }
        this.eventManager?.emit('player:lavaBurn', {
          damage: 16,
          died: Boolean(player.dead),
          drivingMode,
        });
      }
      return {
        kind: 'lava',
        damaged,
        died: Boolean(player.dead),
        healed: 0,
      };
    }

    if (inWater) {
      const healed = player.heal(2.5 * dt, player.maxHealth);
      return {
        kind: 'oasis',
        damaged: false,
        died: false,
        healed,
      };
    }

    return { kind: 'none', damaged: false, died: false, healed: 0 };
  }
}

export const DEATH_DROP_DESPAWN_SECONDS = 300; // 5 minutes before dropped death items disappear

/**
 * Extracts ~10% of inventory items on death so they can drop physically at the death site
 * instead of being permanently deleted.
 */
export function extractDeathDrops(inventory = null, fraction = 0.1) {
  if (!inventory?.removePercentageOfItems) {
    return { droppedCount: 0, droppedItems: [] };
  }
  const res = inventory.removePercentageOfItems(fraction);
  return {
    droppedCount: res.lostCount || 0,
    droppedItems: Array.isArray(res.droppedItems) ? res.droppedItems : [],
  };
}

/**
 * Applies post-death respawn recovery:
 * - Player always respawns with half health (50% maxHealth), no extra permanent HP or item deletion penalty.
 */
export function applyRespawnPenalties({ player, deathCause = 'other' } = {}) {
  if (!player) return { health: 0, healthRatio: 0.5, lostItems: 0, deathCause };
  const maxHp = Math.max(1, Number(player.maxHealth) || 100);
  const cause = String(deathCause || 'other').toLowerCase();
  const healthRatio = 0.5;
  player.health = Math.max(1, Math.round(maxHp * healthRatio));
  return { health: player.health, healthRatio, lostItems: 0, deathCause: cause };
}
