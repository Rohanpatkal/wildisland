/**
 * Canonical registry of all editable JSON configuration & game data files
 * managed by the standalone WildLand Admin Studio.
 */
export const ADMIN_CONFIG_FILES = [
  {
    path: 'config/game.config.json',
    label: 'Core Game & Economy',
    icon: '🎮',
    group: 'Game & Economy',
    description: 'Starting coins, market shift interval, wheat/tree growth durations, wave intervals, and inventory capacity.',
  },
  {
    path: 'config/difficulty.config.json',
    label: 'Game Difficulty Levels',
    icon: '⚔️',
    group: 'Game & Economy',
    description: 'Normal, Medium, and High difficulty multipliers for shop prices, sell rates, enemy power, and starting coins.',
  },
  {
    path: 'data/items/shop.json',
    label: 'Store Catalog & Prices',
    icon: '🏪',
    group: 'Game & Economy',
    description: 'Sell market base values, store upgrade levels, categories, and every shop item price/unlock tier.',
  },
  {
    path: 'data/items/items.json',
    label: 'Items & Stack Caps',
    icon: '🎒',
    group: 'Game & Economy',
    description: 'Item icons, maxStack caps (5 per slot), healing/energy stats, and placeable tool metadata.',
  },
  {
    path: 'config/vehicles.config.json',
    label: 'Vehicles & Harvesters',
    icon: '🚜',
    group: 'Farming & Vehicles',
    description: 'Tractors, Harvesters (hopper capacity & cut swath), Off-Road Buggy, and Armored Tank specs.',
  },
  {
    path: 'config/farming.config.json',
    label: 'Farming & Implements',
    icon: '🌾',
    group: 'Farming & Vehicles',
    description: 'Plot dimensions, wheat growth duration, dust particle limit, and default implement capacity.',
  },
  {
    path: 'data/crops/wheat.json',
    label: 'Wheat Crop Stages',
    icon: '🌱',
    group: 'Farming & Vehicles',
    description: 'Wheat growth visual colors, row offsets, and stage scale curves.',
  },
  {
    path: 'data/resources/resources.json',
    label: 'Resource Nodes',
    icon: '🪨',
    group: 'Farming & Vehicles',
    description: 'Pine Trees, Stone Boulders, and Gold Ore health, drop counts, and required tools.',
  },
  {
    path: 'config/player.config.json',
    label: 'Player & Camera',
    icon: '🏃',
    group: 'Player & Combat',
    description: 'Movement, swimming, sprint, jump, gravity, spawn position, and 3rd-person camera tuning.',
  },
  {
    path: 'config/survival.config.json',
    label: 'Survival & Vitals',
    icon: '❤️',
    group: 'Player & Combat',
    description: 'Max health, energy, boost decay, oxygen drain/regen rates, and drowning damage.',
  },
  {
    path: 'data/items/weapons.json',
    label: 'Weapons & Ballistics',
    icon: '🔫',
    group: 'Player & Combat',
    description: 'Rifle, Pistol, and Tank cannon damage, fire rate, magazine capacity, and ammo type.',
  },
  {
    path: 'data/enemies/zombies.json',
    label: 'Zombie Archetypes',
    icon: '🧟',
    group: 'Player & Combat',
    description: 'Normal, Explosive Blast, and Archer zombie health, speeds, ranges, and attack damage.',
  },
  {
    path: 'config/pirates.config.json',
    label: 'Pirate Raid Timings',
    icon: '🏴‍☠️',
    group: 'Player & Combat',
    description: 'Initial raid delay, cooldown windows, warning countdowns, and loot steal interval.',
  },
  {
    path: 'data/pirates/factions.json',
    label: 'Pirate Factions & Ships',
    icon: '⛵',
    group: 'Player & Combat',
    description: 'Four pirate fleets, threat tiers, ship classes, rewards, and wave spawn weights.',
  },
  {
    path: 'data/pirates/roles.json',
    label: 'Pirate Crew Roles',
    icon: '🗡️',
    group: 'Player & Combat',
    description: 'Corsair, Bruiser, and Captain health, speed, melee/range stats, and coin drops.',
  },
  {
    path: 'config/world.config.json',
    label: 'Island & Ocean World',
    icon: '🏝️',
    group: 'World & Engine',
    description: 'Island radius, beach width, ocean level, swim/play boundaries, sky color, and fog distances.',
  },
  {
    path: 'config/building.config.json',
    label: 'Building & Grain Silo',
    icon: '🏛️',
    group: 'World & Engine',
    description: 'Storage capacity, placement preview size, and default Grain Silo spot.',
  },
  {
    path: 'config/graphics.config.json',
    label: 'Graphics Quality Presets',
    icon: '✨',
    group: 'World & Engine',
    description: 'Default quality tier, pixel ratio cap, shadow map resolution, and preset FOV/scaling.',
  },
  {
    path: 'config/performance.config.json',
    label: 'Performance & AI Culling',
    icon: '⚡',
    group: 'World & Engine',
    description: 'AI near/mid/far tick throttling, HP bar culling distance, particle cap, and spatial grid cell size.',
  },
  {
    path: 'config/ui.config.json',
    label: 'HUD, Store & Touch UI',
    icon: '📱',
    group: 'World & Engine',
    description: 'Store tabs/categories, confirm threshold, HUD behavior, and mobile touch targets.',
  },
];

const ALLOWED_SET = new Set(ADMIN_CONFIG_FILES.map((f) => f.path));

export function normalizeConfigPath(filePath) {
  return String(filePath || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .trim();
}

export function isAllowedConfigPath(filePath) {
  return ALLOWED_SET.has(normalizeConfigPath(filePath));
}

export function getConfigMeta(filePath) {
  const norm = normalizeConfigPath(filePath);
  return ADMIN_CONFIG_FILES.find((f) => f.path === norm) || null;
}

export function prettyJson(data) {
  return `${JSON.stringify(data, null, 2)}\n`;
}

/**
 * Immutably updates a nested object/array value along `segments`.
 * @param {*} root
 * @param {Array<string|number>} segments
 * @param {*} nextValue
 * @returns {*}
 */
export function setValueAtPath(root, segments, nextValue) {
  if (!Array.isArray(segments) || segments.length === 0) return nextValue;
  const [head, ...rest] = segments;
  if (Array.isArray(root)) {
    const idx = Number(head);
    const copy = root.slice();
    copy[idx] = setValueAtPath(copy[idx], rest, nextValue);
    return copy;
  }
  const base = root && typeof root === 'object' ? root : {};
  return {
    ...base,
    [head]: setValueAtPath(base[head], rest, nextValue),
  };
}

/**
 * Parses a form input string back into a typed scalar preserving `templateValue` type.
 * @param {*} raw
 * @param {*} templateValue
 * @returns {*}
 */
export function coerceScalarValue(raw, templateValue) {
  if (typeof templateValue === 'boolean') {
    return Boolean(raw);
  }
  if (typeof templateValue === 'number') {
    const num = Number(raw);
    return Number.isFinite(num) ? num : templateValue;
  }
  if (templateValue === null) {
    const trimmed = String(raw ?? '').trim();
    if (!trimmed || trimmed.toLowerCase() === 'null') return null;
    const asNum = Number(trimmed);
    return Number.isFinite(asNum) ? asNum : trimmed;
  }
  return String(raw ?? '');
}
