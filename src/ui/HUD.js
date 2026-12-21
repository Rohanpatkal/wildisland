import { ITEMS } from '../entities/Inventory.js';
import { SHOP_CATALOG } from '../entities/ShopCatalog.js';
import { evaluatePurchaseAction, isCatalogItemOwned } from './panels/StoreAndFarmingUI.js';
import { renderPirateRadar, renderVehicleMinimap } from './RadarRenderer.js';
import { StorePreview } from './StorePreview.js';
import { defaultUIStore } from './UIStore.js';

/**
 * React Bridge HUD Adapter.
 * Preserves the full public HUD contract expected by `Game.js` while pushing all UI state
 * slices into `UIStore` so React 19 components render modularly without touching Game logic.
 */
export class HUD {
  constructor(callbacks = {}, store = defaultUIStore) {
    this.store = store;
    this.callbacks = callbacks;
    this.market = null;
    this.storePreview = new StorePreview();
    this.store.setRef('storePreview', this.storePreview);

    this.bannerTimer = null;
    this.hitMarkerTimer = null;
    this.damageFlashTimer = null;
    this.lastShopState = { coins: 100, ownership: {}, inventory: null };
    this.lastInventory = null;
    this._lastRadarAt = 0;
    this._lastVehHudAt = 0;
    this._lastVehMinimapAt = 0;
    this._lastVehKey = '';

    const initialTouch = this._detectTouchPreference();
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('has-touch-ui', initialTouch);
    }

    this.store.updateSlice('touch', { enabled: initialTouch });

    // Proxy for legacy `this.hud.mpCodeInput.value = clean` access in Game.js
    this.mpCodeInput = {
      get value() {
        return store.getSlice('mp').joinCode || '';
      },
      set value(v) {
        store.updateSlice('mp', { joinCode: String(v || '') });
      },
    };

    this.store.setActions({
      ...callbacks,
      onToggleStatsDrawer: () => this.toggleStatsDrawer(),
      onToggleVehicleControls: () => this.toggleVehicleControls(),
      onToggleChatDrawer: () => this.toggleChatDrawer(),
      onSetChatOpen: (open) => this.setChatOpen(open),
      onRequestFullscreen: () => this.requestLandscapeFullscreen(),
      onSetTouchEnabled: (enabled) => this.setTouchEnabled(enabled),
      onSelectHotbarSlot: (slot) => callbacks.onSelectHotbarSlot?.(slot),
      onModalSlotClick: (slotIndex) => this._handleModalSlotClick(slotIndex),
      onMoveInventorySlot: (fromIndex, toIndex) => this._handleMoveInventorySlot(fromIndex, toIndex),
      onSelectShopTopTab: (tab) => {
        this.store.updateSlice('shop', {
          activeTopTab: tab,
          selectedItemId: null,
          pendingConfirmItemId: null,
        });
      },
      onSelectShopCategory: (categoryId) => {
        this.store.updateSlice('shop', {
          activeTopTab: 'store',
          activeCategory: categoryId,
          selectedItemId: null,
          pendingConfirmItemId: null,
        });
      },
      onSelectFarmSubTab: (subTab) => {
        this.store.updateSlice('shop', {
          activeTopTab: 'farming',
          activeFarmSubTab: subTab,
          selectedItemId: null,
          pendingConfirmItemId: null,
        });
      },
      onSetShopSearch: (query) => {
        this.store.updateSlice('shop', { searchQuery: query, pendingConfirmItemId: null });
      },
      onSelectShopItem: (itemId) => {
        this.store.updateSlice('shop', {
          selectedItemId: itemId,
          pendingConfirmItemId: null,
        });
      },
      onRequestShopBuy: (item) => {
        if (!item) return;
        const shop = this.store.getSlice('shop');
        const ownership = shop.ownership || {};
        const ownedUnique = this._isItemOwnedUnique(item, ownership);
        const canBuyHere = ownership.canBuyHere !== false;
        const storeLevel = ownership.storeLevel ?? 1;
        const parkingFull = Boolean(ownership.parkingStatus?.isFull);
        const confirmMin = this.store.getSlice('uiConfig')?.store?.confirmPurchaseMinCoins ?? 200;
        const evalRes = evaluatePurchaseAction({
          item,
          coins: shop.coins,
          ownedUnique,
          canBuyHere,
          storeLevel,
          parkingFull,
          confirmMinCoins: confirmMin,
          difficulty: ownership.difficulty || 'normal',
        });
        if (!evalRes.allowed) return;
        if (evalRes.needsConfirm && shop.pendingConfirmItemId !== item.id) {
          this.store.updateSlice('shop', { pendingConfirmItemId: item.id });
          return;
        }
        this.store.updateSlice('shop', { pendingConfirmItemId: null });
        callbacks.onPurchaseItem?.(item);
      },
      onConfirmShopBuy: (item) => {
        this.store.updateSlice('shop', { pendingConfirmItemId: null });
        if (item) callbacks.onPurchaseItem?.(item);
      },
      onCancelShopBuy: () => {
        this.store.updateSlice('shop', { pendingConfirmItemId: null });
      },
      onSellOwnedItem: (item) => {
        this.store.updateSlice('shop', { pendingConfirmItemId: null });
        if (item) callbacks.onSellOwnedItem?.(item);
      },
      onUpgradeStore: () => callbacks.onUpgradeStore?.(),
      onSelectWorld: (id, name) => {
        this.store.updateSlice('save', (prev) => ({
          ...prev,
          selectedWorldId: id,
          worldNameInput: name ?? prev.worldNameInput,
        }));
      },
      onSetWorldNameInput: (val) => {
        this.store.updateSlice('save', { worldNameInput: val });
      },
      onSetWorldDifficulty: (level) => {
        this.store.updateSlice('save', { worldDifficulty: level });
      },
      onSetJoinCode: (val) => {
        this.store.updateSlice('mp', { joinCode: String(val || '').toUpperCase() });
      },
      onCopyRoomCode: () => {
        const code = this.store.getSlice('mp').summary?.roomCode?.trim();
        if (code && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(code).catch(() => {});
        }
        this.showBanner(`📋 Copied Room Code: ${code}`, 1800);
      },
      onCopyRoomLink: () => {
        const code = this.store.getSlice('mp').summary?.roomCode?.trim();
        if (!code || typeof window === 'undefined') return;
        const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}`;
        if (navigator.clipboard?.writeText) {
          navigator.clipboard.writeText(url).catch(() => {});
        }
        this.showBanner(`🔗 Invite Link Copied! Share: ?room=${code}`, 2400);
      },
      onSetSettingsTab: (tab) => {
        this.store.updateSlice('settings', { activeTab: tab });
      },
      onToggleReducedMotionUI: (checked) => {
        this.store.updateSlice('pause', { reducedMotion: checked });
        callbacks.onToggleReducedMotion?.(checked);
      },
      onToggleHighContrastUI: (checked) => {
        if (typeof document !== 'undefined') {
          document.body.classList.toggle('high-contrast', checked);
        }
        this.store.updateSlice('pause', { highContrast: checked });
        callbacks.onToggleHighContrast?.(checked);
      },
      onToggleMuteUI: () => {
        const muted = Boolean(callbacks.onToggleMute?.());
        this.store.updateSlice('pause', { muted });
        return muted;
      },
      onUpdateTouchOffset: (key, x, y, name) => {
        this.store.updateSlice('touch', (prev) => ({
          ...prev,
          selectedAlignLabel: `Aligning: ${name} (${x}px, ${y}px)`,
          offsets: { ...prev.offsets, [key]: { x, y } },
        }));
        callbacks.onApplySettingsAction?.({ type: 'offset', key, x, y });
      },
      onSetLayoutSelectedLabel: (label) => {
        this.store.updateSlice('touch', { selectedAlignLabel: label });
      },
    });
  }

  get touchEnabled() {
    return Boolean(this.store.getSlice('touch').enabled);
  }

  get selectedWorldId() {
    return this.store.getSlice('save').selectedWorldId;
  }

  set selectedWorldId(id) {
    this.store.updateSlice('save', { selectedWorldId: id });
  }

  get activeTopTab() {
    return this.store.getSlice('shop').activeTopTab;
  }

  set activeTopTab(tab) {
    this.store.updateSlice('shop', { activeTopTab: tab, pendingConfirmItemId: null });
  }

  _detectTouchPreference() {
    if (typeof window === 'undefined') return false;
    try {
      const saved = window.localStorage?.getItem('wildland_touch_ui');
      if (saved === '1') return true;
      if (saved === '0') return false;
    } catch {
      // Ignore storage access restrictions
    }
    return Boolean(
      'ontouchstart' in window ||
        (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
        window.matchMedia?.('(pointer: coarse)')?.matches
    );
  }

  async requestLandscapeFullscreen() {
    if (typeof document === 'undefined' || typeof window === 'undefined') return;
    const el = document.documentElement;
    const withTimeout = (promise, ms = 160) =>
      Promise.race([Promise.resolve(promise).catch(() => {}), new Promise((r) => setTimeout(r, ms))]);

    const applyLandscapeState = (locked = false) => {
      const isNativeLandscape =
        window.matchMedia?.('(orientation: landscape)')?.matches || window.innerWidth >= window.innerHeight;
      if (!isNativeLandscape) {
        document.body.classList.add('force-landscape');
        document.body.classList.remove('allow-portrait');
        window.dispatchEvent(new Event('resize'));
        requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
        if (!locked) {
          this.showBanner('📱 Horizontal Fullscreen enabled!', 2000);
        }
      } else {
        document.body.classList.remove('force-landscape');
        window.dispatchEvent(new Event('resize'));
      }
    };

    try {
      if (!document.fullscreenElement && !document.webkitFullscreenElement) {
        if (el?.requestFullscreen) {
          await withTimeout(el.requestFullscreen({ navigationUI: 'hide' }).catch(() => el.requestFullscreen()));
        } else if (el?.webkitRequestFullscreen) {
          el.webkitRequestFullscreen();
        }
      }
    } catch {
      // Ignore fullscreen rejection on iOS / embedded views
    }

    let locked = false;
    try {
      if (typeof screen !== 'undefined' && screen.orientation?.lock) {
        await withTimeout(
          screen.orientation
            .lock('landscape-primary')
            .catch(() => screen.orientation.lock('landscape'))
            .then(() => {
              locked = true;
            }),
          160
        );
      }
    } catch {
      locked = false;
    }

    applyLandscapeState(locked);
    setTimeout(() => applyLandscapeState(locked), 220);
  }

  setTouchEnabled(enabled) {
    const val = Boolean(enabled);
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('has-touch-ui', val);
    }
    if (typeof window !== 'undefined') {
      try {
        window.localStorage?.setItem('wildland_touch_ui', val ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
    }
    this.store.updateSlice('touch', { enabled: val });
  }

  bindTouchInput(input) {
    this.store.updateSlice('touch', { input });
  }

  setTouchHUDState(state) {
    this.store.updateSlice('touch', { hudState: state });
  }

  setSettingsOpen(open, settingsData = null) {
    this.store.updateSlice('settings', { open: Boolean(open) });
    if (open && settingsData) {
      this.syncSettingsUI(settingsData);
    }
  }

  setLayoutEditMode(active) {
    const editing = Boolean(active);
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('is-layout-editing', editing);
    }
    this.store.updateSlice('touch', {
      editingLayout: editing,
      selectedAlignLabel: editing ? 'Tap & drag joystick, Fire, Aim, Jump, or Reload' : 'Selected: Drag a control',
    });
  }

  setFPS(fps) {
    this.store.updateSlice('topHud', { fps: `${Math.round(fps)} FPS` });
  }

  syncSettingsUI(data) {
    if (!data) return;
    const { graphics: g, sensitivity: s, controls: c } = data;

    if (typeof document !== 'undefined') {
      document.body.classList.toggle('high-contrast', Boolean(g.highContrast));
      document.body.classList.toggle('is-left-handed', Boolean(c.leftHanded));
      const rootStyle = document.documentElement?.style;
      if (rootStyle) {
        rootStyle.setProperty('--touch-btn-scale', String(c.buttonScale));
        rootStyle.setProperty('--touch-btn-opacity', String(c.buttonOpacity));
        const o = c.offsets || {};
        rootStyle.setProperty('--joy-off-x', `${o.joy?.x || 0}px`);
        rootStyle.setProperty('--joy-off-y', `${o.joy?.y || 0}px`);
        rootStyle.setProperty('--fire-left-off-x', `${o.fireLeft?.x || 0}px`);
        rootStyle.setProperty('--fire-left-off-y', `${o.fireLeft?.y || 0}px`);
        rootStyle.setProperty('--fire-right-off-x', `${o.fireRight?.x || 0}px`);
        rootStyle.setProperty('--fire-right-off-y', `${o.fireRight?.y || 0}px`);
        rootStyle.setProperty('--aim-off-x', `${o.aim?.x || 0}px`);
        rootStyle.setProperty('--aim-off-y', `${o.aim?.y || 0}px`);
        rootStyle.setProperty('--jump-off-x', `${o.jump?.x || 0}px`);
        rootStyle.setProperty('--jump-off-y', `${o.jump?.y || 0}px`);
        rootStyle.setProperty('--reload-off-x', `${o.reload?.x || 0}px`);
        rootStyle.setProperty('--reload-off-y', `${o.reload?.y || 0}px`);
      }
    }

    const autoTouch =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window ||
        (typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0) ||
        window.matchMedia?.('(pointer: coarse)')?.matches);
    const shouldTouch = c.touchMode === 'on' ? true : c.touchMode === 'off' ? false : Boolean(autoTouch);
    this.setTouchEnabled(shouldTouch);

    this.store.updateSlice('touch', {
      offsets: { ...(c.offsets || {}) },
    });
    this.store.updateSlice('pause', {
      reducedMotion: Boolean(g.reducedMotion),
      highContrast: Boolean(g.highContrast),
    });
    this.store.updateSlice('settings', { data });
    if (!g.showFps) {
      this.store.updateSlice('topHud', { fps: null });
    }
  }

  setStoreAssets(assets) {
    this.storePreview.setAssets(assets);
  }

  setMarket(market) {
    this.market = market;
  }

  setMarketPrices(market) {
    this.setMarket(market);
  }

  _getSellPrice(id) {
    return this.market ? this.market.getPrice(id) : 0;
  }

  _getTrendLabel(id) {
    if (!this.market) return '—';
    const tr = this.market.getTrend(id);
    return tr === 'boom' ? '🔥 SURGE' : tr === 'high' ? '📈 Up' : tr === 'low' ? '📉 Low' : '— Normal';
  }

  _isItemOwnedUnique(item, ownership = {}) {
    return isCatalogItemOwned(item, ownership);
  }

  setStorageOpen(open, storage = null, inventory = null) {
    this.store.updateSlice('storage', { open: Boolean(open) });
    if (open && storage) {
      this.renderStorage(storage, inventory);
    }
  }

  renderStorage(storage, inventory) {
    if (!storage) return;
    this.store.updateSlice('storage', {
      totalStored: storage.getTotalStored(),
      capacity: storage.capacity,
      remainingCapacity: storage.getRemainingCapacity(),
      counts: {
        crop: storage.getCount('crop'),
        wood: storage.getCount('wood'),
        stone: storage.getCount('stone'),
        gold: storage.getCount('gold'),
      },
      bagCounts: {
        crop: inventory ? inventory.getItemCount('crop') : 0,
        wood: inventory ? inventory.getItemCount('wood') : 0,
        stone: inventory ? inventory.getItemCount('stone') : 0,
        gold: inventory ? inventory.getItemCount('gold') : 0,
      },
      sellPrices: {
        crop: this._getSellPrice('crop'),
        wood: this._getSellPrice('wood'),
        stone: this._getSellPrice('stone'),
        gold: this._getSellPrice('gold'),
      },
      trendLabels: {
        crop: this._getTrendLabel('crop'),
        wood: this._getTrendLabel('wood'),
        stone: this._getTrendLabel('stone'),
        gold: this._getTrendLabel('gold'),
      },
    });
  }

  syncAdminLabels(tuning) {
    if (!tuning) return;
    this.store.updateSlice('admin', { tuning: { ...tuning } });
  }

  setAdminOpen(open, tuning = null) {
    this.store.updateSlice('admin', (prev) => ({
      ...prev,
      open: Boolean(open),
      tuning: tuning ? { ...tuning } : prev.tuning,
    }));
  }

  setControlsOpen(open) {
    this.store.updateSlice('controls', { open: Boolean(open) });
  }

  setMultiplayerOpen(open, summary = null, friendlyFire = false, hasActiveWorld = true) {
    this.store.updateSlice('mp', {
      open: Boolean(open),
      hasActiveWorld: Boolean(hasActiveWorld),
    });
    if (open && summary) {
      this.syncMultiplayerState(summary, friendlyFire);
    }
  }

  syncMultiplayerState(summary, friendlyFire = false) {
    if (!summary) return;
    const isLive =
      summary.mode === 'host' || (summary.mode === 'client' && summary.status === 'connected');
    this.store.updateSlice('mp', (prev) => ({
      ...prev,
      summary: { ...summary, peers: [...(summary.peers || [])] },
      friendlyFire: Boolean(friendlyFire),
      chatOpen: isLive ? prev.chatOpen : false,
    }));
  }

  toggleChatDrawer() {
    const cur = this.store.getSlice('mp').chatOpen;
    this.setChatOpen(!cur);
  }

  setChatOpen(open) {
    this.store.updateSlice('mp', { chatOpen: Boolean(open) });
  }

  appendChatMessage({ sender = 'System', text = '', color = '#fde047', isSystem = false } = {}) {
    this.store.updateSlice('mp', (prev) => ({
      ...prev,
      chatMessages: [
        ...prev.chatMessages.slice(-34),
        { id: `${Date.now()}_${Math.random()}`, sender, text, color, isSystem },
      ],
    }));
  }

  setActiveWorldName(name, day = 1) {
    this.store.updateSlice('pause', { worldName: name || '', day });
  }

  setSaveOpen(open, worlds = null, activeWorldId = null) {
    this.store.updateSlice('save', (prev) => ({
      ...prev,
      open: Boolean(open),
      hasActiveWorld: Boolean(activeWorldId),
      activeWorldId,
    }));
    if (open && worlds) {
      this.renderWorlds(worlds, activeWorldId);
    }
  }

  renderWorlds(worlds = [], activeWorldId = null) {
    this.store.updateSlice('save', (prev) => {
      let nextSelected = prev.selectedWorldId;
      if (worlds.length > 0 && !worlds.some((w) => w.id === nextSelected)) {
        nextSelected =
          activeWorldId && worlds.some((w) => w.id === activeWorldId)
            ? activeWorldId
            : worlds[0].id;
      } else if (worlds.length === 0) {
        nextSelected = null;
      }
      return {
        ...prev,
        worlds: [...worlds],
        activeWorldId,
        hasActiveWorld: Boolean(activeWorldId),
        selectedWorldId: nextSelected,
      };
    });
  }

  toggleStatsDrawer() {
    this.store.updateSlice('topHud', (prev) => ({ ...prev, statsVisible: !prev.statsVisible }));
  }

  setWaveStatus(status) {
    this.store.updateSlice('topHud', { wave: status });
  }

  setPirateRaidStatus(status) {
    this.store.updateSlice('topHud', { pirateRaid: status });
  }

  updatePirateRadar({ pos, yaw = 0, world = null, farm = null, zombies = null, markers = [] } = {}) {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this._lastRadarAt < 85) return;
    this._lastRadarAt = now;
    const canvas = this.store.domRefs.pirateRadarCanvas;
    const ctx = canvas?.getContext?.('2d');
    if (!ctx) return;
    renderVehicleMinimap(ctx, { pos, yaw, world, farm, zombies, pirateMarkers: markers }, null);
  }

  setKills(count) {
    this.store.updateSlice('topHud', { kills: count });
  }

  setResources(inventory) {
    this.store.updateSlice('topHud', {
      resources: {
        wood: inventory.getItemCount('wood'),
        stone: inventory.getItemCount('stone'),
        gold: inventory.getItemCount('gold'),
        crop: inventory.getItemCount('crop'),
      },
    });
  }

  setEnvironment({ weatherIcon = '☀️', weatherText = 'Clear 24°C', clockStr = '06:30', dateStr = 'Aug 1' } = {}) {
    const prev = this.store.getSlice('topHud');
    if (
      prev.weatherIcon === weatherIcon &&
      prev.weatherText === weatherText &&
      prev.clockStr === clockStr &&
      prev.dateStr === dateStr
    ) {
      return;
    }
    this.store.updateSlice('topHud', { weatherIcon, weatherText, clockStr, dateStr });
  }

  setCompass(viewYawRad) {
    let deg = Math.round((-viewYawRad * 180) / Math.PI) % 360;
    if (deg < 0) deg += 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const label = dirs[Math.round(deg / 45) % 8];
    const nextText = `${label} · ${deg}°`;
    if (this.store.getSlice('topHud').compassText === nextText) return;
    this.store.updateSlice('topHud', { compassText: nextText });
  }

  setFarmHUD(info) {
    if (!info && !this.store.getSlice('farmHud')) return;
    this.store.setSlice('farmHud', info || null);
  }

  toggleVehicleControls() {
    this.store.updateSlice('vehicleHud', (prev) => ({
      ...prev,
      controlsCollapsed: !prev.controlsCollapsed,
    }));
  }

  setVehicleHUD(data) {
    if (!data) {
      const prev = this.store.getSlice('vehicleHud');
      if (!prev.visible && !prev.data) return;
      this._lastVehKey = '';
      if (typeof document !== 'undefined') {
        document.body.classList.remove('is-driving');
      }
      this.store.updateSlice('vehicleHud', (cur) => ({
        ...cur,
        visible: false,
        data: null,
      }));
      return;
    }

    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prev = this.store.getSlice('vehicleHud');
    const kph = Math.round(Math.abs(data.speedMs || 0) * 3.6);
    const fuelPct = Math.round(data.fuelPct ?? 100);
    const healthPct = Math.round(data.healthPct ?? 100);
    const gear = (data.speedMs || 0) > 0.25 ? 'FWD' : (data.speedMs || 0) < -0.25 ? 'REV' : 'P';
    const key = `${data.mode || ''}:${kph}:${fuelPct}:${healthPct}:${gear}:${Math.round(data.equipBarPct ?? 0)}:${data.equipState || ''}`;

    if (!prev.visible || key !== this._lastVehKey || now - this._lastVehHudAt >= 100) {
      this._lastVehKey = key;
      this._lastVehHudAt = now;
      if (typeof document !== 'undefined') {
        document.body.classList.add('is-driving');
      }
      this.store.updateSlice('vehicleHud', (cur) => ({
        ...cur,
        visible: true,
        data,
      }));
    }

    if (now - this._lastVehMinimapAt >= 90) {
      this._lastVehMinimapAt = now;
      const canvas = this.store.domRefs.vehMinimapCanvas;
      const ctx = canvas?.getContext?.('2d');
      if (ctx) {
        renderVehicleMinimap(ctx, data, null);
      }
    }
  }

  setCoins(coins) {
    if (this.store.getSlice('topHud').coins === coins) return;
    this.store.updateSlice('topHud', { coins });
    this.store.updateSlice('shop', { coins });
  }

  setInteractPrompt(text) {
    const next = text || '';
    if (this.store.getSlice('interactPrompt') === next) return;
    this.store.setSlice('interactPrompt', next);
  }

  setShopOpen(open, coins = 0, ownership = {}, inventory = null, activeTopTab = null) {
    this.store.updateSlice('shop', (prev) => ({
      ...prev,
      open: Boolean(open),
      activeTopTab: open && activeTopTab ? activeTopTab : prev.activeTopTab,
      pendingConfirmItemId: open ? prev.pendingConfirmItemId : null,
    }));
    if (open) {
      this.renderShop(coins, ownership, inventory);
    } else {
      this.storePreview.stopInspectorLoop();
    }
  }

  renderShop(coins, ownership = {}, inventory = null) {
    this.lastShopState = { coins, ownership, inventory };
    const bagCounts = {
      wood: inventory ? inventory.getItemCount('wood') : 0,
      stone: inventory ? inventory.getItemCount('stone') : 0,
      gold: inventory ? inventory.getItemCount('gold') : 0,
      crop: inventory ? inventory.getItemCount('crop') : 0,
      wheatseed: inventory ? inventory.getItemCount('wheatseed') : 0,
      sapling: inventory ? inventory.getItemCount('sapling') : 0,
    };
    const itemCounts = {};
    if (inventory) {
      for (const item of SHOP_CATALOG) {
        if (item.type === 'item') itemCounts[item.id] = inventory.getItemCount(item.id);
      }
    }
    this.store.updateSlice('topHud', { coins });
    this.store.updateSlice('shop', {
      coins,
      ownership,
      inventorySnapshot: { bagCounts, itemCounts },
      sellPrices: {
        wood: this._getSellPrice('wood'),
        stone: this._getSellPrice('stone'),
        gold: this._getSellPrice('gold'),
        crop: this._getSellPrice('crop'),
      },
      trendLabels: {
        wood: this._getTrendLabel('wood'),
        stone: this._getTrendLabel('stone'),
        gold: this._getTrendLabel('gold'),
        crop: this._getTrendLabel('crop'),
      },
    });
  }

  setCrosshair({ visible, spreadRatio = 0.4, adsActive = false }) {
    const vis = Boolean(visible);
    const ads = Boolean(adsActive);
    const prev = this.store.getSlice('crosshair');
    if (
      prev.visible === vis &&
      prev.adsActive === ads &&
      (!vis || Math.abs((prev.spreadRatio ?? 0.4) - spreadRatio) < 0.015)
    ) {
      return;
    }
    this.store.setSlice('crosshair', { visible: vis, spreadRatio, adsActive: ads });
  }

  flashHitMarker(isHead = false, damage = 0) {
    if (this.hitMarkerTimer) clearTimeout(this.hitMarkerTimer);
    this.store.setSlice('hitMarker', {
      visible: true,
      isHead: Boolean(isHead),
      damage: Math.max(0, Math.round(Number(damage) || 0)),
    });
    this.hitMarkerTimer = setTimeout(() => {
      this.store.setSlice('hitMarker', { visible: false, isHead: false, damage: 0 });
    }, 180);
  }

  flashDamageVignette() {
    if (this.damageFlashTimer) clearTimeout(this.damageFlashTimer);
    this.store.setSlice('damageFlash', { active: true });
    this.damageFlashTimer = setTimeout(() => {
      this.store.setSlice('damageFlash', { active: false });
    }, 320);
  }

  setWeaponHUD(info) {
    this.store.setSlice('weapon', info ? { ...info } : null);
  }

  setVitals(health, maxHealth, energy, maxEnergy, boostTier = 0, armor = 0, maxArmor = 0, armorLevel = 0) {
    this.store.updateSlice('vitals', (prev) => ({
      ...prev,
      health,
      maxHealth,
      energy,
      maxEnergy,
      boostTier,
      armor,
      maxArmor,
      armorLevel,
    }));
  }

  setOxygen(oxygen, maxOxygen, underwater) {
    const showOxygen = Boolean(underwater || oxygen < maxOxygen);
    this.store.updateSlice('vitals', { oxygen, maxOxygen, showOxygen });
  }

  setUnderwater(isUnderwater) {
    this.store.updateSlice('vitals', { underwater: Boolean(isUnderwater) });
  }

  setDead(dead, reason = 'You ran out of oxygen in deep water.') {
    this.store.setSlice('death', { dead: Boolean(dead), reason });
  }

  renderInventory(inventory) {
    this.lastInventory = inventory;
    const selected = inventory.getSelectedItem();
    const selectedMeta = selected?.meta || (selected?.id ? ITEMS[selected.id] : null);
    const selectedLabel = selectedMeta
      ? selectedMeta.maxWater > 0
        ? `${selectedMeta.icon} ${selectedMeta.name} (${selected.water ?? selectedMeta.maxWater}/${selectedMeta.maxWater})`
        : `${selectedMeta.icon} ${selectedMeta.name}`
      : '';
    this.store.updateSlice('inventory', (prev) => ({
      ...prev,
      hotbarSize: inventory.hotbarSize,
      totalSize: inventory.totalSize,
      selectedSlot: inventory.selectedSlot,
      selectedLabel,
      slots: inventory.slots.map((entry) =>
        entry
          ? {
              id: entry.id,
              count: entry.count,
              water: entry.water,
              meta: entry.meta || ITEMS[entry.id] || null,
            }
          : null
      ),
    }));
  }

  _handleModalSlotClick(slotIndex) {
    const invState = this.store.getSlice('inventory');
    if (invState.pickedSlotIndex === null) {
      if (!invState.slots?.[slotIndex]) return;
      this.store.updateSlice('inventory', { pickedSlotIndex: slotIndex });
      return;
    }
    const from = invState.pickedSlotIndex;
    this.store.updateSlice('inventory', { pickedSlotIndex: null });
    if (from !== slotIndex) {
      this.callbacks.onSwapInventorySlots?.(from, slotIndex);
    }
  }

  _handleMoveInventorySlot(fromIndex, toIndex) {
    this.store.updateSlice('inventory', { pickedSlotIndex: null });
    if (
      Number.isInteger(fromIndex) &&
      Number.isInteger(toIndex) &&
      fromIndex >= 0 &&
      toIndex >= 0 &&
      fromIndex !== toIndex
    ) {
      this.callbacks.onSwapInventorySlots?.(fromIndex, toIndex);
    }
  }

  setFreeLook(active) {
    this.store.updateSlice('topHud', { freeLook: Boolean(active) });
  }

  setInventoryOpen(open) {
    this.store.updateSlice('inventory', (prev) => ({
      ...prev,
      open: Boolean(open),
      pickedSlotIndex: open ? prev.pickedSlotIndex : null,
    }));
  }

  setPaused(paused) {
    this.store.updateSlice('pause', { open: Boolean(paused) });
  }

  showBanner(message, durationMs = 0) {
    if (this.bannerTimer) {
      clearTimeout(this.bannerTimer);
      this.bannerTimer = null;
    }
    this.store.setSlice('banner', { visible: true, message });
    if (durationMs > 0) {
      this.bannerTimer = setTimeout(() => this.hideBanner(), durationMs);
    }
  }

  hideBanner() {
    if (this.bannerTimer) {
      clearTimeout(this.bannerTimer);
      this.bannerTimer = null;
    }
    this.store.setSlice('banner', { visible: false, message: '' });
  }
}
