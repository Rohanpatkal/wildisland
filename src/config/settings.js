export const GAME_SETTINGS = {
  world: {
    islandRadius: 27,
    beachWidth: 5.5,
    oceanRadius: 260,
    oceanLevel: -0.26,
    swimBoundary: 95,
    playBoundary: 29.8,
    skyColor: 0x87ceeb,
    fogNear: 65,
    fogFar: 250,
  },
  player: {
    moveSpeed: 9,
    swimSpeed: 5.4,
    sprintMultiplier: 1.45,
    jumpSpeed: 9.5,
    gravity: 24,
    radius: 0.6,
    maxHealth: 100,
    maxEnergy: 100,
    maxOxygen: 100,
    oxygenDrainPerSec: 11,
    oxygenRegenPerSec: 28,
    drownDamagePerSec: 14,
    startEnergy: 25,
    boostDecayPerSec: 1.25,
    startPosition: { x: 0, y: 0, z: 0 },
  },
  inventory: {
    hotbarSize: 9,
    backpackSize: 27,
  },
  camera: {
    distance: 4.6,
    minDistance: 2.8,
    maxDistance: 14,
    defaultPitch: 0.18,
    minPitch: -1.25,
    maxPitch: 1.25,
    targetHeight: 1.48,
    rotateSpeed: 2.0,
    mouseSensitivity: 0.0022,
    freeLookReturnSpeed: 12,
    followSmoothness: 16,
  },
  accessibility: {
    reducedMotion: false,
    highContrast: false,
  },
  tuning: {
    tractorSpeed: 4.6,
    buggySpeed: 20,
    tankSpeed: 13,
    wheatGrowthSeconds: 240,
    treeGrowthSeconds: 300,
    zombieMinDelayMin: 5,
    zombieMaxDelayMin: 15,
    zombieWaveSeconds: 120,
  },
};

/**
 * Clamps an (x, z) position inside a circular island radius.
 */
export function clampToIsland(x, z, maxRadius) {
  const dist = Math.hypot(x, z);
  if (dist > maxRadius && dist > 0.0001) {
    const scale = maxRadius / dist;
    return { x: x * scale, z: z * scale };
  }
  return { x, z };
}
