import { defaultConfigManager } from '../core/ConfigManager.js';
import { SELL_VALUES } from './ShopCatalog.js';

/**
 * Manages live fluctuating export market prices so players can store crops
 * in their Farm Storage Silo and sell when demand & prices surge.
 */
export class MarketSystem {
  constructor(configManager = defaultConfigManager) {
    this.shiftDuration = Number(configManager.get('game', 'marketShiftSeconds', 50));
    this.shiftTimer = this.shiftDuration;
    this.difficultyMultiplier = 1.0;
    this.multipliers = {
      crop: 1.0,
      wood: 1.0,
      stone: 1.0,
      gold: 1.0,
    };
    this.shiftCount = 0;
  }

  setDifficultyMultiplier(mult = 1.0) {
    this.difficultyMultiplier = Math.max(0.25, Number(mult) || 1.0);
  }

  advanceMarket() {
    this.shiftTimer = this.shiftDuration;
    this.shiftCount += 1;

    const keys = Object.keys(SELL_VALUES);
    const cropIdx = keys.indexOf('crop');
    // Guarantee periodic wheat surges on odd shifts and wheat market dips on even shifts
    let hotIndex =
      this.shiftCount % 2 === 1 && cropIdx >= 0 ? cropIdx : Math.floor(Math.random() * keys.length);
    if (this.shiftCount % 2 === 0 && cropIdx >= 0 && keys.length > 1) {
      const others = keys.map((_, idx) => idx).filter((idx) => idx !== cropIdx);
      hotIndex = others[Math.floor(Math.random() * others.length)];
    }
    const lowIndex =
      this.shiftCount % 2 === 0 && cropIdx >= 0
        ? cropIdx
        : (hotIndex + 1 + Math.floor(Math.random() * Math.max(1, keys.length - 1))) % keys.length;

    for (let i = 0; i < keys.length; i += 1) {
      const k = keys[i];
      if (i === hotIndex) {
        this.multipliers[k] = Number((1.55 + Math.random() * 0.30).toFixed(2));
      } else if (i === lowIndex) {
        this.multipliers[k] = Number((0.62 + Math.random() * 0.20).toFixed(2));
      } else {
        this.multipliers[k] = Number((0.76 + Math.random() * 0.56).toFixed(2));
      }
    }

    let bestItem = 'crop';
    let bestMult = 0;
    for (const k of keys) {
      if (this.multipliers[k] > bestMult) {
        bestMult = this.multipliers[k];
        bestItem = k;
      }
    }
    return {
      changed: true,
      bestItem,
      bestMultiplier: bestMult,
      cropPrice: this.getPrice('crop'),
    };
  }

  update(dt) {
    this.shiftTimer -= dt;
    if (this.shiftTimer <= 0) {
      return this.advanceMarket();
    }
    return { changed: false };
  }

  getPrice(id) {
    const base = SELL_VALUES[id] || 0;
    const mult = this.multipliers[id] ?? 1.0;
    return Math.max(1, Math.round(base * mult * this.difficultyMultiplier));
  }

  getMultiplier(id) {
    return this.multipliers[id] ?? 1.0;
  }

  getTrend(id) {
    const m = this.getMultiplier(id);
    if (m >= 1.5) return 'boom';
    if (m >= 1.18) return 'high';
    if (m <= 0.85) return 'low';
    return 'normal';
  }

  reset() {
    this.shiftTimer = this.shiftDuration;
    this.shiftCount = 0;
    this.multipliers = { crop: 1.0, wood: 1.0, stone: 1.0, gold: 1.0 };
  }
}
