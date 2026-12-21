# WildLand — Full UI Audit & Prioritized Improvement Plan

**Test Date:** 2026-12-20 | **Viewports Tested:** `785x400` (Mobile Landscape), `390x844` (Mobile Portrait), `844x390` (Phone Landscape), `1280x800` (Desktop) | **Console Errors:** `0`

---

## 1. Live UI Audit Results Matrix

| Screen / Modal | Viewport | `scrollRatio` | Clips / Overlaps? | Small Buttons (`<36px h` or `<32px w`) | Visual Audit Verdict |
|---|---|---|---|---|---|
| **WorldsModal** (`#save-menu`) | `785x400` | `1.00` (No scroll) | No | `3` (`world-diff-*` `28px` tall) | Clean fit; difficulty pills slightly short (`28px`) for touch |
| **InventoryModal** (`#inventory-menu`) | `785x400` | `1.00` (No scroll) | No | `1` (`inventory-close` `32px` tall) | Clean Minecraft Pocket 9x2 layout (`252px` tall) |
| **InventoryModal** (`#inventory-menu`) | `390x844` | `1.00` (No scroll) | No | `10` (`inv-slot` `32x32px`) | Slots tight (`32px`) on 390px portrait |
| **PauseModal** (`Main` & `Options`) | `785x400` | `1.00` (No scroll) | No | `0` | Crisp 2-col layout (`229–240px` tall) |
| **SettingsModal** (`#settings-menu`) | `785x400` | `1.00` | **Tab strip crushed (`20px` h)** | `8` (tabs `20px`, pills `29px`) | **BROKEN TABS**: `.settings-tabs` shrinks & clips tab text vertically! |
| **StoreAndFarmingModal** (`#shop-menu`) | `785x400` | `1.00` | Cards half-clipped vertically | `45` (tabs `34px`, upgrade `21px`, quick-buy `24px`) | Chrome wastes `210px` on stacked header/tabs/search/notice bars |
| **StoreAndFarmingModal** (`#shop-menu`) | `390x844` | `1.00` | **YES (`clips: true`)** | `45` | **BROKEN PORTRAIT**: Oversized card thumbnail (`~450px` tall), text overlap at card bottom, overflowing shell |
| **MultiplayerModal** (`#multiplayer-menu`) | `785x400` | `1.15` | Bottom Host/Join buttons sliced | `1` (`← Back` wraps 2 lines tall) | **CUT OFF ACTIONS**: Host & Join buttons sliced at bottom edge |
| **ControlsModal** (`#controls-menu`) | `785x400` | `1.60` | No | `1` (`controls-close` `30px`) | Heavy vertical scroll; redundant hint text eats space |
| **AdminModal** (`#admin-menu`) | `785x400` | `1.64` | No | `0` | Heavy vertical scroll; `Close (F9/Esc)` wraps 2 lines |

---

## 2. Prioritized UI & UX Improvement Plan (Top-Game References)

### Priority 1 (P1) — Fix Broken / Clipped Mobile Modals (`Store`, `Settings`, `Multiplayer`)

1. **Fix Mobile Portrait Store (`390x844`) & Landscape Store (`785x400`)** — *Ref: Supercell Shop / Farming Simulator 20*
   - **Portrait (`max-width: 620px`)**: Force `.fs-store-shell` to `width: 100%; height: 96dvh; max-width: 100%;` with `box-sizing: border-box`, keep 2-column `.fs-item-grid`, clamp `.fs-card-thumb` to `height: 76px; object-fit: contain;` (preventing 450px blowout!), and put the Inspector below or inside a compact slide-up drawer when an item is tapped so item grid cards never overlap!
   - **Landscape (`max-height: 540px`)**: Merge `.fs-toolbar` (`Search` + `Browse only` notice) into one sleek `32px` bar (move `"Visit Store [G]"` into compact footer hint) and tighten `.fs-store-header` + `.fs-top-tabs` + `.fs-cat-list` so the catalog grid gains **`+75px`** vertical height and shows complete cards (icon + name + price + buy button) cleanly.
   - Bump `.fs-quick-buy` to `>= 36x34px` touch target.

2. **Fix Crushed Tabs in `SettingsModal` (`785x400`)** — *Ref: PUBG Mobile / COD Mobile Settings*
   - Add `flex-shrink: 0; min-height: 38px;` on `.settings-tabs`, `.settings-tab`, `.inventory-header`, `.mc-worlds-header` across ALL `.panel` containers so headers and tab bars **never shrink or clip** inside flex-column modals!
   - Split modal content cleanly into sticky header + scrollable `.panel-scroll-body` (`flex: 1 1 auto; min-height: 0; overflow-y: auto;`) across `Settings`, `Controls`, `Admin`, and `Multiplayer`.

3. **Fix Cut-Off Buttons & Wrapping Headers in `MultiplayerModal`, `AdminModal`, `ControlsModal` (`785x400`)**
   - Prevent `white-space: nowrap` button wrapping (`← Back`, `Close (F9 / Esc)` -> compact `← Back`, `✕ Close`).
   - Tighten `.mp-panel` spacing (hide long descriptive paragraph under `max-height: 460px`, compact inputs/cards) so **Host Room** and **Join Room** primary CTAs sit cleanly above the fold (`scrollRatio <= 1.05`).
   - Add compact 2-column grid / compact card density for `ControlsModal` & `AdminModal` under `max-height: 540px`.

---

### Priority 2 (P2) — Top-Game Mobile Control & HUD Ergonomics

4. **Free Fire / COD Mobile Dynamic Shooting Layout Polish** ([TouchControls.jsx](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/components/touch/TouchControls.jsx), [CombatOverlays.jsx](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/components/hud/CombatOverlays.jsx))
   - **Dynamic Gun HUD Placement**: Move `#weapon-hud` on mobile (`max-height: 540px`) into a sleek translucent ammo pill at bottom-right above the action arc OR top-right under the HUD strip without overlapping `#touch-aim-btn` / `#touch-jump-btn`.
   - **Free Fire Quick-Weapon Switch Pill**: Add quick Prev/Next weapon/tool tap arrows (`◀` / `▶`) flanking the selected item caption on touch UI so mobile players can swap between Rifle, Pickaxe, and Bandage without stretching a thumb across all 9 hotbar slots!
   - **Crouch / Sprint Feedback on Move Joystick**: Add subtle outer sprint ring glow (`>= 85%` push) on `#touch-joy-base` so mobile players have visual feedback when sprint engages (Free Fire / PUBG auto-sprint detent!).

5. **Minecraft Pocket Edition Touch Inventory Polish (`390x844` Portrait & Bag Drag)** ([InventoryModal.jsx](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/components/modals/InventoryModal.jsx))
   - On `max-width: 440px` portrait, reduce `#inventory-hotbar-grid` gap (`3px`) and panel horizontal padding (`10px`) so each Hotbar slot grows from `32px` -> `37px+` (or show 3x3 Backpack + 5/4 split Hotbar option), and add a crisp item tooltip banner when selecting a slot (`Wooden Fence · Place to block enemies · Tap another slot to swap`).

6. **Minimum `36px–44px` Interactive Pill Sizing on Touch** ([WorldsModal.jsx](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/components/modals/WorldsModal.jsx), [main.css](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/styles/main.css))
   - Increase `#world-diff-*`, `.settings-pill`, `.settings-tab`, and modal close buttons from `20–30px` height up to `36–40px` minimum touch height on touch/mobile viewports.

---

### Priority 3 (P3) — Visual Consistency & Polish

7. **Replace Remaining Modal Emojis with Cohesive Vector SVG Icons**:
   - Upgrade difficulty pills (`Normal`, `Medium`, `High`), `PauseModal` icons, `SettingsModal` tab icons, and `TopBar` (`Farm`, `Bag`, `Menu`) from platform emojis to crisp monochrome/duotone SVG icons matching [ItemIcon.jsx](file:///c:/Users/Rohan/OneDrive/Desktop/wildLand/src/components/common/ItemIcon.jsx).
8. **Admin Studio (`admin.html`) Mobile Responsiveness Check & Polish**:
   - Verify `AdminApp.jsx` sidebar collapses cleanly into a horizontal dropdown/tabs on mobile viewports (`< 768px`).

---

## 3. Proposed Execution Order
1. **Batch 1 (P1 Layout Fixes)**: Fix `SettingsModal` crushed tabs, `Store` `390x844` & `785x400` layout, `Multiplayer`/`Controls`/`Admin` `785x400` overflow/button wrapping.
2. **Batch 2 (P2 Ergonomics)**: Free Fire joystick sprint detent ring + quick-slot arrows + `>= 36px` touch modal controls + `390x844` inventory slot boost.
3. **Batch 3 (P3 Visual Consistency & Admin Studio)**: Replace modal/HUD tab emojis with crisp vector SVGs + verify `admin.html` responsive view + re-run full `full_ui_audit.mjs` Chrome verification & all 14 Node test suites.
