# WildLand — Performance Baseline Report

**Phase 1 Deliverable** | Branch: `feature/wildLand2.0` | Measured pre-optimization baseline.

## 1. Existing Automated Architecture & Micro-Benchmark Baseline

Executed via `node scripts/tests/test_phase5_architecture.mjs`:
- **Source Module Count**: `70` JS/JSX files under `src/`
- **Circular Imports**: `0`
- **Obstacle Lookup Micro-benchmark (`1000` queries)**:
  - Linear scan: `14.51 ms` (previous baseline run: `8.07 ms`)
  - `SpatialGrid`: `4.56 ms` (previous baseline run: `1.71 ms`) — **~3.2x faster**
  - Verified hits: `580`

Executed via `node scripts/verify_game.mjs` + all `13` `scripts/tests/test_*.mjs`:
- **All `14` Node test suites passed** (`EXIT:0`).
- **GLB Asset Count**: `32` models.

## 2. Production Bundle Size Baseline (`npm run build`)

Executed via `npm run build` (`vite v6.4.6`, `170` modules transformed, built in `7.03s`):

| Output Chunk | Raw Size | Gzip Size | Status |
|---|---|---|---|
| `dist/assets/main-B6WLXuln.js` | `1,277.75 kB` | `344.06 kB` | **Warning (> 500 kB)** — Three.js + React + Game monolithic bundle |
| `dist/assets/client-Co7XYzC4.js` | `223.86 kB` | `69.52 kB` | OK |
| `dist/assets/main-DGFsD6wn.css` | `70.85 kB` | `14.10 kB` | Large (`4,799` lines in `src/styles/main.css`) |
| `dist/assets/admin-B-eJt2Mj.js` | `17.19 kB` | `5.96 kB` | OK |
| `dist/assets/admin-DBi_7c4o.css` | `6.74 kB` | `1.93 kB` | OK |

## 3. Live Headless Chrome Runtime & Layout Baseline

Measured via Headless Chrome (`--headless=new --use-gl=angle --use-angle=swiftshader`) serving built `dist/` on `127.0.0.1:4179` (`scratch/cdp_probe.mjs`, 12 rAF frames sampled per viewport after creating `AuditBaselineWorld`):

| Viewport Mode | Resolution | DPR | Avg Frame Time | P95 Frame Time | Max Frame Time | Est. FPS (SwiftShader CPU) | JS Heap | Console Errors |
|---|---|---|---|---|---|---|---|---|
| Desktop | `1280x800` | `1x` | `329.44 ms` | `729.10 ms` | `729.10 ms` | `3.0 FPS` | `32.8 MB` | `0` |
| Mobile Landscape | `844x390` | `2x` | `158.54 ms` | `189.40 ms` | `189.40 ms` | `6.3 FPS` | `26.9 MB` | `0` |
| Mobile Portrait | `390x844` | `2x` | `167.45 ms` | `340.60 ms` | `340.60 ms` | `6.0 FPS` | `30.8 MB` | `0` |

> [!NOTE]
> Absolute FPS in Headless Chrome uses software WebGL (SwiftShader CPU rasterizer), so real hardware GPU FPS is much higher; however, relative frame time, `p95` spikes (`729 ms`), heap size, console error count, and DOM layout geometry are directly comparable before vs. after optimization.

### Mobile Layout Geometry Findings (Measured Live)
- **Mobile Portrait (`390x844`)**: `topHudOffscreen: ["farm-hub-toggle", "bag-toggle", "menu-toggle"]` — right-side action buttons overflow off-screen beyond `x = 390px`!
- **Mobile Landscape (`844x390`)**: `smallTouchTargets: [{ id: "touch-jump-btn", w: 43, h: 43 }]` — below `44x44px` minimum ergonomic tap size due to `.pubg-action-arc` `transform: scale(0.9)`.

## 4. Static Code Performance Hotspots Identified for Phase 4

1. **Unused `PerformanceManager` (`src/core/PerformanceManager.js`)**: Instantiated in `GameManager.js`, **never wired into `Game.js`** (`Select-String` returned 0 calls in `Game.js`). Distance-based AI LOD staggering (`shouldUpdateAi`), HP bar visibility culling (`shouldShowHpBar`), and frame budget telemetry are unused.
2. **Unbound/Uncapped Mobile Pixel Ratio & Shadow Cost (`src/core/Engine.js`)**: `Engine` initializes `antialias: true`, `PCFSoftShadowMap`, and `maxPixelRatio` up to `2` regardless of mobile device viewport/battery pressure.
3. **Eager Boot Scene Load (`src/core/Game.js`)**: `Game.start()` loads all `32` GLBs up front before showing `#save-menu` and attaches unowned vehicles (`3` tractors, `2` harvesters, `12` implements, buggy, tank) to the scene graph immediately.
4. **Monolithic JS Chunk (`vite.config.js`)**: `1,277.75 kB` main chunk without `manualChunks` (`three`, `react`, `peerjs`/network split).
5. **Per-frame Obstacle & Distance Work in Combat/AI (`Pirate.js`, `Zombie.js`)**: `Pirate.js` & `Zombie.js` do linear iteration over passed `obstacles` and `peers`/`otherZombies` without using `PerformanceManager.shouldUpdateAi(...)` LOD throttling at `mid`/`far` tiers.
6. **File Size & Maintainability Hotspots**: `src/core/Game.js` (`5,368` lines), `src/styles/main.css` (`4,799` lines), `src/world/World.js` (`2,241` lines).
