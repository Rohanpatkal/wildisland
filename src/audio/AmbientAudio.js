import { computeChannelGain } from './AudioConfig.js';

/**
 * Manages spatial & time-of-day island ambience: coastal waves, island wind, day birds,
 * night crickets, oasis water, volcano lava sizzle, underwater bubbles, and optional island music.
 */
export class AmbientAudio {
  constructor(manager) {
    this.manager = manager;
    this._birdTimer = 4.5;
    this._leafTimer = 7.0;
    this._oceanPos = { x: 0, y: 0, z: 0 };
    this._oasisPos = { x: -16, y: 0, z: -13.5 };
    this._volcanoPos = { x: 54, y: 1.5, z: -16 };
  }

  update(dt, {
    playerPos = null,
    underwater = false,
    worldClockMinutes = 480,
    stormBlend = 0,
    pirateRaidActive = false,
    islandRadius = 30,
    oasisSpot = null,
    volcanoSpot = null,
    paused = false,
  } = {}) {
    if (!this.manager || paused) {
      this.manager?.updateLoop('amb_ocean', 'env_ocean_waves', { active: false });
      this.manager?.updateLoop('amb_wind', 'env_wind_island', { active: false });
      this.manager?.updateLoop('amb_crickets', 'env_crickets_night', { active: false });
      this.manager?.updateLoop('amb_underwater', 'env_underwater', { active: false });
      this.manager?.updateLoop('amb_oasis', 'env_water_oasis', { active: false });
      this.manager?.updateLoop('amb_lava', 'env_lava_sizzle', { active: false });
      this.manager?.updateLoop('amb_music_day', 'music_day', { active: false });
      this.manager?.updateLoop('amb_music_night', 'music_night', { active: false });
      this.manager?.updateLoop('amb_music_combat', 'music_combat', { active: false });
      return;
    }

    const px = playerPos?.x || 0;
    const py = playerPos?.y || 0;
    const pz = playerPos?.z || 0;
    const distCenter = Math.hypot(px, pz);

    // 1. Underwater ambience overrides surface birds/wind when submerged
    this.manager.updateLoop('amb_underwater', 'env_underwater', {
      active: Boolean(underwater),
      gainScale: underwater ? 1.0 : 0,
      pitchScale: 0.96,
    });

    // 2. Ocean surf stronger near coastline & shallow beach
    const shoreDist = Math.abs(distCenter - Math.max(12, islandRadius - 2));
    const oceanGain = underwater ? 0.25 : Math.max(0.28, Math.min(1.0, 1.0 - shoreDist / 34));
    this.manager.updateLoop('amb_ocean', 'env_ocean_waves', {
      active: true,
      gainScale: oceanGain * (1 + stormBlend * 0.22),
      pitchScale: 0.96 + stormBlend * 0.08,
    });

    // 3. Island wind intensifies slightly with height (Watchtower) & storm waves
    const heightBoost = Math.min(0.45, Math.max(0, py * 0.08));
    this.manager.updateLoop('amb_wind', 'env_wind_island', {
      active: !underwater,
      gainScale: (0.45 + heightBoost + stormBlend * 0.45),
      pitchScale: 0.95 + stormBlend * 0.12,
    });

    // 4. Time-of-day creatures: birds during daylight, crickets at night
    const minsOfDay = ((Number(worldClockMinutes) || 480) % 1440 + 1440) % 1440;
    const isDay = minsOfDay >= 360 && minsOfDay <= 1080;
    const isNight = minsOfDay >= 1110 || minsOfDay <= 330;

    this.manager.updateLoop('amb_crickets', 'env_crickets_night', {
      active: !underwater && isNight && stormBlend < 0.5,
      gainScale: 0.72,
    });

    if (!underwater && isDay && stormBlend < 0.5) {
      this._birdTimer -= dt;
      if (this._birdTimer <= 0) {
        this._birdTimer = 6.5 + Math.random() * 8.5;
        this.manager.play('env_birds_day', { volumeScale: 0.75 });
      }
      this._leafTimer -= dt;
      if (this._leafTimer <= 0) {
        this._leafTimer = 9 + Math.random() * 9;
        this.manager.play('env_leaves_rustle', { volumeScale: 0.5 });
      }
    }

    // 5. Oasis water & Volcano lava positional loops (distance gated to skip far calculations)
    const oasis = oasisSpot || this._oasisPos;
    const dOasis = Math.hypot(px - oasis.x, pz - oasis.z);
    this.manager.updateLoop('amb_oasis', 'env_water_oasis', {
      active: !underwater && dOasis < 20,
      gainScale: Math.max(0, 1 - dOasis / 20),
      worldPos: oasis,
    });

    const volcano = volcanoSpot || this._volcanoPos;
    const dVolcano = Math.hypot(px - volcano.x, pz - volcano.z);
    this.manager.updateLoop('amb_lava', 'env_lava_sizzle', {
      active: !underwater && dVolcano < 34,
      gainScale: Math.max(0, 1 - dVolcano / 34),
      worldPos: volcano,
    });

    // 6. Adaptive soundtrack (Day Island / Night Survival / Wave & Pirate Raid Combat)
    const musicActive = computeChannelGain(this.manager.volumes, 'music') > 0.01;
    const combatMusic = Boolean(pirateRaidActive || stormBlend >= 0.4);
    const nightMusic = !combatMusic && isNight;
    const dayMusic = !combatMusic && !nightMusic;
    const duckScale = underwater ? 0.42 : 1.0;

    this.manager.updateLoop('amb_music_day', 'music_day', {
      active: musicActive && dayMusic,
      gainScale: duckScale,
    });
    this.manager.updateLoop('amb_music_night', 'music_night', {
      active: musicActive && nightMusic,
      gainScale: duckScale * 0.88,
    });
    this.manager.updateLoop('amb_music_combat', 'music_combat', {
      active: musicActive && combatMusic,
      gainScale: duckScale,
    });
  }
}
