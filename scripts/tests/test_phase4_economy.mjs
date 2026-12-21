import assert from 'node:assert/strict';
import * as THREE from 'three';

import { Inventory, ITEMS } from '../../src/entities/Inventory.js';
import { getDifficultyShopPrice, getDifficultySpec, getDifficultyUpgradeCost } from '../../src/config/difficulty.js';
import { SELL_VALUES, SHOP_CATALOG, SHOP_CATEGORIES, STORE_LEVELS } from '../../src/entities/ShopCatalog.js';
import { MarketSystem } from '../../src/entities/MarketSystem.js';
import { FarmStorage, STORAGE_SPOT } from '../../src/entities/FarmStorage.js';
import { ResourceDrop, ResourceNode } from '../../src/entities/ResourceNode.js';

// 1. Inventory & DataRegistry-backed ITEMS
const inv = new Inventory();
assert.equal(ITEMS.rifle.weaponId, 'rifle');
assert.equal(ITEMS.wood.maxStack, 5);
assert.equal(ITEMS.crop.maxStack, 5);
assert.equal(ITEMS.stone.maxStack, 5);
assert.equal(ITEMS.gold.maxStack, 5);
assert.equal(ITEMS.wheatseed.maxStack, 5);
const leftover = inv.addItem('wood', 70);
assert.equal(leftover, 0);
assert.equal(inv.slots[0].count, 5);
assert.equal(inv.slots[1].count, 5);
assert.equal(inv.consumeItem('wood', 10), 10);
assert.equal(inv.getItemCount('wood'), 60);

inv.addItem('stone', 2);
inv.addItem('bandage', 2);
const bandageSlot = inv.slots.findIndex((s) => s?.id === 'bandage');
assert.equal(bandageSlot, 1);
inv.swapSlots(0, bandageSlot);
assert.equal(inv.slots[0].id, 'bandage');
const mockPlayer = {
  health: 50,
  maxHealth: 100,
  heal(amt, cap = 100) {
    const before = this.health;
    this.health = Math.min(cap, this.health + amt);
    return this.health - before;
  },
  restoreEnergy() { return 0; },
};
const used = inv.useSelected(mockPlayer);
assert.equal(used.used, true);
assert.equal(mockPlayer.health, 60);

// 2. ShopCatalog & MarketSystem
assert.equal(SELL_VALUES.wood, 4);
assert.equal(SELL_VALUES.stone, 6);
assert.equal(SELL_VALUES.gold, 16);
assert.equal(SELL_VALUES.crop, 6);
const seedShopItem = SHOP_CATALOG.find((i) => i.id === 'wheatseed');
assert.equal(seedShopItem?.price, 2);
assert.equal(SELL_VALUES.crop, seedShopItem.price * 3, 'Normal wheat sell price must be 3x seed bag price');
assert.equal(SHOP_CATEGORIES.length, 8);
assert.equal(SHOP_CATALOG.length, 43);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'vest1')?.unlockLevel, 1);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'vest2')?.unlockLevel, 2);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'vest3')?.unlockLevel, 3);
const seedInv = new Inventory();
seedInv.addItem('wheatseed', 1);
assert.equal(seedInv.slots[0]?.seeds, 5, '1 Wheat Seed Bag must hold 5 planting charges');
seedInv.selectSlot(0);
for (let c = 0; c < 4; c += 1) {
  assert.equal(seedInv.consumeSelectedSeed(5)?.consumed, true);
}
assert.equal(seedInv.slots[0]?.seeds, 1);
assert.equal(seedInv.consumeSelectedSeed(5)?.consumed, true);
assert.equal(seedInv.slots[0], null, '5th planted crop should consume the Wheat Seed Bag');
assert.equal(SHOP_CATALOG.find((i) => i.id === 'hammer')?.unlockLevel, 1);
assert.equal(STORE_LEVELS.length, 3);
assert.equal(STORE_LEVELS[1].upgradeCost, 500);
assert.equal(STORE_LEVELS[2].upgradeCost, 1100);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'hoe')?.unlockLevel, 1);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'wateringcan')?.unlockLevel, 1);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'sickle')?.unlockLevel, 1);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'plow2')?.unlockLevel, 2);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'seeder2')?.unlockLevel, 2);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'pump2')?.unlockLevel, 2);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'trailer2')?.unlockLevel, 2);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'plow3')?.unlockLevel, 3);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'seeder3')?.unlockLevel, 3);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'pump3')?.unlockLevel, 3);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'trailer3')?.unlockLevel, 3);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'tractor')?.unlockLevel, 2);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'tractor2')?.unlockLevel, 2);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'tractor3')?.unlockLevel, 3);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'harvester')?.unlockLevel, 2);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'harvester2')?.unlockLevel, 3);
assert.equal(SHOP_CATALOG.find((i) => i.id === 'vehicle')?.unlockLevel, 3);
assert.ok(SHOP_CATALOG.some((i) => i.id === 'silo' && i.type === 'item'), 'Grain Silo should be buyable from Store');

// 2b. 0.2.1 Inventory 3x3 backpack size + dropOneFromSelected + custom Silo locations
assert.equal(inv.hotbarSize, 9);
assert.equal(inv.totalSize, 18, 'Inventory must be 9 hotbar + 3x3 (9) backpack = 18 slots');
const dropRes = inv.dropOneFromSelected();
assert.equal(dropRes.dropped, true);
assert.equal(dropRes.id, 'bandage');

// 2c. Watering Can 6-tile capacity & refill
const canInv = new Inventory();
canInv.addItem('wateringcan', 1);
assert.equal(canInv.getSelectedItem()?.water, 6, 'Watering Can must start with 6 water charges');
for (let i = 0; i < 6; i += 1) {
  const cRes = canInv.consumeSelectedWater(1);
  assert.equal(cRes.consumed, true);
}
assert.equal(canInv.getSelectedItem()?.water, 0);
assert.equal(canInv.consumeSelectedWater(1).consumed, false, 'Watering Can must block use once 6 tiles watered');
assert.equal(canInv.refillSelectedWater().water, 6, 'Refill must restore Watering Can back to 6 tiles');

const market = new MarketSystem();
assert.equal(market.getPrice('crop'), 6);
const shift = market.advanceMarket();
assert.equal(shift.changed, true);
assert.ok(['boom', 'high', 'low', 'normal'].includes(market.getTrend('crop')));
assert.ok(market.getPrice('crop') > 6, 'Shift 1 wheat surge must go above normal price');
let sawDown = false;
for (let i = 0; i < 8; i += 1) {
  market.advanceMarket();
  if (market.getPrice('crop') < 6) sawDown = true;
}
assert.equal(sawDown, true, 'Market fluctuations must also allow wheat price to go below normal');

// 2d. Difficulty / Game Level price & market scaling
const tractorShop = SHOP_CATALOG.find((i) => i.id === 'tractor');
assert.equal(getDifficultyShopPrice(tractorShop, 'normal'), tractorShop.price);
assert.equal(getDifficultyShopPrice(tractorShop, 'medium'), Math.round(tractorShop.price * 1.25));
assert.equal(getDifficultyShopPrice(tractorShop, 'high'), Math.round(tractorShop.price * 1.5));
assert.equal(getDifficultyUpgradeCost(500, 'medium'), 625);
assert.equal(getDifficultyUpgradeCost(1100, 'high'), 1650);
market.reset();
market.setDifficultyMultiplier(getDifficultySpec('high').sellPriceMult);
assert.ok(market.getPrice('gold') < SELL_VALUES.gold, 'High difficulty should tighten market sell prices');

// 3. FarmStorage
const storage = new FarmStorage();
assert.equal(storage.capacity, 200);
assert.equal(storage.isNear({ x: STORAGE_SPOT.x, z: STORAGE_SPOT.z }), true);
assert.equal(storage.depositFromInventory(inv, 'wood', 30), 30);
assert.equal(storage.getRemainingCapacity(), 170);
assert.equal(storage.withdrawToInventory(inv, 'wood', 10), 10);
assert.equal(storage.getCount('wood'), 20);

// 4. ResourceNode & Shared ResourceDrop Mesh Buffers
const treeNode = new ResourceNode('tree', 0, 0, 0, new THREE.Group(), 1.0);
assert.equal(treeNode.canHarvestWith('axe'), true);
assert.equal(treeNode.canHarvestWith('pickaxe'), false);
const hitRes = treeNode.hit(60);
assert.equal(hitRes.destroyed, true);
assert.equal(hitRes.dropId, 'wood');
assert.equal(hitRes.dropCount, 3);

const dropA = new ResourceDrop('wood', 3, 1, 0, 1);
const dropB = new ResourceDrop('wood', 2, 2, 0, 2);
assert.equal(dropA.mesh.geometry, dropB.mesh.geometry);
assert.equal(dropA.mesh.material, dropB.mesh.material);

console.log('ALL PHASE 4 STEP 2 (RESOURCES / INVENTORY / ECONOMY) TESTS PASSED');
