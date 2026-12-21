import { defaultConfigManager } from '../core/ConfigManager.js';
import { defaultDataRegistry } from '../core/DataRegistry.js';

export const ITEMS = defaultDataRegistry.getAll('items');

/**
 * Minecraft-style 18-slot inventory (9 hotbar slots + 3x3 = 9 backpack slots).
 * Player starts with an empty inventory and 150 coins.
 */
export class Inventory {
  constructor(configManager = defaultConfigManager) {
    const invCfg = configManager.get('game', 'inventory', { hotbarSize: 9, backpackSize: 9 });
    this.hotbarSize = Number(invCfg.hotbarSize ?? 9);
    const backpackSize = Number(invCfg.backpackSize ?? 9);
    this.totalSize = this.hotbarSize + backpackSize;
    this.slots = new Array(this.totalSize).fill(null);
    this.selectedSlot = 0;
    this.reset();
  }

  reset() {
    this.slots.fill(null);
    this.selectedSlot = 0;
  }

  getItemCount(id) {
    let total = 0;
    for (const slot of this.slots) {
      if (slot && slot.id === id) total += slot.count;
    }
    return total;
  }

  consumeItem(id, amount) {
    let remaining = amount;
    for (let i = 0; i < this.totalSize && remaining > 0; i += 1) {
      const slot = this.slots[i];
      if (!slot || slot.id !== id) continue;
      const take = Math.min(remaining, slot.count);
      slot.count -= take;
      remaining -= take;
      if (slot.count <= 0) {
        this.slots[i] = null;
      }
    }
    return amount - remaining;
  }

  selectSlot(index) {
    if (index < 0 || index >= this.hotbarSize) return;
    this.selectedSlot = index;
  }

  getSelectedItem() {
    const entry = this.slots[this.selectedSlot];
    if (!entry) return null;
    return { ...entry, meta: ITEMS[entry.id] };
  }

  addItem(id, count = 1) {
    const meta = ITEMS[id];
    if (!meta || count <= 0) return count;

    let remaining = count;

    for (let i = 0; i < this.totalSize && remaining > 0; i += 1) {
      const slot = this.slots[i];
      if (slot && slot.id === id && slot.count < meta.maxStack) {
        const add = Math.min(remaining, meta.maxStack - slot.count);
        slot.count += add;
        remaining -= add;
      }
    }

    for (let i = 0; i < this.totalSize && remaining > 0; i += 1) {
      if (!this.slots[i]) {
        const add = Math.min(remaining, meta.maxStack);
        const slot = { id, count: add };
        if (meta.maxWater > 0) {
          slot.water = meta.maxWater;
        }
        if (id === 'wheatseed') {
          slot.seeds = 5;
        }
        this.slots[i] = slot;
        remaining -= add;
      }
    }

    return remaining;
  }

  consumeSelectedWater(amount = 1) {
    const entry = this.slots[this.selectedSlot];
    if (!entry) return null;
    const meta = ITEMS[entry.id];
    if (!meta?.maxWater) return null;
    const cur = Number.isFinite(entry.water) ? entry.water : meta.maxWater;
    if (cur <= 0) {
      entry.water = 0;
      return { consumed: false, water: 0, maxWater: meta.maxWater };
    }
    entry.water = Math.max(0, cur - Math.max(1, Math.floor(amount)));
    return { consumed: true, water: entry.water, maxWater: meta.maxWater };
  }

  refillSelectedWater() {
    const entry = this.slots[this.selectedSlot];
    if (!entry) return null;
    const meta = ITEMS[entry.id];
    if (!meta?.maxWater) return null;
    const cur = Number.isFinite(entry.water) ? entry.water : meta.maxWater;
    const added = Math.max(0, meta.maxWater - cur);
    entry.water = meta.maxWater;
    return { added, water: entry.water, maxWater: meta.maxWater };
  }

  /**
   * Consumes 1 seed plant charge from the selected `wheatseed` bag (each bag plants 5 wheat crops).
   */
  consumeSelectedSeed(seedsPerBag = 5) {
    const entry = this.slots[this.selectedSlot];
    if (!entry || entry.id !== 'wheatseed' || entry.count <= 0) return null;
    const cur = Number.isFinite(entry.seeds) ? entry.seeds : seedsPerBag;
    const next = cur - 1;
    if (next <= 0) {
      entry.count -= 1;
      if (entry.count <= 0) {
        this.slots[this.selectedSlot] = null;
        return { consumed: true, seedsLeft: 0, bagsLeft: 0 };
      }
      entry.seeds = seedsPerBag;
      return { consumed: true, seedsLeft: seedsPerBag, bagsLeft: entry.count };
    }
    entry.seeds = next;
    return { consumed: true, seedsLeft: next, bagsLeft: entry.count };
  }

  swapSlots(fromIndex, toIndex) {
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      toIndex < 0 ||
      fromIndex >= this.totalSize ||
      toIndex >= this.totalSize
    ) {
      return;
    }

    const fromSlot = this.slots[fromIndex];
    const toSlot = this.slots[toIndex];

    if (fromSlot && toSlot && fromSlot.id === toSlot.id) {
      const maxStack = ITEMS[toSlot.id].maxStack;
      const space = maxStack - toSlot.count;
      if (space > 0) {
        const move = Math.min(space, fromSlot.count);
        toSlot.count += move;
        fromSlot.count -= move;
        if (fromSlot.count <= 0) {
          this.slots[fromIndex] = null;
        }
        return;
      }
    }

    this.slots[fromIndex] = toSlot;
    this.slots[toIndex] = fromSlot;
  }

  useSelected(player) {
    const entry = this.slots[this.selectedSlot];
    if (!entry) return { used: false, message: '' };

    const meta = ITEMS[entry.id];
    if (!meta || (!meta.heal && !meta.energy)) {
      return { used: false, message: `${meta?.name || 'Item'} cannot be consumed.` };
    }

    const healCap = meta.healCap ?? player.maxHealth;
    if (meta.heal && !meta.energy && player.health >= healCap) {
      return {
        used: false,
        message: `${meta.name}: Health already at ${healCap}%+ (use Boost to heal to 100%).`,
      };
    }

    const gainedHp = meta.heal ? player.heal(meta.heal, healCap) : 0;
    const gainedEn = meta.energy ? player.restoreEnergy(meta.energy) : 0;

    if (gainedHp === 0 && gainedEn === 0) {
      return { used: false, message: `${meta.name}: Already at maximum.` };
    }

    entry.count -= 1;
    if (entry.count <= 0) {
      this.slots[this.selectedSlot] = null;
    }

    const parts = [];
    if (gainedHp > 0) parts.push(`+${Math.round(gainedHp)} HP`);
    if (gainedEn > 0) parts.push(`+${Math.round(gainedEn)} Boost`);
    return { used: true, message: `Used ${meta.name} (${parts.join(', ')})` };
  }

  dropOneFromSelected() {
    const entry = this.slots[this.selectedSlot];
    if (!entry) return { dropped: false };
    const meta = ITEMS[entry.id] || null;
    const droppedId = entry.id;
    entry.count -= 1;
    if (entry.count <= 0) {
      this.slots[this.selectedSlot] = null;
    }
    return { dropped: true, id: droppedId, count: 1, meta };
  }

  /**
   * Extracts a percentage of total item units across inventory (e.g. 10% on death to drop on ground).
   * Prefers stackable/multi-count slots first so unique 1-count tools are spared when possible.
   */
  removePercentageOfItems(fraction = 0.1) {
    const frac = Math.max(0, Math.min(1, Number(fraction) || 0));
    let totalUnits = 0;
    for (const slot of this.slots) {
      if (slot && slot.count > 0) totalUnits += slot.count;
    }
    if (totalUnits <= 0 || frac <= 0) {
      return { lostCount: 0, remainingCount: totalUnits, droppedItems: [] };
    }
    const toLose = Math.min(totalUnits, Math.max(1, Math.round(totalUnits * frac)));
    const droppedMap = new Map();
    let removed = 0;
    while (removed < toLose) {
      const multiSlots = [];
      const anySlots = [];
      for (let i = 0; i < this.totalSize; i += 1) {
        const s = this.slots[i];
        if (!s || s.count <= 0) continue;
        anySlots.push(i);
        if (s.count > 1) multiSlots.push(i);
      }
      const pool = multiSlots.length > 0 ? multiSlots : anySlots;
      if (pool.length === 0) break;
      const pickIdx = pool[Math.floor(Math.random() * pool.length)];
      const picked = this.slots[pickIdx];
      droppedMap.set(picked.id, (droppedMap.get(picked.id) || 0) + 1);
      picked.count -= 1;
      if (picked.count <= 0) {
        this.slots[pickIdx] = null;
      }
      removed += 1;
    }
    const droppedItems = Array.from(droppedMap, ([id, count]) => ({ id, count }));
    return { lostCount: removed, remainingCount: totalUnits - removed, droppedItems };
  }
}
