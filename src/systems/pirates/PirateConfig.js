import { defaultConfigManager } from '../../core/ConfigManager.js';
import { defaultDataRegistry } from '../../core/DataRegistry.js';
import { parseHexColor } from '../../lib/MathUtils.js';

export const RAID_STATES = [
  'Idle',
  'Detection',
  'Warning',
  'Approaching',
  'Landing',
  'Invasion',
  'Looting',
  'Combat',
  'Escape',
  'Defeat',
  'Cooldown',
];

export const PIRATE_ROLES = defaultDataRegistry.getAll('pirateRoles');

function hydrateFactionColors(rawFactions) {
  const out = {};
  for (const [id, spec] of Object.entries(rawFactions || {})) {
    out[id] = {
      ...spec,
      flagBgHex: parseHexColor(spec.flagBgHex, 0xdc2626),
      flagSkullHex: parseHexColor(spec.flagSkullHex, 0xf8fafc),
      sailPrimaryHex: parseHexColor(spec.sailPrimaryHex, 0x7f1d1d),
      clothHex: parseHexColor(spec.clothHex, 0xdc2626),
    };
  }
  return out;
}

export const PIRATE_FACTIONS = hydrateFactionColors(defaultDataRegistry.getAll('pirateFactions'));
export const PIRATE_RAID_CONFIG = defaultConfigManager.getDomain('pirates');

/**
 * Computes island development & player readiness score to scale pirate faction difficulty fairly.
 */
export function computeIslandDevelopmentScore({
  coins = 0,
  storedTotal = 0,
  defenseCount = 0,
  raidsCleared = 0,
  hasWatchtower = false,
  hasTank = false,
  hasRifle = false,
} = {}) {
  let score = 0;
  score += Math.min(35, Math.floor(coins / 40));
  score += Math.min(25, Math.floor(storedTotal / 8));
  score += Math.min(20, defenseCount * 3);
  score += raidsCleared * 16;
  if (hasWatchtower) score += 12;
  if (hasTank) score += 22;
  if (hasRifle) score += 10;
  return score;
}

/**
 * Picks an appropriate faction tier for the island's progression score.
 */
export function selectFactionForProgression(devScore = 0, preferredFactionId = null) {
  if (preferredFactionId && PIRATE_FACTIONS[preferredFactionId]) {
    return PIRATE_FACTIONS[preferredFactionId];
  }
  const ordered = [
    PIRATE_FACTIONS.legendary,
    PIRATE_FACTIONS.blood_skull,
    PIRATE_FACTIONS.black_tide,
    PIRATE_FACTIONS.coastal_raiders,
  ];
  const eligible = ordered.filter((f) => devScore >= f.minPower);
  if (eligible.length === 0) return PIRATE_FACTIONS.coastal_raiders;
  if (eligible.length > 1 && Math.random() < 0.25) {
    return eligible[1];
  }
  return eligible[0];
}
