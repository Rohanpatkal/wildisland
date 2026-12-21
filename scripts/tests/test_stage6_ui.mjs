import assert from 'node:assert/strict';
import fs from 'node:fs';
import { defaultConfigManager } from '../../src/core/ConfigManager.js';
import { InputManager } from '../../src/core/InputManager.js';
import { SHOP_CATALOG, SHOP_CATEGORIES } from '../../src/entities/ShopCatalog.js';
import {
  buildFarmingSubcategories,
  evaluatePurchaseAction,
  filterByMasterMenu,
  filterCatalogItems,
  getOwnedSellValue,
  splitInspectorStats,
  STORE_MASTER_MENUS,
} from '../../src/ui/panels/StoreAndFarmingUI.js';
import { TouchControlsUI, mapTouchToGameAxes } from '../../src/ui/panels/TouchControlsUI.js';
import { VehicleHUDUI } from '../../src/ui/panels/VehicleHUDUI.js';

function createFakeEl(initial = {}) {
  const classes = new Set();
  const attrs = new Map();
  const listeners = new Map();
  return {
    hidden: false,
    disabled: false,
    textContent: '',
    innerHTML: '',
    value: '',
    style: {},
    dataset: {},
    ...initial,
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      toggle: (c, force) => {
        const next = force !== undefined ? Boolean(force) : !classes.has(c);
        if (next) classes.add(c);
        else classes.delete(c);
        return next;
      },
      contains: (c) => classes.has(c),
    },
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k) ?? null,
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    removeEventListener: (ev, fn) => {
      const list = listeners.get(ev);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    },
    dispatchEvent: (ev, payload = {}) => {
      for (const fn of listeners.get(ev) || []) {
        fn({ cancelable: false, detail: 1, preventDefault: () => {}, ...payload });
      }
    },
  };
}

// 1. UI Config validation via ConfigManager
const uiCfg = defaultConfigManager.getDomain('ui');
assert.equal(uiCfg.hud.collapseVehicleControlsByDefault, true);
assert.equal(uiCfg.hud.showDuplicateVehicleCoins, false);
assert.equal(uiCfg.store.confirmPurchaseMinCoins, 200);
assert.ok(uiCfg.touch.minTargetPx >= 44, 'Touch minTargetPx should be >= 44px');

// 2. Store Categories & Catalog Integrity (real WildLand items only)
assert.ok(SHOP_CATEGORIES.some((c) => c.id === 'seeds'), 'Store should expose Seeds & Saplings category');
const filteredAll = filterCatalogItems(SHOP_CATALOG, 'all', '');
assert.equal(filteredAll.length, SHOP_CATALOG.length);
for (let i = 1; i < filteredAll.length; i += 1) {
  assert.ok(
    (filteredAll[i - 1].unlockLevel || 1) <= (filteredAll[i].unlockLevel || 1),
    'Store catalog must sort Level 1 items first, then Level 2, then Level 3'
  );
}
assert.equal(filteredAll[0].unlockLevel || 1, 1, 'Top item in Store must be Level 1');
const filteredSeeds = filterCatalogItems(SHOP_CATALOG, 'seeds', 'wheat');
assert.equal(filteredSeeds.length, 1);
assert.equal(filteredSeeds[0].id, 'wheatseed');
assert.equal(filterCatalogItems(SHOP_CATALOG, 'farming_tools', 'nonexistent_xyz').length, 0);

// 3. Farming Management Subcategories (strictly existing items)
const farmVehicles = buildFarmingSubcategories('farm_vehicles', SHOP_CATALOG);
assert.deepEqual(farmVehicles.map((i) => i.id), ['tractor', 'tractor2', 'tractor3', 'harvester', 'harvester2']);
const farmEquipment = buildFarmingSubcategories('farm_equipment', SHOP_CATALOG);
assert.deepEqual(
  farmEquipment.map((i) => i.id),
  ['hoe', 'wateringcan', 'sickle', 'plow', 'seeder', 'pump', 'trailer', 'plow2', 'seeder2', 'pump2', 'trailer2', 'plow3', 'seeder3', 'pump3', 'trailer3']
);
const farmSeeds = buildFarmingSubcategories('farm_seeds', SHOP_CATALOG);
assert.deepEqual(farmSeeds.map((i) => i.id), ['wheatseed', 'sapling']);

// 3b. Store Master Menus, Garage 80% resell value & Inspector ⓘ stat splitting
assert.deepEqual(
  STORE_MASTER_MENUS.map((m) => m.id),
  ['farming', 'defence', 'tools', 'health', 'building']
);
const farmingOnly = filterByMasterMenu(SHOP_CATALOG, 'farming');
assert.ok(farmingOnly.length === 22 && farmingOnly.every((i) => ['farming_vehicles', 'farming_tools', 'seeds'].includes(i.category)));
assert.equal(getOwnedSellValue(SHOP_CATALOG.find((i) => i.id === 'tractor')), 304, 'Garage sell price must be 20% lower than 380');
assert.equal(getOwnedSellValue(SHOP_CATALOG.find((i) => i.id === 'axe')), 44, 'Garage sell price must be 20% lower than 55');
const trStats = splitInspectorStats(SHOP_CATALOG.find((i) => i.id === 'tractor')?.stats || []);
assert.ok(trStats.coreStats.length >= 1 && trStats.extraStats.some(([k]) => k === 'Controls'), 'Controls text must go under extraStats behind ⓘ');

// 4. Store Purchase Eligibility & Confirmation Guards
const tractorItem = SHOP_CATALOG.find((i) => i.id === 'tractor');
const bandageItem = SHOP_CATALOG.find((i) => i.id === 'bandage');
assert.equal(
  evaluatePurchaseAction({ item: tractorItem, coins: 500, ownedUnique: true }).allowed,
  false
);
assert.equal(
  evaluatePurchaseAction({ item: tractorItem, coins: 500, ownedUnique: false, canBuyHere: false }).allowed,
  false
);
const hoeItem = SHOP_CATALOG.find((i) => i.id === 'hoe');
const tractorLockedEval = evaluatePurchaseAction({
  item: tractorItem,
  coins: 500,
  ownedUnique: false,
  canBuyHere: true,
  storeLevel: 1,
});
assert.equal(tractorLockedEval.allowed, false);
assert.ok(tractorLockedEval.buttonText.includes('Lv 2'), 'Tractor must be locked at Store Level 1');
assert.equal(
  evaluatePurchaseAction({
    item: hoeItem,
    coins: 500,
    ownedUnique: false,
    canBuyHere: true,
    storeLevel: 1,
  }).allowed,
  true,
  'Hand Farming Hoe must be purchasable at Store Level 1'
);

const poorEval = evaluatePurchaseAction({
  item: tractorItem,
  coins: 100,
  ownedUnique: false,
  canBuyHere: true,
  storeLevel: 2,
});
assert.equal(poorEval.allowed, false);
assert.ok(poorEval.hintText.includes('280'), 'Should state exact deficit coins in hint');

const highValueEval = evaluatePurchaseAction({
  item: tractorItem,
  coins: 500,
  ownedUnique: false,
  canBuyHere: true,
  storeLevel: 2,
  confirmMinCoins: uiCfg.store.confirmPurchaseMinCoins,
});
assert.equal(highValueEval.allowed, true);
assert.equal(highValueEval.needsConfirm, true, 'High value item >=200 coins should require confirmation');

const cheapEval = evaluatePurchaseAction({
  item: bandageItem,
  coins: 500,
  ownedUnique: false,
  canBuyHere: true,
  confirmMinCoins: uiCfg.store.confirmPurchaseMinCoins,
});
assert.equal(cheapEval.allowed, true);
assert.equal(cheapEval.needsConfirm, false);

const plowItem = SHOP_CATALOG.find((i) => i.id === 'plow');
const parkingFullTractor = evaluatePurchaseAction({
  item: tractorItem,
  coins: 500,
  ownedUnique: false,
  canBuyHere: true,
  storeLevel: 2,
  parkingFull: true,
});
assert.equal(parkingFullTractor.allowed, false);
assert.ok(parkingFullTractor.buttonText.includes('Parking Full'), 'Tractor purchase should report Parking Full when 2/2 occupied');
assert.ok(parkingFullTractor.hintText.includes('Remove an item from Parking'), 'Hint should ask player to remove item from Parking');

const parkingFullPlow = evaluatePurchaseAction({
  item: plowItem,
  coins: 500,
  ownedUnique: false,
  canBuyHere: true,
  storeLevel: 2,
  parkingFull: true,
});
assert.equal(parkingFullPlow.allowed, false);
assert.ok(parkingFullPlow.buttonText.includes('Parking Full'), 'Farm equipment should report Parking Full when 2/2 occupied');

const parkingFullBandage = evaluatePurchaseAction({
  item: bandageItem,
  coins: 500,
  ownedUnique: false,
  canBuyHere: true,
  storeLevel: 2,
  parkingFull: true,
});
assert.equal(parkingFullBandage.allowed, true, 'Regular supplies should remain purchasable even when Parking is full');

// 5. VehicleHUDUI: default collapsed controls & safe toggle
const vControlsCard = createFakeEl();
const vControlsToggle = createFakeEl();
const vRoot = createFakeEl();
const vHud = new VehicleHUDUI({
  rootEl: vRoot,
  controlsCardEl: vControlsCard,
  controlsToggleBtn: vControlsToggle,
  uiConfig: uiCfg.hud,
});
assert.equal(vHud.controlsCollapsed, true, 'Vehicle keybind help should start collapsed by default');
vHud.update({ mode: 'tractor', speedMs: 2.5, maxSpeedMs: 4.6, driveSeconds: 36, fuelPct: 80, healthPct: 95 });
assert.equal(vRoot.hidden, false);
assert.equal(vControlsCard.hidden, true);
vHud.toggleControls();
assert.equal(vControlsCard.hidden, false);
assert.equal(vControlsToggle.getAttribute('aria-expanded'), 'true');
vHud.update(null);
assert.equal(vRoot.hidden, true);

// 6. TouchControlsUI: Foot Rifle Fire Mode + Tractor Undo (X) + Steering Joy + Forward/Rev Rocker + Exit (V)
const hadWindow = 'window' in globalThis;
const prevWindow = globalThis.window;
globalThis.window = { addEventListener: () => {}, removeEventListener: () => {} };
const input = new InputManager(null);
const touchRefs = {
  rootEl: createFakeEl(),
  footLeftEl: createFakeEl(),
  footRightEl: createFakeEl(),
  vehLeftEl: createFakeEl(),
  vehRightEl: createFakeEl(),
  tractorRowEl: createFakeEl(),
  tankRowEl: createFakeEl(),
  vehSteerBaseEl: createFakeEl({
    getBoundingClientRect: () => ({ left: 20, top: 200, width: 120, height: 120 }),
  }),
  vehSteerKnobEl: createFakeEl(),
  fireBtn: createFakeEl(),
  fireLabelEl: createFakeEl(),
  fireLeftBtn: createFakeEl(),
  aimBtn: createFakeEl(),
  jumpBtn: createFakeEl(),
  reloadBtn: createFakeEl(),
  modeBtn: createFakeEl(),
  useBtn: createFakeEl(),
  interactBtn: createFakeEl(),
  driveBtn: createFakeEl(),
  exitBtn: createFakeEl(),
  hitchBtn: createFakeEl(),
  toolBtn: createFakeEl(),
  undoBtn: createFakeEl(),
  refillBtn: createFakeEl(),
  vehInteractBtn: createFakeEl(),
  tankFireBtn: createFakeEl(),
  fwdBtn: createFakeEl(),
  bwdBtn: createFakeEl(),
};
const touchUI = new TouchControlsUI({ refs: touchRefs, uiConfig: uiCfg.touch });
touchUI.bindInput(input);

touchUI.updateState(true, {
  drivingMode: null,
  hasPrimaryAction: true,
  fireShortLabel: 'FIRE',
  hasAimAction: true,
  hasGun: true,
  canToggleMode: true,
  fireModeLabel: 'SINGLE',
});
assert.equal(touchRefs.rootEl.hidden, false);
assert.equal(touchRefs.modeBtn.hidden, false);
assert.ok(touchRefs.modeBtn.textContent.includes('SINGLE'));
touchRefs.modeBtn.dispatchEvent('click');
assert.equal(input.isFireModePressed(), true, 'Tapping mobile mode button must pulse KeyB');

touchUI.updateState(true, {
  drivingMode: 'tractor',
  hasAttached: true,
  canHitch: true,
  toolActive: true,
  canUndoPlow: true,
  refillLabel: '',
  vehInteractLabel: '🌱 Grass Mode',
});
assert.equal(touchRefs.vehLeftEl.hidden, false);
assert.equal(touchRefs.vehRightEl.hidden, false);
assert.equal(touchRefs.undoBtn.hidden, false);
assert.equal(touchRefs.vehInteractBtn.hidden, false);
touchRefs.undoBtn.dispatchEvent('click');
assert.equal(input.isRestoreGrassPressed(), true, 'Tapping Undo must pulse KeyX');

// Circular Steering Joystick: left -> right < 0, center forward stays 0, release -> 0
touchRefs.vehSteerBaseEl.dispatchEvent('touchstart', {
  changedTouches: [{ identifier: 1, clientX: 40, clientY: 260 }],
});
assert.ok(input.getMoveAxes().right < -0.5, 'Dragging steering left must steer left');
assert.equal(input.getMoveAxes().forward, 0, 'Left steering joystick must not apply throttle');
touchRefs.vehSteerBaseEl.dispatchEvent('touchmove', {
  changedTouches: [{ identifier: 1, clientX: 120, clientY: 260 }],
});
assert.ok(input.getMoveAxes().right > 0.5, 'Dragging steering right must steer right');
touchRefs.vehSteerBaseEl.dispatchEvent('touchend', {
  changedTouches: [{ identifier: 1, clientX: 120, clientY: 260 }],
});
assert.equal(input.getMoveAxes().right, 0, 'Releasing steering joystick must reset steering to center');

// Forward & Backward vertical rocker hold/release
touchRefs.fwdBtn.dispatchEvent('touchstart', { changedTouches: [{ identifier: 2 }] });
assert.equal(input.getMoveAxes().forward, 1, 'Holding Forward arrow must drive forward');
touchRefs.fwdBtn.dispatchEvent('touchend', { changedTouches: [{ identifier: 2 }] });
assert.equal(input.getMoveAxes().forward, 0, 'Releasing Forward arrow must stop input');

touchRefs.bwdBtn.dispatchEvent('touchstart', { changedTouches: [{ identifier: 3 }] });
assert.equal(input.getMoveAxes().forward, -1, 'Holding Backward arrow must reverse');
touchRefs.bwdBtn.dispatchEvent('touchend', { changedTouches: [{ identifier: 3 }] });
assert.equal(input.getMoveAxes().forward, 0, 'Releasing Backward arrow must stop reverse input');

touchRefs.exitBtn.dispatchEvent('click');
assert.equal(input.isQuitOrThrowPressed(), true, 'Tapping Exit Vehicle must pulse KeyQ');

touchRefs.driveBtn.dispatchEvent('click');
assert.equal(input.isVehicleInteractPressed(), true, 'Tapping Drive Vehicle must pulse KeyF');

touchRefs.useBtn.dispatchEvent('click');
assert.equal(input.isUseItemPressed(), true, 'Tapping Use Consumable must pulse KeyV');

input._onKeyDown({ code: 'KeyO', target: { tagName: 'CANVAS' } });
assert.equal(input.isFarmHubPressed(), true, 'KeyO should open Farming Hub');

input._onKeyDown({ code: 'KeyI', target: { tagName: 'CANVAS' } });
assert.equal(input.isInventoryPressed(), false, 'KeyI must not open Inventory/Bag');
input._onKeyDown({ code: 'KeyE', target: { tagName: 'CANVAS' } });
assert.equal(input.isInventoryPressed(), true, 'KeyE must open Inventory/Bag');
assert.equal(input.getCameraTurn(), 0, 'KeyE must not rotate camera when bound to Bag');

// CSS portrait-to-landscape (+90deg) touch mapping check
assert.deepEqual(mapTouchToGameAxes(12, -8, false), { dx: 12, dy: -8 });
assert.deepEqual(mapTouchToGameAxes(-10, 25, true), { dx: 25, dy: 10 });

// Simultaneous forward hold + steering must preserve forward axis (BUG-008) & destroy() must prevent StrictMode double-toggle (BUG-002)
touchRefs.fwdBtn.dispatchEvent('touchstart', { changedTouches: [{ identifier: 9 }] });
touchRefs.vehSteerBaseEl.dispatchEvent('touchstart', { changedTouches: [{ identifier: 10, clientX: 120, clientY: 260 }] });
assert.equal(input.getMoveAxes().forward, 1, 'Steering while holding forward must keep forward = 1');
assert.ok(input.getMoveAxes().right > 0.5, 'Simultaneous steer + gas must work cleanly');
touchRefs.fwdBtn.dispatchEvent('touchend', { changedTouches: [{ identifier: 9 }] });
touchRefs.vehSteerBaseEl.dispatchEvent('touchend', { changedTouches: [{ identifier: 10 }] });

touchUI.destroy();
const touchUI2 = new TouchControlsUI({ refs: touchRefs, uiConfig: uiCfg.touch });
touchUI2.bindInput(input);
assert.equal(input.isAiming(), false);
touchRefs.aimBtn.dispatchEvent('click');
assert.equal(input.isAiming(), true, 'Remounting after destroy() must toggle aim exactly once');
touchRefs.aimBtn.dispatchEvent('click');
assert.equal(input.isAiming(), false);
touchUI2.destroy();

if (hadWindow) globalThis.window = prevWindow;
else delete globalThis.window;

// 7. React Component Consistency Verification: Check key UI IDs exist in src/components/ & index.html
import path from 'node:path';
const collectJsx = (dir) => {
  let buf = '';
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) buf += collectJsx(full);
    else if (entry.name.endsWith('.jsx') || entry.name.endsWith('.js')) buf += fs.readFileSync(full, 'utf8');
  }
  return buf;
};
const uiSources = fs.readFileSync('index.html', 'utf8') + collectJsx('src/components');
assert.ok(uiSources.includes('id="root"'), 'Expected React root mount in index.html');
for (const id of [
  'top-env-pill',
  'coins-add-btn',
  'farm-hub-toggle',
  'bag-toggle',
  'menu-toggle',
  'veh-health-card',
  'veh-kph',
  'veh-fuel-pct',
  'shop-search-input',
  'shop-location-notice',
  'shop-confirm-row',
  'touch-mode-btn',
  'touch-undo-btn',
  'touch-veh-steer-base',
  'touch-veh-throttle-pill',
  'touch-fwd-btn',
  'touch-bwd-btn',
  'touch-exit-btn',
]) {
  assert.ok(uiSources.includes(`id="${id}"`), `Expected UI component id="${id}" in React tree`);
}
for (const removedId of [
  'veh-coins',
  'veh-alert-2',
  'veh-rpm',
  'veh-controls-toggle',
  'touch-cam-btn',
  'touch-steer-left',
  'touch-steer-right',
  'touch-gas-btn',
  'touch-rev-btn',
  'touch-brake-btn',
]) {
  assert.ok(!uiSources.includes(`id="${removedId}"`), `Removed id="${removedId}" must not exist in React tree`);
}

console.log('ALL STAGE 6 UI AUTOMATED CHECKS PASSED (7 suites)');
