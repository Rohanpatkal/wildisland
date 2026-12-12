# WildLand: Island Survival — Architecture & Contributor Guide

This document describes the modular 5-layer JavaScript (ES Modules + Three.js + Vite) architecture created across Phases 1–6.

---

## 1. Five-Layer Architecture & Folder Structure

WildLand enforces a **strict acyclic dependency graph (`0` circular ESM imports across all `63` files in `src/`)**:

| Layer | Folder(s) | Purpose & Rules |
| :--- | :--- | :--- |
| **Layer 0 — Config & Static Data** | `config/*.config.json`, `data/**/*.json` | All tunable gameplay constants (`player`, `survival`, `vehicles`, `farming`, `building`, `world`, `pirates`, `performance`, `graphics`) and static immutable definitions (`items`, `shop`, `weapons`, `resources`, `zombies`, `pirates/roles`, `pirates/factions`, `crops/wheat`). Zero runtime state is stored here. |
| **Layer 1 — Shared Libraries** | `src/lib/*.js` | Pure, reusable helpers with zero game-system dependencies (`MathUtils`, `CollisionUtils`, `MovementUtils`, `ObjectPool`, `SpatialGrid`, `AnimationUtils`, `CharacterWeaponPose`, `HealthBarWidget`). |
| **Layer 2 — Core Framework** | `src/core/*.js` | Application lifecycle, config/data registries, event bus, scene/camera/assets/audio/input/save/performance/debug managers. |
| **Layer 3 — Gameplay Systems & Entities** | `src/systems/*`, `src/entities/*`, `src/world/*`, `src/multiplayer/*` | Independent domain subsystems (`player/SurvivalSystem`, `combat/ZombieWaveManager`, `pirates/*`, `farming/FarmSystem`, `vehicles/BaseVehicle` & `FarmEquipment`, `OceanShaderSystem`). Never import `HUD` or `Game`. |
| **Layer 4 — UI & Components** | `src/components/**`, `src/ui/*` | React 19 UI component tree (`common`, `hud`, `store`, `vehicle`, `touch`, `modals`) subscribed via `UIStore` + shared 2D canvas `RadarRenderer` and 3D `StorePreview`. |
| **Layer 5 — Entry Coordinator** | `src/main.jsx`, `src/App.jsx`, `src/core/Game.js`, `src/core/GameManager.js` | Mounts WebGL `<canvas>` in React `<App />` and coordinates systems, core managers, and frame loop. |

---

## 2. Shared Libraries Reference (`src/lib/`)

| Module | Key Exports | What It Replaces |
| :--- | :--- | :--- |
| `MathUtils.js` | `clamp`, `lerp`, `smoothstep`, `normalizeAngle`, `shortestAngleDiff`, `clampToIsland`, `distSqXZ`, `parseHexColor` | Replaced 5 duplicate `shortestAngleDiff` copies and 2 `smoothstep` copies. |
| `CollisionUtils.js` | `circleIntersectsCircleXZ`, `circleIntersectsRectXZ`, `circleIntersectsObstacleXZ`, `resolveCircleObstacles`, `computeSeparationXZ` | Replaced duplicate `_collides` loops across `Player`, `Zombie`, `Vehicle`, `Tank`, and `Tractor` using zero-alloc `outPos`. |
| `MovementUtils.js` | `steerYawToward`, `computeDirectionXZ`, `applyDamping`, `applyDampingXZ` | Frame-rate independent XZ steering and damping helpers. |
| `ObjectPool.js` | `ObjectPool` (`prewarm`, `acquire`, `release`, `releaseAllActive`, `forEachActive`, `disposeAll`, `stats`) | Eliminates GC spikes for bullets, sparks, zombie blasts, arrows, pirate cannonballs, and farm particles. |
| `SpatialGrid.js` | `SpatialGrid` (`insert`, `remove`, `rebuild`, `queryRadius`) | Converts O(N) obstacle scans into constant-time XZ cell lookups for zombies, arrows, and pirates. |
| `AnimationUtils.js` | `bindAnimationClips`, `playClipState`, `findFirstBone` | Eliminated duplicate `AnimationMixer` boilerplate across `Player`, `Zombie`, `Pirate`, and `RemotePlayer`. |
| `CharacterWeaponPose.js` | `CharacterWeaponPose` | Shared `HandSocket_R` bone pose controller used by `Player` and `RemotePlayer`. |
| `HealthBarWidget.js` | `createHealthBarWidget` | Shares a single unit `PlaneGeometry` across `Zombie`, `Pirate`, and `World` fences. |

---

## 3. Core Framework & Reused Managers (`src/core/`)

WildLand evolves existing managers in place rather than duplicating classes:

- **`ConfigManager.js`**: Synchronously imports bundled `config/*.config.json` defaults (compatible with both Vite browser builds and headless `node` tests), validates untrusted values with `sanitizeConfig(raw, schema)`, supports runtime `loadRuntimeOverrides('./config')`, and exposes `toLegacyGameSettings()` for [settings.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/config/settings.js).
- **`DataRegistry.js`**: Deep-freezes and serves read-only lookups (`get(category, id)`, `getAll(category)`, `list(category)`) for `items`, `shop`, `weapons`, `resources`, `zombies`, `pirateRoles`, `pirateFactions`, and `crops`.
- **`EventManager.js`**: Lightweight pub/sub bus (`on` returning an unsubscribe function, `once`, `off`, `emit`, `clear`). Active channels include `config:changed`, `player:died`, `player:lavaBurn`, `core:initialized`, `core:pauseChanged`, and audio events (`audio:pickup`, `audio:shopBuy`, `audio:zombieHit`, `audio:zombieDeath`, `audio:playerHurt`, `audio:explosion`, `audio:cropHarvest`).
- **`PerformanceManager.js`**: Tracks rolling FPS/frame ms, WebGL draw calls, pool utilization, AI distance tiers (`near`/`mid`/`far`), and HP bar distance culling.
- **`Engine.js` (also exported as `SceneManager`)**: Three.js scene, camera, sky shader, clouds, `applyGraphics`, and `dispose()`.
- **`AssetLoader.js` (also exported as `AssetManager`)**: `MODEL_MANIFEST` GLB loader, `loadFromManifest()`, and `.disposeAll()` resource tracking.
- **`SoundManager.js` (also exported as `AudioManager`)**: Procedural Web Audio effects, `bindEvents(eventManager)`, and `dispose()`.
- **`SaveSystem.js` (also exported as `SaveManager`)**: Versioned world saves plus extensible `registerProvider(id, { exportState, importState })` used by `PirateManager`.
- **`GameLoop.js`**, **`CameraController.js`**, **`DebugManager.js`**, and **`GameManager.js`**.

---

## 4. Gameplay Systems Summary

- **Player & Survival**: [Player.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/entities/Player.js), [SurvivalSystem.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/systems/player/SurvivalSystem.js), [CameraController.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/core/CameraController.js).
- **Resources & Economy**: [Inventory.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/entities/Inventory.js), [ShopCatalog.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/entities/ShopCatalog.js), [MarketSystem.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/entities/MarketSystem.js), [FarmStorage.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/entities/FarmStorage.js), [ResourceNode.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/entities/ResourceNode.js) (shared `ResourceDrop` buffers).
- **Combat & Zombies**: [WeaponSystem.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/core/WeaponSystem.js) (`bulletPool`, `sparkPool`), [Zombie.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/entities/Zombie.js), [ZombieWaveManager.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/systems/combat/ZombieWaveManager.js) (`blastPool`, `arrowPool`, `SpatialGrid` queries).
- **Pirate Raids (`src/systems/pirates/`)**: `PirateManager`, `PirateAI`, `PirateCombat` (`cannonballPool`), `PirateSpawner`, `PirateLoot` (`Map`-safe `farm.plots.values()`), `PirateConfig`, [Pirate.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/entities/Pirate.js), [PirateShip.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/entities/PirateShip.js).
- **Farming**: [FarmSystem.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/systems/farming/FarmSystem.js) (`particlePool`, `data/crops/wheat.json`).
- **Vehicles**: [BaseVehicle.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/systems/vehicles/BaseVehicle.js), [FarmEquipment.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/systems/vehicles/FarmEquipment.js), [Vehicle.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/entities/Vehicle.js), [Tank.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/entities/Tank.js), [Tractor.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/entities/Tractor.js).
- **World & Ocean**: [World.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/world/World.js) (`InstancedMesh` grass/flowers/pebbles, grounded Watchtower, `SpatialGrid`), [OceanShaderSystem.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/world/OceanShaderSystem.js) (GPU `onBeforeCompile` wave shader + CPU fallback), [SandCollector.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/entities/SandCollector.js).
- **UI & Multiplayer**: [HUD.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/ui/HUD.js), [RadarRenderer.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/ui/RadarRenderer.js), [StorePreview.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/ui/StorePreview.js) (`.dispose()`), [NetworkManager.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/multiplayer/NetworkManager.js), [RemotePlayer.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/multiplayer/RemotePlayer.js).

---

## 5. How-To Recipes

### Add a Tunable Config Property
1. Add the field to the matching file in `config/` (for example `config/player.config.json`).
2. If strict bounds clamping is desired, add a rule entry inside `DOMAIN_SCHEMAS` in [ConfigManager.js](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/core/ConfigManager.js).
3. Read it inside systems via `configManager.get('player', 'myNewSetting', defaultValue)`.

### Add a New Item, Weapon, Vehicle, or Pirate Faction
- **Item**: Add the entry in [items.json](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/data/items/items.json) and, if purchasable, inside [shop.json](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/data/items/shop.json).
- **Weapon**: Add the ballistics entry in [weapons.json](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/data/items/weapons.json), matching `weaponId` in `items.json`.
- **Vehicle**: Extend `BaseVehicle` (`src/systems/vehicles/BaseVehicle.js`) and place default tuning in [vehicles.config.json](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/config/vehicles.config.json).
- **Pirate Faction**: Add the faction object to [factions.json](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/data/pirates/factions.json); `PirateConfig.js` hydrates hex colors automatically via `parseHexColor`.

### Reuse `ObjectPool`, `SpatialGrid`, and `SaveSystem.registerProvider`
```javascript
import { ObjectPool } from '../lib/ObjectPool.js';
import { SpatialGrid } from '../lib/SpatialGrid.js';

const fxPool = new ObjectPool({
  create: () => ({ active: false }),
  reset: (item) => { item.active = false; },
  initialSize: 16,
  maxSize: 64,
});

const nearby = [];
world.queryNearbyObstacles(entity.x, entity.z, 3.6, nearby);

saveSystem.registerProvider('mySystem', {
  exportState: () => ({ level: mySystem.level }),
  importState: (data) => { mySystem.level = data.level || 1; },
});
```

---

## 6. Modular UI Architecture & Mobile Touch System

### 6.1 Configuration & Design Tokens
- **`config/ui.config.json`**: Centralizes HUD defaults (`collapseVehicleControlsByDefault: true`, `showDuplicateVehicleCoins: false`), Store purchase confirmation threshold (`confirmPurchaseMinCoins: 200`), Farming Hub tabs, and mobile touch constraints (`minTargetPx: 44`), loaded through `ConfigManager`.
- **`src/styles/tokens.css` & `src/styles/main.css`**: Shared color, spacing, z-index, and high-contrast tokens imported cleanly into `main.css` with responsive rules for desktop, tablet, mobile landscape (`844x390`), and mobile portrait (`390x844`).

### 6.2 React Component Architecture & Reactive Bridge (`src/components/`, `src/ui/UIStore.js`)
- **`src/App.jsx` & `src/main.jsx`**: Mounts `<canvas id="game-canvas">` via `useRef` + `useEffect` (StrictMode-guarded) and renders the reactive UI tree over the Three.js WebGL viewport.
- **`src/ui/UIStore.js`**: Slice-isolated external store (`useSyncExternalStore` via `useUISlice`) so 60 FPS telemetry updates (compass, vitals, speedometer) never trigger unrelated modal re-renders.
- **`src/ui/HUD.js`**: React Bridge Adapter preserving the full `Game.js` HUD API while updating `UIStore` slices cleanly.
- **Reusable Components (`src/components/`)**:
  - `common/Modal.jsx`, `common/SlotButton.jsx`
  - `hud/TopBar.jsx`, `hud/BottomVitalsAndHotbar.jsx`, `hud/CombatOverlays.jsx`
  - `store/StoreAndFarmingModal.jsx` (Store categories, live search, purchase confirmation, insufficient-coin feedback, Garage, Sell Market, Farming Hub `O`)
  - `vehicle/VehicleDashboard.jsx` (Collapsible `[H]` controls card, equipment card, radial speedometer, minimap)
  - `touch/TouchControls.jsx` (Passive-safe touch bindings via `TouchControlsUI.js` + drag layout alignment)
  - `modals/*`: `PauseModal`, `InventoryModal`, `StorageModal`, `SettingsModal`, `WorldsModal`, `MultiplayerModal`, `ChatDrawer`, `AdminModal`, `ControlsModal`, `DeathModal`, `RotatePrompt`.

---

## 7. Verification Commands

Run after any change:
```bash
npm run build
node scripts/verify_game.mjs
node scripts/tests/test_phase3_core.mjs
node scripts/tests/test_phase4_player.mjs
node scripts/tests/test_phase4_economy.mjs
node scripts/tests/test_phase4_combat.mjs
node scripts/tests/test_phase4_pirates.mjs
node scripts/tests/test_phase4_farming.mjs
node scripts/tests/test_phase4_vehicles.mjs
node scripts/tests/test_phase4_world.mjs
node scripts/tests/test_phase4_ui_mp.mjs
node scripts/tests/test_phase5_architecture.mjs
node scripts/tests/test_react_ui.mjs
node scripts/tests/test_stage6_ui.mjs
```
