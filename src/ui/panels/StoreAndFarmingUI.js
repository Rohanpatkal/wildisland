import { getDifficultyShopPrice } from '../../config/difficulty.js';

/**
 * 5 Master Store Menus: clicking any master menu drills into its dedicated Store section.
 */
export const STORE_MASTER_MENUS = [
  {
    id: 'farming',
    icon: '🌾',
    label: 'Farming',
    subtitle: 'Hand Tools, Tractors, Harvesters, Implements & Seeds',
    itemIds: [
      'hoe',
      'wateringcan',
      'sickle',
      'wheatseed',
      'sapling',
      'tractor',
      'tractor2',
      'tractor3',
      'harvester',
      'harvester2',
      'plow',
      'seeder',
      'pump',
      'trailer',
      'plow2',
      'seeder2',
      'pump2',
      'trailer2',
      'plow3',
      'seeder3',
      'pump3',
      'trailer3',
    ],
  },
  {
    id: 'defence',
    icon: '🛡️',
    label: 'Defence',
    subtitle: 'Armor Vests, Weapons, Ammo & Combat Vehicles',
    itemIds: ['vest1', 'vest2', 'vest3', 'pistol', 'ammo9', 'rifle', 'ammo556', 'vehicle', 'tank'],
  },
  {
    id: 'tools',
    icon: '🔧',
    label: 'Tools',
    subtitle: 'Harvesting Axes, Pickaxes & Dredger',
    itemIds: ['axe', 'pickaxe', 'hammer', 'sandcollector'],
  },
  {
    id: 'health',
    icon: '🩹',
    label: 'Health',
    subtitle: 'Bandages, Med Kits & Boost Drinks',
    itemIds: ['bandage', 'firstaid', 'energydrink', 'medkit', 'painkiller'],
  },
  {
    id: 'building',
    icon: '🏗️',
    label: 'Building',
    subtitle: 'Fences, Boulders & Grain Silo',
    itemIds: ['hammer', 'fence', 'decostone', 'silo'],
  },
];

export function filterByMasterMenu(catalog, masterId, query = '') {
  const menu = STORE_MASTER_MENUS.find((m) => m.id === masterId);
  if (!menu) return filterCatalogItems(catalog, 'all', query);
  const idSet = new Set(menu.itemIds);
  const subset = (catalog || []).filter((item) => idSet.has(item.id));
  return filterCatalogItems(subset, 'all', query);
}

/**
 * Returns 80% (20% below buying price) per-unit resell value for an owned item in Garage.
 * @param {object} item
 * @returns {number}
 */
export function getOwnedSellValue(item, difficulty = 'normal') {
  if (!item) return 0;
  const price = getDifficultyShopPrice(item, difficulty);
  const packAmount = Math.max(1, Number(item.amount) || 1);
  return Math.max(1, Math.round((price / packAmount) * 0.8));
}

const CORE_STAT_KEYS = new Set([
  'road speed',
  'work gear',
  'top speed',
  'cannon',
  'work width',
  'hopper cap',
  'tank cap',
  'cargo cap',
  'sale bonus',
  'pack qty',
  'grow time',
  'yield',
  'caliber',
  'damage',
  'round qty',
  'durability',
  'output',
  'capacity',
  'heal',
  'boost',
  'growth',
  'fuel',
]);

/**
 * Splits item stat rows into compact numeric metrics (always visible) vs extra usage/controls (behind ⓘ).
 * @param {Array<[string, string]>} stats
 */
export function splitInspectorStats(stats = []) {
  const coreStats = [];
  const extraStats = [];
  for (const row of stats || []) {
    if (!Array.isArray(row) || row.length < 2) continue;
    const key = String(row[0] || '').trim().toLowerCase();
    if (CORE_STAT_KEYS.has(key) || coreStats.length < 2 && /speed|hp|cap|qty|heal|boost|dmg|damage|cannon|durability/i.test(key)) {
      coreStats.push(row);
    } else {
      extraStats.push(row);
    }
  }
  return { coreStats: coreStats.slice(0, 3), extraStats };
}

/**
 * Filters Store catalog items by category (`'all'` matches all) AND optional case-insensitive search query.
 * @param {Array<object>} catalog
 * @param {string} categoryId
 * @param {string} [query]
 * @returns {Array<object>}
 */
export function filterCatalogItems(catalog, categoryId = 'all', query = '') {
  const cleanQuery = String(query || '').trim().toLowerCase();
  return (catalog || [])
    .filter((item) => {
      const matchesCategory = categoryId === 'all' || item.category === categoryId;
      if (!matchesCategory) return false;
      if (!cleanQuery) return true;
      return (
        String(item.name || '').toLowerCase().includes(cleanQuery) ||
        String(item.description || '').toLowerCase().includes(cleanQuery) ||
        String(item.badge || '').toLowerCase().includes(cleanQuery) ||
        String(item.compatibility || '').toLowerCase().includes(cleanQuery)
      );
    })
    .sort((a, b) => (Number(a.unlockLevel) || 1) - (Number(b.unlockLevel) || 1));
}

/**
 * Selects existing WildLand catalog items for each Farming Management subcategory.
 * Never introduces unimplemented or fake items.
 * @param {string} subTab
 * @param {Array<object>} catalog
 * @returns {Array<object>}
 */
export function buildFarmingSubcategories(subTab, catalog) {
  const list = catalog || [];
  if (subTab === 'farm_vehicles') {
    return list.filter((item) => item.type === 'tractor' || item.type === 'harvester');
  }
  if (subTab === 'farm_equipment') {
    return list.filter(
      (item) =>
        (item.type === 'equipment' &&
          ['plow', 'seeder', 'pump', 'trailer', 'plow2', 'seeder2', 'pump2', 'trailer2', 'plow3', 'seeder3', 'pump3', 'trailer3'].includes(item.id)) ||
        ['hoe', 'wateringcan', 'sickle'].includes(item.id)
    );
  }
  if (subTab === 'farm_seeds') {
    return list.filter((item) => ['wheatseed', 'sapling'].includes(item.id));
  }
  return list.filter(
    (item) =>
      item.type === 'tractor' ||
      item.type === 'harvester' ||
      item.type === 'equipment' ||
      ['hoe', 'wateringcan', 'sickle', 'wheatseed', 'sapling'].includes(item.id)
  );
}

export const PARKING_SPAWN_TYPES = new Set(['tractor', 'harvester', 'equipment', 'vehicle', 'tank']);

/**
 * Resolves unique-vehicle/implement ownership flags across multi-tier tractors, harvesters & implements.
 * @param {object} item
 * @param {object} ownership
 * @returns {boolean}
 */
export function isCatalogItemOwned(item, ownership = {}) {
  if (!item) return false;
  const {
    tractorOwned = false,
    tractorsOwned = {},
    harvestersOwned = {},
    vehicleOwned = false,
    tankOwned = false,
    equipmentsOwned = {},
  } = ownership;
  if (item.type === 'tractor') {
    const key = item.tractorId || item.id || 'tractor';
    if (key in tractorsOwned) return Boolean(tractorsOwned[key]);
    return key === 'tractor' ? Boolean(tractorOwned) : false;
  }
  if (item.type === 'harvester') {
    const key = item.harvesterId || item.id || 'harvester';
    return Boolean(harvestersOwned[key]);
  }
  return (
    (item.type === 'vehicle' && vehicleOwned) ||
    (item.type === 'tank' && tankOwned) ||
    (item.type === 'equipment' && Boolean(equipmentsOwned[item.equipmentType]))
  );
}

/**
 * Evaluates purchase eligibility, confirmation prompt necessity, and user-facing feedback text.
 * @param {{ item: object, coins: number, ownedUnique: boolean, canBuyHere?: boolean, storeLevel?: number, parkingFull?: boolean, confirmMinCoins?: number }} params
 * @returns {{ allowed: boolean, needsConfirm: boolean, buttonText: string, hintText: string }}
 */
export function evaluatePurchaseAction({
  item,
  coins,
  ownedUnique,
  canBuyHere = true,
  storeLevel = 1,
  parkingFull = false,
  confirmMinCoins = 200,
  difficulty = 'normal',
}) {
  if (!item) {
    return { allowed: false, needsConfirm: false, buttonText: 'Select Item', hintText: '' };
  }
  const itemPrice = getDifficultyShopPrice(item, difficulty);
  if (ownedUnique) {
    return {
      allowed: false,
      needsConfirm: false,
      buttonText:
        item.type === 'tractor' || item.type === 'harvester' || item.type === 'equipment'
          ? '✅ Owned in Farm Fleet'
          : '✅ Parked in Bay',
      hintText: 'Already owned and ready on your island.',
    };
  }
  const reqLevel = Math.max(1, Number(item.unlockLevel) || 1);
  const currentLevel = Math.max(1, Math.floor(Number(storeLevel) || 1));
  if (reqLevel > currentLevel) {
    return {
      allowed: false,
      needsConfirm: false,
      buttonText: `🔒 Store Lv ${reqLevel} Required`,
      hintText: `Upgrade Store to Level ${reqLevel} to unlock ${item.name}.`,
    };
  }
  if (parkingFull && PARKING_SPAWN_TYPES.has(item.type)) {
    return {
      allowed: false,
      needsConfirm: false,
      buttonText: '🅿️ Parking Full (2/2)',
      hintText: 'Remove an item from Parking if you want to buy more.',
    };
  }
  if (!canBuyHere) {
    return {
      allowed: false,
      needsConfirm: false,
      buttonText: '📍 Store Counter Only',
      hintText: 'Browse mode: walk to the Supply Store counter (West) [G] to buy.',
    };
  }
  if (coins < itemPrice) {
    const deficit = itemPrice - coins;
    return {
      allowed: false,
      needsConfirm: false,
      buttonText: `🔒 Need 🪙 ${itemPrice}`,
      hintText: `Insufficient coins: earn 🪙 ${deficit} more to buy ${item.name}.`,
    };
  }
  return {
    allowed: true,
    needsConfirm: itemPrice >= confirmMinCoins,
    buttonText: `🛒 Buy Now · 🪙 ${itemPrice}`,
    hintText: itemPrice >= confirmMinCoins ? 'Tap Buy Now to confirm major purchase.' : '',
  };
}

/**
 * Modular controller for the Store Catalog, Farming Management Hub, Garage & Sell Market.
 */
export class StoreAndFarmingUI {
  /**
   * @param {object} options
   */
  constructor({
    catalog,
    categories,
    storePreview,
    uiConfig = {},
    refs,
    callbacks,
  }) {
    this.catalog = catalog;
    this.categories = categories;
    this.storePreview = storePreview;
    this.uiConfig = uiConfig;
    this.refs = refs;
    this.callbacks = callbacks;

    this.activeTopTab = 'store'; // 'store' | 'farming' | 'garage' | 'sell'
    this.activeShopCategory = 'all';
    this.activeFarmSubTab = 'farm_overview';
    this.searchQuery = '';
    this.pendingConfirmItemId = null;
    this.selectedItemId = catalog[0]?.id || null;
    this.lastState = { coins: 150, ownership: {}, inventory: null };

    this._bindEvents();
  }

  _bindEvents() {
    const r = this.refs;
    r.topTabsEl?.querySelectorAll('[data-top-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTopTab = btn.dataset.topTab;
        this.pendingConfirmItemId = null;
        this.render(this.lastState.coins, this.lastState.ownership, this.lastState.inventory);
      });
    });

    r.quickSellBtn?.addEventListener('click', () => {
      this.activeTopTab = 'sell';
      this.pendingConfirmItemId = null;
      this.render(this.lastState.coins, this.lastState.ownership, this.lastState.inventory);
    });

    r.searchInput?.addEventListener('input', (e) => {
      this.searchQuery = e.target.value || '';
      this.pendingConfirmItemId = null;
      this.render(this.lastState.coins, this.lastState.ownership, this.lastState.inventory);
    });

    r.inspBuyBtn?.addEventListener('click', () => {
      const item = this.catalog.find((i) => i.id === this.selectedItemId);
      if (!item) return;
      const ownedUnique = this.isItemOwnedUnique(item, this.lastState.ownership);
      const canBuyHere = this.lastState.ownership?.canBuyHere !== false;
      const confirmMin = this.uiConfig?.confirmPurchaseMinCoins ?? 200;
      const evalRes = evaluatePurchaseAction({
        item,
        coins: this.lastState.coins,
        ownedUnique,
        canBuyHere,
        confirmMinCoins: confirmMin,
      });
      if (!evalRes.allowed) return;
      if (evalRes.needsConfirm && this.pendingConfirmItemId !== item.id) {
        this.pendingConfirmItemId = item.id;
        this._syncConfirmUI(true, item);
        return;
      }
      this.pendingConfirmItemId = null;
      this.callbacks.onPurchaseItem?.(item);
    });

    r.confirmYesBtn?.addEventListener('click', () => {
      const item = this.catalog.find((i) => i.id === this.selectedItemId);
      this.pendingConfirmItemId = null;
      this._syncConfirmUI(false, item);
      if (item) this.callbacks.onPurchaseItem?.(item);
    });

    r.confirmNoBtn?.addEventListener('click', () => {
      this.pendingConfirmItemId = null;
      const item = this.catalog.find((i) => i.id === this.selectedItemId);
      this._syncConfirmUI(false, item);
    });
  }

  _syncConfirmUI(showConfirm, item) {
    const r = this.refs;
    if (r.inspBuyBtn) r.inspBuyBtn.hidden = showConfirm;
    if (r.confirmRowEl) r.confirmRowEl.hidden = !showConfirm;
    if (showConfirm && r.confirmYesBtn && item) {
      r.confirmYesBtn.textContent = `✅ Confirm 🪙 ${item.price}`;
    }
  }

  isItemOwnedUnique(item, ownership = {}) {
    return isCatalogItemOwned(item, ownership);
  }

  _renderSellStrip(inventory) {
    const r = this.refs;
    if (!r.sellBarEl) return;
    r.sellBarEl.innerHTML = '';
    if (!inventory || (this.activeTopTab !== 'store' && this.activeTopTab !== 'sell')) return;

    const sellSpecs = [
      { id: 'wood', icon: '🪵', label: 'Wood' },
      { id: 'stone', icon: '🪨', label: 'Stone' },
      { id: 'gold', icon: '✨', label: 'Gold' },
      { id: 'crop', icon: '🌾', label: 'Wheat' },
    ];
    let totalValue = 0;
    for (const spec of sellSpecs) {
      const count = inventory.getItemCount(spec.id);
      const val = count * this.callbacks.getSellPrice(spec.id);
      totalValue += val;
      if (this.activeTopTab === 'store') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sell-btn';
        btn.disabled = count <= 0;
        btn.textContent = `${spec.icon} ${count} (+🪙 ${val}) ${this.callbacks.getTrendLabel(spec.id)}`;
        btn.addEventListener('click', () => this.callbacks.onSellResource?.(spec.id));
        r.sellBarEl.appendChild(btn);
      }
    }
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'sell-btn';
    allBtn.disabled = totalValue <= 0;
    allBtn.textContent = `💰 Sell All (+🪙 ${totalValue})`;
    allBtn.addEventListener('click', () => this.callbacks.onSellAll?.());
    r.sellBarEl.appendChild(allBtn);
  }

  _renderSidebar() {
    const r = this.refs;
    if (!r.tabsEl) return;
    r.tabsEl.innerHTML = '';

    if (this.activeTopTab === 'farming') {
      const farmTabs = this.uiConfig?.farmingTabs || [
        { id: 'farm_overview', icon: '🌾', label: 'Field & Crops' },
        { id: 'farm_vehicles', icon: '🚜', label: 'Farming Vehicles' },
        { id: 'farm_equipment', icon: '🔧', label: 'Implements' },
        { id: 'farm_seeds', icon: '🌱', label: 'Seeds & Trees' },
      ];
      for (const tab of farmTabs) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fs-cat-btn';
        if (this.activeFarmSubTab === tab.id) btn.classList.add('is-active');
        btn.innerHTML = `<span class="fs-cat-icon">${tab.icon}</span><span>${tab.label}</span>`;
        btn.addEventListener('click', () => {
          this.activeFarmSubTab = tab.id;
          this.pendingConfirmItemId = null;
          this.render(this.lastState.coins, this.lastState.ownership, this.lastState.inventory);
        });
        r.tabsEl.appendChild(btn);
      }
      return;
    }

    for (const cat of this.categories) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'fs-cat-btn';
      if (this.activeTopTab === 'store' && this.activeShopCategory === cat.id) {
        btn.classList.add('is-active');
      }
      btn.innerHTML = `<span class="fs-cat-icon">${cat.icon}</span><span>${cat.label}</span>`;
      btn.addEventListener('click', () => {
        this.activeTopTab = 'store';
        this.activeShopCategory = cat.id;
        this.pendingConfirmItemId = null;
        this.render(this.lastState.coins, this.lastState.ownership, this.lastState.inventory);
      });
      r.tabsEl.appendChild(btn);
    }
  }

  _renderFarmingOverview(ownership, inventory) {
    const fStats = ownership.farmStats || { total: 0, tilled: 0, growing: 0, ripe: 0 };
    const tr = ownership.tractorStatus || {};
    const seedsInBag = inventory ? inventory.getItemCount('wheatseed') : 0;
    const wheatInBag = inventory ? inventory.getItemCount('crop') : 0;
    const sapInBag = inventory ? inventory.getItemCount('sapling') : 0;
    const siloWheat = ownership.siloCropCount ?? 0;
    const cropPrice = ownership.cropMarketPrice ?? 22;
    const progressPct =
      fStats.total > 0 ? Math.round(((fStats.ripe + fStats.growing * 0.5) / fStats.total) * 100) : 0;

    const overviewCards = [
      {
        title: '🌱 Field Plot Status',
        rows: [
          ['Total Furrow Plots', `${fStats.total} plots`],
          ['Tilled (Need Seed)', `${fStats.tilled}`],
          ['Growing (Seeded/Watered)', `${fStats.growing}`],
          ['Ready to Harvest', `${fStats.ripe} ripe`],
          ['Field Completion', `${progressPct}%`],
        ],
      },
      {
        title: '🚜 Tractor & Equipment Status',
        rows: [
          ['Vintage Tractor', ownership.tractorOwned ? 'Owned ✅' : 'Buy at Store (🪙 260)'],
          ['Attached Tool', tr.attachedName || 'None'],
          ['Diesel Fuel', ownership.tractorOwned ? `${tr.fuel}/${tr.maxFuel} L` : '—'],
          ['Chassis Durability', ownership.tractorOwned ? `${tr.health}/${tr.maxHealth}` : '—'],
          ['Tool Charge / Cargo', tr.attachedType ? `${tr.supply}/${tr.maxSupply}` : 'No implement hitched'],
        ],
      },
      {
        title: '🌾 Seeds, Harvest & Silo',
        rows: [
          ['Wheat Seed Bags (Bag)', `${seedsInBag}`],
          ['Pine Saplings (Bag)', `${sapInBag}`],
          ['Wheat in Backpack', `${wheatInBag}`],
          ['Wheat in Grain Silo', `${siloWheat}`],
          ['Live Market Price', `🪙 ${cropPrice} / wheat (+10% Trolley)`],
        ],
      },
    ];

    for (const info of overviewCards) {
      const card = document.createElement('div');
      card.className = 'fs-sell-card fs-farm-info-card';
      const rowsHtml = info.rows
        .map(([k, v]) => `<div class="fs-spec-row"><span>${k}</span><strong>${v}</strong></div>`)
        .join('');
      card.innerHTML = `<h4>${info.title}</h4>${rowsHtml}`;
      this.refs.gridEl.appendChild(card);
    }
  }

  render(coins, ownership = {}, inventory = null) {
    this.lastState = { coins, ownership, inventory };
    const r = this.refs;
    const canBuyHere = ownership.canBuyHere !== false;

    r.topTabsEl?.querySelectorAll('[data-top-tab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.topTab === this.activeTopTab);
    });

    if (r.locationNoticeEl) {
      if (!canBuyHere) {
        r.locationNoticeEl.hidden = false;
        r.locationNoticeEl.textContent = '📍 Farm Hub Browse Mode — Walk to Supply Store (West) [G] to buy';
      } else {
        r.locationNoticeEl.hidden = true;
      }
    }

    if (r.searchInput) {
      r.searchInput.hidden = this.activeTopTab === 'sell' || (this.activeTopTab === 'farming' && this.activeFarmSubTab === 'farm_overview');
    }

    this._renderSellStrip(inventory);
    this._renderSidebar();

    if (!r.gridEl) return;
    r.gridEl.innerHTML = '';

    if (this.activeTopTab === 'sell') {
      const sellSpecs = [
        { id: 'wood', icon: '🪵', label: 'Wood Logs', desc: 'Chopped timber (also used as Sand Collector fuel).' },
        { id: 'stone', icon: '🪨', label: 'Stone Chunks', desc: 'Mined rock harvested using Mining Pickaxe.' },
        { id: 'gold', icon: '✨', label: 'Gold Ore', desc: 'High-value ore from golden island boulders & zombies.' },
        { id: 'crop', icon: '🌾', label: 'Wheat Harvest', desc: 'Grown via Tractor farming loop (Plow -> Seed -> Water).' },
      ];
      for (const spec of sellSpecs) {
        const count = inventory ? inventory.getItemCount(spec.id) : 0;
        const unit = this.callbacks.getSellPrice(spec.id);
        const trend = this.callbacks.getTrendLabel(spec.id);
        const card = document.createElement('div');
        card.className = 'fs-sell-card';
        card.innerHTML = `
          <h4>${spec.icon} ${spec.label}</h4>
          <p>${spec.desc}</p>
          <div class="fs-spec-row"><span>In Inventory:</span><strong>${count}</strong></div>
          <div class="fs-spec-row"><span>Live Market:</span><strong>🪙 ${unit} · ${trend}</strong></div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fs-buy-now';
        btn.disabled = count <= 0 || !canBuyHere;
        btn.textContent = !canBuyHere
          ? '📍 Sell at Store Counter'
          : count > 0
            ? `Sell All x${count} · +🪙 ${count * unit}`
            : 'None in Bag';
        btn.addEventListener('click', () => this.callbacks.onSellResource?.(spec.id));
        card.appendChild(btn);
        r.gridEl.appendChild(card);
      }
      return;
    }

    if (this.activeTopTab === 'farming' && this.activeFarmSubTab === 'farm_overview') {
      this._renderFarmingOverview(ownership, inventory);
    }

    let items;
    if (this.activeTopTab === 'farming') {
      items = filterCatalogItems(
        buildFarmingSubcategories(this.activeFarmSubTab, this.catalog),
        'all',
        this.searchQuery
      );
    } else if (this.activeTopTab === 'garage') {
      items = filterCatalogItems(
        this.catalog.filter((item) => {
          if (item.category === 'seeds') return false;
          if (this.isItemOwnedUnique(item, ownership)) return true;
          return item.type === 'item' && inventory && inventory.getItemCount(item.id) > 0;
        }),
        'all',
        this.searchQuery
      );
      if (items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'fs-garage-empty';
        empty.textContent = 'Your Garage & Shed is empty! Switch to STORE to buy Tractor, Tools & Vehicles.';
        r.gridEl.appendChild(empty);
        return;
      }
    } else {
      items = filterCatalogItems(this.catalog, this.activeShopCategory, this.searchQuery);
    }

    if (items.length === 0 && !(this.activeTopTab === 'farming' && this.activeFarmSubTab === 'farm_overview')) {
      const empty = document.createElement('div');
      empty.className = 'fs-garage-empty';
      empty.textContent = `No items matched "${this.searchQuery}". Clear search or switch category.`;
      r.gridEl.appendChild(empty);
      return;
    }

    if (!items.some((i) => i.id === this.selectedItemId) && items.length > 0) {
      this.selectedItemId = items[0].id;
    }

    for (const item of items) {
      const ownedUnique = this.isItemOwnedUnique(item, ownership);
      const inBagCount = item.type === 'item' && inventory ? inventory.getItemCount(item.id) : 0;

      const card = document.createElement('div');
      card.className = 'fs-card';
      if (item.id === this.selectedItemId) card.classList.add('is-selected');

      if (ownedUnique) {
        const tag = document.createElement('span');
        tag.className = 'fs-card-tag is-owned';
        tag.textContent = 'OWNED';
        card.appendChild(tag);
      } else if (inBagCount > 0) {
        const tag = document.createElement('span');
        tag.className = 'fs-card-tag is-owned';
        tag.textContent = `x${inBagCount}`;
        card.appendChild(tag);
      } else if (item.badge) {
        const tag = document.createElement('span');
        tag.className = 'fs-card-tag';
        tag.textContent = item.badge;
        card.appendChild(tag);
      }

      const thumb = document.createElement('img');
      thumb.className = 'fs-card-thumb';
      thumb.src = this.storePreview.getThumbnailUrl(item);
      thumb.alt = item.name;

      const name = document.createElement('div');
      name.className = 'fs-card-name';
      name.textContent = item.name;

      const bottom = document.createElement('div');
      bottom.className = 'fs-card-bottom';

      const price = document.createElement('span');
      price.className = 'fs-card-price';
      price.textContent = `🪙 ${item.price}`;

      const quickBuy = document.createElement('button');
      quickBuy.type = 'button';
      quickBuy.className = 'fs-quick-buy';
      quickBuy.title = ownedUnique
        ? 'Already Owned'
        : !canBuyHere
          ? 'Visit Supply Store (West) to buy'
          : coins < item.price
            ? `Need 🪙 ${item.price - coins} more`
            : `Buy ${item.name}`;
      quickBuy.textContent = ownedUnique ? '✓' : coins < item.price ? '🔒' : '🛒';
      quickBuy.disabled = ownedUnique || coins < item.price || !canBuyHere;
      quickBuy.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectedItemId = item.id;
        this.renderInspector(item, coins, ownership, inventory);
        r.inspBuyBtn?.click();
      });

      bottom.append(price, quickBuy);
      card.append(thumb, name, bottom);

      card.addEventListener('click', () => {
        this.selectedItemId = item.id;
        this.pendingConfirmItemId = null;
        r.gridEl.querySelectorAll('.fs-card').forEach((c) => c.classList.remove('is-selected'));
        card.classList.add('is-selected');
        this.renderInspector(item, coins, ownership, inventory);
      });

      r.gridEl.appendChild(card);
    }

    const activeItem = items.find((i) => i.id === this.selectedItemId) || items[0];
    if (activeItem) {
      this.renderInspector(activeItem, coins, ownership, inventory);
    }
  }

  renderInspector(item, coins, ownership = {}, inventory = null) {
    const r = this.refs;
    const ownedUnique = this.isItemOwnedUnique(item, ownership);
    const inBag = item.type === 'item' && inventory ? inventory.getItemCount(item.id) : 0;
    const canBuyHere = ownership.canBuyHere !== false;
    const confirmMin = this.uiConfig?.confirmPurchaseMinCoins ?? 200;

    if (r.inspBadgeEl) {
      if (ownedUnique) {
        r.inspBadgeEl.hidden = false;
        r.inspBadgeEl.textContent = 'IN BAY ✅';
      } else if (inBag > 0) {
        r.inspBadgeEl.hidden = false;
        r.inspBadgeEl.textContent = `IN BAG: ${inBag}`;
      } else if (item.badge) {
        r.inspBadgeEl.hidden = false;
        r.inspBadgeEl.textContent = item.badge;
      } else {
        r.inspBadgeEl.hidden = true;
      }
    }

    this.storePreview.showInspector(r.inspStageEl, item);
    if (r.inspNameEl) r.inspNameEl.textContent = `${item.icon} ${item.name}`;
    if (r.inspCompatEl) {
      r.inspCompatEl.hidden = !item.compatibility;
      if (item.compatibility) r.inspCompatEl.textContent = `🔗 ${item.compatibility}`;
    }
    if (r.inspDescEl) r.inspDescEl.textContent = item.description;
    if (r.inspPriceEl) r.inspPriceEl.textContent = `🪙 ${item.price}`;

    if (r.inspSpecsEl) {
      r.inspSpecsEl.innerHTML = '';
      for (const [k, v] of item.stats || []) {
        const row = document.createElement('div');
        row.className = 'fs-spec-row';
        row.innerHTML = `<span>${k}</span><strong>${v}</strong>`;
        r.inspSpecsEl.appendChild(row);
      }
    }

    const evalRes = evaluatePurchaseAction({
      item,
      coins,
      ownedUnique,
      canBuyHere,
      confirmMinCoins: confirmMin,
    });

    if (r.inspHintEl) {
      r.inspHintEl.hidden = !evalRes.hintText;
      r.inspHintEl.textContent = evalRes.hintText;
      r.inspHintEl.classList.toggle('is-error', canBuyHere && !ownedUnique && coins < item.price);
    }

    this._syncConfirmUI(this.pendingConfirmItemId === item.id, item);

    if (r.inspBuyBtn) {
      r.inspBuyBtn.disabled = !evalRes.allowed;
      r.inspBuyBtn.textContent = evalRes.buttonText;
    }
  }
}
