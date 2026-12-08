import { ITEMS } from '../entities/Inventory.js';
import { SELL_VALUES, SHOP_CATALOG, SHOP_CATEGORIES } from '../entities/ShopCatalog.js';
import { StorePreview } from './StorePreview.js';

/**
 * Manages the accessible HUD: top stats/wave timer/buttons, FS25-inspired Store UI
 * with 3D model inspector/thumbnails, Admin tuning panel, PUBG vitals & hotbar.
 */
export class HUD {
  constructor({
    onTogglePause,
    onToggleMultiplayer,
    onBackToMenuFromMultiplayer,
    onHostRoom,
    onJoinRoom,
    onLeaveRoom,
    onSetPlayerName,
    onSetFriendlyFire,
    onSendChat,
    onToggleInventory,
    onToggleShop,
    onToggleAdmin,
    onToggleControls,
    onBackToMenuFromControls,
    onToggleSettings,
    onBackToMenuFromSettings,
    onOpenLayoutEditor,
    onCloseLayoutEditor,
    onApplySettingsAction,
    onToggleSave,
    onBackToMenuFromSave,
    onCreateWorld,
    onPlayWorld,
    onRenameWorld,
    onDeleteWorld,
    onExportSaveFile,
    onImportSaveFile,
    onToggleStorage,
    onPurchaseItem,
    onSellResource,
    onSellAll,
    onDepositStorage,
    onWithdrawStorage,
    onToggleMute,
    onRespawn,
    onReset,
    onSelectHotbarSlot,
    onSwapInventorySlots,
    onUseSelectedItem,
    onToggleReducedMotion,
    onToggleHighContrast,
    onAdminChange,
    onTriggerWave,
    onTriggerPirateRaid,
    onEndWave,
    onGiveCoins,
    onResetTuning,
  }) {
    this.resourcesToggleBtn = document.getElementById('resources-toggle');
    this.statsDrawerEl = document.getElementById('hud-stats-drawer');
    this.statsVisible = false;
    this.killsValueEl = document.getElementById('kills-value');
    this.waveDisplayEl = document.getElementById('wave-display');
    this.waveTextEl = document.getElementById('wave-text');
    this.pirateRaidDisplayEl = document.getElementById('pirate-raid-display');
    this.pirateRaidTextEl = document.getElementById('pirate-raid-text');
    this.pirateRadarCanvas = document.getElementById('pirate-radar-canvas');
    this.pirateRadarCtx = this.pirateRadarCanvas?.getContext('2d') || null;
    this.woodValueEl = document.getElementById('wood-value');
    this.stoneValueEl = document.getElementById('stone-value');
    this.goldValueEl = document.getElementById('gold-value');
    this.cropValueEl = document.getElementById('crop-value');
    this.compassTextEl = document.getElementById('compass-text');
    this.farmHudEl = document.getElementById('farm-hud');
    this.farmTitleEl = document.getElementById('farm-title');
    this.farmBadgeEl = document.getElementById('farm-badge');
    this.farmSubEl = document.getElementById('farm-sub');
    this.vehicleHudEl = document.getElementById('vehicle-hud');
    this.vehControlsCardEl = document.getElementById('veh-controls-card');
    this.vehControlsCollapsed = false;
    this.vehControlsListEl = document.getElementById('veh-controls-list');
    this.vehWeatherIconEl = document.getElementById('veh-weather-icon');
    this.vehWeatherTextEl = document.getElementById('veh-weather-text');
    this.vehClockEl = document.getElementById('veh-clock');
    this.vehDateEl = document.getElementById('veh-date');
    this.vehCoinsEl = document.getElementById('veh-coins');
    this.vehEquipIconEl = document.getElementById('veh-equip-icon');
    this.vehEquipNameEl = document.getElementById('veh-equip-name');
    this.vehEquipStateEl = document.getElementById('veh-equip-state');
    this.vehEquipFillEl = document.getElementById('veh-equip-fill');
    this.vehEquipRowsEl = document.getElementById('veh-equip-rows');
    this.vehMinimapCanvas = document.getElementById('veh-minimap');
    this.vehMinimapCtx = this.vehMinimapCanvas?.getContext('2d') || null;
    this.vehMinimapCoordsEl = document.getElementById('veh-minimap-coords');
    this.vehAlert1El = document.getElementById('veh-alert-1');
    this.vehAlert1TitleEl = document.getElementById('veh-alert-1-title');
    this.vehAlert1SubEl = document.getElementById('veh-alert-1-sub');
    this.vehAlert2El = document.getElementById('veh-alert-2');
    this.vehAlert2TitleEl = document.getElementById('veh-alert-2-title');
    this.vehAlert2SubEl = document.getElementById('veh-alert-2-sub');
    this.vehAlert3El = document.getElementById('veh-alert-3');
    this.vehAlert3TitleEl = document.getElementById('veh-alert-3-title');
    this.vehAlert3SubEl = document.getElementById('veh-alert-3-sub');
    this.vehSpeedoArcEl = document.getElementById('veh-speedo-arc');
    this.vehKphEl = document.getElementById('veh-kph');
    this.vehRpmEl = document.getElementById('veh-rpm');
    this.vehHrsEl = document.getElementById('veh-hrs');
    this.vehGearDEl = document.getElementById('veh-gear-d');
    this.vehGearNEl = document.getElementById('veh-gear-n');
    this.vehGearREl = document.getElementById('veh-gear-r');
    this.vehFuelFillEl = document.getElementById('veh-fuel-fill');
    this.vehFuelPctEl = document.getElementById('veh-fuel-pct');
    this.vehHealthFillEl = document.getElementById('veh-health-fill');
    this.vehHealthPctEl = document.getElementById('veh-health-pct');
    this.vehGearLabelEl = document.getElementById('veh-gear-label');
    this.lastVehControlKey = null;
    this.coinsValueEl = document.getElementById('coins-value');
    this.shopCoinsEl = document.getElementById('shop-coins');
    this.shopSellBarEl = document.getElementById('shop-sell-bar');
    this.shopTabsEl = document.getElementById('shop-tabs');
    this.shopTopTabsEl = document.getElementById('shop-top-tabs');
    this.shopQuickSellBtn = document.getElementById('shop-quick-sell-btn');
    this.shopInspStageEl = document.getElementById('shop-insp-stage');
    this.shopInspBadgeEl = document.getElementById('shop-insp-badge');
    this.shopInspNameEl = document.getElementById('shop-insp-name');
    this.shopInspDescEl = document.getElementById('shop-insp-desc');
    this.shopInspSpecsEl = document.getElementById('shop-insp-specs');
    this.shopInspPriceEl = document.getElementById('shop-insp-price');
    this.shopInspBuyBtn = document.getElementById('shop-insp-buy');
    this.storageMenuEl = document.getElementById('storage-menu');
    this.storageCapPillEl = document.getElementById('storage-cap-pill');
    this.storageMarketStripEl = document.getElementById('storage-market-strip');
    this.storageGridEl = document.getElementById('storage-grid');
    this.storageDepositAllBtn = document.getElementById('storage-deposit-all');
    this.storageWithdrawAllBtn = document.getElementById('storage-withdraw-all');
    this.storageCloseBtn = document.getElementById('storage-close');
    this.soundToggleBtn = document.getElementById('sound-toggle');
    this.controlsToggleBtn = document.getElementById('controls-toggle');
    this.controlsMenuEl = document.getElementById('controls-menu');
    this.controlsCloseBtn = document.getElementById('controls-close');
    this.controlsBackBtn = document.getElementById('controls-back');
    this.saveToggleBtn = document.getElementById('save-toggle');
    this.worldsMpBtn = document.getElementById('worlds-mp-btn');
    this.menuMpBadgeEl = document.getElementById('menu-mp-badge');
    this.multiplayerToggleBtn = document.getElementById('multiplayer-toggle');
    this.mpHudPillBtn = document.getElementById('mp-hud-pill');
    this.mpMenuEl = document.getElementById('multiplayer-menu');
    this.mpBackBtn = document.getElementById('mp-back');
    this.mpCloseBtn = document.getElementById('mp-close');
    this.mpNameInput = document.getElementById('mp-name-input');
    this.mpStatusPillEl = document.getElementById('mp-status-pill');
    this.mpLobbySectionEl = document.getElementById('mp-lobby-section');
    this.mpActiveSectionEl = document.getElementById('mp-active-section');
    this.mpPvpHostToggle = document.getElementById('mp-pvp-host-toggle');
    this.mpHostBtn = document.getElementById('mp-host-btn');
    this.mpCodeInput = document.getElementById('mp-code-input');
    this.mpJoinBtn = document.getElementById('mp-join-btn');
    this.mpRoomCodeTextEl = document.getElementById('mp-room-code-text');
    this.mpCopyCodeBtn = document.getElementById('mp-copy-code-btn');
    this.mpCopyLinkBtn = document.getElementById('mp-copy-link-btn');
    this.mpHostModeBarEl = document.getElementById('mp-host-mode-bar');
    this.mpPvpLiveToggle = document.getElementById('mp-pvp-live-toggle');
    this.mpModePillEl = document.getElementById('mp-mode-pill');
    this.mpPlayersCountEl = document.getElementById('mp-players-count');
    this.mpPlayersListEl = document.getElementById('mp-players-list');
    this.mpLeaveBtn = document.getElementById('mp-leave-btn');
    this.chatToggleBtn = document.getElementById('chat-toggle');
    this.chatDrawerEl = document.getElementById('mp-chat-drawer');
    this.chatCloseBtn = document.getElementById('mp-chat-close');
    this.chatLogEl = document.getElementById('mp-chat-log');
    this.chatFormEl = document.getElementById('mp-chat-form');
    this.chatInputEl = document.getElementById('mp-chat-input');
    this.chatQuickPillsEl = document.getElementById('mp-quick-pills');
    this.menuExportBtn = document.getElementById('menu-export-btn');
    this.menuWorldSubtitleEl = document.getElementById('menu-world-subtitle');
    this.saveMenuEl = document.getElementById('save-menu');
    this.saveCloseBtn = document.getElementById('save-close');
    this.saveBackBtn = document.getElementById('save-back');
    this.worldNameInput = document.getElementById('world-name-input');
    this.worldCreateBtn = document.getElementById('world-create-btn');
    this.saveImportBtn = document.getElementById('save-import-btn');
    this.saveFileInput = document.getElementById('save-file-input');
    this.saveSlotsGridEl = document.getElementById('save-slots-grid');
    this.worldPlayBtn = document.getElementById('world-play-btn');
    this.worldRenameBtn = document.getElementById('world-rename-btn');
    this.worldExportBtn = document.getElementById('world-export-btn');
    this.worldDeleteBtn = document.getElementById('world-delete-btn');
    this.selectedWorldId = null;
    this.adminToggleBtn = document.getElementById('admin-toggle');
    this.interactPromptEl = document.getElementById('interact-prompt');
    this.shopMenuEl = document.getElementById('shop-menu');
    this.shopGridEl = document.getElementById('shop-grid');
    this.shopCloseBtn = document.getElementById('shop-close');
    this.freeLookBadgeEl = document.getElementById('freelook-badge');
    this.fpsBadgeEl = document.getElementById('fps-badge');

    // PUBG-Style Settings & Layout Alignment Elements
    this.settingsToggleBtn = document.getElementById('settings-toggle');
    this.settingsMenuEl = document.getElementById('settings-menu');
    this.settingsBackBtn = document.getElementById('settings-back');
    this.settingsCloseBtn = document.getElementById('settings-close');
    this.settingsTabsEl = document.getElementById('settings-tabs');
    this.settingsTabPanes = {
      graphics: document.getElementById('settings-tab-graphics'),
      sensitivity: document.getElementById('settings-tab-sensitivity'),
      controls: document.getElementById('settings-tab-controls'),
    };
    this.gfxQualityPillsEl = document.getElementById('gfx-quality-pills');
    this.setResInput = document.getElementById('set-res-input');
    this.setResVal = document.getElementById('set-res-val');
    this.setFovInput = document.getElementById('set-fov-input');
    this.setFovVal = document.getElementById('set-fov-val');
    this.setShadowsToggle = document.getElementById('set-shadows-toggle');
    this.setFpsToggle = document.getElementById('set-fps-toggle');
    this.setReducedMotionToggle = document.getElementById('set-reduced-motion');
    this.setHighContrastToggle = document.getElementById('set-high-contrast');

    this.sensPresetPillsEl = document.getElementById('sens-preset-pills');
    this.setSensCamInput = document.getElementById('set-sens-cam-input');
    this.setSensCamVal = document.getElementById('set-sens-cam-val');
    this.setSensAdsInput = document.getElementById('set-sens-ads-input');
    this.setSensAdsVal = document.getElementById('set-sens-ads-val');
    this.setSensFireInput = document.getElementById('set-sens-fire-input');
    this.setSensFireVal = document.getElementById('set-sens-fire-val');
    this.setInvertYToggle = document.getElementById('set-invert-y');

    this.touchModePillsEl = document.getElementById('touch-mode-pills');
    this.layoutPresetPillsEl = document.getElementById('layout-preset-pills');
    this.setBtnScaleInput = document.getElementById('set-btn-scale-input');
    this.setBtnScaleVal = document.getElementById('set-btn-scale-val');
    this.setBtnOpacityInput = document.getElementById('set-btn-opacity-input');
    this.setBtnOpacityVal = document.getElementById('set-btn-opacity-val');
    this.openLayoutEditorBtn = document.getElementById('open-layout-editor-btn');
    this.settingsResetBtn = document.getElementById('settings-reset-btn');
    this.layoutEditorBarEl = document.getElementById('layout-editor-bar');
    this.layoutSelectedLabelEl = document.getElementById('layout-selected-label');
    this.layoutResetBtn = document.getElementById('layout-reset-btn');
    this.layoutDoneBtn = document.getElementById('layout-done-btn');
    this.editingLayout = false;

    // Admin modal controls
    this.adminMenuEl = document.getElementById('admin-menu');
    this.adminCloseBtn = document.getElementById('admin-close');
    this.adminWheatInput = document.getElementById('admin-wheat-input');
    this.adminWheatVal = document.getElementById('admin-wheat-val');
    this.adminTreeInput = document.getElementById('admin-tree-input');
    this.adminTreeVal = document.getElementById('admin-tree-val');
    this.adminTractorInput = document.getElementById('admin-tractor-input');
    this.adminTractorVal = document.getElementById('admin-tractor-val');
    this.adminBuggyInput = document.getElementById('admin-buggy-input');
    this.adminBuggyVal = document.getElementById('admin-buggy-val');
    this.adminTankInput = document.getElementById('admin-tank-input');
    this.adminTankVal = document.getElementById('admin-tank-val');
    this.adminZMinInput = document.getElementById('admin-zmin-input');
    this.adminZMinVal = document.getElementById('admin-zmin-val');
    this.adminZMaxInput = document.getElementById('admin-zmax-input');
    this.adminZMaxVal = document.getElementById('admin-zmax-val');
    this.adminZWaveInput = document.getElementById('admin-zwave-input');
    this.adminZWaveVal = document.getElementById('admin-zwave-val');
    this.adminTriggerWaveBtn = document.getElementById('admin-trigger-wave');
    this.adminTriggerPirateBtn = document.getElementById('admin-trigger-pirate');
    this.adminEndWaveBtn = document.getElementById('admin-end-wave');
    this.adminGiveCoinsBtn = document.getElementById('admin-give-coins');
    this.adminResetTuningBtn = document.getElementById('admin-reset-tuning');

    this.crosshairEl = document.getElementById('crosshair');
    this.hitMarkerEl = document.getElementById('hit-marker');
    this.weaponHudEl = document.getElementById('weapon-hud');
    this.weaponNameEl = document.getElementById('weapon-name');
    this.weaponModeEl = document.getElementById('weapon-mode');
    this.weaponMagEl = document.getElementById('weapon-mag');
    this.weaponReserveEl = document.getElementById('weapon-reserve');
    this.weaponCaliberEl = document.getElementById('weapon-caliber');
    this.reloadTrackEl = document.getElementById('reload-track');
    this.reloadFillEl = document.getElementById('reload-fill');
    this.hitMarkerTimer = null;
    this.bagToggleBtn = document.getElementById('bag-toggle');
    this.menuToggleBtn = document.getElementById('menu-toggle');
    this.pauseMenuEl = document.getElementById('pause-menu');
    this.resumeBtn = document.getElementById('resume-button');
    this.resetBtn = document.getElementById('reset-button');
    this.touchControlsToggle = document.getElementById('touch-controls-toggle');
    this.portraitLandscapeBtn = document.getElementById('portrait-landscape-btn');
    this.portraitDismissBtn = document.getElementById('portrait-dismiss-btn');
    this.reducedMotionToggle = document.getElementById('reduced-motion-toggle');
    this.highContrastToggle = document.getElementById('high-contrast-toggle');
    this.bannerEl = document.getElementById('status-banner');

    // Android / Touch Screen Controls elements
    this.touchControlsEl = document.getElementById('touch-controls');
    this.touchFootLeftEl = document.getElementById('touch-foot-left');
    this.touchFootRightEl = document.getElementById('touch-foot-right');
    this.touchVehLeftEl = document.getElementById('touch-veh-left');
    this.touchVehRightEl = document.getElementById('touch-veh-right');
    this.touchJoyBaseEl = document.getElementById('touch-joy-base');
    this.touchJoyKnobEl = document.getElementById('touch-joy-knob');
    this.touchFireBtn = document.getElementById('touch-fire-btn');
    this.touchFireLabelEl = document.getElementById('touch-fire-label');
    this.touchFireLeftBtn = document.getElementById('touch-fire-left');
    this.touchAimBtn = document.getElementById('touch-aim-btn');
    this.touchJumpBtn = document.getElementById('touch-jump-btn');
    this.touchReloadBtn = document.getElementById('touch-reload-btn');
    this.touchUseBtn = document.getElementById('touch-use-btn');
    this.touchInteractBtn = document.getElementById('touch-interact-btn');
    this.touchDriveBtn = document.getElementById('touch-drive-btn');
    this.touchSteerLeftBtn = document.getElementById('touch-steer-left');
    this.touchSteerRightBtn = document.getElementById('touch-steer-right');
    this.touchExitBtn = document.getElementById('touch-exit-btn');
    this.touchTractorRowEl = document.getElementById('touch-tractor-row');
    this.touchTankRowEl = document.getElementById('touch-tank-row');
    this.touchHitchBtn = document.getElementById('touch-hitch-btn');
    this.touchToolBtn = document.getElementById('touch-tool-btn');
    this.touchRefillBtn = document.getElementById('touch-refill-btn');
    this.touchVehInteractBtn = document.getElementById('touch-veh-interact-btn');
    this.touchTankFireBtn = document.getElementById('touch-tank-fire-btn');
    this.touchBrakeBtn = document.getElementById('touch-brake-btn');
    this.touchRevBtn = document.getElementById('touch-rev-btn');
    this.touchGasBtn = document.getElementById('touch-gas-btn');
    this.touchEnabled = this._detectTouchPreference();

    this.healthTextEl = document.getElementById('health-text');
    this.healthFillEl = document.getElementById('health-fill');
    this.healthGhostEl = document.getElementById('health-ghost');
    this.healthBarEl = document.getElementById('health-progressbar');
    this.energyTextEl = document.getElementById('energy-text');
    this.energyBarEl = document.getElementById('energy-progressbar');
    this.boostBadgeEl = document.getElementById('boost-badge');
    this.oxygenRowEl = document.getElementById('oxygen-row');
    this.oxygenTrackEl = document.getElementById('oxygen-progressbar');
    this.oxygenFillEl = document.getElementById('oxygen-fill');
    this.oxygenTextEl = document.getElementById('oxygen-text');
    this.underwaterTintEl = document.getElementById('underwater-tint');
    this.deathScreenEl = document.getElementById('death-screen');
    this.deathReasonEl = document.getElementById('death-reason');
    this.respawnBtn = document.getElementById('respawn-button');
    this.boostSegments = [
      { el: document.getElementById('boost-seg-1'), min: 0, max: 20 },
      { el: document.getElementById('boost-seg-2'), min: 20, max: 60 },
      { el: document.getElementById('boost-seg-3'), min: 60, max: 90 },
      { el: document.getElementById('boost-seg-4'), min: 90, max: 100 },
    ];

    this.selectedItemLabelEl = document.getElementById('selected-item-label');
    this.hotbarEl = document.getElementById('hotbar');
    this.inventoryMenuEl = document.getElementById('inventory-menu');
    this.inventoryCloseBtn = document.getElementById('inventory-close');
    this.backpackGridEl = document.getElementById('backpack-grid');
    this.inventoryHotbarGridEl = document.getElementById('inventory-hotbar-grid');
    this.useItemBtn = document.getElementById('use-item-button');

    this.onSelectHotbarSlot = onSelectHotbarSlot;
    this.onSwapInventorySlots = onSwapInventorySlots;
    this.onPurchaseItem = onPurchaseItem;
    this.onSellResource = onSellResource;
    this.onSellAll = onSellAll;
    this.onDepositStorage = onDepositStorage;
    this.onWithdrawStorage = onWithdrawStorage;
    this.onAdminChange = onAdminChange;
    this.onControlsBack = onBackToMenuFromControls;
    this.onCreateWorld = onCreateWorld;
    this.onPlayWorld = onPlayWorld;
    this.onRenameWorld = onRenameWorld;
    this.onDeleteWorld = onDeleteWorld;
    this.onExportSaveFile = onExportSaveFile;
    this.onImportSaveFile = onImportSaveFile;
    this.market = null;

    this.storePreview = new StorePreview();
    this.activeTopTab = 'store'; // 'store' | 'garage' | 'sell'
    this.activeShopCategory = 'all';
    this.selectedShopItemId = SHOP_CATALOG[0].id;
    this.lastShopState = { coins: 150, ownership: {}, inventory: null };
    this.pickedSlotIndex = null;
    this.bannerTimer = null;

    this.resourcesToggleBtn?.addEventListener('click', () => this.toggleStatsDrawer());
    this.menuToggleBtn.addEventListener('click', onTogglePause);
    this.resumeBtn.addEventListener('click', onTogglePause);
    this.resetBtn.addEventListener('click', onReset);
    this.bagToggleBtn.addEventListener('click', onToggleInventory);
    this.inventoryCloseBtn.addEventListener('click', onToggleInventory);
    this.shopCloseBtn.addEventListener('click', onToggleShop);
    this.storageCloseBtn?.addEventListener('click', () => onToggleStorage?.());
    this.storageDepositAllBtn?.addEventListener('click', () => onDepositStorage?.('all'));
    this.storageWithdrawAllBtn?.addEventListener('click', () => onWithdrawStorage?.('crop'));
    this.controlsToggleBtn?.addEventListener('click', () => onToggleControls?.());
    this.controlsCloseBtn?.addEventListener('click', () => onToggleControls?.());
    this.controlsBackBtn?.addEventListener('click', () => onBackToMenuFromControls?.());
    this.settingsToggleBtn?.addEventListener('click', () => onToggleSettings?.());
    this.settingsCloseBtn?.addEventListener('click', () => onToggleSettings?.());
    this.settingsBackBtn?.addEventListener('click', () => onBackToMenuFromSettings?.());
    this.openLayoutEditorBtn?.addEventListener('click', () => onOpenLayoutEditor?.());
    this.layoutDoneBtn?.addEventListener('click', () => onCloseLayoutEditor?.());
    this.layoutResetBtn?.addEventListener('click', () => onApplySettingsAction?.({ type: 'layoutPreset', value: 'classic' }));
    this.onApplySettingsAction = onApplySettingsAction;
    this._bindSettingsUI();
    this.saveToggleBtn?.addEventListener('click', () => onToggleSave?.());
    this.worldsMpBtn?.addEventListener('click', () => onToggleMultiplayer?.());
    this.multiplayerToggleBtn?.addEventListener('click', () => onToggleMultiplayer?.());
    this.mpHudPillBtn?.addEventListener('click', () => onToggleMultiplayer?.());
    this.mpCloseBtn?.addEventListener('click', () => onToggleMultiplayer?.());
    this.mpBackBtn?.addEventListener('click', () => onBackToMenuFromMultiplayer?.());
    this.mpNameInput?.addEventListener('change', () => onSetPlayerName?.(this.mpNameInput.value));
    this.mpHostBtn?.addEventListener('click', () => {
      onHostRoom?.({
        name: this.mpNameInput?.value,
        friendlyFire: Boolean(this.mpPvpHostToggle?.checked),
      });
    });
    this.mpJoinBtn?.addEventListener('click', () => {
      onJoinRoom?.({
        code: this.mpCodeInput?.value,
        name: this.mpNameInput?.value,
      });
    });
    this.mpCodeInput?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.mpJoinBtn?.click();
      }
    });
    this.mpPvpLiveToggle?.addEventListener('change', () => {
      onSetFriendlyFire?.(Boolean(this.mpPvpLiveToggle.checked));
    });
    this.mpLeaveBtn?.addEventListener('click', () => onLeaveRoom?.());
    this.mpCopyCodeBtn?.addEventListener('click', () => {
      const code = this.mpRoomCodeTextEl?.textContent?.trim();
      if (code && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(code).catch(() => {});
      }
      this.showBanner(`📋 Copied Room Code: ${code}`, 1800);
    });
    this.mpCopyLinkBtn?.addEventListener('click', () => {
      const code = this.mpRoomCodeTextEl?.textContent?.trim();
      if (!code) return;
      const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}`;
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(url).catch(() => {});
      }
      this.showBanner(`🔗 Invite Link Copied! Share: ?room=${code}`, 2400);
    });
    this.chatToggleBtn?.addEventListener('click', () => this.toggleChatDrawer());
    this.chatCloseBtn?.addEventListener('click', () => this.setChatOpen(false));
    this.chatQuickPillsEl?.querySelectorAll('[data-chat]').forEach((btn) => {
      btn.addEventListener('click', () => onSendChat?.(btn.dataset.chat));
    });
    this.chatFormEl?.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.chatInputEl?.value?.trim();
      if (!text) return;
      onSendChat?.(text);
      if (this.chatInputEl) this.chatInputEl.value = '';
    });
    this.menuExportBtn?.addEventListener('click', () => this.onExportSaveFile?.(null));
    this.saveCloseBtn?.addEventListener('click', () => onToggleSave?.());
    this.saveBackBtn?.addEventListener('click', () => onBackToMenuFromSave?.());
    this.worldCreateBtn?.addEventListener('click', () => {
      if (this.touchEnabled) this.requestLandscapeFullscreen();
      const name = this.worldNameInput?.value?.trim() || 'WildLand Farm';
      this.onCreateWorld?.(name);
    });
    this.worldPlayBtn?.addEventListener('click', () => {
      if (this.touchEnabled) this.requestLandscapeFullscreen();
      if (this.selectedWorldId) this.onPlayWorld?.(this.selectedWorldId);
    });
    this.worldRenameBtn?.addEventListener('click', () => {
      if (!this.selectedWorldId) return;
      const name = this.worldNameInput?.value?.trim() || '';
      this.onRenameWorld?.(this.selectedWorldId, name);
    });
    this.worldExportBtn?.addEventListener('click', () => {
      if (this.selectedWorldId) this.onExportSaveFile?.(this.selectedWorldId);
    });
    this.worldDeleteBtn?.addEventListener('click', () => {
      if (this.selectedWorldId) this.onDeleteWorld?.(this.selectedWorldId);
    });
    this.saveImportBtn?.addEventListener('click', () => {
      this.saveFileInput?.click();
    });
    this.saveFileInput?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        this.onImportSaveFile?.(text);
      } finally {
        e.target.value = '';
      }
    });
    this.adminToggleBtn?.addEventListener('click', () => onToggleAdmin?.());
    this.adminCloseBtn?.addEventListener('click', () => onToggleAdmin?.());
    this.useItemBtn.addEventListener('click', onUseSelectedItem);
    this.respawnBtn?.addEventListener('click', onRespawn);
    this.soundToggleBtn?.addEventListener('click', () => {
      const muted = onToggleMute?.();
      const labelEl = this.soundToggleBtn.querySelector('span');
      if (labelEl) labelEl.textContent = muted ? '🔇 Sound Effects: OFF' : '🔊 Sound Effects: ON';
      else this.soundToggleBtn.textContent = muted ? '🔇 Sound Effects: OFF' : '🔊 Sound Effects: ON';
      this.soundToggleBtn.setAttribute('aria-pressed', String(Boolean(muted)));
    });

    this.shopTopTabsEl?.querySelectorAll('[data-top-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.activeTopTab = btn.dataset.topTab;
        this.renderShop(
          this.lastShopState.coins,
          this.lastShopState.ownership,
          this.lastShopState.inventory
        );
      });
    });

    this.shopQuickSellBtn?.addEventListener('click', () => {
      this.activeTopTab = 'sell';
      this.renderShop(
        this.lastShopState.coins,
        this.lastShopState.ownership,
        this.lastShopState.inventory
      );
    });

    this.shopInspBuyBtn?.addEventListener('click', () => {
      const item = SHOP_CATALOG.find((i) => i.id === this.selectedShopItemId);
      if (item) this.onPurchaseItem(item);
    });

    this.reducedMotionToggle.addEventListener('change', (e) => {
      onToggleReducedMotion(e.target.checked);
    });
    this.highContrastToggle.addEventListener('change', (e) => {
      document.body.classList.toggle('high-contrast', e.target.checked);
      onToggleHighContrast(e.target.checked);
    });

    if (this.touchControlsToggle) {
      this.touchControlsToggle.checked = this.touchEnabled;
      document.body.classList.toggle('has-touch-ui', this.touchEnabled);
      this.touchControlsToggle.addEventListener('change', (e) => {
        this.setTouchEnabled(e.target.checked);
      });
    }

    this.portraitLandscapeBtn?.addEventListener('click', () => {
      this.requestLandscapeFullscreen();
    });
    this.portraitDismissBtn?.addEventListener('click', () => {
      document.body.classList.add('allow-portrait');
    });

    this._bindAdminEvents({ onTriggerWave, onTriggerPirateRaid, onEndWave, onGiveCoins, onResetTuning });
  }

  async requestLandscapeFullscreen() {
    if (typeof document === 'undefined') return;
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement && el?.requestFullscreen) {
        await el.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
      }
      if (typeof screen !== 'undefined' && screen.orientation?.lock) {
        await screen.orientation.lock('landscape').catch(() => {});
      }
    } catch {
      // Orientation lock or fullscreen may be unsupported on desktop or restricted WebViews
    }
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
        (navigator && navigator.maxTouchPoints > 0) ||
        window.matchMedia?.('(pointer: coarse)')?.matches
    );
  }

  setTouchEnabled(enabled) {
    this.touchEnabled = Boolean(enabled);
    document.body.classList.toggle('has-touch-ui', this.touchEnabled);
    if (this.touchControlsToggle) this.touchControlsToggle.checked = this.touchEnabled;
    try {
      window.localStorage?.setItem('wildland_touch_ui', this.touchEnabled ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
    if (!this.touchEnabled && this.touchControlsEl) {
      this.touchControlsEl.hidden = true;
    }
  }

  bindTouchInput(input) {
    if (!input) return;
    let joyTouchId = null;
    const maxRadius = 44;

    const resetJoy = () => {
      joyTouchId = null;
      input.setTouchMove(0, 0);
      if (this.touchJoyKnobEl) {
        this.touchJoyKnobEl.style.transform = 'translate(0px, 0px)';
      }
    };

    const updateJoyPoint = (clientX, clientY) => {
      if (!this.touchJoyBaseEl) return;
      const rect = this.touchJoyBaseEl.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        const s = maxRadius / dist;
        dx *= s;
        dy *= s;
      }
      if (this.touchJoyKnobEl) {
        this.touchJoyKnobEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
      }
      input.setTouchMove(-dy / maxRadius, dx / maxRadius);
    };

    if (this.touchJoyBaseEl) {
      this.touchJoyBaseEl.addEventListener(
        'touchstart',
        (e) => {
          if (this.editingLayout) return;
          if (e.cancelable) e.preventDefault();
          if (joyTouchId === null && e.changedTouches.length > 0) {
            const t = e.changedTouches[0];
            joyTouchId = t.identifier;
            updateJoyPoint(t.clientX, t.clientY);
          }
        },
        { passive: false }
      );
      this.touchJoyBaseEl.addEventListener(
        'touchmove',
        (e) => {
          if (this.editingLayout) return;
          for (const t of e.changedTouches) {
            if (t.identifier === joyTouchId) {
              if (e.cancelable) e.preventDefault();
              updateJoyPoint(t.clientX, t.clientY);
              break;
            }
          }
        },
        { passive: false }
      );
      const endJoy = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === joyTouchId) {
            if (e.cancelable) e.preventDefault();
            resetJoy();
            break;
          }
        }
      };
      this.touchJoyBaseEl.addEventListener('touchend', endJoy, { passive: false });
      this.touchJoyBaseEl.addEventListener('touchcancel', endJoy, { passive: false });
    }

    const bindHold = (btn, holdName) => {
      if (!btn) return;
      const onStart = (e) => {
        if (this.editingLayout) return;
        if (e.cancelable) e.preventDefault();
        btn.classList.add('is-active');
        input.setTouchHold(holdName, true);
      };
      const onEnd = (e) => {
        if (this.editingLayout) return;
        if (e.cancelable) e.preventDefault();
        btn.classList.remove('is-active');
        input.setTouchHold(holdName, false);
      };
      btn.addEventListener('touchstart', onStart, { passive: false });
      btn.addEventListener('touchend', onEnd, { passive: false });
      btn.addEventListener('touchcancel', onEnd, { passive: false });
      btn.addEventListener('mousedown', onStart);
      btn.addEventListener('mouseup', onEnd);
      btn.addEventListener('mouseleave', onEnd);
    };

    const bindTap = (btn, keyCode) => {
      if (!btn) return;
      const fireTap = (e) => {
        if (this.editingLayout) return;
        if (e.cancelable) e.preventDefault();
        input.triggerTouchKey(keyCode);
      };
      btn.addEventListener('touchstart', fireTap, { passive: false });
      btn.addEventListener('click', (e) => {
        if (this.editingLayout) return;
        // Touchstart already pulses key on touch devices; allow mouse clicks when previewing on desktop
        if (e.detail > 0) input.triggerTouchKey(keyCode);
      });
    };

    bindHold(this.touchFireLeftBtn, 'fire');
    bindHold(this.touchTankFireBtn, 'fire');
    bindHold(this.touchGasBtn, 'gas');
    bindHold(this.touchRevBtn, 'rev');
    bindHold(this.touchBrakeBtn, 'brake');
    bindHold(this.touchSteerLeftBtn, 'steerLeft');
    bindHold(this.touchSteerRightBtn, 'steerRight');

    // PUBG-style Right Fire Trigger supports Drag-to-Aim while holding Fire!
    if (this.touchFireBtn) {
      let fireTouchId = null;
      let fireLastX = 0;
      let fireLastY = 0;

      this.touchFireBtn.addEventListener(
        'touchstart',
        (e) => {
          if (this.editingLayout) return;
          if (e.cancelable) e.preventDefault();
          if (fireTouchId === null && e.changedTouches.length > 0) {
            const t = e.changedTouches[0];
            fireTouchId = t.identifier;
            fireLastX = t.clientX;
            fireLastY = t.clientY;
            this.touchFireBtn.classList.add('is-active');
            input.setTouchHold('fire', true);
          }
        },
        { passive: false }
      );
      this.touchFireBtn.addEventListener(
        'touchmove',
        (e) => {
          if (this.editingLayout) return;
          for (const t of e.changedTouches) {
            if (t.identifier === fireTouchId) {
              if (e.cancelable) e.preventDefault();
              input.addTouchLookDelta(t.clientX - fireLastX, t.clientY - fireLastY);
              fireLastX = t.clientX;
              fireLastY = t.clientY;
              break;
            }
          }
        },
        { passive: false }
      );
      const endFire = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === fireTouchId) {
            if (e.cancelable) e.preventDefault();
            fireTouchId = null;
            this.touchFireBtn.classList.remove('is-active');
            input.setTouchHold('fire', false);
            break;
          }
        }
      };
      this.touchFireBtn.addEventListener('touchend', endFire, { passive: false });
      this.touchFireBtn.addEventListener('touchcancel', endFire, { passive: false });
      this.touchFireBtn.addEventListener('mousedown', (e) => {
        if (this.editingLayout) return;
        e.preventDefault();
        this.touchFireBtn.classList.add('is-active');
        input.setTouchHold('fire', true);
      });
      const stopMouseFire = () => {
        this.touchFireBtn.classList.remove('is-active');
        input.setTouchHold('fire', false);
      };
      this.touchFireBtn.addEventListener('mouseup', stopMouseFire);
      this.touchFireBtn.addEventListener('mouseleave', stopMouseFire);
    }

    if (this.touchAimBtn) {
      const onAimToggle = (e) => {
        if (this.editingLayout) return;
        if (e.cancelable) e.preventDefault();
        const active = input.toggleTouchAim();
        this.touchAimBtn.classList.toggle('is-active', active);
      };
      this.touchAimBtn.addEventListener('touchstart', onAimToggle, { passive: false });
      this.touchAimBtn.addEventListener('click', (e) => {
        if (e.detail > 0) onAimToggle(e);
      });
    }

    if (this.weaponModeEl) {
      this.weaponModeEl.addEventListener('touchstart', (e) => {
        if (e.cancelable) e.preventDefault();
        input.triggerTouchKey('KeyB');
      }, { passive: false });
      this.weaponModeEl.addEventListener('click', (e) => {
        if (e.detail > 0) input.triggerTouchKey('KeyB');
      });
    }

    bindTap(this.touchJumpBtn, 'Space');
    bindTap(this.touchReloadBtn, 'KeyR');
    bindTap(this.touchUseBtn, 'KeyF');
    bindTap(this.touchInteractBtn, 'KeyG');
    bindTap(this.touchDriveBtn, 'KeyV');
    bindTap(this.touchExitBtn, 'KeyV');
    bindTap(this.touchHitchBtn, 'KeyT');
    bindTap(this.touchToolBtn, 'KeyN');
    bindTap(this.touchRefillBtn, 'KeyR');
    bindTap(this.touchVehInteractBtn, 'KeyG');
  }

  setTouchHUDState(state) {
    if (!this.touchControlsEl) return;
    if (!this.touchEnabled || !state) {
      this.touchControlsEl.hidden = true;
      return;
    }

    this.touchControlsEl.hidden = false;
    const driving = Boolean(state.drivingMode);
    if (this.touchFootLeftEl) this.touchFootLeftEl.hidden = driving;
    if (this.touchFootRightEl) this.touchFootRightEl.hidden = driving;
    if (this.touchVehLeftEl) this.touchVehLeftEl.hidden = !driving;
    if (this.touchVehRightEl) this.touchVehRightEl.hidden = !driving;

    if (!driving) {
      if (this.touchFireBtn) {
        this.touchFireBtn.hidden = !state.hasPrimaryAction;
      }
      if (this.touchFireLabelEl) {
        this.touchFireLabelEl.textContent = state.fireShortLabel || 'FIRE';
      }
      if (this.touchFireLeftBtn) {
        this.touchFireLeftBtn.hidden = !state.hasPrimaryAction;
      }
      if (this.touchAimBtn) {
        this.touchAimBtn.hidden = !state.hasAimAction;
        this.touchAimBtn.textContent = state.aimIcon || '🎯';
        this.touchAimBtn.classList.toggle('is-active', Boolean(state.aimActive));
      }
      if (this.touchReloadBtn) this.touchReloadBtn.hidden = !state.hasGun;
      if (this.touchUseBtn) this.touchUseBtn.hidden = !state.hasConsumable;
      if (this.touchInteractBtn) {
        this.touchInteractBtn.hidden = !state.interactLabel;
        if (state.interactLabel) this.touchInteractBtn.textContent = state.interactLabel;
      }
      if (this.touchDriveBtn) {
        this.touchDriveBtn.hidden = !state.driveLabel;
        if (state.driveLabel) this.touchDriveBtn.textContent = state.driveLabel;
      }
    } else {
      const isTractor = state.drivingMode === 'tractor';
      const isTank = state.drivingMode === 'tank';
      if (this.touchTractorRowEl) this.touchTractorRowEl.hidden = !isTractor;
      if (this.touchTankRowEl) this.touchTankRowEl.hidden = !isTank;
      if (isTractor) {
        if (this.touchHitchBtn) {
          this.touchHitchBtn.hidden = !state.canHitch;
          this.touchHitchBtn.textContent = state.hasAttached ? '🔓 Detach' : '🔗 Hitch';
        }
        if (this.touchToolBtn) {
          this.touchToolBtn.hidden = !state.hasAttached;
          this.touchToolBtn.textContent = state.toolActive ? '⏸️ Stop' : '▶️ Start';
          this.touchToolBtn.classList.toggle('is-active', Boolean(state.toolActive));
        }
        if (this.touchRefillBtn) {
          this.touchRefillBtn.hidden = !state.refillLabel;
          if (state.refillLabel) this.touchRefillBtn.textContent = state.refillLabel;
        }
        if (this.touchVehInteractBtn) {
          this.touchVehInteractBtn.hidden = !state.vehInteractLabel;
          if (state.vehInteractLabel) this.touchVehInteractBtn.textContent = state.vehInteractLabel;
        }
      }
    }
  }

  _bindSettingsUI() {
    this.settingsTabsEl?.querySelectorAll('[data-stab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        const key = tabBtn.dataset.stab;
        this.settingsTabsEl.querySelectorAll('[data-stab]').forEach((b) => {
          const active = b.dataset.stab === key;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', String(active));
        });
        for (const [k, pane] of Object.entries(this.settingsTabPanes)) {
          if (pane) pane.hidden = k !== key;
        }
      });
    });

    this.gfxQualityPillsEl?.querySelectorAll('[data-gfx-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.onApplySettingsAction?.({ type: 'gfxPreset', value: btn.dataset.gfxPreset });
      });
    });

    this.setResInput?.addEventListener('input', () => {
      this.onApplySettingsAction?.({ type: 'graphics', key: 'resolutionScale', value: Number(this.setResInput.value) / 100 });
    });
    this.setFovInput?.addEventListener('input', () => {
      this.onApplySettingsAction?.({ type: 'graphics', key: 'fov', value: Number(this.setFovInput.value) });
    });
    this.setShadowsToggle?.addEventListener('change', () => {
      this.onApplySettingsAction?.({ type: 'graphics', key: 'shadows', value: this.setShadowsToggle.checked });
    });
    this.setFpsToggle?.addEventListener('change', () => {
      this.onApplySettingsAction?.({ type: 'graphics', key: 'showFps', value: this.setFpsToggle.checked });
    });
    this.setReducedMotionToggle?.addEventListener('change', () => {
      this.onApplySettingsAction?.({ type: 'graphics', key: 'reducedMotion', value: this.setReducedMotionToggle.checked });
    });
    this.setHighContrastToggle?.addEventListener('change', () => {
      this.onApplySettingsAction?.({ type: 'graphics', key: 'highContrast', value: this.setHighContrastToggle.checked });
    });

    this.sensPresetPillsEl?.querySelectorAll('[data-sens-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.onApplySettingsAction?.({ type: 'sensPreset', value: btn.dataset.sensPreset });
      });
    });
    this.setSensCamInput?.addEventListener('input', () => {
      this.onApplySettingsAction?.({ type: 'sensitivity', key: 'camera', value: Number(this.setSensCamInput.value) / 100 });
    });
    this.setSensAdsInput?.addEventListener('input', () => {
      this.onApplySettingsAction?.({ type: 'sensitivity', key: 'ads', value: Number(this.setSensAdsInput.value) / 100 });
    });
    this.setSensFireInput?.addEventListener('input', () => {
      this.onApplySettingsAction?.({ type: 'sensitivity', key: 'firing', value: Number(this.setSensFireInput.value) / 100 });
    });
    this.setInvertYToggle?.addEventListener('change', () => {
      this.onApplySettingsAction?.({ type: 'sensitivity', key: 'invertY', value: this.setInvertYToggle.checked });
    });

    this.touchModePillsEl?.querySelectorAll('[data-touch-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.onApplySettingsAction?.({ type: 'controls', key: 'touchMode', value: btn.dataset.touchMode });
      });
    });
    this.layoutPresetPillsEl?.querySelectorAll('[data-layout-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.onApplySettingsAction?.({ type: 'layoutPreset', value: btn.dataset.layoutPreset });
      });
    });
    this.setBtnScaleInput?.addEventListener('input', () => {
      this.onApplySettingsAction?.({ type: 'controls', key: 'buttonScale', value: Number(this.setBtnScaleInput.value) / 100 });
    });
    this.setBtnOpacityInput?.addEventListener('input', () => {
      this.onApplySettingsAction?.({ type: 'controls', key: 'buttonOpacity', value: Number(this.setBtnOpacityInput.value) / 100 });
    });
    this.settingsResetBtn?.addEventListener('click', () => {
      this.onApplySettingsAction?.({ type: 'resetAll' });
    });

    this._bindDragAlignEditor();
  }

  _bindDragAlignEditor() {
    const items = [
      { el: this.touchJoyBaseEl, key: 'joy', name: 'Move Joystick' },
      { el: this.touchFireLeftBtn, key: 'fireLeft', name: 'Left Quick Fire' },
      { el: this.touchFireBtn, key: 'fireRight', name: 'Right Fire Trigger' },
      { el: this.touchAimBtn, key: 'aim', name: 'Scope / Aim' },
      { el: this.touchJumpBtn, key: 'jump', name: 'Jump' },
      { el: this.touchReloadBtn, key: 'reload', name: 'Reload' },
    ];
    this.currentOffsets = {
      joy: { x: 0, y: 0 },
      fireLeft: { x: 0, y: 0 },
      fireRight: { x: 0, y: 0 },
      aim: { x: 0, y: 0 },
      jump: { x: 0, y: 0 },
      reload: { x: 0, y: 0 },
    };

    for (const item of items) {
      if (!item.el) continue;
      let startX = 0;
      let startY = 0;
      let baseOffX = 0;
      let baseOffY = 0;
      let dragging = false;

      const begin = (clientX, clientY) => {
        if (!this.editingLayout) return;
        dragging = true;
        startX = clientX;
        startY = clientY;
        const cur = this.currentOffsets[item.key] || { x: 0, y: 0 };
        baseOffX = cur.x;
        baseOffY = cur.y;
        item.el.classList.add('is-dragging');
        if (this.layoutSelectedLabelEl) {
          this.layoutSelectedLabelEl.textContent = `Aligning: ${item.name} (${baseOffX}px, ${baseOffY}px)`;
        }
      };

      const move = (clientX, clientY) => {
        if (!dragging || !this.editingLayout) return;
        const nx = Math.round(Math.max(-340, Math.min(340, baseOffX + (clientX - startX))));
        const ny = Math.round(Math.max(-300, Math.min(200, baseOffY + (clientY - startY))));
        this.currentOffsets[item.key] = { x: nx, y: ny };
        if (this.layoutSelectedLabelEl) {
          this.layoutSelectedLabelEl.textContent = `Aligning: ${item.name} (${nx}px, ${ny}px)`;
        }
        this.onApplySettingsAction?.({ type: 'offset', key: item.key, x: nx, y: ny });
      };

      const end = () => {
        if (!dragging) return;
        dragging = false;
        item.el.classList.remove('is-dragging');
      };

      item.el.addEventListener('mousedown', (e) => {
        if (!this.editingLayout) return;
        e.preventDefault();
        begin(e.clientX, e.clientY);
      });
      window.addEventListener('mousemove', (e) => move(e.clientX, e.clientY));
      window.addEventListener('mouseup', end);

      item.el.addEventListener(
        'touchstart',
        (e) => {
          if (!this.editingLayout || e.changedTouches.length === 0) return;
          if (e.cancelable) e.preventDefault();
          const t = e.changedTouches[0];
          begin(t.clientX, t.clientY);
        },
        { passive: false }
      );
      window.addEventListener(
        'touchmove',
        (e) => {
          if (!dragging || !this.editingLayout || e.changedTouches.length === 0) return;
          const t = e.changedTouches[0];
          move(t.clientX, t.clientY);
        },
        { passive: false }
      );
      window.addEventListener('touchend', end);
      window.addEventListener('touchcancel', end);
    }
  }

  setSettingsOpen(open, settingsData = null) {
    if (!this.settingsMenuEl) return;
    this.settingsMenuEl.hidden = !open;
    this.settingsToggleBtn?.setAttribute('aria-expanded', String(open));
    if (open && settingsData) {
      this.syncSettingsUI(settingsData);
      this.settingsCloseBtn?.focus();
    }
  }

  setLayoutEditMode(active) {
    this.editingLayout = Boolean(active);
    document.body.classList.toggle('is-editing-layout', this.editingLayout);
    if (this.layoutEditorBarEl) this.layoutEditorBarEl.hidden = !this.editingLayout;
    for (const el of [
      this.touchJoyBaseEl,
      this.touchFireLeftBtn,
      this.touchFireBtn,
      this.touchAimBtn,
      this.touchJumpBtn,
      this.touchReloadBtn,
    ]) {
      el?.classList.toggle('layout-editable', this.editingLayout);
    }
  }

  setFPS(fps) {
    if (this.fpsBadgeEl && !this.fpsBadgeEl.hidden) {
      this.fpsBadgeEl.textContent = `${Math.round(fps)} FPS`;
    }
  }

  syncSettingsUI(data) {
    if (!data) return;
    const { graphics: g, sensitivity: s, controls: c } = data;

    // 1. Graphics UI & CSS
    this.gfxQualityPillsEl?.querySelectorAll('[data-gfx-preset]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.gfxPreset === g.quality);
    });
    if (this.setResInput) this.setResInput.value = String(Math.round(g.resolutionScale * 100));
    if (this.setResVal) this.setResVal.textContent = `${Math.round(g.resolutionScale * 100)}%`;
    if (this.setFovInput) this.setFovInput.value = String(Math.round(g.fov));
    if (this.setFovVal) this.setFovVal.textContent = `${Math.round(g.fov)}°`;
    if (this.setShadowsToggle) this.setShadowsToggle.checked = Boolean(g.shadows);
    if (this.setFpsToggle) this.setFpsToggle.checked = Boolean(g.showFps);
    if (this.fpsBadgeEl) this.fpsBadgeEl.hidden = !g.showFps;
    if (this.setReducedMotionToggle) this.setReducedMotionToggle.checked = Boolean(g.reducedMotion);
    if (this.reducedMotionToggle) this.reducedMotionToggle.checked = Boolean(g.reducedMotion);
    if (this.setHighContrastToggle) this.setHighContrastToggle.checked = Boolean(g.highContrast);
    if (this.highContrastToggle) this.highContrastToggle.checked = Boolean(g.highContrast);
    document.body.classList.toggle('high-contrast', Boolean(g.highContrast));

    // 2. Sensitivity UI
    this.sensPresetPillsEl?.querySelectorAll('[data-sens-preset]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.sensPreset === s.preset);
    });
    if (this.setSensCamInput) this.setSensCamInput.value = String(Math.round(s.camera * 100));
    if (this.setSensCamVal) this.setSensCamVal.textContent = `${Math.round(s.camera * 100)}%`;
    if (this.setSensAdsInput) this.setSensAdsInput.value = String(Math.round(s.ads * 100));
    if (this.setSensAdsVal) this.setSensAdsVal.textContent = `${Math.round(s.ads * 100)}%`;
    if (this.setSensFireInput) this.setSensFireInput.value = String(Math.round(s.firing * 100));
    if (this.setSensFireVal) this.setSensFireVal.textContent = `${Math.round(s.firing * 100)}%`;
    if (this.setInvertYToggle) this.setInvertYToggle.checked = Boolean(s.invertY);

    // 3. Control Layout & Button Alignment CSS Variables
    this.touchModePillsEl?.querySelectorAll('[data-touch-mode]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.touchMode === c.touchMode);
    });
    this.layoutPresetPillsEl?.querySelectorAll('[data-layout-preset]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.layoutPreset === c.preset);
    });
    if (this.setBtnScaleInput) this.setBtnScaleInput.value = String(Math.round(c.buttonScale * 100));
    if (this.setBtnScaleVal) this.setBtnScaleVal.textContent = `${Math.round(c.buttonScale * 100)}%`;
    if (this.setBtnOpacityInput) this.setBtnOpacityInput.value = String(Math.round(c.buttonOpacity * 100));
    if (this.setBtnOpacityVal) this.setBtnOpacityVal.textContent = `${Math.round(c.buttonOpacity * 100)}%`;

    const autoTouch =
      typeof window !== 'undefined' &&
      ('ontouchstart' in window ||
        (navigator && navigator.maxTouchPoints > 0) ||
        window.matchMedia?.('(pointer: coarse)')?.matches);
    const shouldTouch = c.touchMode === 'on' ? true : c.touchMode === 'off' ? false : Boolean(autoTouch);
    this.setTouchEnabled(shouldTouch);

    document.body.classList.toggle('is-left-handed', Boolean(c.leftHanded));
    const rootStyle = document.documentElement?.style;
    if (rootStyle) {
      rootStyle.setProperty('--touch-btn-scale', String(c.buttonScale));
      rootStyle.setProperty('--touch-btn-opacity', String(c.buttonOpacity));
      const o = c.offsets || {};
      this.currentOffsets = { ...o };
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

  setStoreAssets(assets) {
    this.storePreview.setAssets(assets);
  }

  setMarket(market) {
    this.market = market;
  }

  _getSellPrice(id) {
    return this.market ? this.market.getPrice(id) : SELL_VALUES[id] || 0;
  }

  _getTrendLabel(id) {
    if (!this.market) return '➖ Normal';
    const t = this.market.getTrend(id);
    if (t === 'boom') return '🔥 SURGE!';
    if (t === 'high') return '📈 High';
    if (t === 'low') return '📉 Low';
    return '➖ Normal';
  }

  setStorageOpen(open, storage = null, inventory = null) {
    if (!this.storageMenuEl) return;
    this.storageMenuEl.hidden = !open;
    if (open && storage) {
      this.renderStorage(storage, inventory);
      this.storageCloseBtn?.focus();
    }
  }

  renderStorage(storage, inventory) {
    if (!this.storageGridEl || !storage) return;
    if (this.storageCapPillEl) {
      this.storageCapPillEl.textContent = `${storage.getTotalStored()} / ${storage.capacity}`;
    }

    const specs = [
      { id: 'crop', icon: '🌾', label: 'Wheat Exports' },
      { id: 'wood', icon: '🪵', label: 'Wood Logs' },
      { id: 'stone', icon: '🪨', label: 'Stone' },
      { id: 'gold', icon: '✨', label: 'Gold Ore' },
    ];

    if (this.storageMarketStripEl) {
      this.storageMarketStripEl.innerHTML = '';
      for (const s of specs) {
        const pill = document.createElement('div');
        pill.className = 'sell-btn';
        pill.textContent = `${s.icon} 🪙 ${this._getSellPrice(s.id)} (${this._getTrendLabel(s.id)})`;
        this.storageMarketStripEl.appendChild(pill);
      }
    }

    this.storageGridEl.innerHTML = '';
    for (const s of specs) {
      const storedCount = storage.getCount(s.id);
      const bagCount = inventory ? inventory.getItemCount(s.id) : 0;
      const card = document.createElement('div');
      card.className = 'fs-sell-card';
      card.innerHTML = `
        <h4>${s.icon} ${s.label}</h4>
        <div class="fs-spec-row"><span>In Silo Storage:</span><strong>${storedCount}</strong></div>
        <div class="fs-spec-row"><span>In Your Bag:</span><strong>${bagCount}</strong></div>
        <div class="fs-spec-row"><span>Market Price:</span><strong>🪙 ${this._getSellPrice(s.id)} ${this._getTrendLabel(s.id)}</strong></div>
      `;
      const row = document.createElement('div');
      row.className = 'menu-tools-row';

      const depBtn = document.createElement('button');
      depBtn.type = 'button';
      depBtn.className = 'shop-buy-btn';
      depBtn.disabled = bagCount <= 0 || storage.getRemainingCapacity() <= 0;
      depBtn.textContent = `📥 Store (${bagCount})`;
      depBtn.addEventListener('click', () => this.onDepositStorage?.(s.id));

      const wdrBtn = document.createElement('button');
      wdrBtn.type = 'button';
      wdrBtn.className = 'shop-buy-btn';
      wdrBtn.disabled = storedCount <= 0;
      wdrBtn.textContent = `📤 Take (${storedCount})`;
      wdrBtn.addEventListener('click', () => this.onWithdrawStorage?.(s.id));

      row.append(depBtn, wdrBtn);
      card.appendChild(row);
      this.storageGridEl.appendChild(card);
    }
  }

  _bindAdminEvents({ onTriggerWave, onTriggerPirateRaid, onEndWave, onGiveCoins, onResetTuning }) {
    const emit = () => {
      const minD = Number(this.adminZMinInput?.value || 5);
      let maxD = Number(this.adminZMaxInput?.value || 15);
      if (maxD < minD) {
        maxD = minD;
        if (this.adminZMaxInput) this.adminZMaxInput.value = String(maxD);
      }
      const next = {
        wheatGrowthSeconds: Number(this.adminWheatInput?.value || 240),
        treeGrowthSeconds: Number(this.adminTreeInput?.value || 300),
        tractorSpeed: Number(this.adminTractorInput?.value || 4.6),
        buggySpeed: Number(this.adminBuggyInput?.value || 20),
        tankSpeed: Number(this.adminTankInput?.value || 13),
        zombieMinDelayMin: minD,
        zombieMaxDelayMin: maxD,
        zombieWaveSeconds: Number(this.adminZWaveInput?.value || 120),
      };
      this.syncAdminLabels(next);
      this.onAdminChange?.(next);
    };

    for (const el of [
      this.adminWheatInput,
      this.adminTreeInput,
      this.adminTractorInput,
      this.adminBuggyInput,
      this.adminTankInput,
      this.adminZMinInput,
      this.adminZMaxInput,
      this.adminZWaveInput,
    ]) {
      el?.addEventListener('input', emit);
    }

    this.adminTriggerWaveBtn?.addEventListener('click', () => onTriggerWave?.());
    this.adminTriggerPirateBtn?.addEventListener('click', () => onTriggerPirateRaid?.());
    this.adminEndWaveBtn?.addEventListener('click', () => onEndWave?.());
    this.adminGiveCoinsBtn?.addEventListener('click', () => onGiveCoins?.());
    this.adminResetTuningBtn?.addEventListener('click', () => onResetTuning?.());
  }

  syncAdminLabels(tuning) {
    if (this.adminWheatInput) this.adminWheatInput.value = String(tuning.wheatGrowthSeconds);
    if (this.adminWheatVal) this.adminWheatVal.textContent = `${tuning.wheatGrowthSeconds} s`;
    if (this.adminTreeInput && tuning.treeGrowthSeconds !== undefined) {
      this.adminTreeInput.value = String(tuning.treeGrowthSeconds);
    }
    if (this.adminTreeVal && tuning.treeGrowthSeconds !== undefined) {
      this.adminTreeVal.textContent = `${tuning.treeGrowthSeconds} s`;
    }
    if (this.adminTractorInput) this.adminTractorInput.value = String(tuning.tractorSpeed);
    if (this.adminTractorVal) this.adminTractorVal.textContent = `${Number(tuning.tractorSpeed).toFixed(1)} m/s`;
    if (this.adminBuggyInput) this.adminBuggyInput.value = String(tuning.buggySpeed);
    if (this.adminBuggyVal) this.adminBuggyVal.textContent = `${tuning.buggySpeed} m/s`;
    if (this.adminTankInput) this.adminTankInput.value = String(tuning.tankSpeed);
    if (this.adminTankVal) this.adminTankVal.textContent = `${tuning.tankSpeed} m/s`;
    if (this.adminZMinInput) this.adminZMinInput.value = String(tuning.zombieMinDelayMin);
    if (this.adminZMinVal) this.adminZMinVal.textContent = `${tuning.zombieMinDelayMin} min`;
    if (this.adminZMaxInput) this.adminZMaxInput.value = String(tuning.zombieMaxDelayMin);
    if (this.adminZMaxVal) this.adminZMaxVal.textContent = `${tuning.zombieMaxDelayMin} min`;
    if (this.adminZWaveInput) this.adminZWaveInput.value = String(tuning.zombieWaveSeconds);
    if (this.adminZWaveVal) this.adminZWaveVal.textContent = `${tuning.zombieWaveSeconds} s`;
  }

  setAdminOpen(open, tuning = null) {
    if (!this.adminMenuEl) return;
    this.adminMenuEl.hidden = !open;
    this.adminToggleBtn?.setAttribute('aria-expanded', String(open));
    if (open && tuning) {
      this.syncAdminLabels(tuning);
      this.adminCloseBtn?.focus();
    }
  }

  setControlsOpen(open) {
    if (!this.controlsMenuEl) return;
    this.controlsMenuEl.hidden = !open;
    this.controlsToggleBtn?.setAttribute('aria-expanded', String(open));
    if (open) {
      this.controlsCloseBtn?.focus();
    }
  }

  setMultiplayerOpen(open, summary = null, friendlyFire = false, hasActiveWorld = true) {
    if (!this.mpMenuEl) return;
    this.mpMenuEl.hidden = !open;
    this.multiplayerToggleBtn?.setAttribute('aria-expanded', String(open));
    if (this.mpBackBtn) this.mpBackBtn.hidden = !hasActiveWorld;
    if (this.mpCloseBtn) this.mpCloseBtn.hidden = !hasActiveWorld;
    if (open && summary) {
      this.syncMultiplayerState(summary, friendlyFire);
      const isLive =
        summary.mode === 'host' || (summary.mode === 'client' && summary.status === 'connected');
      if (!isLive) this.mpCodeInput?.focus();
      else this.mpCopyLinkBtn?.focus();
    }
  }

  syncMultiplayerState(summary, friendlyFire = false) {
    if (!summary) return;
    const isLive =
      summary.mode === 'host' || (summary.mode === 'client' && summary.status === 'connected');
    if (this.mpNameInput && document.activeElement !== this.mpNameInput) {
      this.mpNameInput.value = summary.localName || 'Farmer';
    }
    if (this.mpStatusPillEl) {
      this.mpStatusPillEl.textContent = summary.statusText || 'Offline (Solo)';
      this.mpStatusPillEl.classList.toggle('is-error', summary.status === 'error');
      this.mpStatusPillEl.classList.toggle('is-connecting', summary.status === 'connecting');
      this.mpStatusPillEl.classList.toggle('is-ok', summary.status === 'connected');
    }
    if (this.mpLobbySectionEl) this.mpLobbySectionEl.hidden = isLive;
    if (this.mpActiveSectionEl) this.mpActiveSectionEl.hidden = !isLive;
    if (this.mpRoomCodeTextEl) this.mpRoomCodeTextEl.textContent = summary.roomCode || '------';
    if (this.mpPvpLiveToggle) {
      this.mpPvpLiveToggle.checked = Boolean(friendlyFire);
      this.mpPvpLiveToggle.disabled = summary.mode !== 'host';
    }
    if (this.mpModePillEl) {
      this.mpModePillEl.textContent = friendlyFire ? '⚔️ PvP Mode' : '🤝 Co-op Mode';
    }

    if (this.mpHudPillBtn) {
      this.mpHudPillBtn.classList.toggle('is-live', isLive && !friendlyFire);
      this.mpHudPillBtn.classList.toggle('is-pvp', isLive && Boolean(friendlyFire));
      this.mpHudPillBtn.textContent = isLive
        ? `${friendlyFire ? '⚔️' : '🟢'} ${summary.playerCount}P · ${summary.roomCode}`
        : '🌐 Solo';
    }
    if (this.menuMpBadgeEl) {
      this.menuMpBadgeEl.textContent = isLive ? `${summary.playerCount}P (${summary.roomCode}) ›` : 'Solo ›';
    }
    if (this.chatToggleBtn) {
      this.chatToggleBtn.hidden = !isLive;
    }
    if (!isLive && this.chatDrawerEl) {
      this.chatDrawerEl.hidden = true;
    }

    if (this.mpPlayersCountEl) {
      this.mpPlayersCountEl.textContent = String(summary.playerCount || 1);
    }
    if (this.mpPlayersListEl) {
      this.mpPlayersListEl.innerHTML = '';
      const addRow = (name, color, roleLabel) => {
        const row = document.createElement('div');
        row.className = 'mp-player-row';
        row.innerHTML = `
          <div class="mp-player-left">
            <span class="mp-color-dot" style="background:${color}"></span>
            <span>${name}</span>
          </div>
          <span class="mp-player-role">${roleLabel}</span>
        `;
        this.mpPlayersListEl.appendChild(row);
      };
      addRow(
        summary.localName || 'You',
        summary.localColor || '#38bdf8',
        summary.mode === 'host' ? '👑 Host (You)' : 'You'
      );
      for (const p of summary.peers || []) {
        const badge = p.isHost ? '👑 Host' : p.transport === 'wss' ? '☁️ Cloud' : p.transport === 'rtc' ? '🌐 Online' : p.transport === 'lan' ? '📶 Wi-Fi' : '⚡ Tab';
        addRow(p.name, p.color, badge);
      }
    }
  }

  toggleChatDrawer() {
    if (!this.chatDrawerEl) return;
    this.setChatOpen(this.chatDrawerEl.hidden);
  }

  setChatOpen(open) {
    if (!this.chatDrawerEl) return;
    this.chatDrawerEl.hidden = !open;
    this.chatToggleBtn?.setAttribute('aria-expanded', String(open));
    if (open) {
      this.chatInputEl?.focus();
    }
  }

  appendChatMessage({ sender = 'System', text = '', color = '#fde047', isSystem = false } = {}) {
    if (!this.chatLogEl) return;
    const item = document.createElement('div');
    item.className = `mp-chat-msg ${isSystem ? 'is-system' : ''}`.trim();
    if (isSystem) {
      item.textContent = text;
    } else {
      const strong = document.createElement('strong');
      strong.style.color = color || '#38bdf8';
      strong.textContent = `${sender}: `;
      const span = document.createElement('span');
      span.textContent = text;
      item.append(strong, span);
    }
    this.chatLogEl.appendChild(item);
    while (this.chatLogEl.children.length > 35) {
      this.chatLogEl.firstChild.remove();
    }
    this.chatLogEl.scrollTop = this.chatLogEl.scrollHeight;
  }

  setActiveWorldName(name, day = 1) {
    if (this.menuWorldSubtitleEl) {
      this.menuWorldSubtitleEl.textContent = name ? `World: ${name} · Day ${day}` : 'Game Paused';
    }
  }

  setSaveOpen(open, worlds = null, activeWorldId = null) {
    if (!this.saveMenuEl) return;
    this.saveMenuEl.hidden = !open;
    this.saveToggleBtn?.setAttribute('aria-expanded', String(open));
    if (this.saveCloseBtn) this.saveCloseBtn.hidden = !activeWorldId;
    if (this.saveBackBtn) this.saveBackBtn.hidden = !activeWorldId;
    if (open) {
      if (worlds) this.renderWorlds(worlds, activeWorldId);
      if (this.selectedWorldId && this.worldPlayBtn) {
        this.worldPlayBtn.focus();
      } else {
        this.worldCreateBtn?.focus();
      }
    }
  }

  renderWorlds(worlds = [], activeWorldId = null) {
    if (!this.saveSlotsGridEl) return;
    this.saveSlotsGridEl.innerHTML = '';

    if (worlds.length > 0 && !worlds.some((w) => w.id === this.selectedWorldId)) {
      this.selectedWorldId = activeWorldId && worlds.some((w) => w.id === activeWorldId)
        ? activeWorldId
        : worlds[0].id;
    } else if (worlds.length === 0) {
      this.selectedWorldId = null;
    }

    const syncButtons = () => {
      const hasSel = Boolean(this.selectedWorldId);
      if (this.worldPlayBtn) this.worldPlayBtn.disabled = !hasSel;
      if (this.worldRenameBtn) this.worldRenameBtn.disabled = !hasSel;
      if (this.worldExportBtn) this.worldExportBtn.disabled = !hasSel;
      if (this.worldDeleteBtn) this.worldDeleteBtn.disabled = !hasSel;
    };

    if (worlds.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'mc-worlds-empty';
      empty.textContent = 'No saved worlds yet! Enter a world name above and click "+ Create New World", or import a .json save file.';
      this.saveSlotsGridEl.appendChild(empty);
      syncButtons();
      return;
    }

    for (const w of worlds) {
      const row = document.createElement('button');
      row.type = 'button';
      row.role = 'option';
      row.className = `mc-world-row ${w.id === this.selectedWorldId ? 'is-selected' : ''}`.trim();
      row.setAttribute('aria-selected', String(w.id === this.selectedWorldId));

      const s = w.summary || {};
      const dateStr = w.savedAt ? new Date(w.savedAt).toLocaleString() : 'Just created';
      const activeBadge = w.id === activeWorldId ? '<span class="mc-active-pill">PLAYING</span>' : '';

      row.innerHTML = `
        <div class="mc-world-icon">🌾</div>
        <div class="mc-world-info">
          <div class="mc-world-title-row">
            <span class="mc-world-name">${w.name}</span>
            ${activeBadge}
          </div>
          <div class="mc-world-sub">Day ${s.day || 1} (${s.clockStr || '08:00'}) · 🪙 ${s.coins ?? 150} · 🌱 ${s.plotsTotal ?? 0} plots · 💀 ${s.kills ?? 0}</div>
          <div class="mc-world-date">Last Saved: ${dateStr}</div>
        </div>
      `;

      row.addEventListener('click', () => {
        this.selectedWorldId = w.id;
        if (this.worldNameInput) this.worldNameInput.value = w.name;
        this.saveSlotsGridEl.querySelectorAll('.mc-world-row').forEach((el) => {
          el.classList.remove('is-selected');
          el.setAttribute('aria-selected', 'false');
        });
        row.classList.add('is-selected');
        row.setAttribute('aria-selected', 'true');
        syncButtons();
      });

      row.addEventListener('dblclick', () => {
        this.selectedWorldId = w.id;
        this.onPlayWorld?.(w.id);
      });

      this.saveSlotsGridEl.appendChild(row);
    }

    syncButtons();
  }

  toggleStatsDrawer() {
    this.statsVisible = !this.statsVisible;
    if (this.statsDrawerEl) {
      this.statsDrawerEl.hidden = !this.statsVisible;
    }
    if (this.resourcesToggleBtn) {
      this.resourcesToggleBtn.setAttribute('aria-expanded', String(this.statsVisible));
      this.resourcesToggleBtn.classList.toggle('is-active', this.statsVisible);
    }
  }

  setWaveStatus({ phase, remainingSeconds, waveNumber, aliveCount }) {
    if (!this.waveDisplayEl || !this.waveTextEl) return;
    const total = Math.max(0, Math.ceil(remainingSeconds));
    const mm = String(Math.floor(total / 60)).padStart(2, '0');
    const ss = String(total % 60).padStart(2, '0');
    if (phase === 'active') {
      this.waveDisplayEl.classList.add('is-wave');
      this.waveTextEl.textContent = `🧟 WAVE ${waveNumber} · ${mm}:${ss} (${aliveCount})`;
    } else {
      this.waveDisplayEl.classList.remove('is-wave');
      this.waveTextEl.textContent = `☀️ Calm · ${mm}:${ss}`;
    }
  }

  setPirateRaidStatus(status) {
    if (!this.pirateRaidDisplayEl || !this.pirateRaidTextEl) return;
    if (!status || status.state === 'Idle' || status.state === 'Cooldown') {
      this.pirateRaidDisplayEl.hidden = true;
      this.pirateRaidDisplayEl.classList.remove('is-alert');
      return;
    }
    this.pirateRaidDisplayEl.hidden = false;
    const f = status.faction;
    const alertActive = ['Warning', 'Invasion', 'Looting', 'Combat'].includes(status.state);
    this.pirateRaidDisplayEl.classList.toggle('is-alert', alertActive);

    if (status.state === 'Detection' || status.state === 'Warning') {
      this.pirateRaidTextEl.textContent = `🔭 ${f?.name || 'Pirates'} (${f?.flagLabel || ''}) · ${status.phaseTimer}s`;
    } else if (status.state === 'Approaching' || status.state === 'Landing') {
      this.pirateRaidTextEl.textContent = `⛵ ${f?.name || 'Pirates'} Landing`;
    } else if (status.state === 'Escape') {
      this.pirateRaidTextEl.textContent = `💨 Pirates Retreating`;
    } else if (status.state === 'Defeat') {
      this.pirateRaidTextEl.textContent = `🏆 Raid Defeated!`;
    } else {
      this.pirateRaidTextEl.textContent = `🏴‍☠️ ${f?.name || 'Pirates'} · ${status.alivePirates} Left`;
    }
  }

  updatePirateRadar({ pos, yaw = 0, world = null, markers = [] } = {}) {
    const ctx = this.pirateRadarCtx;
    if (!ctx || !pos || !world) return;

    const w = 128;
    const h = 128;
    const cx = w / 2;
    const cy = h / 2;
    const scale = 1.18;

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#073654';
    ctx.beginPath();
    ctx.arc(cx, cy, cx - 1, 0, Math.PI * 2);
    ctx.fill();

    const toRadar = (wx, wz) => [
      cx + (wx - pos.x) * scale,
      cy + (wz - pos.z) * scale,
    ];

    // Main island landmass
    ctx.beginPath();
    for (let i = 0; i <= 28; i += 1) {
      const a = (i / 28) * Math.PI * 2;
      const r = world.getCoastRadiusAt(a);
      const [rx, ry] = toRadar(Math.cos(a) * r, Math.sin(a) * r);
      if (i === 0) ctx.moveTo(rx, ry);
      else ctx.lineTo(rx, ry);
    }
    ctx.closePath();
    ctx.fillStyle = '#4d7c0f';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fde68a';
    ctx.stroke();

    // Volcano island silhouette to the East
    const [vx, vy] = toRadar(52, -10.5);
    ctx.fillStyle = '#57534e';
    ctx.beginPath();
    ctx.arc(vx, vy, 15, 0, Math.PI * 2);
    ctx.fill();
    const [pkx, pky] = toRadar(55, -11.5);
    ctx.fillStyle = '#f97316';
    ctx.beginPath();
    ctx.arc(pkx, pky, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Watchtower & Dock markers
    const [tx, ty] = toRadar(-7.5, 18.8);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(tx - 2.5, ty - 2.5, 5, 5);
    const [dx, dy] = toRadar(-2.0, 27.5);
    ctx.fillStyle = '#b45309';
    ctx.fillRect(dx - 2, dy - 4, 4, 8);

    // Pirate Ship & Raider threat dots
    for (const m of markers) {
      const [mx, my] = toRadar(m.x, m.z);
      ctx.fillStyle = m.color || '#ef4444';
      ctx.beginPath();
      ctx.arc(mx, my, m.kind === 'ship' ? 4.8 : m.kind === 'captain' ? 3.8 : 2.8, 0, Math.PI * 2);
      ctx.fill();
      if (m.kind === 'ship') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
    }

    // Center Player marker
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-yaw);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(3.8, 4.5);
    ctx.lineTo(0, 2.2);
    ctx.lineTo(-3.8, 4.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  setKills(count) {
    if (this.killsValueEl) this.killsValueEl.textContent = String(count);
  }

  setResources(inventory) {
    if (this.woodValueEl) this.woodValueEl.textContent = String(inventory.getItemCount('wood'));
    if (this.stoneValueEl) this.stoneValueEl.textContent = String(inventory.getItemCount('stone'));
    if (this.goldValueEl) this.goldValueEl.textContent = String(inventory.getItemCount('gold'));
    if (this.cropValueEl) this.cropValueEl.textContent = String(inventory.getItemCount('crop'));
  }

  setCompass(viewYawRad) {
    if (!this.compassTextEl) return;
    let deg = Math.round((-viewYawRad * 180) / Math.PI) % 360;
    if (deg < 0) deg += 360;
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const label = dirs[Math.round(deg / 45) % 8];
    this.compassTextEl.textContent = `${label} · ${deg}°`;
  }

  setFarmHUD(info) {
    if (!this.farmHudEl) return;
    if (!info) {
      this.farmHudEl.hidden = true;
      return;
    }
    this.farmHudEl.hidden = false;
    this.farmTitleEl.textContent = info.title;
    this.farmBadgeEl.textContent = info.badge;
    this.farmSubEl.textContent = info.sub;
  }

  toggleVehicleControls() {
    this.vehControlsCollapsed = !this.vehControlsCollapsed;
    if (this.vehControlsCardEl) {
      this.vehControlsCardEl.hidden = this.vehControlsCollapsed;
    }
  }

  setVehicleHUD(data) {
    if (!this.vehicleHudEl) return;
    document.body.classList.toggle('is-driving', Boolean(data));
    if (!data) {
      this.vehicleHudEl.hidden = true;
      return;
    }
    this.vehicleHudEl.hidden = false;
    if (this.vehControlsCardEl) {
      this.vehControlsCardEl.hidden = this.vehControlsCollapsed;
    }

    // 1. Compact essential Controls list
    const controlKey = `${data.mode}:${data.attachedType || 'none'}`;
    if (this.vehControlsListEl && this.lastVehControlKey !== controlKey) {
      this.lastVehControlKey = controlKey;
      const rows = [
        ['W / S', 'Drive / Reverse'],
        ['A / D', 'Steer Left / Right'],
        ['SPACE', 'Hand Brake'],
      ];
      if (data.mode === 'tractor') {
        rows.push(['SHIFT', 'Creep Gear']);
        rows.push(['T / N', 'Hitch / Start Tool']);
        rows.push(['G / X', 'Grass Undo / Mode']);
        rows.push(['R / C', 'Refill / Center Cam']);
      } else if (data.mode === 'tank') {
        rows.push(['LMB', 'Fire 120mm Cannon']);
      }
      rows.push(['V / H', 'Exit / Hide Help']);
      this.vehControlsListEl.innerHTML = '';
      for (const [key, label] of rows) {
        const li = document.createElement('li');
        li.innerHTML = `<kbd>${key}</kbd><span>${label}</span>`;
        this.vehControlsListEl.appendChild(li);
      }
    }

    // 2. Game status bar: weather, temperature, time, date & money
    if (this.vehWeatherIconEl) this.vehWeatherIconEl.textContent = data.weatherIcon || '☀️';
    if (this.vehWeatherTextEl) this.vehWeatherTextEl.textContent = data.weatherLabel || 'Clear · 24°C';
    if (this.vehClockEl) this.vehClockEl.textContent = data.clockStr;
    if (this.vehDateEl) this.vehDateEl.textContent = data.dateStr;
    if (this.vehCoinsEl) this.vehCoinsEl.textContent = Number(data.coins ?? 0).toLocaleString();

    // 3. Equipment & Seeding Info Card
    if (this.vehEquipIconEl) this.vehEquipIconEl.textContent = data.equipIcon;
    if (this.vehEquipNameEl) this.vehEquipNameEl.textContent = data.equipName;
    if (this.vehEquipStateEl) {
      this.vehEquipStateEl.textContent = data.equipState;
      this.vehEquipStateEl.className = `veh-equip-state ${data.equipStateClass || ''}`.trim();
    }
    if (this.vehEquipFillEl) {
      const pct = Math.max(0, Math.min(100, Math.round(data.equipBarPct)));
      this.vehEquipFillEl.style.width = `${pct}%`;
      this.vehEquipFillEl.classList.toggle('is-low', pct <= 20);
    }
    if (this.vehEquipRowsEl) {
      this.vehEquipRowsEl.innerHTML = '';
      for (const [label, value, accent] of data.equipRows || []) {
        const row = document.createElement('div');
        row.className = 'veh-equip-row';
        row.innerHTML = `<span>${label}</span><strong class="${accent ? 'is-accent' : ''}">${value}</strong>`;
        this.vehEquipRowsEl.appendChild(row);
      }
    }

    // 4. Speedometer (KPH, RPM, Engine Hours, D/N/R)
    const absSpeed = Math.abs(data.speedMs);
    const kph = Math.round(absSpeed * 3.6);
    const ratio = Math.min(1, absSpeed / Math.max(1, data.maxSpeedMs));
    const rpm = Math.round(850 + ratio * 1500 + (data.throttle ? 160 : 0));
    const hours = (data.driveSeconds / 360).toFixed(1);

    if (this.vehKphEl) this.vehKphEl.textContent = String(kph);
    if (this.vehRpmEl) this.vehRpmEl.textContent = `${rpm} RPM`;
    if (this.vehHrsEl) this.vehHrsEl.textContent = `⏱️ ${hours} h`;
    if (this.vehSpeedoArcEl) {
      const arcTotal = 273;
      this.vehSpeedoArcEl.style.strokeDashoffset = String(Math.round(arcTotal * (1 - ratio)));
      this.vehSpeedoArcEl.style.stroke = ratio > 0.85 ? '#facc15' : '#84cc16';
    }

    const gear = data.speedMs > 0.15 ? 'D' : data.speedMs < -0.15 ? 'R' : 'N';
    this.vehGearDEl?.classList.toggle('is-active', gear === 'D');
    this.vehGearNEl?.classList.toggle('is-active', gear === 'N');
    this.vehGearREl?.classList.toggle('is-active', gear === 'R');
    const fuelPct = Math.max(0, Math.min(100, Math.round(data.fuelPct ?? 100)));
    const healthPct = Math.max(0, Math.min(100, Math.round(data.healthPct ?? 100)));
    if (this.vehGearLabelEl) {
      this.vehGearLabelEl.textContent = data.handbrake
        ? 'HAND BRAKE'
        : fuelPct <= 0
          ? 'LOW FUEL LIMP'
          : healthPct <= 0
            ? 'DAMAGED LIMP'
            : data.gearLabel;
    }
    if (this.vehFuelFillEl) {
      this.vehFuelFillEl.style.height = `${fuelPct}%`;
      this.vehFuelFillEl.classList.toggle('is-low', fuelPct <= 20);
    }
    if (this.vehFuelPctEl) {
      this.vehFuelPctEl.textContent = `${fuelPct}%`;
    }
    if (this.vehHealthFillEl) {
      this.vehHealthFillEl.style.height = `${healthPct}%`;
      this.vehHealthFillEl.classList.toggle('is-low', healthPct <= 25);
    }
    if (this.vehHealthPctEl) {
      this.vehHealthPctEl.textContent = `${healthPct}%`;
    }

    // 5. Action-only Bottom Alerts Strip (avoid repeating top-right panel info)
    if (this.vehAlert1El) {
      if (data.alert1Title) {
        this.vehAlert1El.hidden = false;
        this.vehAlert1TitleEl.textContent = data.alert1Title;
        this.vehAlert1SubEl.textContent = data.alert1Sub;
      } else {
        this.vehAlert1El.hidden = true;
      }
    }
    if (this.vehAlert2El) {
      this.vehAlert2El.hidden = true;
    }
    if (this.vehAlert3El) {
      if (data.alert3Title) {
        this.vehAlert3El.hidden = false;
        this.vehAlert3TitleEl.textContent = data.alert3Title;
        this.vehAlert3SubEl.textContent = data.alert3Sub;
      } else {
        this.vehAlert3El.hidden = true;
      }
    }

    // 6. Live Mini-Map
    this._renderVehicleMinimap(data);
  }

  _renderVehicleMinimap(data) {
    const ctx = this.vehMinimapCtx;
    if (!ctx || !data.world) return;

    const w = 168;
    const h = 168;
    const cx = w / 2;
    const cy = h / 2;
    const scale = 2.15; // pixels per world meter

    ctx.fillStyle = '#0c4a6e';
    ctx.fillRect(0, 0, w, h);

    const worldToMap = (wx, wz) => [
      cx + (wx - data.pos.x) * scale,
      cy + (wz - data.pos.z) * scale,
    ];

    // Island shoreline polygon (tracks live Sand Collector expansions!)
    ctx.beginPath();
    for (let i = 0; i <= 36; i += 1) {
      const a = (i / 36) * Math.PI * 2;
      const r = data.world.getCoastRadiusAt(a);
      const [mx, my] = worldToMap(Math.cos(a) * r, Math.sin(a) * r);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.closePath();
    ctx.fillStyle = '#3f6212';
    ctx.fill();
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#d6c38d';
    ctx.stroke();

    // Packed countryside dirt lanes
    ctx.strokeStyle = 'rgba(180, 148, 102, 0.65)';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [ax, az, bx, bz] of [
      [-16.5, -5.8, -14.2, 2.5],
      [-14.2, 2.5, -5.2, 2.8],
      [-5.2, 2.8, -10.5, 11.2],
      [-5.2, 2.8, 4.0, 3.8],
      [-5.2, 2.8, 13.8, 6.2],
    ]) {
      const [x1, y1] = worldToMap(ax, az);
      const [x2, y2] = worldToMap(bx, bz);
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();

    // Oasis Water Pool (east)
    const [poolX, poolY] = worldToMap(19, 7);
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.ellipse(poolX, poolY, 4.6 * scale, 3.6 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Supply Store, Unified Parking, Grain Silo, Red Barn & Diesel Pump
    const [parkX, parkY] = worldToMap(-19.5, 3.0);
    ctx.fillStyle = '#475569';
    ctx.fillRect(parkX - 6, parkY - 8, 12, 16);

    const [storeX, storeY] = worldToMap(-20, -6);
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(storeX - 4, storeY - 4, 8, 8);

    const [fuelX, fuelY] = worldToMap(-15.0, -2.0);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(fuelX - 2.5, fuelY - 2.5, 5, 5);

    const [barnX, barnY] = worldToMap(-16.0, 12.6);
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(barnX - 4.5, barnY - 4, 9, 8);

    const [siloX, siloY] = worldToMap(-11.5, 11.2);
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(siloX, siloY, 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Farm plots
    if (data.farm?.plots) {
      for (const plot of data.farm.plots.values()) {
        const [px, py] = worldToMap(plot.gx, plot.gz);
        ctx.fillStyle =
          plot.stage === 'ripe'
            ? '#facc15'
            : plot.stage === 'watered' || plot.stage === 'seeded'
              ? '#4ade80'
              : '#78350f';
        ctx.fillRect(px - 1.5, py - 1.5, 3, 3);
      }
    }

    // Wooden Fences
    ctx.fillStyle = '#d97706';
    for (const f of data.world.fences || []) {
      const [fx, fy] = worldToMap(f.x, f.z);
      ctx.fillRect(fx - 2, fy - 2, 4, 4);
    }

    // Active Zombies
    ctx.fillStyle = '#ef4444';
    for (const z of data.zombies?.zombies || []) {
      if (z.dead) continue;
      const [zx, zy] = worldToMap(z.mesh.position.x, z.mesh.position.z);
      ctx.beginPath();
      ctx.arc(zx, zy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Centered Vehicle Arrow (-sin(yaw), -cos(yaw) matches world heading)
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-data.yaw);
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 6);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 6);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
    ctx.restore();

    if (this.vehMinimapCoordsEl) {
      let deg = Math.round((-data.yaw * 180) / Math.PI) % 360;
      if (deg < 0) deg += 360;
      this.vehMinimapCoordsEl.textContent = `${deg}° · ${Math.round(data.pos.x)}, ${Math.round(data.pos.z)}`;
    }
  }

  setCoins(coins) {
    if (this.coinsValueEl) this.coinsValueEl.textContent = String(coins);
    if (this.shopCoinsEl) this.shopCoinsEl.textContent = String(coins);
  }

  setInteractPrompt(text) {
    if (!this.interactPromptEl) return;
    if (!text) {
      this.interactPromptEl.hidden = true;
      this.interactPromptEl.textContent = '';
    } else {
      this.interactPromptEl.textContent = text;
      this.interactPromptEl.hidden = false;
    }
  }

  setShopOpen(open, coins = 0, ownership = {}, inventory = null) {
    this.shopMenuEl.hidden = !open;
    if (open) {
      this.renderShop(coins, ownership, inventory);
      this.shopCloseBtn.focus();
    } else {
      this.storePreview.stopInspectorLoop();
    }
  }

  _isItemOwnedUnique(item, ownership) {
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

  _renderSellStrip(inventory) {
    if (!this.shopSellBarEl) return;
    this.shopSellBarEl.innerHTML = '';
    if (!inventory || this.activeTopTab === 'garage') return;

    const sellSpecs = [
      { id: 'wood', icon: '🪵', label: 'Wood' },
      { id: 'stone', icon: '🪨', label: 'Stone' },
      { id: 'gold', icon: '✨', label: 'Gold' },
      { id: 'crop', icon: '🌾', label: 'Wheat' },
    ];
    let totalValue = 0;
    for (const spec of sellSpecs) {
      const count = inventory.getItemCount(spec.id);
      const val = count * this._getSellPrice(spec.id);
      totalValue += val;
      if (this.activeTopTab === 'store') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sell-btn';
        btn.disabled = count <= 0;
        btn.textContent = `${spec.icon} ${count} (+🪙 ${val}) ${this._getTrendLabel(spec.id)}`;
        btn.addEventListener('click', () => this.onSellResource?.(spec.id));
        this.shopSellBarEl.appendChild(btn);
      }
    }
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'sell-btn';
    allBtn.disabled = totalValue <= 0;
    allBtn.textContent = `💰 Sell All (+🪙 ${totalValue})`;
    allBtn.addEventListener('click', () => this.onSellAll?.());
    this.shopSellBarEl.appendChild(allBtn);
  }

  renderShop(coins, ownership = {}, inventory = null) {
    this.lastShopState = { coins, ownership, inventory };
    this.setCoins(coins);

    this.shopTopTabsEl?.querySelectorAll('[data-top-tab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.dataset.topTab === this.activeTopTab);
    });

    this._renderSellStrip(inventory);

    if (this.shopTabsEl) {
      this.shopTabsEl.innerHTML = '';
      for (const cat of SHOP_CATEGORIES) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'fs-cat-btn';
        if (this.activeTopTab === 'store' && this.activeShopCategory === cat.id) {
          btn.classList.add('is-active');
        }
        const iconSpan = document.createElement('span');
        iconSpan.className = 'fs-cat-icon';
        iconSpan.textContent = cat.icon;
        const textSpan = document.createElement('span');
        textSpan.textContent = cat.label;
        btn.append(iconSpan, textSpan);
        btn.addEventListener('click', () => {
          this.activeTopTab = 'store';
          this.activeShopCategory = cat.id;
          this.renderShop(
            this.lastShopState.coins,
            this.lastShopState.ownership,
            this.lastShopState.inventory
          );
        });
        this.shopTabsEl.appendChild(btn);
      }
    }

    this.shopGridEl.innerHTML = '';

    if (this.activeTopTab === 'sell') {
      const sellSpecs = [
        { id: 'wood', icon: '🪵', label: 'Wood Logs', desc: 'Chopped timber (also used as Sand Collector fuel).' },
        { id: 'stone', icon: '🪨', label: 'Stone Chunks', desc: 'Mined rock harvested using Mining Pickaxe.' },
        { id: 'gold', icon: '✨', label: 'Gold Ore', desc: 'High-value ore from golden island boulders & zombies.' },
        { id: 'crop', icon: '🌾', label: 'Wheat Harvest', desc: 'Grown via Tractor farming loop (Plow -> Seed -> Water).' },
      ];
      for (const spec of sellSpecs) {
        const count = inventory ? inventory.getItemCount(spec.id) : 0;
        const unit = this._getSellPrice(spec.id);
        const trend = this._getTrendLabel(spec.id);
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
        btn.disabled = count <= 0;
        btn.textContent = count > 0 ? `Sell All x${count} · +🪙 ${count * unit}` : 'None in Bag';
        btn.addEventListener('click', () => this.onSellResource?.(spec.id));
        card.appendChild(btn);
        this.shopGridEl.appendChild(card);
      }
      return;
    }

    let items =
      this.activeShopCategory === 'all'
        ? SHOP_CATALOG
        : SHOP_CATALOG.filter((i) => i.category === this.activeShopCategory);

    if (this.activeTopTab === 'garage') {
      items = SHOP_CATALOG.filter((item) => {
        if (this._isItemOwnedUnique(item, ownership)) return true;
        return item.type === 'item' && inventory && inventory.getItemCount(item.id) > 0;
      });
      if (items.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'fs-garage-empty';
        empty.textContent = 'Your Garage & Shed is empty! Switch to STORE to buy Tractor, Tools & Vehicles.';
        this.shopGridEl.appendChild(empty);
        return;
      }
    }

    if (!items.some((i) => i.id === this.selectedShopItemId) && items.length > 0) {
      this.selectedShopItemId = items[0].id;
    }

    for (const item of items) {
      const ownedUnique = this._isItemOwnedUnique(item, ownership);
      const inBagCount = item.type === 'item' && inventory ? inventory.getItemCount(item.id) : 0;

      const card = document.createElement('div');
      card.className = 'fs-card';
      if (item.id === this.selectedShopItemId) card.classList.add('is-selected');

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
      quickBuy.title = ownedUnique ? 'Already Owned' : `Quick Buy ${item.name}`;
      quickBuy.textContent = ownedUnique ? '✓' : '🛒';
      quickBuy.disabled = ownedUnique || coins < item.price;
      quickBuy.addEventListener('click', (e) => {
        e.stopPropagation();
        this.selectedShopItemId = item.id;
        this.onPurchaseItem(item);
      });

      bottom.append(price, quickBuy);
      card.append(thumb, name, bottom);

      card.addEventListener('click', () => {
        this.selectedShopItemId = item.id;
        this.shopGridEl.querySelectorAll('.fs-card').forEach((c) => c.classList.remove('is-selected'));
        card.classList.add('is-selected');
        this._renderInspector(item, coins, ownership, inventory);
      });

      this.shopGridEl.appendChild(card);
    }

    const activeItem = items.find((i) => i.id === this.selectedShopItemId) || items[0];
    if (activeItem) {
      this._renderInspector(activeItem, coins, ownership, inventory);
    }
  }

  _renderInspector(item, coins, ownership, inventory) {
    const ownedUnique = this._isItemOwnedUnique(item, ownership);
    const inBag = item.type === 'item' && inventory ? inventory.getItemCount(item.id) : 0;

    if (this.shopInspBadgeEl) {
      if (ownedUnique) {
        this.shopInspBadgeEl.hidden = false;
        this.shopInspBadgeEl.textContent = 'IN BAY ✅';
      } else if (inBag > 0) {
        this.shopInspBadgeEl.hidden = false;
        this.shopInspBadgeEl.textContent = `IN BAG: ${inBag}`;
      } else if (item.badge) {
        this.shopInspBadgeEl.hidden = false;
        this.shopInspBadgeEl.textContent = item.badge;
      } else {
        this.shopInspBadgeEl.hidden = true;
      }
    }

    this.storePreview.showInspector(this.shopInspStageEl, item);
    if (this.shopInspNameEl) this.shopInspNameEl.textContent = `${item.icon} ${item.name}`;
    if (this.shopInspDescEl) this.shopInspDescEl.textContent = item.description;
    if (this.shopInspPriceEl) this.shopInspPriceEl.textContent = `🪙 ${item.price}`;

    if (this.shopInspSpecsEl) {
      this.shopInspSpecsEl.innerHTML = '';
      for (const [k, v] of item.stats || []) {
        const row = document.createElement('div');
        row.className = 'fs-spec-row';
        row.innerHTML = `<span>${k}</span><strong>${v}</strong>`;
        this.shopInspSpecsEl.appendChild(row);
      }
    }

    if (this.shopInspBuyBtn) {
      if (ownedUnique) {
        this.shopInspBuyBtn.disabled = true;
        this.shopInspBuyBtn.textContent =
          item.type === 'tractor' || item.type === 'equipment'
            ? '✅ Owned in Farm Bay'
            : '✅ Parked in Bay';
      } else if (coins < item.price) {
        this.shopInspBuyBtn.disabled = true;
        this.shopInspBuyBtn.textContent = `🔒 Need 🪙 ${item.price}`;
      } else {
        this.shopInspBuyBtn.disabled = false;
        this.shopInspBuyBtn.textContent = `🛒 Buy Now · 🪙 ${item.price}`;
      }
    }
  }

  setCrosshair({ visible, spreadRatio = 0.4, adsActive = false }) {
    this.crosshairEl.hidden = !visible;
    if (!visible) return;
    const gapPx = Math.round(4 + spreadRatio * 18);
    this.crosshairEl.style.setProperty('--ch-gap', `${gapPx}px`);
    this.crosshairEl.classList.toggle('is-ads', adsActive);
  }

  flashHitMarker(isHead = false) {
    if (this.hitMarkerTimer) {
      clearTimeout(this.hitMarkerTimer);
    }
    this.hitMarkerEl.hidden = false;
    this.hitMarkerEl.classList.toggle('is-head', isHead);
    this.hitMarkerTimer = setTimeout(() => {
      this.hitMarkerEl.hidden = true;
    }, 140);
  }

  setWeaponHUD(info) {
    if (!info) {
      this.weaponHudEl.hidden = true;
      return;
    }
    this.weaponHudEl.hidden = false;
    this.weaponNameEl.textContent = info.name;
    this.weaponModeEl.textContent = info.canToggleMode ? `${info.mode} (B)` : info.mode;
    this.weaponMagEl.textContent = String(info.mag);
    this.weaponMagEl.classList.toggle('is-low', info.mag <= Math.ceil(info.magSize * 0.2));
    this.weaponReserveEl.textContent = String(info.reserve);
    this.weaponCaliberEl.textContent = info.ammoLabel;

    if (info.reloading) {
      this.reloadTrackEl.hidden = false;
      this.reloadFillEl.style.width = `${Math.round(info.reloadProgress * 100)}%`;
    } else {
      this.reloadTrackEl.hidden = true;
      this.reloadFillEl.style.width = '0%';
    }
  }

  setVitals(health, maxHealth, energy, maxEnergy, boostTier = 0) {
    const hp = Math.round(health);
    const en = Math.round(energy);
    const hpPct = Math.max(0, Math.min(100, (health / maxHealth) * 100));
    const enPct = Math.max(0, Math.min(100, (energy / maxEnergy) * 100));

    this.healthTextEl.textContent = `${hp} / ${maxHealth}`;
    this.healthFillEl.style.width = `${hpPct}%`;
    this.healthGhostEl.style.width = `${hpPct}%`;
    this.healthBarEl.setAttribute('aria-valuenow', String(hp));
    this.healthBarEl.setAttribute('aria-valuemax', String(maxHealth));

    this.healthFillEl.classList.toggle('is-warn', hpPct <= 50 && hpPct > 25);
    this.healthFillEl.classList.toggle('is-critical', hpPct <= 25);
    this.healthBarEl.classList.toggle('is-dark-text-off', hpPct <= 35);

    this.energyTextEl.textContent = String(en);
    this.energyBarEl.setAttribute('aria-valuenow', String(en));
    this.energyBarEl.setAttribute('aria-valuemax', String(maxEnergy));

    for (const seg of this.boostSegments) {
      const span = seg.max - seg.min;
      const pct = Math.max(0, Math.min(100, ((enPct - seg.min) / span) * 100));
      seg.el.style.width = `${pct}%`;
    }

    if (boostTier >= 4) {
      this.boostBadgeEl.textContent = '⚡ T4 +10% SPD';
      this.boostBadgeEl.classList.add('is-speed');
    } else if (boostTier === 3) {
      this.boostBadgeEl.textContent = '⚡ T3 +6% SPD';
      this.boostBadgeEl.classList.add('is-speed');
    } else if (boostTier >= 1) {
      this.boostBadgeEl.textContent = `⚡ BOOST T${boostTier}`;
      this.boostBadgeEl.classList.remove('is-speed');
    } else {
      this.boostBadgeEl.textContent = '⚡ BOOST';
      this.boostBadgeEl.classList.remove('is-speed');
    }
  }

  setOxygen(oxygen, maxOxygen, underwater) {
    if (!this.oxygenRowEl) return;
    const show = underwater || oxygen < maxOxygen;
    this.oxygenRowEl.hidden = !show;
    if (!show) return;

    const ox = Math.round(oxygen);
    const pct = Math.max(0, Math.min(100, (oxygen / maxOxygen) * 100));
    this.oxygenFillEl.style.width = `${pct}%`;
    this.oxygenFillEl.classList.toggle('is-low', pct <= 25);
    this.oxygenTextEl.textContent = String(ox);
    this.oxygenTrackEl.setAttribute('aria-valuenow', String(ox));
  }

  setUnderwater(isUnderwater) {
    if (this.underwaterTintEl) {
      this.underwaterTintEl.hidden = !isUnderwater;
    }
  }

  setDead(dead, reason = 'You ran out of oxygen in deep water.') {
    if (!this.deathScreenEl) return;
    this.deathScreenEl.hidden = !dead;
    if (dead) {
      this.deathReasonEl.textContent = reason;
      this.respawnBtn?.focus();
    }
  }

  renderInventory(inventory) {
    this._renderHotbar(inventory);
    this._renderInventoryModal(inventory);

    const selected = inventory.getSelectedItem();
    if (selected?.meta) {
      this.selectedItemLabelEl.hidden = false;
      this.selectedItemLabelEl.textContent =
        selected.meta.heal || selected.meta.energy
          ? `${selected.meta.name} (F to Use)`
          : selected.meta.name;
    } else {
      this.selectedItemLabelEl.hidden = true;
      this.selectedItemLabelEl.textContent = '';
    }
  }

  _renderHotbar(inventory) {
    this.hotbarEl.innerHTML = '';
    for (let i = 0; i < inventory.hotbarSize; i += 1) {
      const btn = this._createSlotButton(i, inventory.slots[i], {
        keyHint: String(i + 1),
        selected: i === inventory.selectedSlot,
        picked: false,
      });
      btn.addEventListener('click', () => this.onSelectHotbarSlot(i));
      this.hotbarEl.appendChild(btn);
    }
  }

  _renderInventoryModal(inventory) {
    this.backpackGridEl.innerHTML = '';
    for (let i = inventory.hotbarSize; i < inventory.totalSize; i += 1) {
      const btn = this._createSlotButton(i, inventory.slots[i], {
        selected: false,
        picked: i === this.pickedSlotIndex,
      });
      btn.addEventListener('click', () => this._handleModalSlotClick(i));
      this.backpackGridEl.appendChild(btn);
    }

    this.inventoryHotbarGridEl.innerHTML = '';
    for (let i = 0; i < inventory.hotbarSize; i += 1) {
      const btn = this._createSlotButton(i, inventory.slots[i], {
        keyHint: String(i + 1),
        selected: i === inventory.selectedSlot,
        picked: i === this.pickedSlotIndex,
      });
      btn.addEventListener('click', () => this._handleModalSlotClick(i));
      this.inventoryHotbarGridEl.appendChild(btn);
    }
  }

  _handleModalSlotClick(slotIndex) {
    if (this.pickedSlotIndex === null) {
      this.pickedSlotIndex = slotIndex;
      this.onSwapInventorySlots(slotIndex, slotIndex);
      return;
    }

    const from = this.pickedSlotIndex;
    this.pickedSlotIndex = null;
    this.onSwapInventorySlots(from, slotIndex);
  }

  _createSlotButton(index, entry, { keyHint = '', selected = false, picked = false } = {}) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'inv-slot';
    if (selected) btn.classList.add('is-selected');
    if (picked) btn.classList.add('is-picked');

    const meta = entry ? ITEMS[entry.id] : null;
    btn.setAttribute(
      'aria-label',
      meta ? `Slot ${index + 1}: ${meta.name} x${entry.count}` : `Slot ${index + 1}: Empty`
    );

    if (keyHint) {
      const keySpan = document.createElement('span');
      keySpan.className = 'slot-key';
      keySpan.textContent = keyHint;
      btn.appendChild(keySpan);
    }

    if (meta) {
      const iconSpan = document.createElement('span');
      iconSpan.className = 'slot-icon';
      iconSpan.setAttribute('aria-hidden', 'true');
      iconSpan.textContent = meta.icon;
      btn.appendChild(iconSpan);

      if (entry.count > 1) {
        const countSpan = document.createElement('span');
        countSpan.className = 'slot-count';
        countSpan.textContent = String(entry.count);
        btn.appendChild(countSpan);
      }
    }

    return btn;
  }

  setFreeLook(active) {
    if (!this.freeLookBadgeEl) return;
    this.freeLookBadgeEl.hidden = !active;
  }

  setInventoryOpen(open) {
    this.inventoryMenuEl.hidden = !open;
    this.bagToggleBtn.setAttribute('aria-expanded', String(open));
    if (!open) {
      this.pickedSlotIndex = null;
    } else {
      this.inventoryCloseBtn.focus();
    }
  }

  setPaused(paused) {
    this.pauseMenuEl.hidden = !paused;
    this.menuToggleBtn.setAttribute('aria-expanded', String(paused));
    if (paused) {
      this.resumeBtn.focus();
    }
  }

  showBanner(message, durationMs = 0) {
    if (this.bannerTimer) {
      clearTimeout(this.bannerTimer);
      this.bannerTimer = null;
    }
    this.bannerEl.textContent = message;
    this.bannerEl.hidden = false;

    if (durationMs > 0) {
      this.bannerTimer = setTimeout(() => {
        this.hideBanner();
      }, durationMs);
    }
  }

  hideBanner() {
    if (this.bannerTimer) {
      clearTimeout(this.bannerTimer);
      this.bannerTimer = null;
    }
    this.bannerEl.hidden = true;
    this.bannerEl.textContent = '';
  }
}
