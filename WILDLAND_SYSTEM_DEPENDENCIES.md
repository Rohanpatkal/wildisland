# WildLand — System Dependencies Map

**Phase 1 Deliverable** | Verified Branch: `feature/wildLand2.0` | Circular Imports: `0` (verified across `70` source JS/JSX modules via `scripts/tests/test_phase5_architecture.mjs`).

## 1. Five-Layer Acyclic Dependency Architecture

```
Layer 0 (Config & Data):   src/config/*, config/*.config.json, data/**/*.json
        ↓
Layer 1 (Core & Lib):      src/core/ConfigManager.js, DataRegistry.js, EventManager.js,
                           GameManager.js, PerformanceManager.js, DebugManager.js,
                           Engine.js, InputManager.js, CameraController.js, SoundManager.js,
                           src/lib/MathUtils.js, CollisionUtils.js, AnimationUtils.js,
                           SpatialGrid.js, ObjectPool.js, HealthBarWidget.js
        ↓
Layer 2 (Entities & World): src/entities/* (Player, Inventory, Vehicle, Tank, Tractor,
                           Harvester, FarmEquipment, SandCollector, Zombie, Pirate, PirateShip,
                           ResourceNode, FarmStorage, Weapon, ShopCatalog),
                           src/world/* (World, IslandTerrain, Environment, OceanShaderSystem,
                           PirateRaidManager -> PirateManager)
        ↓
Layer 3 (Systems):         src/systems/farming/FarmSystem.js,
                           src/systems/combat/ZombieWaveManager.js, WeaponSystem.js,
                           src/systems/pirates/PirateManager.js, PirateAI.js, PirateCombat.js,
                           PirateConfig.js, PirateLoot.js, PirateSpawner.js,
                           src/systems/survival/SurvivalSystem.js,
                           src/systems/economy/MarketSystem.js, StorageSystem.js,
                           src/systems/save/SaveManager.js, DifficultySystem.js
        ↓
Layer 4 (UI, React, Net):  src/ui/UIStore.js, HUD.js, RadarRenderer.js, StorePreview.js,
                           src/ui/panels/TouchControlsUI.js, StoreAndFarmingUI.js,
                           src/components/** (TopBar, BottomVitalsAndHotbar, CombatOverlays,
                           TouchControls, VehicleDashboard, Modals, ItemIcon),
                           src/multiplayer/NetworkManager.js, MqttRelay.js,
                           src/admin/AdminApp.jsx
        ↓
Root Orchestrator:         src/core/Game.js (binds all layers together)
```

## 2. Critical Cross-System Dependency Matrix

| Subsystem | Depends On | Depended On By | Key Integration / Risk |
|---|---|---|---|
| `Game.js` (`5074+` LOC) | Engine, InputManager, World, Player, Zombies, Pirates, Farm, Vehicles, Economy, Save, Net, HUD | `App.jsx` (`bootedRef`) | Monolithic orchestrator; does **not** currently invoke `GameManager`/`PerformanceManager` (`recordFrame`, `shouldUpdateAi`, `shouldShowHpBar`). |
| `InputManager.js` (`390` LOC) | DOM keyboard/mouse/touch events, `body.force-landscape` | `Game.js`, `CameraController.js`, `TouchControlsUI.js` | Shared `touchMove`, `touchButtons`, `touchJustPressed`, `cameraTouch`; CSS portrait-to-landscape axis mapping. |
| `TouchControls.jsx` + `TouchControlsUI.js` | `UIStore` (`touch`, `uiConfig`, modal open slices), `InputManager` | `App.jsx`, `HUD.js` | Missing `destroy()` cleanup in `TouchControlsUI` + React 19 `StrictMode` double-mount risks duplicate listeners (`mousemove`/`mouseup`/`blur`/`aimBtn`). |
| `HUD.js` (`859` LOC) + `UIStore.js` | React 19 `useSyncExternalStore` slices, `RadarRenderer.js`, `StorePreview.js` | `Game.js`, all `src/components/**` | `RadarRenderer.renderPirateRadar` hardcodes `128x128` while `CombatOverlays.jsx` canvas is `168x168`. |
| `ZombieWaveManager.js` & `Zombie.js` | `ConfigManager`, `DataRegistry`, `ObjectPool`, `SpatialGrid`/`World.obstacles` | `Game.js`, `PirateAI.js` | Zombie melee, arrow firing, and blast fuse check 2D horizontal distance only without vertical `dy` or obstacle LOS check. |
| `PirateManager.js` & `PirateAI.js` & `Pirate.js` | `PirateConfig`, `PirateSpawner`, `PirateLoot`, `PirateCombat`, `World` | `Game.js` | `Pirate._moveTowardPoint` only checks circular `obs.radius` (ignores box AABB `halfW`/`halfD`), and melee lacks height/LOS gating. |
| `World.js` (`2063+` LOC) & `OceanShaderSystem.js` | `IslandTerrain.js`, `SpatialGrid`, `Environment.js`, `SandCollector` | `Game.js`, `FarmSystem`, `Zombies`, `Pirates` | Island terrain, dynamic sand expansion, instanced props, fence obstacles, quarry boulders, ocean GPU vertex shader. |
| `StoreAndFarmingModal.jsx` & `ItemIcon.jsx` | `SHOP_CATALOG`, `StorePreview`, `UIStore` | `HUD.js`, `InventoryModal.jsx`, `BottomVitalsAndHotbar.jsx` | `ItemIcon.jsx` only has custom SVG for `hoe`; all other items (including fences, tools, tractors, seeds) still fall back to raw emoji strings. |
| `NetworkManager.js` (`803` LOC) | `PeerJS` (WebRTC), `MqttRelay` (WSS), `BroadcastChannel`, LAN SSE | `Game.js`, `MultiplayerModal.jsx` | Multi-transport sync (`host` authoritative for zombies/pirates/world state). |
| `SaveManager.js` & `AdminApp.jsx` | `localStorage` (`wildland_worlds_v2`), `config/*.config.json`, `data/**/*.json` | `Game.js`, `WorldsModal.jsx`, `vite.config.js` | World save import/export, difficulty metadata, standalone Admin config editor (`admin.html`). |

## 3. Asset & Scene Boot Dependency Chain
- `App.jsx` mounts `<canvas id="game-canvas" />` -> calls `new Game(canvas).start()`.
- `Game.start()` blocks opening `#save-menu` until `await this.assets.loadAll()` finishes loading all `32` `.glb` models, then instantiates `World`, `ZombieManager`, `PirateRaidManager`, `Player`, `Vehicle`, `Tank`, `3` `Tractor` variants, `2` `Harvester` variants, and `12` `FarmEquipment` entities directly into `this.engine.scene` (hidden via `setOwned(false)`).
