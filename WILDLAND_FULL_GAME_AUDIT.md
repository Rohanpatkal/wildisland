# WildLand — Complete Game Audit (Phase 1)

**Date:** 2026-12-20 | **Branch:** `feature/wildLand2.0` | **Status:** Audit Complete (Read-Only)

## 1. Architecture & Codebase Health
- **Modularity**: 5-layer acyclic architecture (`config/data -> core/lib -> entities/world -> systems -> ui/components -> Game.js`), verified `0` circular imports across `70` source JS/JSX files.
- **Test Coverage**: All `14` automated Node test suites (`verify_game.mjs` + `13` `scripts/tests/test_*.mjs`) pass (`EXIT:0`), covering admin config schemas, core math/pools/spatial grid, economy, player, combat, pirates, farming, vehicles, world/ocean shader, UI/MP, and React `UIStore` bridge.
- **Monolith Hotspots**: `src/core/Game.js` (`5,368` lines) and `src/styles/main.css` (`4,799` lines) hold dense orchestration and styling rules. `PerformanceManager` and `GameManager` exist in `src/core/` cleanly but are not wired into `Game.js`'s live loop.

## 2. UI, Icons & Mobile HUD Audit
- **Critical Mobile Portrait Overflow**: Live Chrome `390x844` measurement shows `.hud` (`grid-template-columns: 1fr auto 1fr`) pushes `farm-hub-toggle`, `bag-toggle`, and `menu-toggle` off-screen right (`x > 390`).
- **Inconsistent Emoji Icons (`src/components/common/ItemIcon.jsx`)**: Only `hoe` renders a crisp custom SVG vector icon; all other items (including **fences**, axes, pickaxes, sickles, hammers, watering cans, weapons, seeds, ammo, bandages, sand collector, tractors, implements) rely on plain platform emojis (`🪧`, `🪓`, `⛏️`, `🌿`, etc.) which look inconsistent across Android/Windows/iOS and don't communicate tool/fence tiers cleanly.
- **Pirate Radar Canvas Alignment Mismatch (`src/ui/RadarRenderer.js` vs `CombatOverlays.jsx`)**: `CombatOverlays.jsx` sizes `#pirate-radar-canvas` at `168x168`, while `renderPirateRadar` hardcodes `w = 128, h = 128`, shifting the rendered radar circle to the top-left corner and leaving dead space.
- **Mobile Landscape Clutter & Target Size**:
  - `touch-jump-btn` measures `43x43px` in `844x390` landscape due to `.pubg-action-arc` `transform: scale(0.9)`, under the `44x44px` comfortable tap threshold.
  - Top HUD displays 5+ simultaneous pills (`env-pill`, `resources-toggle`, `wave-display`, `mp-hud-pill`, `coins-display`, `farm`, `bag`, `menu`), competing for horizontal space on phones.

## 3. Mobile Controls & Ergonomics Audit
- **React StrictMode Double-Bind & Listener Leak (`TouchControls.jsx` + `TouchControlsUI.js`)**:
  - `TouchControlsUI.bindInput` attaches `window.mousemove`, `window.mouseup`, `window.blur`, and element `touchstart`/`click` listeners with **no `destroy()` method**, and `TouchControls.jsx` does not unbind `touchUI` in its `useEffect` cleanup.
  - With `<StrictMode>` enabled in `src/main.jsx`, double-mount binds **two** handlers onto `aimBtn`, causing one click/tap to toggle Aim ON then immediately OFF (`!active -> active -> !active`), plus accumulating global window listeners.
- **Steer Joystick Resets Forward Touch Axis (`TouchControlsUI.js`)**: `updateSteerPoint` and `resetSteer` call `input.setTouchMove(0, ...)` — zeroing `touchMove.forward` while driving. While pedal throttle uses `touchButtons.has('gas'/'rev')`, zeroing `touchMove.forward` violates axis separation (`InputManager` has independent steer vs forward axes) and prevents combined joystick driving extensions.
- **Stuck Touch Hold / Pointer Cancel Risk**: Switching between foot mode and driving mode hides `#touch-foot-left`/`#touch-veh-left` dynamically; if a finger leaves or a modal opens mid-drag, `r.joyBaseEl`/`r.fireBtn` rely on local element `touchend`/`touchcancel` rather than guaranteed window/pointer cleanup in all edge cases.
- **Vehicle Reverse / Throttle Ergonomics**: Steering and FS16-style `fwd`/`bwd` pedals need live Chrome touch simulation verification for held multi-touch (steer thumb left + gas/rev thumb right simultaneously, and quick brake/reverse response).

## 4. Performance Audit
- **Bundle Bloat**: `dist/assets/main-B6WLXuln.js` is `1,277.75 kB` (`344.06 kB` gzip) — single monolithic chunk exceeding Vite's 500 kB recommendation.
- **Unused LOD/Perf Framework**: `PerformanceManager` (`shouldUpdateAi`, `shouldShowHpBar`, `recordFrame`) is completely bypassed in `Game.js`.
- **Render/Shadow Overhead on Mobile**: `Engine` enables `antialias: true`, `PCFSoftShadowMap`, and `maxPixelRatio: 2` unconditionally at startup; desktop SwiftShader average frame time is `329.44 ms` (`max 729.10 ms`) and mobile portrait/landscape is `158–167 ms`.
- **Boot Time Blocking**: `Game.start()` awaits all 32 GLB loads + spawns unowned vehicles into scene before revealing `#save-menu`.

## 5. Enemy AI & Combat Fairness Audit
- **Melee Damage Through Walls/Fences/Elevation (`Zombie.js` & `PirateAI.js`)**:
  - `Zombie.update` deals melee damage solely on 2D `dist <= activeRange` (`PirateAI` on `distP <= meleeReach`), **ignoring vertical elevation (`|playerPos.y - enemyPos.y|`) and blocking fence/building obstacles** between enemy and player.
  - Standing behind a fence or elevated on the Watchtower lets melee zombies/pirates hit the player through solid geometry.
- **Arrow Zombie Shoots Through Cover (`Zombie.js` `_updateArrowBehavior`)**: Archer zombies fire arrows whenever `dist <= shootMaxRange` without checking line-of-sight against obstacles, wasting shots straight into nearby walls/boulders.
- **Blast Zombie Fuse Through Walls (`Zombie.js` `_updateBlastBehavior`)**: Triggers fuse and deals full blast damage regardless of thick wall/building cover, and lacks clear warning telegraph scaling on mobile HUD/audio.
- **Pirate AABB Obstacle Clipping (`Pirate.js` `_moveTowardPoint`)**: Unlike `Zombie.js` (which uses shared `circleIntersectsObstacleXZ`), `Pirate._moveTowardPoint` only checks circular `obs.radius`, allowing pirates to clip straight through rectangular store/barn/silo AABB obstacles (`obs.halfW`, `obs.halfD`).
- **Missing Attack Telegraph Windup**: Both `PirateAI` and `Zombie` apply `playerDamage` on the exact frame `attackCooldown <= 0` when entering reach, giving zero wind-up dodge window and occasional sudden hits upon closing distance.

## 6. Gameplay Systems, Polish, Compatibility & Save/Load Notes
- Gameplay loop (economy 3x wheat pricing, 3-level tractors/implements, harvesters, crop trolley, difficulty selector, death penalties, 3-level Sand Collector island expansion, admin UI, multiplayer relay) passes existing Node integration tests, **needs systematic live UI + browser runtime QA** in Phase 6 & Phase 9 (especially save/load persistence, Sand Collector continuous placement/upgrade edge cases, multiplayer room flow, mobile touch gameplay).
- Visual/Audio polish opportunities: custom SVG icon suite (`ItemIcon.jsx` for fences, tools, weapons, resources, machinery), cleaner combat hit/telegraph feedback, mobile portrait/landscape HUD decluttering, and consistent button iconography.
