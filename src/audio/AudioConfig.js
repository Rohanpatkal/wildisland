/**
 * Centralized audio configuration, volume defaults, and 78 verified CC0 sound cues.
 */

export const AUDIO_DEFAULTS = {
  master: 0.85,
  music: 0.35,
  sfx: 0.9,
  environment: 0.65,
  muted: false,
};

export function clamp01(value, fallback = 1) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.min(1, n));
}

export function computeChannelGain(channels, bus = 'sfx') {
  if (!channels || channels.muted) return 0;
  const master = clamp01(channels.master, AUDIO_DEFAULTS.master);
  const sub =
    bus === 'music'
      ? clamp01(channels.music, AUDIO_DEFAULTS.music)
      : bus === 'environment'
        ? clamp01(channels.environment, AUDIO_DEFAULTS.environment)
        : clamp01(channels.sfx, AUDIO_DEFAULTS.sfx);
  return clamp01(master * sub, 0);
}

/**
 * Full registry of curated CC0 audio assets under `public/audio/`.
 * Tier: 'essential' preloads softly on first gesture; 'lazy' loads on first playback request.
 */
export const AUDIO_MANIFEST = {
  // --- Environment ---
  env_ocean_waves: { url: './audio/env/ocean_waves.ogg', bus: 'environment', volume: 0.34, loop: true, tier: 'essential' },
  env_wind_island: { url: './audio/env/wind_island.ogg', bus: 'environment', volume: 0.22, loop: true, tier: 'essential' },
  env_birds_day: { url: './audio/env/birds_day.mp3', bus: 'environment', volume: 0.22, minGapMs: 4000, tier: 'lazy' },
  env_crickets_night: { url: './audio/env/crickets_night.mp3', bus: 'environment', volume: 0.26, loop: true, tier: 'lazy' },
  env_leaves_rustle: { url: './audio/env/leaves_rustle.ogg', bus: 'environment', volume: 0.48, pitchVar: 0.14, minGapMs: 1800, tier: 'lazy' },
  env_water_oasis: { url: './audio/env/water_oasis.ogg', bus: 'environment', volume: 0.35, loop: true, refDistance: 4, maxDistance: 22, tier: 'lazy' },
  env_lava_sizzle: { url: './audio/env/lava_sizzle.ogg', bus: 'environment', volume: 0.42, loop: true, refDistance: 6, maxDistance: 36, tier: 'lazy' },
  env_underwater: { url: './audio/env/underwater_bubbles.ogg', bus: 'environment', volume: 0.42, loop: true, tier: 'lazy' },
  env_music_chill: { url: './audio/music/island_chill.ogg', bus: 'music', volume: 0.26, loop: true, tier: 'lazy' },
  music_day: { url: './audio/music/island_day.ogg', bus: 'music', volume: 0.24, loop: true, tier: 'lazy' },
  music_night: { url: './audio/music/night_calm.ogg', bus: 'music', volume: 0.2, loop: true, tier: 'lazy' },
  music_combat: { url: './audio/music/combat_raid.mp3', bus: 'music', volume: 0.26, loop: true, tier: 'lazy' },

  // --- Player ---
  step_grass: { url: './audio/player/step_grass.ogg', bus: 'sfx', volume: 0.44, pitchVar: 0.1, minGapMs: 170, tier: 'essential' },
  step_sand: { url: './audio/player/step_sand.ogg', bus: 'sfx', volume: 0.42, pitchVar: 0.1, minGapMs: 170, tier: 'essential' },
  step_stone: { url: './audio/player/step_stone.ogg', bus: 'sfx', volume: 0.32, pitchVar: 0.08, minGapMs: 170, tier: 'essential' },
  step_wood: { url: './audio/player/step_wood.ogg', bus: 'sfx', volume: 0.34, pitchVar: 0.08, minGapMs: 170, tier: 'essential' },
  player_jump: { url: './audio/player/jump.wav', bus: 'sfx', volume: 0.32, pitchVar: 0.08, minGapMs: 180, tier: 'essential' },
  player_land: { url: './audio/player/land.ogg', bus: 'sfx', volume: 0.62, pitchVar: 0.08, minGapMs: 150, tier: 'essential' },
  player_swim: { url: './audio/player/swim.ogg', bus: 'sfx', volume: 0.32, pitchVar: 0.12, minGapMs: 360, tier: 'lazy' },
  player_drown_gasp: { url: './audio/player/drown_gasp.wav', bus: 'sfx', volume: 0.48, pitchVar: 0.06, minGapMs: 800, tier: 'lazy' },
  player_eat: { url: './audio/player/eat.wav', bus: 'sfx', volume: 0.42, pitchVar: 0.08, minGapMs: 250, tier: 'lazy' },
  player_consume_drink: { url: './audio/player/drink.wav', bus: 'sfx', volume: 0.44, pitchVar: 0.06, minGapMs: 250, tier: 'lazy' },
  player_heal: { url: './audio/player/heal.wav', bus: 'sfx', volume: 0.44, minGapMs: 250, tier: 'lazy' },
  gather_wood: { url: './audio/player/gather_wood.ogg', bus: 'sfx', volume: 0.54, pitchVar: 0.1, minGapMs: 75, tier: 'essential' },
  gather_stone: { url: './audio/player/gather_stone.ogg', bus: 'sfx', volume: 0.54, pitchVar: 0.1, minGapMs: 75, tier: 'essential' },
  player_hurt: { url: './audio/player/hurt.wav', bus: 'sfx', volume: 0.48, pitchVar: 0.08, minGapMs: 160, tier: 'essential' },
  player_death: { url: './audio/player/death.wav', bus: 'sfx', volume: 0.52, minGapMs: 400, tier: 'lazy' },
  player_respawn: { url: './audio/player/respawn.ogg', bus: 'sfx', volume: 0.46, minGapMs: 400, tier: 'lazy' },

  // --- Vehicles & Farming ---
  veh_engine_start: { url: './audio/vehicle/engine_start.ogg', bus: 'sfx', volume: 0.46, minGapMs: 300, tier: 'lazy' },
  veh_engine_stop: { url: './audio/vehicle/engine_stop.ogg', bus: 'sfx', volume: 0.42, minGapMs: 300, tier: 'lazy' },
  veh_buggy_loop: { url: './audio/vehicle/buggy_loop.ogg', bus: 'sfx', volume: 0.28, loop: true, tier: 'lazy' },
  veh_tractor_loop: { url: './audio/vehicle/tractor_loop.ogg', bus: 'sfx', volume: 0.28, loop: true, tier: 'lazy' },
  veh_harvester_loop: { url: './audio/vehicle/harvester_loop.ogg', bus: 'sfx', volume: 0.30, loop: true, tier: 'lazy' },
  veh_tank_loop: { url: './audio/vehicle/tank_loop.ogg', bus: 'sfx', volume: 0.32, loop: true, tier: 'lazy' },
  veh_tire_dirt: { url: './audio/vehicle/tire_dirt.ogg', bus: 'sfx', volume: 0.18, loop: true, tier: 'lazy' },
  veh_refuel: { url: './audio/vehicle/refuel.ogg', bus: 'sfx', volume: 0.46, minGapMs: 180, tier: 'lazy' },
  veh_repair: { url: './audio/vehicle/repair.ogg', bus: 'sfx', volume: 0.48, pitchVar: 0.08, minGapMs: 220, tier: 'lazy' },
  farm_hitch_attach: { url: './audio/farm/hitch_attach.ogg', bus: 'sfx', volume: 0.46, minGapMs: 150, tier: 'lazy' },
  farm_plow_soil: { url: './audio/farm/plow_soil.ogg', bus: 'sfx', volume: 0.38, pitchVar: 0.1, minGapMs: 210, tier: 'lazy' },
  farm_seeder_click: { url: './audio/farm/seeder_click.wav', bus: 'sfx', volume: 0.36, pitchVar: 0.1, minGapMs: 180, tier: 'lazy' },
  farm_water_spray: { url: './audio/farm/water_spray.ogg', bus: 'sfx', volume: 0.36, pitchVar: 0.08, minGapMs: 240, tier: 'lazy' },
  farm_harvester_reel: { url: './audio/farm/harvester_reel.ogg', bus: 'sfx', volume: 0.38, pitchVar: 0.1, minGapMs: 200, tier: 'lazy' },
  sand_collector_loop: { url: './audio/farm/sand_collector_loop.ogg', bus: 'environment', volume: 0.38, loop: true, refDistance: 5, maxDistance: 26, tier: 'lazy' },
  sand_collector_upgrade: { url: './audio/farm/sand_collector_upgrade.ogg', bus: 'sfx', volume: 0.52, minGapMs: 240, tier: 'lazy' },

  // --- Combat ---
  wep_rifle_shot: { url: './audio/combat/rifle_shot.wav', bus: 'sfx', volume: 0.42, pitchVar: 0.06, minGapMs: 55, maxVoices: 5, refDistance: 8, maxDistance: 65, tier: 'essential' },
  wep_pistol_shot: { url: './audio/combat/pistol_shot.wav', bus: 'sfx', volume: 0.44, pitchVar: 0.07, minGapMs: 65, maxVoices: 4, refDistance: 7, maxDistance: 55, tier: 'essential' },
  wep_tank_cannon: { url: './audio/combat/tank_cannon.mp3', bus: 'sfx', volume: 0.65, pitchVar: 0.04, minGapMs: 180, maxVoices: 3, refDistance: 12, maxDistance: 90, tier: 'lazy' },
  wep_reload: { url: './audio/combat/reload.mp3', bus: 'sfx', volume: 0.48, minGapMs: 250, tier: 'essential' },
  wep_empty_click: { url: './audio/combat/empty_click.wav', bus: 'sfx', volume: 0.62, minGapMs: 140, tier: 'essential' },
  wep_impact_metal: { url: './audio/combat/impact_metal.ogg', bus: 'sfx', volume: 0.42, pitchVar: 0.1, minGapMs: 60, maxVoices: 4, refDistance: 5, maxDistance: 40, tier: 'lazy' },
  wep_impact_wood: { url: './audio/combat/impact_wood.ogg', bus: 'sfx', volume: 0.44, pitchVar: 0.1, minGapMs: 60, maxVoices: 4, refDistance: 5, maxDistance: 40, tier: 'lazy' },
  wep_impact_stone: { url: './audio/combat/impact_stone.ogg', bus: 'sfx', volume: 0.44, pitchVar: 0.1, minGapMs: 60, maxVoices: 4, refDistance: 5, maxDistance: 40, tier: 'lazy' },
  melee_swing: { url: './audio/combat/melee_swing.ogg', bus: 'sfx', volume: 0.4, pitchVar: 0.1, minGapMs: 110, tier: 'essential' },
  combat_explosion: { url: './audio/combat/explosion.ogg', bus: 'sfx', volume: 0.72, pitchVar: 0.05, minGapMs: 100, maxVoices: 4, refDistance: 10, maxDistance: 75, tier: 'lazy' },
  combat_fuse_hiss: { url: './audio/combat/fuse_hiss.ogg', bus: 'sfx', volume: 0.45, minGapMs: 160, refDistance: 6, maxDistance: 35, tier: 'lazy' },
  combat_arrow_shoot: { url: './audio/combat/arrow_shoot.ogg', bus: 'sfx', volume: 0.38, pitchVar: 0.1, minGapMs: 90, refDistance: 6, maxDistance: 40, tier: 'lazy' },
  combat_arrow_hit: { url: './audio/combat/arrow_hit.ogg', bus: 'sfx', volume: 0.42, pitchVar: 0.08, minGapMs: 80, refDistance: 5, maxDistance: 35, tier: 'lazy' },

  // --- Enemies & Pirates ---
  zombie_idle_groan: { url: './audio/enemy/zombie_idle.wav', bus: 'sfx', volume: 0.32, pitchVar: 0.12, minGapMs: 900, maxVoices: 2, refDistance: 5, maxDistance: 32, tier: 'lazy' },
  zombie_aggro_growl: { url: './audio/enemy/zombie_growl.wav', bus: 'sfx', volume: 0.46, pitchVar: 0.1, minGapMs: 500, maxVoices: 3, refDistance: 7, maxDistance: 45, tier: 'lazy' },
  zombie_attack: { url: './audio/enemy/zombie_attack.wav', bus: 'sfx', volume: 0.44, pitchVar: 0.1, minGapMs: 180, maxVoices: 3, refDistance: 5, maxDistance: 34, tier: 'lazy' },
  zombie_boss_telegraph: { url: './audio/enemy/boss_roar.wav', bus: 'sfx', volume: 0.65, pitchVar: 0.04, minGapMs: 600, maxVoices: 2, refDistance: 10, maxDistance: 65, tier: 'lazy' },
  zombie_boss_slam: { url: './audio/enemy/boss_slam.ogg', bus: 'sfx', volume: 0.66, pitchVar: 0.05, minGapMs: 250, maxVoices: 2, refDistance: 10, maxDistance: 65, tier: 'lazy' },
  zombie_hit: { url: './audio/enemy/zombie_hit.ogg', bus: 'sfx', volume: 0.44, pitchVar: 0.1, minGapMs: 55, maxVoices: 4, refDistance: 6, maxDistance: 42, tier: 'essential' },
  zombie_death: { url: './audio/enemy/zombie_death.wav', bus: 'sfx', volume: 0.48, pitchVar: 0.08, minGapMs: 90, maxVoices: 3, refDistance: 7, maxDistance: 48, tier: 'lazy' },
  pirate_raid_horn: { url: './audio/enemy/pirate_horn.ogg', bus: 'sfx', volume: 0.56, minGapMs: 1000, tier: 'lazy' },
  pirate_ship_creak: { url: './audio/enemy/pirate_ship_creak.ogg', bus: 'environment', volume: 0.36, pitchVar: 0.1, minGapMs: 1200, maxVoices: 2, refDistance: 9, maxDistance: 55, tier: 'lazy' },
  pirate_landing_shout: { url: './audio/enemy/pirate_shout.wav', bus: 'sfx', volume: 0.52, pitchVar: 0.08, minGapMs: 700, maxVoices: 2, refDistance: 8, maxDistance: 50, tier: 'lazy' },
  pirate_sword_attack: { url: './audio/enemy/pirate_sword.ogg', bus: 'sfx', volume: 0.46, pitchVar: 0.1, minGapMs: 140, maxVoices: 3, refDistance: 5, maxDistance: 36, tier: 'lazy' },
  pirate_hit: { url: './audio/enemy/pirate_hit.wav', bus: 'sfx', volume: 0.42, pitchVar: 0.1, minGapMs: 70, maxVoices: 4, refDistance: 6, maxDistance: 42, tier: 'lazy' },
  pirate_death: { url: './audio/enemy/pirate_death.wav', bus: 'sfx', volume: 0.48, pitchVar: 0.08, minGapMs: 120, maxVoices: 3, refDistance: 7, maxDistance: 48, tier: 'lazy' },

  // --- UI ---
  ui_click: { url: './audio/ui/click.wav', bus: 'sfx', volume: 0.36, pitchVar: 0.04, minGapMs: 45, tier: 'essential' },
  ui_menu_open: { url: './audio/ui/menu_open.wav', bus: 'sfx', volume: 0.38, minGapMs: 80, tier: 'essential' },
  ui_menu_close: { url: './audio/ui/menu_close.wav', bus: 'sfx', volume: 0.36, minGapMs: 80, tier: 'essential' },
  ui_inv_swap: { url: './audio/ui/inv_swap.wav', bus: 'sfx', volume: 0.68, pitchVar: 0.06, minGapMs: 50, tier: 'lazy' },
  ui_item_pickup: { url: './audio/ui/item_pickup.wav', bus: 'sfx', volume: 0.44, pitchVar: 0.08, minGapMs: 55, tier: 'essential' },
  ui_item_drop: { url: './audio/ui/item_drop.wav', bus: 'sfx', volume: 0.4, pitchVar: 0.08, minGapMs: 75, tier: 'lazy' },
  ui_craft_build: { url: './audio/ui/craft_build.ogg', bus: 'sfx', volume: 0.46, pitchVar: 0.08, minGapMs: 80, tier: 'lazy' },
  ui_buy_success: { url: './audio/ui/buy_success.wav', bus: 'sfx', volume: 0.46, minGapMs: 90, tier: 'essential' },
  ui_buy_fail: { url: './audio/ui/buy_fail.wav', bus: 'sfx', volume: 0.36, minGapMs: 120, tier: 'essential' },
  ui_notify: { url: './audio/ui/notify.ogg', bus: 'sfx', volume: 0.42, minGapMs: 250, tier: 'lazy' },
  ui_save_load: { url: './audio/ui/save_load.wav', bus: 'sfx', volume: 0.44, minGapMs: 250, tier: 'lazy' },
};
