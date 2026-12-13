import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

import {
  ADMIN_CONFIG_FILES,
  coerceScalarValue,
  getConfigMeta,
  isAllowedConfigPath,
  normalizeConfigPath,
  prettyJson,
  setValueAtPath,
} from '../../src/admin/adminConfigRegistry.js';
import { DIFFICULTY_LEVELS, getDifficultyShopPrice, getDifficultyUpgradeCost } from '../../src/config/difficulty.js';
import { defaultConfigManager } from '../../src/core/ConfigManager.js';

const ROOT_DIR = process.cwd();

// 1. Registry allowlist & path traversal rejection
assert.equal(ADMIN_CONFIG_FILES.length, 20);
assert.equal(isAllowedConfigPath('config/game.config.json'), true);
assert.equal(isAllowedConfigPath('/config/difficulty.config.json'), true);
assert.equal(isAllowedConfigPath('data\\items\\shop.json'), true);
assert.equal(isAllowedConfigPath('../package.json'), false);
assert.equal(isAllowedConfigPath('src/core/Game.js'), false);
assert.equal(normalizeConfigPath('/data\\items\\items.json '), 'data/items/items.json');
assert.equal(getConfigMeta('config/game.config.json')?.group, 'Game & Economy');

// 2. Verify all 20 registered files exist on disk and are valid JSON
for (const entry of ADMIN_CONFIG_FILES) {
  const full = path.resolve(ROOT_DIR, entry.path);
  const raw = await fs.readFile(full, 'utf-8');
  const parsed = JSON.parse(raw);
  assert.ok(parsed && typeof parsed === 'object', `${entry.path} must parse to object/array`);
  assert.ok(prettyJson(parsed).endsWith('\n'));
}

// 3. Immutable deep update & typed scalar coercion
const sample = { a: { b: 10 }, list: [{ price: 25 }] };
const updated = setValueAtPath(sample, ['list', 0, 'price'], 42);
assert.equal(sample.list[0].price, 25);
assert.equal(updated.list[0].price, 42);
assert.equal(coerceScalarValue('12.5', 1), 12.5);
assert.equal(coerceScalarValue('bad', 99), 99);
assert.equal(coerceScalarValue('', null), null);
assert.equal(coerceScalarValue('true', true), true);

// 4. Difficulty config JSON integration
assert.equal(DIFFICULTY_LEVELS.normal.shopPriceMult, 1.0);
assert.equal(DIFFICULTY_LEVELS.medium.shopPriceMult, 1.25);
assert.equal(DIFFICULTY_LEVELS.high.startCoins, 80);
assert.equal(getDifficultyShopPrice({ id: 'tractor', price: 380 }, 'high'), 570);
assert.equal(getDifficultyUpgradeCost(500, 'medium'), 625);
assert.equal(defaultConfigManager.get('difficulty', 'high.enemyHealthMult'), 1.65);

console.log('ALL ADMIN CONFIG STUDIO TESTS PASSED:', {
  configFiles: ADMIN_CONFIG_FILES.length,
  groups: [...new Set(ADMIN_CONFIG_FILES.map((f) => f.group))],
});
