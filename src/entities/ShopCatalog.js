import { defaultDataRegistry } from '../core/DataRegistry.js';

const shopData = defaultDataRegistry.getAll('shop');

export const SELL_VALUES = shopData.sellValues || {};
export const SHOP_CATEGORIES = shopData.categories || [];
export const SHOP_CATALOG = shopData.catalog || [];
