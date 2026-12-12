import assert from 'node:assert/strict';
import * as THREE from 'three';

import { Inventory, ITEMS } from '../../src/entities/Inventory.js';
import { SELL_VALUES, SHOP_CATALOG, SHOP_CATEGORIES } from '../../src/entities/ShopCatalog.js';
import { MarketSystem } from '../../src/entities/MarketSystem.js';
import { FarmStorage, STORAGE_SPOT } from '../../src/entities/FarmStorage.js';
import { ResourceDrop, ResourceNode } from '../../src/entities/ResourceNode.js';

// 1. Inventory & DataRegistry-backed ITEMS
const inv = new Inventory();
assert.equal(ITEMS.rifle.weaponId, 'rifle');
assert.equal(ITEMS.wood.maxStack, 64);
const leftover = inv.addItem('wood', 70);
assert.equal(leftover, 0);
assert.equal(inv.slots[0].count, 64);
assert.equal(inv.slots[1].count, 6);
assert.equal(inv.consumeItem('wood', 10), 10);
assert.equal(inv.getItemCount('wood'), 60);

inv.addItem('bandage', 2);
inv.swapSlots(0, 2);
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
assert.equal(SELL_VALUES.crop, 22);
assert.equal(SHOP_CATEGORIES.length, 7);
assert.equal(SHOP_CATALOG.length, 23);

const market = new MarketSystem();
assert.equal(market.getPrice('crop'), 22);
const shift = market.advanceMarket();
assert.equal(shift.changed, true);
assert.ok(['boom', 'high', 'low', 'normal'].includes(market.getTrend('crop')));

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
