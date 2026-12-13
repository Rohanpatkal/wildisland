import difficultyData from '../../config/difficulty.config.json' with { type: 'json' };

/**
 * World difficulty / game level presets selected before starting a new world.
 * Scales store/upgrade prices, market sell rates, starting coins, and zombie/pirate power.
 */
export const DIFFICULTY_LEVELS = difficultyData;

export const DIFFICULTY_OPTIONS = [
  DIFFICULTY_LEVELS.normal,
  DIFFICULTY_LEVELS.medium,
  DIFFICULTY_LEVELS.high,
];

export function normalizeDifficulty(level) {
  const key = String(level || '').trim().toLowerCase();
  return DIFFICULTY_LEVELS[key] ? key : 'normal';
}

export function getDifficultySpec(level) {
  return DIFFICULTY_LEVELS[normalizeDifficulty(level)];
}

export function getDifficultyShopPrice(item, level = 'normal') {
  if (!item) return 0;
  const base = Math.max(0, Number(item.price) || 0);
  const spec = getDifficultySpec(level);
  if (spec.shopPriceMult === 1) return base;
  if (item.id === 'wheatseed') {
    return level === 'high' ? Math.max(base, 3) : base;
  }
  return Math.max(1, Math.round(base * spec.shopPriceMult));
}

export function getDifficultyUpgradeCost(baseCost, level = 'normal') {
  const base = Math.max(0, Number(baseCost) || 0);
  if (base <= 0) return 0;
  const spec = getDifficultySpec(level);
  return Math.max(1, Math.round(base * spec.shopPriceMult));
}
