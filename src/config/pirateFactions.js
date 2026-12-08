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

export const PIRATE_ROLES = {
  scout: {
    id: 'scout',
    label: 'Scout',
    maxHealth: 75,
    speed: 5.1,
    damage: 9,
    detectRange: 30,
    attackRange: 1.75,
    scale: 0.96,
  },
  looter: {
    id: 'looter',
    label: 'Looter',
    maxHealth: 90,
    speed: 4.3,
    damage: 8,
    detectRange: 20,
    attackRange: 1.7,
    carryCapacity: 6,
    scale: 1.0,
  },
  fighter: {
    id: 'fighter',
    label: 'Fighter',
    maxHealth: 110,
    speed: 4.45,
    damage: 14,
    detectRange: 32,
    attackRange: 1.9,
    scale: 1.04,
  },
  guard: {
    id: 'guard',
    label: 'Guard',
    maxHealth: 130,
    speed: 4.1,
    damage: 13,
    detectRange: 24,
    attackRange: 1.95,
    scale: 1.08,
  },
  captain: {
    id: 'captain',
    label: 'Captain',
    maxHealth: 190,
    speed: 4.6,
    damage: 18,
    detectRange: 34,
    attackRange: 2.1,
    scale: 1.18,
    hasHat: true,
  },
};

export const PIRATE_FACTIONS = {
  coastal_raiders: {
    id: 'coastal_raiders',
    tier: 1,
    name: 'Coastal Raiders',
    difficulty: 'Easy',
    shipModel: 'pirateBoatSmall',
    landingBoatModel: 'pirateBoatSmall',
    flagLabel: 'Red Skull Flag',
    flagCss: '#dc2626',
    flagBgHex: 0xdc2626,
    flagSkullHex: 0xf8fafc,
    sailPrimaryHex: 0x7f1d1d,
    clothHex: 0xdc2626,
    minPower: 0,
    shipSpeed: 4.5,
    spawnDist: 86,
    dockOffset: 3.4,
    cannonEnabled: false,
    cannonInterval: 0,
    cannonDamage: 0,
    crewCount: [3, 4],
    rolesPool: ['scout', 'looter', 'fighter'],
    maxLootSteal: 6,
    raidDuration: 95,
    rewards: {
      coins: [50, 80],
      wood: [5, 9],
      stone: [4, 7],
      crop: [2, 5],
      ammo9: 10,
    },
  },
  black_tide: {
    id: 'black_tide',
    tier: 2,
    name: 'Black Tide Pirates',
    difficulty: 'Medium',
    shipModel: 'pirateShipMedium',
    landingBoatModel: 'pirateBoatSmall',
    flagLabel: 'Dark Blue & Black Flag',
    flagCss: '#1d4ed8',
    flagBgHex: 0x1e3a8a,
    flagSkullHex: 0xe2e8f0,
    sailPrimaryHex: 0x172554,
    clothHex: 0x1d4ed8,
    minPower: 25,
    shipSpeed: 5.0,
    spawnDist: 98,
    dockOffset: 8.5,
    cannonEnabled: true,
    cannonInterval: 7.5,
    cannonDamage: 10,
    crewCount: [5, 6],
    rolesPool: ['scout', 'looter', 'fighter', 'guard', 'captain'],
    maxLootSteal: 10,
    raidDuration: 115,
    rewards: {
      coins: [95, 145],
      wood: [8, 14],
      stone: [7, 12],
      gold: [2, 4],
      crop: [4, 8],
      ammo556: 18,
    },
  },
  blood_skull: {
    id: 'blood_skull',
    tier: 3,
    name: 'Blood Skull Pirates',
    difficulty: 'Hard',
    shipModel: 'pirateWarshipLarge',
    landingBoatModel: 'pirateBoatSmall',
    flagLabel: 'Blood Red & Black Flag',
    flagCss: '#991b1b',
    flagBgHex: 0x991b1b,
    flagSkullHex: 0xfef2f2,
    sailPrimaryHex: 0x18181b,
    clothHex: 0x991b1b,
    minPower: 60,
    shipSpeed: 5.4,
    spawnDist: 108,
    dockOffset: 13.5,
    cannonEnabled: true,
    cannonInterval: 5.6,
    cannonDamage: 14,
    crewCount: [6, 8],
    rolesPool: ['scout', 'looter', 'fighter', 'guard', 'captain'],
    maxLootSteal: 14,
    raidDuration: 130,
    rewards: {
      coins: [165, 240],
      wood: [12, 18],
      stone: [10, 15],
      gold: [4, 8],
      crop: [6, 11],
      ammo556: 30,
      ammo9: 15,
      medkit: 1,
    },
  },
  legendary: {
    id: 'legendary',
    tier: 4,
    name: 'Legendary Pirates',
    difficulty: 'Boss',
    shipModel: 'pirateWarshipLarge',
    landingBoatModel: 'pirateBoatSmall',
    flagLabel: 'Purple Skull Flag',
    flagCss: '#7e22ce',
    flagBgHex: 0x6b21a8,
    flagSkullHex: 0xfef08a,
    sailPrimaryHex: 0x3b0764,
    clothHex: 0x7e22ce,
    minPower: 100,
    shipSpeed: 5.8,
    spawnDist: 116,
    dockOffset: 14.5,
    cannonEnabled: true,
    cannonInterval: 4.5,
    cannonDamage: 18,
    crewCount: [8, 10],
    rolesPool: ['scout', 'looter', 'guard', 'fighter', 'fighter', 'captain'],
    maxLootSteal: 18,
    raidDuration: 150,
    rewards: {
      coins: [260, 360],
      wood: [18, 26],
      stone: [14, 20],
      gold: [7, 12],
      crop: [8, 14],
      ammo556: 45,
      medkit: 1,
      blueprint: 'Corsair Hunter Emblem',
    },
  },
};

export const PIRATE_RAID_CONFIG = {
  initialDelaySeconds: 165,
  cooldownMinSeconds: 150,
  cooldownMaxSeconds: 230,
  detectionSeconds: 14,
  warningSeconds: 12,
  lootStealInterval: 3.5,
};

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
  // Bias mostly toward highest eligible faction while keeping occasional lighter raids
  if (eligible.length > 1 && Math.random() < 0.25) {
    return eligible[1];
  }
  return eligible[0];
}
