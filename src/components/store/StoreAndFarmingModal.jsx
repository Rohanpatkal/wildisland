import React, { useEffect, useMemo, useRef } from 'react';
import { SHOP_CATALOG, SHOP_CATEGORIES } from '../../entities/ShopCatalog.js';
import {
  buildFarmingSubcategories,
  evaluatePurchaseAction,
  filterCatalogItems,
} from '../../ui/panels/StoreAndFarmingUI.js';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';
import { Modal } from '../common/Modal.jsx';

const SELL_SPECS = [
  {
    id: 'wood',
    icon: '🪵',
    label: 'Wood',
    longLabel: 'Wood Logs',
    desc: 'Chopped timber (also used as Sand Collector fuel).',
  },
  {
    id: 'stone',
    icon: '🪨',
    label: 'Stone',
    longLabel: 'Stone Chunks',
    desc: 'Mined rock harvested using Mining Pickaxe.',
  },
  {
    id: 'gold',
    icon: '✨',
    label: 'Gold',
    longLabel: 'Gold Ore',
    desc: 'High-value ore from golden island boulders & zombies.',
  },
  {
    id: 'crop',
    icon: '🌾',
    label: 'Wheat',
    longLabel: 'Wheat Harvest',
    desc: 'Grown via Tractor farming loop (Plow -> Seed -> Water).',
  },
];

function isOwnedUnique(item, ownership = {}) {
  const {
    tractorOwned = false,
    vehicleOwned = false,
    tankOwned = false,
    equipmentsOwned = {},
  } = ownership;
  return (
    (item.type === 'tractor' && tractorOwned) ||
    (item.type === 'vehicle' && vehicleOwned) ||
    (item.type === 'tank' && tankOwned) ||
    (item.type === 'equipment' && Boolean(equipmentsOwned[item.equipmentType]))
  );
}

/**
 * Store Catalog, Farming Management Hub, Garage & Sell Market Modal (React Component).
 */
export function StoreAndFarmingModal() {
  const shop = useUISlice('shop');
  const uiConfig = useUISlice('uiConfig');
  const stageRef = useRef(null);
  const actions = defaultUIStore.actions;

  const storePreview = defaultUIStore.domRefs.storePreview;
  const ownership = shop.ownership || {};
  const canBuyHere = ownership.canBuyHere !== false;
  const bagCounts = shop.inventorySnapshot?.bagCounts || {};
  const itemCounts = shop.inventorySnapshot?.itemCounts || {};
  const confirmMinCoins = uiConfig?.store?.confirmPurchaseMinCoins ?? 200;

  const farmTabs = uiConfig?.store?.farmingTabs || [
    { id: 'farm_overview', icon: '🌾', label: 'Field & Crops' },
    { id: 'farm_vehicles', icon: '🚜', label: 'Farming Vehicles' },
    { id: 'farm_equipment', icon: '🔧', label: 'Implements' },
    { id: 'farm_seeds', icon: '🌱', label: 'Seeds & Trees' },
  ];

  const visibleItems = useMemo(() => {
    if (shop.activeTopTab === 'sell') return [];
    if (shop.activeTopTab === 'farming') {
      return filterCatalogItems(
        buildFarmingSubcategories(shop.activeFarmSubTab, SHOP_CATALOG),
        'all',
        shop.searchQuery
      );
    }
    if (shop.activeTopTab === 'garage') {
      return filterCatalogItems(
        SHOP_CATALOG.filter(
          (item) => isOwnedUnique(item, ownership) || (item.type === 'item' && (itemCounts[item.id] || 0) > 0)
        ),
        'all',
        shop.searchQuery
      );
    }
    return filterCatalogItems(SHOP_CATALOG, shop.activeCategory, shop.searchQuery);
  }, [shop.activeTopTab, shop.activeFarmSubTab, shop.activeCategory, shop.searchQuery, ownership, itemCounts]);

  const activeItem = useMemo(
    () => visibleItems.find((i) => i.id === shop.selectedItemId) || visibleItems[0] || null,
    [visibleItems, shop.selectedItemId]
  );

  useEffect(() => {
    if (!storePreview) return;
    if (shop.open && activeItem && stageRef.current) {
      storePreview.showInspector(stageRef.current, activeItem);
    } else {
      storePreview.stopInspectorLoop();
    }
    return () => {
      if (!shop.open) storePreview.stopInspectorLoop();
    };
  }, [shop.open, activeItem?.id, storePreview]);

  if (!shop.open) return null;

  const totalSellValue = SELL_SPECS.reduce(
    (sum, spec) => sum + (bagCounts[spec.id] || 0) * (shop.sellPrices[spec.id] || 0),
    0
  );

  const ownedUniqueActive = activeItem ? isOwnedUnique(activeItem, ownership) : false;
  const inBagActive = activeItem && activeItem.type === 'item' ? itemCounts[activeItem.id] || 0 : 0;
  const purchaseEval = evaluatePurchaseAction({
    item: activeItem,
    coins: shop.coins,
    ownedUnique: ownedUniqueActive,
    canBuyHere,
    confirmMinCoins,
  });
  const showingConfirm = Boolean(activeItem && shop.pendingConfirmItemId === activeItem.id);

  const fStats = ownership.farmStats || { total: 0, tilled: 0, growing: 0, ripe: 0 };
  const tr = ownership.tractorStatus || {};
  const progressPct =
    fStats.total > 0 ? Math.round(((fStats.ripe + fStats.growing * 0.5) / fStats.total) * 100) : 0;

  return (
    <Modal
      id="shop-menu"
      className="overlay fs-store-overlay"
      panelClassName="fs-store-shell"
      titleId="shop-title"
      open={shop.open}
    >
      <header className="fs-store-header">
        <div className="fs-brand">
          <span className="fs-brand-main">🌾 WILDLAND</span>
          <span className="fs-brand-sub" id="shop-title">
            ISLAND STORE
          </span>
        </div>

        <nav className="fs-top-tabs" id="shop-top-tabs" aria-label="Store and Farming views">
          {[
            ['store', '🛒 STORE'],
            ['farming', '🌾 FARMING'],
            ['garage', '🏠 GARAGE'],
            ['sell', '💰 SELL MARKET'],
          ].map(([tabId, label]) => (
            <button
              key={tabId}
              type="button"
              className={`fs-top-tab${shop.activeTopTab === tabId ? ' is-active' : ''}`}
              data-top-tab={tabId}
              onClick={() => actions.onSelectShopTopTab?.(tabId)}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="fs-wallet">
          <span className="fs-wallet-icon">🪙</span>
          <strong id="shop-coins">{shop.coins}</strong>
          <button
            type="button"
            id="shop-quick-sell-btn"
            className="fs-wallet-plus"
            title="Open Sell Market to sell Wood, Stone, Gold & Wheat"
            onClick={() => actions.onSelectShopTopTab?.('sell')}
          >
            +$
          </button>
        </div>
      </header>

      <div className="fs-store-body">
        <aside className="fs-sidebar">
          <div className="fs-cat-list" id="shop-tabs" role="tablist" aria-label="Store categories">
            {shop.activeTopTab === 'farming'
              ? farmTabs.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    className={`fs-cat-btn${shop.activeFarmSubTab === tab.id ? ' is-active' : ''}`}
                    onClick={() => actions.onSelectFarmSubTab?.(tab.id)}
                  >
                    <span className="fs-cat-icon">{tab.icon}</span>
                    <span>{tab.label}</span>
                  </button>
                ))
              : SHOP_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`fs-cat-btn${shop.activeTopTab === 'store' && shop.activeCategory === cat.id ? ' is-active' : ''}`}
                    onClick={() => actions.onSelectShopCategory?.(cat.id)}
                  >
                    <span className="fs-cat-icon">{cat.icon}</span>
                    <span>{cat.label}</span>
                  </button>
                ))}
          </div>

          <div className="fs-promo-card">
            <div className="fs-promo-title">🚜 Farm &amp; Defend</div>
            <div className="fs-promo-sub">Grow wheat, build fences &amp; expand your island!</div>
          </div>
        </aside>

        <main className="fs-main-area">
          <div className="fs-toolbar">
            <input
              id="shop-search-input"
              className="fs-search-input"
              type="search"
              value={shop.searchQuery}
              hidden={
                shop.activeTopTab === 'sell' ||
                (shop.activeTopTab === 'farming' && shop.activeFarmSubTab === 'farm_overview')
              }
              placeholder="🔍 Search vehicles, tools, seeds, weapons..."
              aria-label="Search store and farming items"
              onChange={(e) => actions.onSetShopSearch?.(e.target.value)}
            />
            {!canBuyHere ? (
              <span className="fs-store-notice" id="shop-location-notice">
                📍 Farm Hub Browse Mode — Walk to Supply Store (West) [G] to buy
              </span>
            ) : null}
          </div>

          {(shop.activeTopTab === 'store' || shop.activeTopTab === 'sell') ? (
            <div className="fs-sell-strip" id="shop-sell-bar">
              {shop.activeTopTab === 'store'
                ? SELL_SPECS.map((spec) => {
                    const count = bagCounts[spec.id] || 0;
                    const val = count * (shop.sellPrices[spec.id] || 0);
                    return (
                      <button
                        key={spec.id}
                        type="button"
                        className="sell-btn"
                        disabled={count <= 0}
                        onClick={() => actions.onSellResource?.(spec.id)}
                      >
                        {spec.icon} {count} (+🪙 {val}) {shop.trendLabels[spec.id]}
                      </button>
                    );
                  })
                : null}
              <button
                type="button"
                className="sell-btn"
                disabled={totalSellValue <= 0}
                onClick={() => actions.onSellAll?.()}
              >
                💰 Sell All (+🪙 {totalSellValue})
              </button>
            </div>
          ) : null}

          <div className="fs-item-grid" id="shop-grid">
            {shop.activeTopTab === 'sell'
              ? SELL_SPECS.map((spec) => {
                  const count = bagCounts[spec.id] || 0;
                  const unit = shop.sellPrices[spec.id] || 0;
                  const trend = shop.trendLabels[spec.id] || '—';
                  return (
                    <div key={spec.id} className="fs-sell-card">
                      <h4>
                        {spec.icon} {spec.longLabel}
                      </h4>
                      <p>{spec.desc}</p>
                      <div className="fs-spec-row">
                        <span>In Inventory:</span>
                        <strong>{count}</strong>
                      </div>
                      <div className="fs-spec-row">
                        <span>Live Market:</span>
                        <strong>
                          🪙 {unit} · {trend}
                        </strong>
                      </div>
                      <button
                        type="button"
                        className="fs-buy-now"
                        disabled={count <= 0 || !canBuyHere}
                        onClick={() => actions.onSellResource?.(spec.id)}
                      >
                        {!canBuyHere
                          ? '📍 Sell at Store Counter'
                          : count > 0
                            ? `Sell All x${count} · +🪙 ${count * unit}`
                            : 'None in Bag'}
                      </button>
                    </div>
                  );
                })
              : null}

            {shop.activeTopTab === 'farming' && shop.activeFarmSubTab === 'farm_overview' ? (
              <>
                <div className="fs-sell-card fs-farm-info-card">
                  <h4>🌱 Field Plot Status</h4>
                  <div className="fs-spec-row">
                    <span>Total Furrow Plots</span>
                    <strong>{fStats.total} plots</strong>
                  </div>
                  <div className="fs-spec-row">
                    <span>Tilled (Need Seed)</span>
                    <strong>{fStats.tilled}</strong>
                  </div>
                  <div className="fs-spec-row">
                    <span>Growing (Seeded/Watered)</span>
                    <strong>{fStats.growing}</strong>
                  </div>
                  <div className="fs-spec-row">
                    <span>Ready to Harvest</span>
                    <strong>{fStats.ripe} ripe</strong>
                  </div>
                  <div className="fs-spec-row">
                    <span>Field Completion</span>
                    <strong>{progressPct}%</strong>
                  </div>
                </div>

                <div className="fs-sell-card fs-farm-info-card">
                  <h4>🚜 Tractor &amp; Equipment Status</h4>
                  <div className="fs-spec-row">
                    <span>Vintage Tractor</span>
                    <strong>{ownership.tractorOwned ? 'Owned ✅' : 'Buy at Store (🪙 260)'}</strong>
                  </div>
                  <div className="fs-spec-row">
                    <span>Attached Tool</span>
                    <strong>{tr.attachedName || 'None'}</strong>
                  </div>
                  <div className="fs-spec-row">
                    <span>Diesel Fuel</span>
                    <strong>{ownership.tractorOwned ? `${tr.fuel}/${tr.maxFuel} L` : '—'}</strong>
                  </div>
                  <div className="fs-spec-row">
                    <span>Chassis Durability</span>
                    <strong>{ownership.tractorOwned ? `${tr.health}/${tr.maxHealth}` : '—'}</strong>
                  </div>
                  <div className="fs-spec-row">
                    <span>Tool Charge / Cargo</span>
                    <strong>{tr.attachedType ? `${tr.supply}/${tr.maxSupply}` : 'No implement hitched'}</strong>
                  </div>
                </div>

                <div className="fs-sell-card fs-farm-info-card">
                  <h4>🌾 Seeds, Harvest &amp; Silo</h4>
                  <div className="fs-spec-row">
                    <span>Wheat Seed Bags (Bag)</span>
                    <strong>{bagCounts.wheatseed || 0}</strong>
                  </div>
                  <div className="fs-spec-row">
                    <span>Pine Saplings (Bag)</span>
                    <strong>{bagCounts.sapling || 0}</strong>
                  </div>
                  <div className="fs-spec-row">
                    <span>Wheat in Backpack</span>
                    <strong>{bagCounts.crop || 0}</strong>
                  </div>
                  <div className="fs-spec-row">
                    <span>Wheat in Grain Silo</span>
                    <strong>{ownership.siloCropCount ?? 0}</strong>
                  </div>
                  <div className="fs-spec-row">
                    <span>Live Market Price</span>
                    <strong>🪙 {ownership.cropMarketPrice ?? 22} / wheat (+10% Trolley)</strong>
                  </div>
                </div>
              </>
            ) : null}

            {shop.activeTopTab !== 'sell' && visibleItems.length === 0 ? (
              <div className="fs-garage-empty">
                {shop.activeTopTab === 'garage'
                  ? 'Your Garage & Shed is empty! Switch to STORE to buy Tractor, Tools & Vehicles.'
                  : `No items matched "${shop.searchQuery}". Clear search or switch category.`}
              </div>
            ) : null}

            {visibleItems.map((item) => {
              const ownedUnique = isOwnedUnique(item, ownership);
              const inBag = item.type === 'item' ? itemCounts[item.id] || 0 : 0;
              const isSelected = activeItem?.id === item.id;
              return (
                <div
                  key={item.id}
                  className={`fs-card${isSelected ? ' is-selected' : ''}`}
                  onClick={() => actions.onSelectShopItem?.(item.id)}
                >
                  {ownedUnique ? (
                    <span className="fs-card-tag is-owned">OWNED</span>
                  ) : inBag > 0 ? (
                    <span className="fs-card-tag is-owned">x{inBag}</span>
                  ) : item.badge ? (
                    <span className="fs-card-tag">{item.badge}</span>
                  ) : null}

                  <img
                    className="fs-card-thumb"
                    src={storePreview?.getThumbnailUrl(item) || ''}
                    alt={item.name}
                  />
                  <div className="fs-card-name">{item.name}</div>
                  <div className="fs-card-bottom">
                    <span className="fs-card-price">🪙 {item.price}</span>
                    <button
                      type="button"
                      className="fs-quick-buy"
                      disabled={ownedUnique || shop.coins < item.price || !canBuyHere}
                      title={
                        ownedUnique
                          ? 'Already Owned'
                          : !canBuyHere
                            ? 'Visit Supply Store (West) to buy'
                            : shop.coins < item.price
                              ? `Need 🪙 ${item.price - shop.coins} more`
                              : `Buy ${item.name}`
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        actions.onSelectShopItem?.(item.id);
                        actions.onRequestShopBuy?.(item);
                      }}
                    >
                      {ownedUnique ? '✓' : shop.coins < item.price ? '🔒' : '🛒'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </main>

        <aside className="fs-inspector" id="shop-inspector">
          <div className="fs-insp-top">
            {activeItem ? (
              ownedUniqueActive ? (
                <span className="fs-insp-badge" id="shop-insp-badge">
                  IN BAY ✅
                </span>
              ) : inBagActive > 0 ? (
                <span className="fs-insp-badge" id="shop-insp-badge">
                  IN BAG: {inBagActive}
                </span>
              ) : activeItem.badge ? (
                <span className="fs-insp-badge" id="shop-insp-badge">
                  {activeItem.badge}
                </span>
              ) : null
            ) : null}
          </div>

          <div ref={stageRef} className="fs-insp-stage" id="shop-insp-stage" title="Drag to rotate 3D preview" />
          <h3 className="fs-insp-name" id="shop-insp-name">
            {activeItem ? `${activeItem.icon} ${activeItem.name}` : 'Select an Item'}
          </h3>
          {activeItem?.compatibility ? (
            <p className="fs-insp-compat" id="shop-insp-compat">
              🔗 {activeItem.compatibility}
            </p>
          ) : null}
          <p className="fs-insp-desc" id="shop-insp-desc">
            {activeItem?.description ||
              'Click any vehicle, farming tool, weapon, or supply item to inspect specs.'}
          </p>
          <div className="fs-insp-specs" id="shop-insp-specs">
            {(activeItem?.stats || []).map(([k, v], i) => (
              <div key={i} className="fs-spec-row">
                <span>{k}</span>
                <strong>{v}</strong>
              </div>
            ))}
          </div>
          <div className="fs-insp-price-row">
            <span>Price:</span>
            <strong id="shop-insp-price">🪙 {activeItem?.price ?? 0}</strong>
          </div>
          {purchaseEval.hintText ? (
            <p
              className={`fs-insp-hint${canBuyHere && !ownedUniqueActive && activeItem && shop.coins < activeItem.price ? ' is-error' : ''}`}
              id="shop-insp-hint"
            >
              {purchaseEval.hintText}
            </p>
          ) : null}

          <button
            id="shop-insp-buy"
            className="fs-buy-now"
            type="button"
            hidden={showingConfirm}
            disabled={!purchaseEval.allowed}
            onClick={() => actions.onRequestShopBuy?.(activeItem)}
          >
            {purchaseEval.buttonText}
          </button>

          <div id="shop-confirm-row" className="fs-confirm-row" hidden={!showingConfirm}>
            <button
              id="shop-confirm-yes"
              className="fs-buy-now is-confirm"
              type="button"
              onClick={() => actions.onConfirmShopBuy?.(activeItem)}
            >
              ✅ Confirm 🪙 {activeItem?.price ?? 0}
            </button>
            <button
              id="shop-confirm-no"
              className="fs-back-btn"
              type="button"
              onClick={() => actions.onCancelShopBuy?.()}
            >
              Cancel
            </button>
          </div>
        </aside>
      </div>

      <footer className="fs-store-footer">
        <div className="fs-footer-hints">
          <button
            id="shop-close"
            className="fs-back-btn"
            type="button"
            onClick={() => actions.onToggleShop?.()}
          >
            <kbd>Esc</kbd> / <kbd>G</kbd> Back
          </button>
          <span>🖱️ Click Select</span>
          <span>🔄 Drag 3D Preview Rotate</span>
        </div>
        <div className="fs-slogan">Build · Farm · Survive</div>
      </footer>
    </Modal>
  );
}
