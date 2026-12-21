import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getDifficultyShopPrice } from '../../config/difficulty.js';
import { SHOP_CATALOG, SHOP_CATEGORIES } from '../../entities/ShopCatalog.js';
import {
  buildFarmingSubcategories,
  evaluatePurchaseAction,
  filterCatalogItems,
  getOwnedSellValue,
  isCatalogItemOwned,
  PARKING_SPAWN_TYPES,
} from '../../ui/panels/StoreAndFarmingUI.js';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';
import { ItemIcon } from '../common/ItemIcon.jsx';
import { Modal } from '../common/Modal.jsx';

const SELL_SPECS = [
  { id: 'wood', icon: '🪵', label: 'Wood' },
  { id: 'stone', icon: '🪨', label: 'Stone' },
  { id: 'gold', icon: '✨', label: 'Gold' },
  { id: 'crop', icon: '🌾', label: 'Wheat' },
];

function isOwnedUnique(item, ownership = {}) {
  return isCatalogItemOwned(item, ownership);
}

/**
 * Store Catalog, Farming Management Hub, Garage & Sell Market Modal (React Component).
 */
export function StoreAndFarmingModal() {
  const shop = useUISlice('shop');
  const uiConfig = useUISlice('uiConfig');
  const [tierFilter, setTierFilter] = useState('all');
  const stageRef = useRef(null);
  const actions = defaultUIStore.actions;

  const storePreview = defaultUIStore.domRefs.storePreview;
  const ownership = shop.ownership || {};
  const difficulty = ownership.difficulty || 'normal';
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

  const isSellTab = shop.activeTopTab === 'sell';
  const isGarageTab = shop.activeTopTab === 'garage';

  const visibleItems = useMemo(() => {
    if (isSellTab) return [];
    let list;
    if (shop.activeTopTab === 'farming') {
      list = filterCatalogItems(
        buildFarmingSubcategories(shop.activeFarmSubTab, SHOP_CATALOG),
        'all',
        shop.searchQuery
      );
    } else if (isGarageTab) {
      list = filterCatalogItems(
        SHOP_CATALOG.filter(
          (item) => isOwnedUnique(item, ownership) || (item.type === 'item' && (itemCounts[item.id] || 0) > 0)
        ),
        'all',
        shop.searchQuery
      );
    } else {
      list = filterCatalogItems(SHOP_CATALOG, shop.activeCategory, shop.searchQuery);
      if (tierFilter !== 'all') {
        const lvTarget = Number(tierFilter);
        list = list.filter((item) => Math.max(1, Number(item.unlockLevel) || 1) === lvTarget);
      }
    }
    return [...list].sort((a, b) => (Number(a.unlockLevel) || 1) - (Number(b.unlockLevel) || 1));
  }, [isSellTab, isGarageTab, shop.activeTopTab, shop.activeFarmSubTab, shop.activeCategory, shop.searchQuery, ownership, itemCounts, tierFilter]);

  const storeLevel = Math.max(1, Math.floor(Number(ownership.storeLevel) || 1));
  const activeItem = useMemo(
    () =>
      visibleItems.find((i) => i.id === shop.selectedItemId) ||
      visibleItems.find((i) => (Number(i.unlockLevel) || 1) <= storeLevel) ||
      visibleItems[0] ||
      null,
    [visibleItems, shop.selectedItemId, storeLevel]
  );

  useEffect(() => {
    if (!storePreview) return;
    if (shop.open && activeItem && stageRef.current && !isSellTab) {
      storePreview.showInspector(stageRef.current, activeItem);
    } else {
      storePreview.stopInspectorLoop();
    }
    return () => {
      if (!shop.open) storePreview.stopInspectorLoop();
    };
  }, [shop.open, activeItem?.id, isSellTab, storePreview]);

  if (!shop.open) return null;

  const totalSellValue = SELL_SPECS.reduce(
    (sum, spec) => sum + (bagCounts[spec.id] || 0) * (shop.sellPrices[spec.id] || 0),
    0
  );
  const harvestersNearStore = Array.isArray(ownership.harvestersNearStore) ? ownership.harvestersNearStore : [];
  const cropUnitPrice = shop.sellPrices.crop || 0;
  const cropTrend = shop.trendLabels.crop || '';

  const ownedUniqueActive = activeItem ? isOwnedUnique(activeItem, ownership) : false;
  const maxStoreLevel = Math.max(storeLevel, Math.floor(Number(ownership.maxStoreLevel) || 3));
  const nextStoreUpgrade = ownership.nextStoreUpgrade || null;
  const canAffordUpgrade = Boolean(nextStoreUpgrade && shop.coins >= nextStoreUpgrade.cost);
  const parkingFull = Boolean(ownership.parkingStatus?.isFull);
  const reqLevelLocked = Boolean(
    !isGarageTab &&
      !ownedUniqueActive &&
      activeItem &&
      Math.max(1, Number(activeItem.unlockLevel) || 1) > storeLevel
  );
  const purchaseEval = evaluatePurchaseAction({
    item: activeItem,
    coins: shop.coins,
    ownedUnique: ownedUniqueActive,
    canBuyHere,
    storeLevel,
    parkingFull,
    confirmMinCoins,
    difficulty,
  });
  const activePrice = activeItem ? getDifficultyShopPrice(activeItem, difficulty) : 0;
  const activeSellValue = activeItem ? getOwnedSellValue(activeItem, difficulty) : 0;
  const showingConfirm = Boolean(activeItem && shop.pendingConfirmItemId === activeItem.id);

  const showSidebar = shop.activeTopTab === 'store' || shop.activeTopTab === 'farming';
  const showInspector = !isSellTab;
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
          <span className="fs-brand-main">🌾 STORE</span>
          <span className="fs-brand-sub" id="shop-title">
            WILDLAND
          </span>
        </div>

        <nav className="fs-top-tabs" id="shop-top-tabs" aria-label="Store, Farming, Garage and Sell Market">
          {[
            ['store', '🛒 Store'],
            ['farming', '🌾 Farming'],
            ['garage', '🏠 Garage'],
            ['sell', '💰 Sell Market'],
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

        <div className="fs-header-right">
          <div className="fs-store-level-box" id="shop-level-box">
            <span className="fs-store-level-pill" id="shop-store-level">
              LV {storeLevel}/{maxStoreLevel}
            </span>
            {nextStoreUpgrade ? (
              <button
                id="shop-upgrade-btn"
                type="button"
                className="fs-upgrade-btn"
                disabled={!canBuyHere || !canAffordUpgrade}
                title={
                  !canBuyHere
                    ? 'Visit Supply Store counter to upgrade'
                    : `${nextStoreUpgrade.summary} (🪙 ${nextStoreUpgrade.cost})`
                }
                onClick={() => actions.onUpgradeStore?.()}
              >
                ⬆ Lv {nextStoreUpgrade.level} · 🪙 {nextStoreUpgrade.cost}
              </button>
            ) : (
              <span className="fs-upgrade-max" id="shop-upgrade-btn">
                MAX
              </span>
            )}
          </div>
          <div className="fs-wallet">
            <span className="fs-wallet-icon">🪙</span>
            <strong id="shop-coins">{shop.coins}</strong>
          </div>
          <button
            id="shop-close"
            className="fs-close-x"
            type="button"
            aria-label="Close Store (Esc / G)"
            onClick={() => actions.onToggleShop?.()}
          >
            ✕
          </button>
        </div>
      </header>

      <div
        className={`fs-store-body${!showSidebar ? ' no-sidebar' : ''}${!showInspector ? ' no-inspector' : ''}`}
      >
        {showSidebar ? (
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
          </aside>
        ) : null}

        <main className="fs-main-area">
          <div className="fs-toolbar">
            {isGarageTab ? (
              <span className="fs-area-title" id="shop-area-title">
                🏠 Owned Garage · Sell for 80% Coins
              </span>
            ) : null}
            <input
              id="shop-search-input"
              className="fs-search-input"
              type="search"
              value={shop.searchQuery}
              hidden={
                isSellTab ||
                (shop.activeTopTab === 'farming' && shop.activeFarmSubTab === 'farm_overview')
              }
              placeholder="🔍 Search items..."
              aria-label="Search store and farming items"
              onChange={(e) => actions.onSetShopSearch?.(e.target.value)}
            />
            {shop.activeTopTab === 'store' ? (
              <div className="fs-tier-pills" role="group" aria-label="Filter by Store Level">
                {[
                  ['all', 'All'],
                  ['1', 'Lv.1'],
                  ['2', 'Lv.2'],
                  ['3', 'Lv.3'],
                ].map(([val, lbl]) => (
                  <button
                    key={val}
                    type="button"
                    className={`fs-tier-pill${tierFilter === val ? ' is-active' : ''}`}
                    onClick={() => setTierFilter(val)}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            ) : null}
            <span className="fs-store-notice" id="shop-location-notice" hidden={canBuyHere}>
              📍 Browse only — visit Supply Store [G] to buy or sell
            </span>
          </div>

          {shop.activeTopTab === 'farming' && shop.activeFarmSubTab === 'farm_overview' ? (
            <div className="fs-farm-summary-bar" id="shop-farm-summary">
              <div className="fs-summary-chip">
                <span className="fs-summary-k">🌱 Field</span>
                <strong>
                  {fStats.total} plots · {fStats.ripe} ripe ({progressPct}%)
                </strong>
              </div>
              <div className="fs-summary-chip">
                <span className="fs-summary-k">🚜 Tractor</span>
                <strong>
                  {ownership.tractorOwned
                    ? `${tr.attachedName || 'Ready'} · ${Math.round(tr.fuel || 0)}L`
                    : 'Not owned'}
                </strong>
              </div>
              <div className="fs-summary-chip">
                <span className="fs-summary-k">🌾 Harvest</span>
                <strong>
                  Bag {bagCounts.crop || 0} · Silo {ownership.siloCropCount ?? 0} · 🪙{' '}
                  {ownership.cropMarketPrice ?? 3}
                </strong>
              </div>
            </div>
          ) : null}

          {isSellTab ? (
            <div className="fs-sell-simple" id="shop-grid">
              <div className="fs-sell-header-bar" id="shop-sell-bar">
                <span>Sell harvested resources for coins</span>
                <button
                  type="button"
                  className="primary-button fs-sell-all-btn"
                  disabled={totalSellValue <= 0 || !canBuyHere}
                  onClick={() => actions.onSellAll?.()}
                >
                  💰 Sell All (+🪙 {totalSellValue})
                </button>
              </div>
              <div className="fs-sell-list">
                {harvestersNearStore.map((hv) => (
                  <div key={`harvester-${hv.id}`} className="fs-sell-row">
                    <div className="fs-sell-row-left">
                      <span className="fs-sell-row-icon">🚜</span>
                      <div>
                        <div className="fs-sell-row-name">{hv.name} Hopper (Near Store)</div>
                        <div className="fs-sell-row-sub">
                          Stored: <strong>{hv.hopper}/{hv.capacity} Wheat</strong> · Rate: <strong>🪙 {cropUnitPrice}</strong>{' '}
                          {cropTrend ? <span className="fs-trend-tag">{cropTrend}</span> : null}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="primary-button fs-sell-row-btn"
                      disabled={hv.hopper <= 0 || !canBuyHere}
                      onClick={() => actions.onSellHarvesterGrain?.(hv.id)}
                    >
                      {!canBuyHere ? 'At Store Only' : `Sell All (+🪙 ${hv.hopper * cropUnitPrice})`}
                    </button>
                  </div>
                ))}
                {SELL_SPECS.map((spec) => {
                  const count = bagCounts[spec.id] || 0;
                  const unit = shop.sellPrices[spec.id] || 0;
                  const trend = shop.trendLabels[spec.id] || '';
                  return (
                    <div key={spec.id} className="fs-sell-row">
                      <div className="fs-sell-row-left">
                        <span className="fs-sell-row-icon">
                          <ItemIcon itemId={spec.id} icon={spec.icon} size="1.35em" />
                        </span>
                        <div>
                          <div className="fs-sell-row-name">{spec.label}</div>
                          <div className="fs-sell-row-sub">
                            In Bag: <strong>{count}</strong> · Rate: <strong>🪙 {unit}</strong>{' '}
                            {trend ? <span className="fs-trend-tag">{trend}</span> : null}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="primary-button fs-sell-row-btn"
                        disabled={count <= 0 || !canBuyHere}
                        onClick={() => actions.onSellResource?.(spec.id)}
                      >
                        {!canBuyHere
                          ? 'At Store Only'
                          : count > 0
                            ? `Sell (+🪙 ${count * unit})`
                            : 'Empty'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="fs-item-grid" id="shop-grid">
              {visibleItems.length === 0 ? (
                <div className="fs-garage-empty">
                  {shop.activeTopTab === 'garage'
                    ? 'Nothing owned yet — check the Store tab to buy gear.'
                    : `No items found matching "${shop.searchQuery}".`}
                </div>
              ) : null}

              {visibleItems.map((item) => {
                const ownedUnique = isOwnedUnique(item, ownership);
                const inBag = item.type === 'item' ? itemCounts[item.id] || 0 : 0;
                const reqLevel = Math.max(1, Number(item.unlockLevel) || 1);
                const isLevelLocked = !isGarageTab && !ownedUnique && reqLevel > storeLevel;
                const isSelected = activeItem?.id === item.id;
                const cardPrice = getDifficultyShopPrice(item, difficulty);
                const cardSellPrice = getOwnedSellValue(item, difficulty);
                return (
                  <div
                    key={item.id}
                    data-item-id={item.id}
                    data-unlock-level={reqLevel}
                    className={`fs-card${isSelected ? ' is-selected' : ''}${isLevelLocked ? ' is-locked' : ''}`}
                    onClick={() => actions.onSelectShopItem?.(item.id)}
                  >
                    {ownedUnique ? (
                      <span className="fs-card-tag is-owned">OWNED</span>
                    ) : isLevelLocked ? (
                      <span className="fs-card-tag is-locked">🔒 LV {reqLevel}</span>
                    ) : inBag > 0 ? (
                      <span className="fs-card-tag is-owned">x{inBag}</span>
                    ) : item.badge ? (
                      <span className="fs-card-tag">{item.badge}</span>
                    ) : null}

                    <img
                      className="fs-card-thumb"
                      src={storePreview?.getThumbnailUrl(item) || ''}
                      alt={isLevelLocked ? `Locked Level ${reqLevel}` : item.name}
                    />
                    <div className="fs-card-name">
                      {isLevelLocked ? `🔒 Store Lv ${reqLevel}` : item.name}
                    </div>
                    {!isLevelLocked && item.stats?.[0]?.[1] ? (
                      <div className="fs-card-spec">{item.stats[0][1]}</div>
                    ) : null}
                    <div className="fs-card-bottom">
                      {isGarageTab ? (
                        <>
                          <span className="fs-card-price is-sell">+🪙 {cardSellPrice}</span>
                          <button
                            type="button"
                            className="fs-quick-buy is-sell"
                            disabled={!canBuyHere}
                            title={canBuyHere ? `Sell ${item.name} (+🪙 ${cardSellPrice})` : 'Visit Store to sell'}
                            onClick={(e) => {
                              e.stopPropagation();
                              actions.onSelectShopItem?.(item.id);
                              actions.onSellOwnedItem?.(item);
                            }}
                          >
                            💰
                          </button>
                        </>
                      ) : (
                        <>
                          <span className="fs-card-price">{isLevelLocked ? 'Locked' : `🪙 ${cardPrice}`}</span>
                          <button
                            type="button"
                            className="fs-quick-buy"
                            disabled={
                              ownedUnique ||
                              isLevelLocked ||
                              (parkingFull && PARKING_SPAWN_TYPES.has(item.type)) ||
                              shop.coins < cardPrice ||
                              !canBuyHere
                            }
                            title={
                              ownedUnique
                                ? 'Owned'
                                : isLevelLocked
                                  ? `Requires Store Level ${reqLevel}`
                                  : parkingFull && PARKING_SPAWN_TYPES.has(item.type)
                                    ? 'Parking full (2/2) — remove an item from Parking first'
                                    : !canBuyHere
                                      ? 'Visit Store to buy'
                                      : shop.coins < cardPrice
                                        ? `Need ${cardPrice - shop.coins} more`
                                        : `Buy ${item.name}`
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              actions.onSelectShopItem?.(item.id);
                              actions.onRequestShopBuy?.(item);
                            }}
                          >
                            {ownedUnique
                              ? '✓'
                              : parkingFull && PARKING_SPAWN_TYPES.has(item.type)
                                ? '🅿️'
                                : isLevelLocked || shop.coins < cardPrice
                                  ? '🔒'
                                  : '🛒'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </main>

        {showInspector ? (
          <aside className={`fs-inspector${reqLevelLocked ? ' is-locked' : ''}`} id="shop-inspector">
            <div
              ref={stageRef}
              className={`fs-insp-stage${reqLevelLocked ? ' is-locked' : ''}`}
              id="shop-insp-stage"
              title={reqLevelLocked ? `Upgrade Store to Lv ${activeItem?.unlockLevel}` : 'Drag to rotate 3D preview'}
            />
            <h3 className="fs-insp-name" id="shop-insp-name">
              {reqLevelLocked
                ? `🔒 Locked · Store Lv ${activeItem?.unlockLevel}`
                : activeItem
                  ? `${activeItem.icon} ${activeItem.name}`
                  : 'Select an Item'}
            </h3>
            <p className="fs-insp-desc" id="shop-insp-desc">
              {reqLevelLocked
                ? `Upgrade your Store to Level ${activeItem?.unlockLevel} to reveal & unlock this item.`
                : activeItem?.description || 'Select an item to inspect details.'}
            </p>
            <div className="fs-insp-specs" id="shop-insp-specs">
              {reqLevelLocked
                ? [
                    ['Required Store', `Level ${activeItem?.unlockLevel}`],
                    ['Current Store', `Level ${storeLevel}`],
                  ].map(([k, v], i) => (
                    <div key={i} className="fs-spec-row">
                      <span>{k}</span>
                      <strong>{v}</strong>
                    </div>
                  ))
                : (activeItem?.stats || []).slice(0, 3).map(([k, v], i) => (
                    <div key={i} className="fs-spec-row">
                      <span>{k}</span>
                      <strong>{v}</strong>
                    </div>
                  ))}
            </div>

            {isGarageTab ? (
              <>
                <div className="fs-insp-price-row">
                  <span>Sell (80%)</span>
                  <strong id="shop-insp-price" className="is-sell">
                    +🪙 {activeSellValue}
                  </strong>
                </div>
                <button
                  id="shop-garage-sell"
                  className="fs-buy-now is-sell"
                  type="button"
                  disabled={!canBuyHere}
                  onClick={() => actions.onSellOwnedItem?.(activeItem)}
                >
                  {canBuyHere ? `💰 Sell Owned · +🪙 ${activeSellValue}` : '📍 Store Counter Only'}
                </button>
              </>
            ) : (
              <>
                <div className="fs-insp-price-row">
                  <span>Price</span>
                  <strong id="shop-insp-price">
                    {reqLevelLocked ? '🔒 Locked' : `🪙 ${activePrice}`}
                  </strong>
                </div>
                {purchaseEval.hintText ? (
                  <p
                    className={`fs-insp-hint${!ownedUniqueActive && activeItem && (reqLevelLocked || (canBuyHere && shop.coins < activePrice)) ? ' is-error' : ''}`}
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
              </>
            )}

            <div id="shop-confirm-row" className="fs-confirm-row" hidden={!showingConfirm}>
              <button
                id="shop-confirm-yes"
                className="fs-buy-now is-confirm"
                type="button"
                onClick={() => actions.onConfirmShopBuy?.(activeItem)}
              >
                ✅ Confirm 🪙 {activePrice}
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
        ) : null}
      </div>
    </Modal>
  );
}
