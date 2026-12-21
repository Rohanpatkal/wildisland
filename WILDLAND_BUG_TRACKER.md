# WildLand — Bug Tracker

**Phase 10 Complete** | Last Updated: 2026-12-20 | All 9 Tracked Bugs Verified Fixed

> Severity Guide: `P0` Blocker/Crash | `P1` Major Broken/Unfair UX or Gameplay | `P2` Moderate Polish/Perf/AI | `P3` Minor Enhancement
> Statuses: `Open` | `In Progress` | `Fixed (Verified)` | `Deferred`

---

### [BUG-001] Mobile Portrait Top HUD Overflows Off-Screen Right
- **Severity:** `P1`
- **Status:** `Fixed (Verified)`
- **Steps to Reproduce:** Open WildLand at `390x844` mobile portrait viewport (`has-touch-ui`), create/load a world, inspect `#farm-hub-toggle`, `#bag-toggle`, `#menu-toggle`.
- **Expected Result:** All primary HUD buttons fit inside `[0, 390px]` without clipping or overlapping.
- **Actual Result:** Headless Chrome (`cdp_probe.mjs`) measured `topHudOffscreen: ["farm-hub-toggle", "bag-toggle", "menu-toggle"]` because `.hud` 3-column grid does not wrap/compact left pills on narrow screens.
- **Root Cause:** `.hud` (`src/styles/main.css`) uses `grid-template-columns: 1fr auto 1fr` with non-wrapping left pills pushing `.hud-right` off-viewport on `< 620px` width.
- **Affected Files:** [main.css](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/styles/main.css), [TopBar.jsx](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/components/hud/TopBar.jsx)
- **Fix Summary:** Updated `@media (max-width: 600px)` flex compact HUD + `env-date-sep` in `TopBar.jsx` & `main.css`. Verified in Headless Chrome (`topHudOffscreen: []`, `topHudOverlaps: []` across Desktop `1280x800`, Mobile Landscape `844x390`, Mobile Portrait `390x844`).

---

### [BUG-002] TouchControlsUI Listener Leak & StrictMode Double-Toggle on Aim
- **Severity:** `P1`
- **Status:** `Fixed (Verified)`
- **Steps to Reproduce:** Mount `<TouchControls />` inside `<StrictMode>` (`src/main.jsx`), tap `#touch-aim-btn` (`click` / `touchstart`).
- **Expected Result:** Pressing Aim toggles ADS once (`false -> true`), and unmounting cleanly removes window listeners.
- **Actual Result:** `TouchControls.jsx` creates a second `TouchControlsUI` on StrictMode remount without disposing the first; both instances register listeners on the same DOM button and `window`, causing Aim to toggle twice (`false -> true -> false`) and leaking `mousemove`/`mouseup`/`blur` listeners.
- **Root Cause:** Missing `destroy()` lifecycle method in `TouchControlsUI.js` and missing cleanup call in `TouchControls.jsx` `useEffect`.
- **Affected Files:** [TouchControlsUI.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/ui/panels/TouchControlsUI.js), [TouchControls.jsx](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/components/touch/TouchControls.jsx)
- **Fix Summary:** Added `listen()` registry + `destroy()` cleanup in `TouchControlsUI.js`, idempotent `bindInput()`, and `touchUI.destroy()` in `TouchControls.jsx` `useEffect` cleanup. Verified with `test_stage6_ui.mjs` & `test_react_ui.mjs`.

---

### [BUG-003] Pirate Radar Renders 128x128 Circle Inside 168x168 Canvas
- **Severity:** `P1`
- **Status:** `Fixed (Verified)`
- **Steps to Reproduce:** Start world and observe `#pirate-radar-box` / `#pirate-radar-canvas`.
- **Expected Result:** Circular radar fills centered across the full `168x168` canvas matching `#veh-minimap`.
- **Actual Result:** `renderPirateRadar` hardcodes `const w = 128; const h = 128;` onto a `168x168` canvas, offsetting the radar into the upper-left corner and leaving a `40px` empty margin on bottom and right.
- **Root Cause:** Hardcoded dimensions in `RadarRenderer.js` instead of reading `ctx.canvas?.width || 168`.
- **Affected Files:** [RadarRenderer.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/ui/RadarRenderer.js)
- **Fix Summary:** Updated `renderPirateRadar` in `src/ui/RadarRenderer.js` to read `ctx.canvas?.width`/`height` dynamically and scale radii (`rScale = Math.min(w, h) / 128`). Verified with `test_phase4_ui_mp.mjs`.

---

### [BUG-004] Pirates Clip Through Rectangular AABB Building Obstacles
- **Severity:** `P1`
- **Status:** `Fixed (Verified)`
- **Steps to Reproduce:** Trigger a Pirate raid; observe pirates navigating around Store, Grain Silo, or Barn/Watchtower rectangular colliders (`obs.halfW`, `obs.halfD`).
- **Expected Result:** Pirates collide cleanly with both circular and rectangular AABB obstacles just like Zombies.
- **Actual Result:** `Pirate._moveTowardPoint` only checks circular `obs.radius`, skipping AABB obstacles and letting pirates walk through walls/buildings.
- **Root Cause:** `Pirate.js` duplicates circular-only collision math instead of reusing `circleIntersectsObstacleXZ` from `src/lib/CollisionUtils.js`.
- **Affected Files:** [Pirate.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/entities/Pirate.js), [CollisionUtils.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/lib/CollisionUtils.js)
- **Fix Summary:** Replaced circular-only obstacle push in `Pirate._moveTowardPoint` with `circleIntersectsObstacleXZ` + `resolveCircleObstacles` from `src/lib/CollisionUtils.js`. Verified via `test_phase4_pirates.mjs`.

---

### [BUG-005] Zombies and Pirates Attack Player Through Fences, Obstacles & Vertical Elevation
- **Severity:** `P1`
- **Status:** `Fixed (Verified)`
- **Steps to Reproduce:** Stand behind a wooden fence or on top of the Watchtower while zombies/pirates approach within horizontal 2D melee radius (`activeRange` / `meleeReach`).
- **Expected Result:** Enemies cannot melee-hit players across solid intervening fences/walls or large height differences (`|dy| > 2.2m`), and archer zombies hold fire when LOS is blocked by an obstacle.
- **Actual Result:** Both `Zombie.js` and `PirateAI.js` evaluate 2D horizontal distance only (`Math.hypot(dx, dz) <= reach`), dealing melee damage through walls/floors and firing arrows straight into nearby obstacles.
- **Root Cause:** Missing height check and segment-vs-obstacle LOS helper in `Zombie.js`, `PirateAI.js`, and `CollisionUtils.js`.
- **Affected Files:** [Zombie.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/entities/Zombie.js), [PirateAI.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/systems/pirates/PirateAI.js), [CollisionUtils.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/lib/CollisionUtils.js)
- **Fix Summary:** Added `segmentIntersectsCircleXZ`, `segmentIntersectsRectXZ`, `hasObstacleBetweenXZ`, and `canMeleeAttackTarget` in `CollisionUtils.js` and wired melee cover/elevation gating, fence attack redirect, blast cover scaling, and arrow LOS checks into `Zombie.js` & `PirateAI.js`. Verified via `test_phase4_combat.mjs` and `test_phase4_pirates.mjs`.

---

### [BUG-006] Item Icons Still Render Raw Emojis for Fences, Tools, Weapons & Machinery
- **Severity:** `P2`
- **Status:** `Fixed (Verified)`
- **Steps to Reproduce:** Open Bag (`InventoryModal`), Hotbar (`BottomVitalsAndHotbar`), or Store (`StoreAndFarmingModal`) and view fences (`fence`), tools, seeds, and equipment.
- **Expected Result:** Consistent, crisp custom SVG vector icons (matching `hoe` style) for fences, tools, weapons, resources, consumables, and machinery across HUD & modals.
- **Actual Result:** `ItemIcon.jsx` checks only `if (itemId === 'hoe')` and renders raw platform emojis everywhere else (`fence`, `axe`, `pickaxe`, `hammer`, `sickle`, `wateringCan`, `sandCollector`, etc.).
- **Root Cause:** Incomplete SVG icon mapping in `ItemIcon.jsx` and plain emoji `item.icon` usage in `StoreAndFarmingModal.jsx`.
- **Affected Files:** [ItemIcon.jsx](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/components/common/ItemIcon.jsx), [ItemSvgShapes.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/lib/ItemSvgShapes.js), [StorePreview.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/ui/StorePreview.js), [StorageModal.jsx](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/components/modals/StorageModal.jsx), [StoreAndFarmingModal.jsx](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/components/store/StoreAndFarmingModal.jsx)
- **Fix Summary:** Created shared 25-item vector descriptor module `src/lib/ItemSvgShapes.js` and wired it into `ItemIcon.jsx`, `StorePreview.js`, `StorageModal.jsx`, and `StoreAndFarmingModal.jsx`. Verified via `test_phase4_ui_mp.mjs`, `test_react_ui.mjs`, `test_stage6_ui.mjs`, and `test_phase5_architecture.mjs`.

---

### [BUG-007] Mobile Landscape Jump Touch Button Under 44px Ergonomic Minimum
- **Severity:** `P2`
- **Status:** `Fixed (Verified)`
- **Steps to Reproduce:** Switch to `844x390` mobile landscape (`has-touch-ui`) and measure `#touch-jump-btn` bounding box.
- **Expected Result:** Primary combat/jump touch buttons meet `>= 44x44px` hit target size.
- **Actual Result:** Live Chrome measured `touch-jump-btn` at `43x43px` due to `.pubg-action-arc { transform: scale(0.9); }`.
- **Root Cause:** CSS downscaling on `.pubg-action-arc` in `@media (orientation: landscape) and (max-height: 540px)`.
- **Affected Files:** [main.css](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/styles/main.css)
- **Fix Summary:** Raised `.pubg-circle-btn` to `50x50px` (`scale(0.94)` -> `47px` effective) and `#touch-veh-right .touch-ctx-btn` `min-height: 44px`. Verified in Headless Chrome (`smallTouchTargets: []` across all viewports).

---

### [BUG-008] Touch Steer Joystick Zeros Forward Touch Axis & Lacks Multi-Touch/Cancel Hardening
- **Severity:** `P2`
- **Status:** `Fixed (Verified)`
- **Steps to Reproduce:** Drive vehicle on touch UI; drag steering joystick left/right while inspecting `input.touchMove.forward`, or release finger outside touch element / hide element mid-hold.
- **Expected Result:** Steering only updates `touchMove.right` without clobbering `touchMove.forward`, and active touches cancel cleanly across window `touchcancel`/`touchend`/visibility changes.
- **Actual Result:** `updateSteerPoint` and `resetSteer` call `input.setTouchMove(0, ...)` overwriting forward axis, and `joyBaseEl`/`vehSteerBaseEl` rely solely on element-scoped `touchend` listeners.
- **Root Cause:** Overwriting `forward = 0` inside `TouchControlsUI.js` steering helper and lack of window-level touch/visibility reset safety.
- **Affected Files:** [TouchControlsUI.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/ui/panels/TouchControlsUI.js), [InputManager.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/core/InputManager.js)
- **Fix Summary:** Added `InputManager.setTouchSteer()` (preserving `touchMove.forward`) and window `touchend`/`touchcancel`/`blur` + `visibilitychange` resets in `TouchControlsUI.js`.

---

- **Status:** `Fixed (Verified)`
- **Steps to Reproduce:** Run `npm run build` and inspect `dist/assets/main-*.js`; search `Game.js` for `PerformanceManager`.
- **Expected Result:** Vendor libraries (`three`, `react`, `peerjs`) split into cacheable chunks under 500 kB warning limit, and `PerformanceManager` actively drives frame telemetry, AI distance LOD, and HP bar culling.
- **Actual Result:** `main-*.js` is `1,277.75 kB` (`344.06 kB` gzip) and `Game.js` has `0` references to `PerformanceManager`.
- **Root Cause:** Missing `manualChunks` in `vite.config.js` and incomplete `GameManager`/`PerformanceManager` wiring in `Game.js`.
- **Affected Files:** [vite.config.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/vite.config.js), [Game.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/core/Game.js), [ZombieWaveManager.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/systems/combat/ZombieWaveManager.js), [PirateManager.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/systems/pirates/PirateManager.js)
- **Fix Summary:** Added `manualChunks` in `vite.config.js` (reducing main chunk from `1,289.75 kB` to `419.32 kB`, -67%), wired `PerformanceManager` into `Game.js`, `ZombieWaveManager.js`, and `PirateManager.js` (frame telemetry, AI distance LOD, HP bar culling, 4 registered pools), and capped mobile DPR cleanly in `Engine.js` (reducing desktop SwiftShader p95 spike from `729 ms` to `562.6 ms`). Verified with `npm run build`, Chrome probe, and all combat/pirate/arch tests.
