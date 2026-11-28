import { GAME_SETTINGS } from '../config/settings.js';

export const ITEMS = {
  rifle: {
    id: 'rifle',
    name: 'M416 Rifle',
    icon: '🔫',
    maxStack: 1,
    weaponId: 'rifle',
    description: '5.56mm Assault Rifle (LMB Fire · RMB Aim · B Mode · R Reload)',
  },
  pistol: {
    id: 'pistol',
    name: 'P92 Pistol',
    icon: '🔫',
    maxStack: 1,
    weaponId: 'pistol',
    description: '9mm Sidearm (LMB Fire · RMB Aim · R Reload)',
  },
  axe: {
    id: 'axe',
    name: 'Woodcutter Axe',
    icon: '🪓',
    maxStack: 1,
    toolId: 'axe',
    description: 'Chop trees to collect Wood (Left Click / J)',
  },
  pickaxe: {
    id: 'pickaxe',
    name: 'Mining Pickaxe',
    icon: '⛏️',
    maxStack: 1,
    toolId: 'pickaxe',
    description: 'Mine boulders to collect Stone & Gold (Left Click / J)',
  },
  ammo556: {
    id: 'ammo556',
    name: '5.56mm Ammo',
    icon: '🟨',
    maxStack: 180,
    description: 'Rifle ammunition',
  },
  ammo9: {
    id: 'ammo9',
    name: '9mm Ammo',
    icon: '🟧',
    maxStack: 120,
    description: 'Pistol ammunition',
  },
  wood: {
    id: 'wood',
    name: 'Wood Log',
    icon: '🪵',
    maxStack: 64,
    description: 'Harvested timber (sell for 🪙 5 or fuel Sand Collector)',
  },
  stone: {
    id: 'stone',
    name: 'Stone',
    icon: '🪨',
    maxStack: 64,
    description: 'Mined stone (sell at Store for 🪙 7)',
  },
  gold: {
    id: 'gold',
    name: 'Gold Ore',
    icon: '✨',
    maxStack: 64,
    description: 'Precious gold ore (sell at Store for 🪙 18)',
  },
  crop: {
    id: 'crop',
    name: 'Wheat Harvest',
    icon: '🌾',
    maxStack: 64,
    heal: 8,
    healCap: 100,
    description: 'Fresh farm crop (sell for 🪙 22 or eat for +8 HP)',
  },
  wheatseed: {
    id: 'wheatseed',
    name: 'Wheat Seed Bag',
    icon: '🌰',
    maxStack: 20,
    description: 'Refills Tractor Seed Drill hopper (press R inside Tractor)',
  },
  sapling: {
    id: 'sapling',
    name: 'Pine Sapling',
    icon: '🌲',
    maxStack: 32,
    placeable: 'sapling',
    description: 'Plant on grass to grow a harvestable Pine Tree (LMB Plant)',
  },
  decostone: {
    id: 'decostone',
    name: 'Decorative Stone',
    icon: '🪨',
    maxStack: 64,
    placeable: 'decostone',
    description: 'Place decorative boulders anywhere on the island (LMB Place · RMB Reclaim)',
  },
  fence: {
    id: 'fence',
    name: 'Wooden Fence',
    icon: '🪵',
    maxStack: 32,
    placeable: 'fence',
    description: 'Defensive fence wall that blocks Zombies (LMB Place · RMB Reclaim)',
  },
  sandcollector: {
    id: 'sandcollector',
    name: 'Sand Collector',
    icon: '🏗️',
    maxStack: 5,
    placeable: 'sandcollector',
    description: 'Place near the ocean coast to dredge sand & expand your island (LMB Place)',
  },
  bandage: {
    id: 'bandage',
    name: 'Bandage',
    icon: '🩹',
    maxStack: 10,
    heal: 10,
    healCap: 75,
    description: 'Heals +10 HP (up to 75%)',
  },
  firstaid: {
    id: 'firstaid',
    name: 'First Aid Kit',
    icon: '🧰',
    maxStack: 5,
    heal: 75,
    healCap: 75,
    description: 'Restores HP up to 75%',
  },
  medkit: {
    id: 'medkit',
    name: 'Med Kit',
    icon: '🏥',
    maxStack: 2,
    heal: 100,
    healCap: 100,
    description: 'Restores HP to 100%',
  },
  energydrink: {
    id: 'energydrink',
    name: 'Energy Drink',
    icon: '🥤',
    maxStack: 8,
    energy: 40,
    description: '+40 Boost Energy (regen + speed)',
  },
  painkiller: {
    id: 'painkiller',
    name: 'Painkiller',
    icon: '💊',
    maxStack: 5,
    energy: 60,
    description: '+60 Boost Energy (regen + speed)',
  },
};

/**
 * Minecraft-style 36-slot inventory (9 hotbar slots + 27 backpack slots).
 * Player starts with an empty inventory and 150 coins.
 */
export class Inventory {
  constructor() {
    const { hotbarSize, backpackSize } = GAME_SETTINGS.inventory;
    this.hotbarSize = hotbarSize;
    this.totalSize = hotbarSize + backpackSize;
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
        this.slots[i] = { id, count: add };
        remaining -= add;
      }
    }

    return remaining;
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
}
