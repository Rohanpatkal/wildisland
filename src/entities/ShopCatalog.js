import { defaultDataRegistry } from '../core/DataRegistry.js';

const shopData = defaultDataRegistry.getAll('shop');

export const SELL_VALUES = shopData.sellValues || {};
export const SHOP_CATEGORIES = shopData.categories || [];
export const SHOP_CATALOG = shopData.catalog || [];
export const STORE_LEVELS = shopData.storeLevels || [
  { level: 1, name: 'Starter Outpost', upgradeCost: 0 },
  { level: 2, name: 'Farm & Sidearms', upgradeCost: 500 },
  { level: 3, name: 'Heavy Vehicles & Military', upgradeCost: 1100 },
];

export function getStoreLevelInfo(level = 1) {
  const clamped = Math.max(1, Math.min(STORE_LEVELS.length || 3, Math.floor(Number(level) || 1)));
  return STORE_LEVELS.find((s) => s.level === clamped) || STORE_LEVELS[0];
}
