import assert from 'node:assert/strict';
import { HUD } from '../../src/ui/HUD.js';
import { UIStore } from '../../src/ui/UIStore.js';

const store = new UIStore();
let purchaseCount = 0;
const hud = new HUD({ onPurchaseItem: () => { purchaseCount += 1; } }, store);

// 1. Slice subscription isolation
let topHudCalls = 0;
let vitalsCalls = 0;
const unsubTop = store.subscribeSlice('topHud', () => { topHudCalls += 1; });
const unsubVitals = store.subscribeSlice('vitals', () => { vitalsCalls += 1; });
const vitalsBefore = store.getSlice('vitals');

hud.setCoins(500);
assert.equal(topHudCalls, 1);
assert.equal(vitalsCalls, 0, 'Updating coins must NOT trigger vitals subscribers');
assert.equal(store.getSlice('topHud').coins, 500);
assert.equal(Object.is(store.getSlice('vitals'), vitalsBefore), true, 'Vitals slice identity must stay unchanged');
unsubTop();
unsubVitals();

// 2. Weapon HUD slice
hud.setWeaponHUD({
  name: 'M416 Rifle',
  mode: 'AUTO',
  canToggleMode: true,
  mag: 30,
  magSize: 30,
  reserve: 90,
  ammoLabel: '5.56mm',
  reloading: false,
});
assert.equal(store.getSlice('weapon').mag, 30);
hud.setWeaponHUD(null);
assert.equal(store.getSlice('weapon'), null);

// 3. Shop & Farming Hub actions + purchase confirmation state
hud.setShopOpen(true, 300, { canBuyHere: true }, null);
assert.equal(store.getSlice('shop').open, true);
hud.activeTopTab = 'farming';
assert.equal(store.getSlice('shop').activeTopTab, 'farming');

const expensiveItem = { id: 'tractor', name: 'Vintage Tractor', price: 260, type: 'tractor' };
store.actions.onRequestShopBuy(expensiveItem);
assert.equal(store.getSlice('shop').pendingConfirmItemId, 'tractor', 'High-value buy should arm 2-tap confirm');
assert.equal(purchaseCount, 0);
store.actions.onConfirmShopBuy(expensiveItem);
assert.equal(purchaseCount, 1);
assert.equal(store.getSlice('shop').pendingConfirmItemId, null);

// 4. Vehicle HUD toggle & duplicate guard
hud.setVehicleHUD({ mode: 'tractor', speedMs: 2.0, maxSpeedMs: 4.6, driveSeconds: 10 });
assert.equal(store.getSlice('vehicleHud').visible, true);
assert.equal(store.getSlice('vehicleHud').controlsCollapsed, true);
hud.toggleVehicleControls();
assert.equal(store.getSlice('vehicleHud').controlsCollapsed, false);

// 5. mpCodeInput proxy compatibility
hud.mpCodeInput.value = 'ROOM42';
assert.equal(store.getSlice('mp').joinCode, 'ROOM42');

console.log('ALL REACT UISTORE & HUD BRIDGE TESTS PASSED (5 suites)');
