import { defaultConfigManager } from '../core/ConfigManager.js';

const configuredSilo = defaultConfigManager.get('building', 'siloSpot', null);
export const STORAGE_SPOT = {
  x: Number(configuredSilo?.x ?? -11.5),
  z: Number(configuredSilo?.z ?? 11.2),
  yaw: Number(configuredSilo?.yaw ?? -Math.PI * 0.5),
  interactRadius: Number(configuredSilo?.interactRadius ?? 4.5),
};

/**
 * Farm Grain Silo & Export Storage where harvested Wheat crops and island resources
 * are stored safely while waiting for high market prices.
 */
export class FarmStorage {
  constructor(capacity = Number(defaultConfigManager.get('building', 'defaultStorageCapacity', 200))) {
    this.capacity = capacity;
    this.locations = null;
    this.stored = {
      crop: 0,
      wood: 0,
      stone: 0,
      gold: 0,
    };
  }

  setLocations(list) {
    this.locations = Array.isArray(list) ? list : null;
  }

  isNear(pos, maxDist = STORAGE_SPOT.interactRadius) {
    if (!pos) return false;
    const spots = this.locations !== null ? this.locations : [STORAGE_SPOT];
    const maxSq = maxDist * maxDist;
    for (let i = 0; i < spots.length; i += 1) {
      const s = spots[i];
      if (!s) continue;
      const dx = pos.x - s.x;
      const dz = pos.z - s.z;
      if (dx * dx + dz * dz <= maxSq) return true;
    }
    return false;
  }

  getCount(id) {
    return this.stored[id] || 0;
  }

  getTotalStored() {
    return Object.values(this.stored).reduce((sum, n) => sum + n, 0);
  }

  getRemainingCapacity() {
    return Math.max(0, this.capacity - this.getTotalStored());
  }

  depositFromInventory(inventory, id, requested = Infinity) {
    if (!(id in this.stored) || !inventory) return 0;
    const available = inventory.getItemCount(id);
    const space = this.getRemainingCapacity();
    const qty = Math.min(available, space, requested);
    if (qty <= 0) return 0;
    inventory.consumeItem(id, qty);
    this.stored[id] += qty;
    return qty;
  }

  withdrawToInventory(inventory, id, requested = Infinity) {
    if (!(id in this.stored) || !inventory) return 0;
    const available = this.stored[id];
    const qty = Math.min(available, requested);
    if (qty <= 0) return 0;
    const leftover = inventory.addItem(id, qty);
    const added = qty - leftover;
    this.stored[id] -= added;
    return added;
  }

  takeDirect(id, requested = 1) {
    if (!(id in this.stored)) return 0;
    const qty = Math.min(this.stored[id], requested);
    this.stored[id] -= qty;
    return qty;
  }

  depositDirect(id, requested = 1) {
    if (!(id in this.stored) || requested <= 0) return 0;
    const qty = Math.min(this.getRemainingCapacity(), Math.floor(requested));
    if (qty <= 0) return 0;
    this.stored[id] += qty;
    return qty;
  }

  reset() {
    this.stored = { crop: 0, wood: 0, stone: 0, gold: 0 };
  }
}
