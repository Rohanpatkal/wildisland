import cropsData from '../../data/crops/wheat.json' with { type: 'json' };
import itemsData from '../../data/items/items.json' with { type: 'json' };
import shopData from '../../data/items/shop.json' with { type: 'json' };
import weaponsData from '../../data/items/weapons.json' with { type: 'json' };
import resourcesData from '../../data/resources/resources.json' with { type: 'json' };
import zombiesData from '../../data/enemies/zombies.json' with { type: 'json' };
import pirateRolesData from '../../data/pirates/roles.json' with { type: 'json' };
import pirateFactionsData from '../../data/pirates/factions.json' with { type: 'json' };

function deepFreeze(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  Object.freeze(obj);
  for (const val of Object.values(obj)) {
    if (val && typeof val === 'object' && !Object.isFrozen(val)) {
      deepFreeze(val);
    }
  }
  return obj;
}

/**
 * Read-only registry for static immutable game definitions loaded from JSON.
 * Keeps static specs separate from mutable runtime gameplay state.
 */
export class DataRegistry {
  constructor() {
    this._categories = new Map();
    this.registerCategory('crops', cropsData);
    this.registerCategory('items', itemsData);
    this.registerCategory('shop', shopData);
    this.registerCategory('weapons', weaponsData);
    this.registerCategory('resources', resourcesData);
    this.registerCategory('zombies', zombiesData);
    this.registerCategory('pirateRoles', pirateRolesData);
    this.registerCategory('pirateFactions', pirateFactionsData);
  }

  /**
   * Registers and freezes an immutable definition dictionary for `category`.
   * @param {string} category
   * @param {Record<string, object>} records
   */
  registerCategory(category, records) {
    if (!category || !records || typeof records !== 'object') return;
    const cloned = JSON.parse(JSON.stringify(records));
    this._categories.set(category, deepFreeze(cloned));
  }

  /**
   * Returns a single immutable record by category and id.
   * @param {string} category
   * @param {string} id
   * @returns {object | null}
   */
  get(category, id) {
    const map = this._categories.get(category);
    return map && Object.prototype.hasOwnProperty.call(map, id) ? map[id] : null;
  }

  /**
   * Checks whether `id` exists in `category`.
   * @param {string} category
   * @param {string} id
   * @returns {boolean}
   */
  has(category, id) {
    return this.get(category, id) !== null;
  }

  /**
   * Returns the frozen map for a category.
   * @param {string} category
   * @returns {Record<string, object>}
   */
  getAll(category) {
    return this._categories.get(category) || {};
  }

  /**
   * Returns an array of all entry values in `category`.
   * @param {string} category
   * @returns {Array<object>}
   */
  list(category) {
    return Object.values(this.getAll(category));
  }
}

export const defaultDataRegistry = new DataRegistry();
