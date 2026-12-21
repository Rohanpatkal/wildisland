# WildLand: Island Survival — Phase 1 Audio Audit & Proposed Sound Inventory

> **Scope**: Read-only Phase 1 architecture, performance, licensing-readiness, and gameplay feature audit performed prior to downloading external CC0/free assets or editing code.

---

## 1. Executive Summary of Existing Audio System

- **Audio Engine**: Procedural Web Audio API only in [src/core/SoundManager.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/core/SoundManager.js) (aliased as `AudioManager`). Zero `HTMLAudioElement` usage and zero `.mp3` / `.ogg` / `.wav` / `.webm` asset files exist in the repository.
- **Three.js Integration**: **None**. `THREE.AudioListener` and `THREE.PositionalAudio` are not attached to `Engine.camera` ([src/core/Engine.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/core/Engine.js)) or any world entity (`Zombie`, `Pirate`, `PirateShip`, `SandCollector`, `Vehicle`, `Tractor`, `Harvester`). All audio plays in flat non-spatial 2D stereo straight to `ctx.destination`.
- **Current SFX Count**: `13` procedural SFX methods + `1` continuous sawtooth engine oscillator (`updateEngineSound`) called across ~60+ direct `this.sound.*()` call sites in [src/core/Game.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/core/Game.js).
- **Duplicate / Unused Code**:
  - `SoundManager.bindEvents(eventManager)` subscribes to 7 `audio:*` EventManager topics (`audio:pickup`, `audio:shopBuy`, `audio:zombieHit`, `audio:zombieDeath`, `audio:playerHurt`, `audio:explosion`, `audio:cropHarvest`), **but `bindEvents` is never invoked anywhere in the codebase**; `Game.js` calls `this.sound.play*()` directly.
  - Several distinct game actions overload generic sounds:
    - `playClick(...)` is reused for UI clicks, planting wheat seeds, tilling restore, unlocking tractor horn, purchase fail buzz, building placement, and multiplayer chat pings.
    - `playChopWood()` is reused for tree chopping, fence damage/repair, and soil hoeing.
    - `playZombieHit()` / `playZombieDeath()` are reused for Pirate combat.
    - `playExplosion()` is reused for Zombie Boss Ground-Slam AoE.
    - `updateEngineSound(..., 'tractor')` is reused for Harvesters.
- **Volume & Persistence**:
  - Only a single ephemeral boolean toggle exists (`PauseModal.jsx` → `HUD.js` → `SoundManager.setMuted`), stored transiently in `UIStore.pause.muted` (`false` on every page reload).
  - [src/core/SettingsManager.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/core/SettingsManager.js) persists `graphics`, `sensitivity`, and `controls` under `wildland_user_settings_v1`, with **no `audio` category** (no Master, Music, SFX, or Environment volume sliders, and no persisted Mute toggle).
- **Mobile Autoplay & Performance Issues**:
  1. `_getCtx()` checks `navigator.userActivation.hasBeenActive` without global `pointerdown`/`touchstart`/`keydown` gesture unlockers + silent-buffer iOS Safari WebAudio unlock.
  2. Every SFX creates unpooled `OscillatorNode`/`GainNode`/`BiquadFilterNode` instances straight into `ctx.destination` without voice limits or channel master/submix buses (`master`, `music`, `sfx`, `environment`).
  3. `playShopBuy()` schedules its second note using `setTimeout(..., 65)` instead of Web Audio's sample-accurate `ctx.currentTime + 0.065`.
  4. `updateEngineSound()` keeps an idle oscillator alive once created, allocates an untracked local `BiquadFilterNode` not cleaned up on `dispose()`, and is invoked every frame (`Game.js:2963`) even while walking on foot.

---

## 2. Qwen MCP Audit Report (Phase 1)

| Field | Detail |
|---|---|
| **Qwen Available?** | Yes (`ollama v0.40.22` at `http://localhost:11434`, model `qwen2.5-coder:3b`) |
| **Delegated Tasks** | 1. `review_code_locally` on `SoundManager` Web Audio lifecycle, mobile unlock & cleanup<br>2. `ask_local_qwen` for duplicate audio patterns & submix bus architecture |
| **Qwen Output Summary** | Flagged node disposal gaps, un-unified destination routing, and recommended Master/Music/SFX/Environment submix buses + event deduplication. |
| **Gemini Validation & Corrections** | Rejected Qwen's false positive regarding `navigator.userActivation.hasBeenActive` (valid API; issue is iOS Safari missing `userActivation`) and rejected Tone.js dependency suggestion in favor of native Web Audio `GainNode` buses + Three.js `AudioListener`/`PositionalAudio` to keep `package.json` dependency-free. |

---

## 3. Gameplay Feature Verification (Exclusion of Non-Existent Features)

Per Phase 3 rules (*"Do not add sounds for features that do not exist in the actual game"*):

| Prompt Category Item | Exists in WildLand? | Audit Finding / Action |
|---|---|---|
| Rain & Thunder | **No** | `Engine.setAtmosphere(..., stormMix)` + `Game.stormBlend` only darken sky/ocean during Zombie Waves; zero rain particles or lightning strikes exist → **Excluded** |
| Waterfall | **No** | Island has calm Oasis water pool (`WATER_POOL_SPOT`) and Volcano lava streams entering ocean (boiling steam puffs), no waterfall → **Include ocean/oasis water + lava sizzle; exclude waterfall** |
| Drinking water | **No** | Player has Health + Boost Energy (via `energydrink`, `painkiller`), Oxygen (swimming), and Watering Can refills — no thirst bar → **Include Energy Drink / Consumable open/use, exclude drinking fountain/thirst** |
| Gear changes | **No** | Buggy, Tank, Tractors, and Harvesters use smooth continuous forward/reverse acceleration without discrete gearbox states → **Exclude gear shift clicks; drive continuous RPM/load pitch & rumble** |
| Pirate boat engine | **Partial / Sailboats + Landing Boats** | Pirate Factions 1–4 spawn wooden landing boats and sailing ships (`PirateShip.js`, `PirateManager.js`) → **Use wooden hull creak + ocean wake + pirate horn/bell** |
| Birds / Insects / Wind / Ocean / Waves / Day-Night / Volcano / Lava | **Yes** | Sky cycle (`worldClockMinutes`), coastal nature, trees, ocean shader, volcano lava streams (`VOLCANO_LAVA_ANGLES`), Sand Collector |

---

## 4. Proposed Complete Sound Inventory (`src/audio/` + `public/audio/`)

Target asset format: **Compact Web-Optimized `.ogg` / `.mp3` (< 120 KB per clip, CC0 / royalty-free verified)** with procedural Web Audio fallback if any clip fails to load on offline/restricted environments.

### A. Environment (`AmbientAudio.js` — Spatial & Time-of-Day Loops + One-Shots)
1. `env_ocean_waves` — Continuous looping ocean shore surf (spatial attenuation near coastline).
2. `env_wind_island` — Subtle open-island breeze loop (scales slightly with height / Watchtower altitude & wave `stormBlend`).
3. `env_birds_day` — Randomized sparse tropical bird chirps (`06:00–18:00`, disabled underwater & during active zombie storm).
4. `env_crickets_night` — Nighttime cricket/insect ambience (`18:30–05:30`).
5. `env_leaves_rustle` — Occasional soft palm/pine breeze rustle near trees.
6. `env_water_oasis` — Gentle lapping water near Oasis Pool / Watering Can refill.
7. `env_lava_sizzle` — 3D positional volcanic lava rumble + ocean steam hiss near Volcano Island.
8. `env_underwater` — Low-pass muffled underwater ambience loop when player head drops below ocean level (`player.underwater`).
9. `env_music_chill` *(Optional toggleable low-volume background island theme controlled by **Music Volume** slider)*.

### B. Player (`PlayerAudio.js`)
1. `step_grass` — Grass meadow footstep (with randomized `±8%` pitch).
2. `step_sand` — Beach & expanded sand shore footstep.
3. `step_stone` — Watchtower stone/volcano obsidian rock footstep.
4. `step_wood` — Wooden dock deck footstep.
5. `player_jump` — Light jump exhale/cloth jump.
6. `player_land` — Surface landing thud.
7. `player_swim` — Water stroke splash while `inDeepWater` & moving.
8. `player_drown_gasp` — Low-oxygen warning gasp / damage splash.
9. `player_eat` — Eating Wheat Harvest (`crop`).
10. `player_consume_drink` — Energy Drink / Painkiller use.
11. `player_heal` — Bandage / First Aid Kit / Med Kit application.
12. `gather_wood` — Axe chop & Wood/Sapling collect.
13. `gather_stone` — Pickaxe rock strike & Gold/Stone collect.
14. `player_hurt` — Player damage grunt/impact.
15. `player_death` — Elimination / knockout cue.
16. `player_respawn` — Revive shimmer cue.

### C. Vehicles & Farming (`VehicleAudio.js` & `FarmingAudio.js`)
1. `veh_engine_start` — Ignition crank start when boarding (`F`).
2. `veh_engine_stop` — Engine shutoff winding down when exiting (`F`/`Q`) or pausing.
3. `veh_buggy_loop` — Buggy petrol engine loop (RPM pitch + load scaling).
4. `veh_tractor_loop` — Heavy diesel tractor engine loop (idle chug + RPM pitch & implement load drag).
5. `veh_harvester_loop` — Heavy combine harvester engine loop.
6. `veh_tank_loop` — Armored tank heavy diesel + track tread rumble.
7. `veh_tire_dirt` — Tire rolling / gravel crunch proportional to ground speed.
8. `veh_refuel` — Fuel jerrycan glug/refill.
9. `veh_repair` — Wrench/repair kit metal clank.
10. `farm_hitch_attach` — Metal trailer hitch / detach clunk (`Q`).
11. `farm_plow_soil` — Plow / Hoe soil tilling dirt scrape loop/pulse (plays ONLY while active & moving).
12. `farm_seeder_click` — Seed drill mechanical hopper ticks while seeding.
13. `farm_water_spray` — Boom sprayer / watering can pressurized mist spray.
14. `farm_harvester_reel` — Harvester cutter header + sickle crop-reap swish.
15. `sand_collector_loop` — 3D positional Sand Collector diesel furnace + gear/conveyor loop (only when fueled & running).
16. `sand_collector_upgrade` — Hammer metal upgrade + sand completion chime.

### D. Combat (`CombatAudio.js`)
1. `wep_rifle_shot` — Assault rifle gunshot (`±5%` pitch variation + subtle reverb).
2. `wep_pistol_shot` — Pistol gunshot.
3. `wep_tank_cannon` — Tank shell cannon boom + metallic breech.
4. `wep_reload` — Magazine out/in & slide rack (`onStartReload` / reload complete).
5. `wep_empty_click` — Dry-fire trigger click when magazine is empty.
6. `wep_impact_metal` — Bullet impact on metal/tank/machines.
7. `wep_impact_wood` — Bullet/melee impact on wooden fences/trees.
8. `wep_impact_stone` — Bullet ricochet on rocks/stone walls.
9. `melee_swing` — Unarmed punch / Axe / Hammer / Pickaxe air whoosh.
10. `combat_explosion` — Blast Zombie detonation & Tank HE shell blast (3D positional).
11. `combat_fuse_hiss` — Blast Zombie sizzle fuse telegraph.
12. `combat_arrow_shoot` / `combat_arrow_hit` — Arrow bow release & impact.

### E. Enemies & Pirates (`EnemyAudio.js` — 3D Positional via `THREE.PositionalAudio`)
1. `zombie_idle_groan` — Occasional distant spatial groan when zombies idle/roam.
2. `zombie_aggro_growl` — Alert snarl when acquiring target / Horde Wave horn (`waveStarted`).
3. `zombie_attack` — Zombie melee swipe/bite.
4. `zombie_boss_telegraph` — Zombie Boss Brute roar before Bull-Rush charge.
5. `zombie_boss_slam` — Heavy ground-slam shockwave impact.
6. `zombie_hit` / `zombie_death` — Distinct zombie hit flesh thud & death collapse.
7. `pirate_raid_horn` — Deep ship war horn + alarm when Pirate Raid enters warning/approaching (`Pirates Attack!`).
8. `pirate_ship_creak` — 3D positional wooden hull creak + ocean wake on approaching Pirate ships/boats.
9. `pirate_landing_shout` — Pirate battle cry on beach landing & Captain engagement.
10. `pirate_sword_attack` / `pirate_musket_shot` / `pirate_hit` / `pirate_death` — Distinct Pirate voice/weapon SFX separate from undead zombies!

### F. UI (`UIAudio.js`)
1. `ui_click` — Clean tactile button click.
2. `ui_menu_open` / `ui_menu_close` — Modal/Inventory/Pause open & close whoosh/tick.
3. `ui_inv_swap` — Inventory slot drag/swap/hotbar switch tick.
4. `ui_item_pickup` / `ui_item_drop` — Crisp pickup pop vs Q drop rustle.
5. `ui_craft_build` — Workbench crafting / fence/silo build thud.
6. `ui_buy_success` — Coin register chime on purchase/sale.
7. `ui_buy_fail` — Soft low thud on insufficient funds/level/inventory full.
8. `ui_notify` — Mission/achievement/chat/collector-done bell.
9. `ui_save_load` — World save/load confirmation chime.

---

## 5. Proposed Architecture (`src/audio/`)

Rather than replacing existing callers overnight, we will keep `SoundManager` / `AudioManager` API compatibility while decomposing cleanly into `src/audio/`:

- `src/audio/AudioConfig.js` — Central registry of sound IDs, asset URLs, categories (`music`, `sfx`, `environment`), volume trims, pitch jitter, spatial refDistance/maxDistance, polyphony limits, and load tiers (`essential` vs `lazy`).
- `src/audio/AudioLoader.js` — Cached fetch + `AudioContext.decodeAudioData` loader with failure fallback, retry safety, and lazy-load queues for heavy/situational sounds (boss, tank, sand collector, pirates).
- `src/audio/AudioManager.js` — Core coordinator owning `THREE.AudioListener`, submix `GainNode` buses (`master`, `music`, `sfx`, `environment`), mobile gesture unlockers, `EventManager` bindings, active voice pool / `THREE.PositionalAudio` lifecycle, and persisted SettingsManager volume/mute state.
- `src/audio/AmbientAudio.js` — Ocean, wind, day birds, night crickets, volcano lava spatial source, underwater lowpass/loop transitions.
- `src/audio/PlayerAudio.js` — Surface-aware locomotion footsteps, jump/land, swim/drown, heal/eat/drink, gather feedback.
- `src/audio/VehicleAudio.js` — Buggy, Tractor, Harvester, Tank dynamic RPM/load synthesizer + clip loops, start/stop transitions, tire roll, refuel/repair.
- `src/audio/FarmingAudio.js` — Hitch/detach, soil plow/cultivate/rotavate, seeder ticks, sprayer mist, cutter header, Sand Collector 3D loop.
- `src/audio/CombatAudio.js` — Gunshots, reload/dry-fire, surface bullet impacts, melee swings, explosions, arrows.
- `src/audio/EnemyAudio.js` — 3D spatial zombie/boss groans, charge roars, ground slam, pirate ship horn/wake, landing cries, combat hits/deaths.
- `src/audio/UIAudio.js` — Non-spatial crisp UI feedback (`ui_click`, modals, inventory drag/drop, crafting, store buy/fail, save/load, alerts).
