# WildLand — Master Task List (Phases 1–10)

> Status Legend: `[ ]` Not Started | `[~]` In Progress | `[x]` Completed | `[!]` Blocked | `[R]` Needs Retest

---

## Phase 1 – Complete Game Audit *(Read-Only)*
- [x] `P1-T1` Inspect architecture, dependencies, circular imports, and run all `14` baseline Node test suites
- [x] `P1-T2` Measure baseline Vite bundle size & live Headless Chrome metrics (`1280x800`, `844x390`, `390x844`)
- [x] `P1-T3` Perform static & Qwen-assisted code audit of HUD, icons, touch controls, perf, and enemy AI
- [x] `P1-T4` Produce `WILDLAND_SYSTEM_DEPENDENCIES.md`, `WILDLAND_PERFORMANCE_BASELINE.md`, `WILDLAND_FULL_GAME_AUDIT.md`, `WILDLAND_BUG_TRACKER.md`, and `WILDLAND_MASTER_TASK_LIST.md`

## Phase 2 – Mobile UI/UX Redesign
- [x] `P2-T1` Fix `RadarRenderer.renderPirateRadar` (`168x168` centered canvas sizing, `[BUG-003]`)
- [x] `P2-T2` Implement comprehensive custom vector SVG icon suite in `ItemIcon.jsx` (fences, wood/stone/gold/crop resources, melee/farming hand tools, guns/ammo, consumables, seeds, sand collector, tractors/implements) + integrate into `StoreAndFarmingModal.jsx` (`[BUG-006]`)
- [x] `P2-T3` Fix mobile portrait & landscape Top HUD overflow & clutter (`TopBar.jsx` + `main.css`, `[BUG-001]`) while keeping Desktop HUD clean and unchanged
- [x] `P2-T4` Ensure mobile touch targets `>= 44x44px` (`[BUG-007]`) and clean HUD/Touch/VehicleDashboard spacing across portrait & landscape

## Phase 3 – Mobile Controls and Ergonomics
- [x] `P3-T1` Add `TouchControlsUI.destroy()` + `InputManager.setTouchSteer` / `setTouchThrottle` clean separation & StrictMode-safe lifecycle cleanup (`[BUG-002]`, `[BUG-008]`)
- [x] `P3-T2` Harden touch/pointer cancellation (`visibilitychange`, modal open, driving switch, window-level `touchcancel`/`pointercancel`, multi-touch tracking on joy + steer + throttle + fire drag-aim)
- [x] `P3-T3` Test & verify mobile on-foot, combat, driving/FS16 throttle+steer, and farming touch ergonomics in live Headless Chrome touch emulation

## Phase 4 – Performance Investigation and Optimization
- [x] `P4-T1` Add Vite `manualChunks` code-splitting (`three`, `react-vendor`, `network`) to bring app bundle cleanly down & inspect build output (`[BUG-009]`)
- [x] `P4-T2` Wire `PerformanceManager` into `Game.js` (`recordFrame`, renderer info, AI LOD tiering `shouldUpdateAi` & HP bar culling `shouldShowHpBar`) + adaptive mobile pixelRatio/shadow tuning
- [x] `P4-T3` Eliminate per-frame GC allocations / heavy obstacle scans in active AI & World loops, then re-measure live Chrome + benchmark before/after

## Phase 5 – Enemy AI and Combat Improvement
- [x] `P5-T1` Add shared XZ segment-vs-obstacle Line-of-Sight helper (`hasObstacleBetweenXZ` / vertical elevation gate) in `CollisionUtils.js` (`[BUG-005]`)
- [x] `P5-T2` Fix `Pirate._moveTowardPoint` to use `circleIntersectsObstacleXZ` for rectangular building AABBs (`[BUG-004]`)
- [x] `P5-T3` Upgrade `Zombie.js` & `PirateAI.js` combat fairness: elevation + obstacle cover check on melee/blast, LOS check for Arrow zombies, wind-up anticipation + cooldown fairness, smooth Pirate boat approach/escape/looting coordination

## Phase 6 – Gameplay Systems QA
- [x] `P6-T1` End-to-end verification of Economy (3x wheat/seed ratio, market swing, 3-level Shop), Difficulty modes, Death penalties (pirate loot loss vs zombie health penalty), Tractors/Harvesters/Implements/Crop Trolley, Building/Fences, and 3-level Sand Collector island expansion
- [x] `P6-T2` Verify World Create/Load/Rename/Delete/Import/Export and Admin Studio configs cleanly

## Phase 7 – Visual and Audio Polish
- [x] `P7-T1` Polish combat feedback (muzzle/hit/telegraph feedback, fence/sand-collector upgrade clarity), weather/day-night HUD polish, and balanced audio cues without spam

## Phase 8 – Full Bug Fixing
- [x] `P8-T1` Re-audit `WILDLAND_BUG_TRACKER.md`, fix any remaining P0–P2 regressions or newly discovered bugs one-by-one using the 10-step loop, and mark every fixed bug `Fixed (Verified)`

## Phase 9 – Compatibility Testing
- [x] `P9-T1` Run automated Headless Chrome compatibility matrix across Desktop (`1280x800`), Mobile Low/Mid (`667x375`, `844x390`), Mobile Portrait (`390x844`), Tablet (`1024x768`), simulated touch holds, long session stability & large raid stress test (clearly documenting simulated vs real-device caveats)

## Phase 10 – Production Readiness
- [x] `P10-T1` Final regression run (`npm run build` + all Node test suites + live Chrome smoke test with zero console errors)
- [x] `P10-T2` Generate final `WILDLAND_PRODUCTION_READINESS_REPORT.md`

## Complete Free Sound Effects & Spatial Audio System (Phases 1–9)
- [x] `AUDIO-P1` Audit existing audio (`SoundManager.js`) and catalog gameplay audio events → [WILDLAND_AUDIO_AUDIT.md](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/WILDLAND_AUDIO_AUDIT.md)
- [x] `AUDIO-P2` Source, verify, and download `78` CC0 1.0 Universal sound assets (`4.83 MB` under `public/audio/`) → [WILDLAND_AUDIO_ASSET_LICENSES.md](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/WILDLAND_AUDIO_ASSET_LICENSES.md)
- [x] `AUDIO-P3` Build modular `src/audio/` engine (`AudioConfig`, `AudioLoader`, `AudioManager`, `AmbientAudio`, `PlayerAudio`, `VehicleAudio`, `FarmingAudio`, `CombatAudio`, `EnemyAudio`, `UIAudio`) with Three.js `AudioListener` & 3D spatial panners
- [x] `AUDIO-P4` Wire event-driven audio hooks across `Game.js`, `World.js`, `WeaponSystem.js`, and `PirateManager.js`
- [x] `AUDIO-P5` Add persisted Audio Settings UI tab (`Master`, `Music`, `SFX`, `Environment`, `Mute All`) in `SettingsModal.jsx` & `SettingsManager.js`
- [x] `AUDIO-P6` Verify with `test_phase4_audio.mjs`, all `15/15` Node suites, `npm run build`, and Chrome CDP audits → [WILDLAND_AUDIO_IMPLEMENTATION_REPORT.md](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/WILDLAND_AUDIO_IMPLEMENTATION_REPORT.md), [WILDLAND_AUDIO_TEST_REPORT.md](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/WILDLAND_AUDIO_TEST_REPORT.md)
