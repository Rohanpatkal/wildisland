import { defaultConfigManager } from '../core/ConfigManager.js';
import { clampToIsland } from '../lib/MathUtils.js';

/**
 * Backward-compatible settings facade backed by centralized JSON via ConfigManager.
 */
export const GAME_SETTINGS = defaultConfigManager.toLegacyGameSettings();

export { clampToIsland };
