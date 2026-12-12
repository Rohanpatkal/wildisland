import * as THREE from 'three';
import { GAME_SETTINGS } from '../config/settings.js';
import { AssetLoader } from './AssetLoader.js';
import { CameraController } from './CameraController.js';
import { defaultConfigManager } from './ConfigManager.js';
import { Engine } from './Engine.js';
import { InputManager } from './InputManager.js';
import { AUTOSAVE_SLOT_ID, SaveSystem } from './SaveSystem.js';
import { SettingsManager } from './SettingsManager.js';
import { SoundManager } from './SoundManager.js';
import { WeaponSystem } from './WeaponSystem.js';
import { NetworkManager } from '../multiplayer/NetworkManager.js';
import { RemotePlayer } from '../multiplayer/RemotePlayer.js';
import { FarmStorage } from '../entities/FarmStorage.js';
import { Inventory } from '../entities/Inventory.js';
import { MarketSystem } from '../entities/MarketSystem.js';
import { Player } from '../entities/Player.js';
import { SandCollector } from '../entities/SandCollector.js';
import { SELL_VALUES } from '../entities/ShopCatalog.js';
import { Tank } from '../entities/Tank.js';
import { FarmEquipment, Tractor } from '../entities/Tractor.js';
import { Vehicle } from '../entities/Vehicle.js';
import { ZombieManager } from '../systems/combat/ZombieWaveManager.js';
import { FarmSystem } from '../world/FarmSystem.js';
import { PirateRaidManager } from '../world/PirateRaidManager.js';
import { FUEL_SPOT, PARKING_SPOT, REPAIR_SPOT, TANK_PARKING_SPOT, WATER_POOL_SPOT, World } from '../world/World.js';
import { HUD } from '../ui/HUD.js';
import { SurvivalSystem } from '../systems/player/SurvivalSystem.js';

/**
 * Coordinates game loop, zombie horde waves, resource gathering, guns, defensive fences,
 * tractor farming with N-key tool toggle, deployable Sand Collectors, store UI, and Admin panel.
 */
export class Game {
  constructor(canvas) {
    this.engine = new Engine(canvas);
    this.paused = false;
    this.inventoryOpen = false;
    this.shopOpen = false;
    this.adminOpen = false;
    this.controlsOpen = false;
    this.settingsOpen = false;
    this.layoutEditOpen = false;
    this.saveOpen = false;
    this.storageOpen = false;
    this.mpOpen = false;
    this.drivingMode = null; // null | 'vehicle' | 'tank' | 'tractor'
    this.input = new InputManager(canvas, {
      canLockPointer: () =>
        !this.paused && !this.inventoryOpen && !this.shopOpen && !this.adminOpen && !this.controlsOpen && !this.settingsOpen && !this.layoutEditOpen && !this.saveOpen && !this.storageOpen && !this.mpOpen && !this.player?.dead,
    });
    this.assets = new AssetLoader();
    this.saves = new SaveSystem();
    this.settingsManager = new SettingsManager();
    this.friendlyFire = false;
    this.remotePlayers = new Map();
    this.activeDrivers = { vehicle: null, tank: null, tractor: null };
    this._netPlayerSyncTimer = 0;
    this._netWorldSyncTimer = 0;
    this._recentSwing = false;
    this._recentFire = false;
    this.net = new NetworkManager({
      onStatusChange: (summary) => this.hud?.syncMultiplayerState(summary, this.friendlyFire),
      onPeerJoined: (peer) => this._onMpPeerJoined(peer),
      onPeerLeft: (peerId, reason) => this._onMpPeerLeft(peerId, reason),
      onWelcome: (msg) => this._onMpWelcome(msg),
      onPacket: (msg) => this._onMpPacket(msg),
    });
    try {
      const savedName = window.localStorage?.getItem('wildland.playerName');
      if (savedName) this.net.setLocalProfile({ name: savedName });
    } catch {
      // ignore storage failure
    }
    this._fpsFrames = 0;
    this._fpsAccum = 0;
    this.activeWorldId = null;
    this.activeWorldName = 'My WildLand Farm';
    this.autoSaveTimer = 12;
    this.sound = new SoundManager();
    this.inventory = new Inventory();
    this.market = new MarketSystem();
    this.storage = new FarmStorage(200);
    this.weapons = new WeaponSystem(this.engine.scene, this.sound);
    this.farm = new FarmSystem(this.engine.scene);
    this.zombies = null;
    this.world = null;
    this.player = null;
    this.vehicle = null;
    this.tank = null;
    this.tractor = null;
    this.equipments = [];
    this.sandCollectors = [];

    this.tuning = { ...GAME_SETTINGS.tuning };
    this.reducedMotion = GAME_SETTINGS.accessibility.reducedMotion;
    this.coins = 150;
    this.worldClockMinutes = 8 * 60; // Starts 08:00 Day 1
    this.driveSeconds = 0;
    this.toolCooldown = 0;
    this.placeCooldown = 0;
    this.toolWarnTimer = 0;
    this.tractorDustTimer = 0;
    this.plowRestoreMode = false;
    this.survival = new SurvivalSystem({ configManager: defaultConfigManager });
    this.cameraController = new CameraController({ configManager: defaultConfigManager });
    this.elapsed = 0;
    this.lastTime = 0;
    this.rafId = null;

    this.placePreview = new THREE.Mesh(
      new THREE.BoxGeometry(2.35, 1.3, 0.3),
      new THREE.MeshBasicMaterial({ color: 0x22c55e, wireframe: true, transparent: true, opacity: 0.75 })
    );
    this.placePreview.visible = false;
    this.engine.scene.add(this.placePreview);

    this.hud = new HUD({
      onTogglePause: () => this.togglePause(),
      onToggleMultiplayer: () => this.toggleMultiplayer(),
      onBackToMenuFromMultiplayer: () => this.backFromMultiplayer(),
      onHostRoom: (opts) => this.hostMultiplayerRoom(opts),
      onJoinRoom: (opts) => this.joinMultiplayerRoom(opts),
      onLeaveRoom: () => this.leaveMultiplayerRoom(),
      onSetPlayerName: (name) => this.setPlayerName(name),
      onSetFriendlyFire: (enabled) => this.setFriendlyFire(enabled),
      onSendChat: (text) => this.sendChatMessage(text),
      onToggleInventory: () => this.toggleInventory(),
      onToggleShop: () => this.toggleShop(),
      onToggleFarmHub: () => this.toggleFarmHub('farming'),
      onOpenQuickStore: () => this.toggleFarmHub('store'),
      onToggleAdmin: () => this.toggleAdmin(),
      onToggleControls: () => this.toggleControls(),
      onBackToMenuFromControls: () => {
        if (this.controlsOpen) {
          this.controlsOpen = false;
          this.hud.setControlsOpen(false);
        }
        this.paused = true;
        this.hud.setPaused(true);
      },
      onToggleSettings: () => this.toggleSettings(),
      onBackToMenuFromSettings: () => {
        if (this.settingsOpen) {
          this.settingsOpen = false;
          this.hud.setSettingsOpen(false);
        }
        this.paused = true;
        this.hud.setPaused(true);
      },
      onOpenLayoutEditor: () => this.openLayoutEditor(),
      onCloseLayoutEditor: () => this.closeLayoutEditor(),
      onApplySettingsAction: (action) => this._handleSettingsAction(action),
      onToggleSave: () => this.openWorldsScreen(),
      onBackToMenuFromSave: () => {
        if (!this.activeWorldId) return;
        if (this.saveOpen) {
          this.saveOpen = false;
          this.hud.setSaveOpen(false, null, this.activeWorldId);
        }
        this.paused = true;
        this.hud.setPaused(true);
      },
      onCreateWorld: (name) => this.createAndStartWorld(name),
      onPlayWorld: (worldId) => this.playWorld(worldId),
      onRenameWorld: (worldId, nextName) => this.renameWorld(worldId, nextName),
      onDeleteWorld: (worldId) => this.deleteWorld(worldId),
      onExportSaveFile: (worldId) => this.exportSaveFile(worldId),
      onImportSaveFile: (text) => this.importSaveFile(text),
      onToggleStorage: () => this.toggleStorage(),
      onPurchaseItem: (item) => this.purchaseShopItem(item),
      onSellResource: (id) => this.sellResource(id),
      onSellAll: () => this.sellAllResources(),
      onDepositStorage: (id) => this._depositToStorage(id),
      onWithdrawStorage: (id) => this._withdrawFromStorage(id),
      onPickupSilo: () => this.pickupNearestSilo(),
      onToggleMute: () => {
        this.sound.setMuted(!this.sound.muted);
        return this.sound.muted;
      },
      onRespawn: () => this.respawnPlayer(),
      onReset: () => this.reset(),
      onSelectHotbarSlot: (index) => {
        this.inventory.selectSlot(index);
        this.hud.renderInventory(this.inventory);
        this._syncEquippedItem();
      },
      onSwapInventorySlots: (from, to) => {
        this.inventory.swapSlots(from, to);
        this.hud.renderInventory(this.inventory);
        this._syncEquippedItem();
      },
      onUseSelectedItem: () => this.useSelectedItem(),
      onToggleReducedMotion: (enabled) => {
        this.reducedMotion = enabled;
      },
      onToggleHighContrast: () => {},
      onAdminChange: (next) => this._applyTuning(next),
      onTriggerWave: () => {
        if (!this.zombies) return;
        this.zombies.triggerWaveNow();
        this.hud.setWaveStatus(this.zombies.getSessionStatus());
        this.hud.showBanner('🧟 Zombie Horde Wave Started (2:00)!', 3000);
        this._emitWorldAction('trigger_wave', {});
      },
      onTriggerPirateRaid: () => {
        if (!this.pirates) return;
        const started = this.pirates.triggerRaid({
          devMetrics: this._getIslandDevMetrics(),
          world: this.world,
        });
        if (!started) {
          this.hud.showBanner('🏴‍☠️ A Pirate Raid is already active!', 2200);
          return;
        }
        this.hud.setPirateRaidStatus(this.pirates.getStatus());
        this.hud.showBanner(started.banner, 3600);
        this.toggleAdmin();
      },
      onEndWave: () => {
        if (!this.zombies) return;
        this.zombies.endWaveNow();
        this.hud.setWaveStatus(this.zombies.getSessionStatus());
        this.hud.showBanner('☀️ Zombie Wave ended — calm period resumed.', 2200);
        this._emitWorldAction('end_wave', {});
      },
      onGiveCoins: () => {
        this.coins += 500;
        this.hud.setCoins(this.coins);
        if (this.shopOpen) {
          this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
        }
        this.hud.showBanner('+🪙 500 Coins added via Admin Panel!', 1600);
      },
      onResetTuning: () => {
        this._applyTuning({ ...GAME_SETTINGS.tuning });
        this.hud.syncAdminLabels(this.tuning);
        this.hud.showBanner('Tuning values reset to defaults.', 1500);
      },
    });
    this.hud.bindTouchInput(this.input);

    this._onResize = () => {
      if (
        typeof document !== 'undefined' &&
        document.body.classList.contains('force-landscape') &&
        window.innerWidth >= window.innerHeight
      ) {
        document.body.classList.remove('force-landscape');
      }
      this.engine.resize();
    };
    this._loop = this._loop.bind(this);
    window.addEventListener('resize', this._onResize);
    window.addEventListener('beforeunload', () => {
      this.saveActiveWorld({ silent: true });
      this.net?.disconnect({ silent: true });
    });
  }

  async start() {
    await this.assets.loadAll();
    this.hud.setStoreAssets(this.assets);
    this.hud.setMarket(this.market);

    this.world = new World(this.engine.scene, this.assets);
    this.storage.setLocations(this.world.silos);
    this.applyUserSettings(this.settingsManager.data);
    this.zombies = new ZombieManager(this.engine.scene, this.assets);
    this.pirates = new PirateRaidManager(this.engine.scene, this.assets);
    this.saves.registerProvider('pirates', {
      exportState: () => this.pirates?.exportState?.(),
      importState: (state) => this.pirates?.importState?.(state),
    });

    const { model, animations } = this.assets.createInstance('player');
    this.player = new Player(model, animations, {
      configManager: defaultConfigManager,
      survivalSystem: this.survival,
    });
    this.player.attachWeaponModels({
      rifle: this.assets.clone('rifle'),
      pistol: this.assets.clone('pistol'),
      axe: this.assets.clone('axe'),
      pickaxe: this.assets.clone('pickaxe'),
    });
    this.engine.scene.add(this.player.mesh);

    this.vehicle = new Vehicle(this.assets.clone('vehicle'));
    this.engine.scene.add(this.vehicle.mesh);

    this.tank = new Tank(this.assets.clone('tank'));
    this.engine.scene.add(this.tank.mesh);

    this.tractor = new Tractor(this.assets.clone('tractor'));
    this.tractor.mesh.position.y = this.world.getFloorY(
      this.tractor.mesh.position.x,
      this.tractor.mesh.position.z
    );
    this.tractor.setOwned(false); // Player must buy Tractor separately from Store
    this.engine.scene.add(this.tractor.mesh);

    this.equipments = [
      new FarmEquipment('plow', 'Tractor Plow', -3.5, 7.5, Math.PI * 0.5, this.assets.clone('tractorPlow')),
      new FarmEquipment('seeder', 'Seed Drill', -3.5, 10.2, Math.PI * 0.5, this.assets.clone('tractorSeeder')),
      new FarmEquipment('pump', 'Water Sprayer', -3.5, 12.9, Math.PI * 0.5, this.assets.clone('tractorPump')),
      new FarmEquipment('trailer', 'Crop Trolley', -3.5, 15.6, Math.PI * 0.5, this.assets.clone('tractorTrailer')),
    ];
    for (const eq of this.equipments) {
      eq.mesh.position.y = this.world.getFloorY(eq.x, eq.z);
      eq.setOwned(false); // Player must buy each farming implement separately from Store
      this.engine.scene.add(eq.mesh);
    }

    this._applyTuning(this.tuning);
    this.hud.syncAdminLabels(this.tuning);
    this.hud.setKills(0);
    this.hud.setWaveStatus(this.zombies.getSessionStatus());
    this.hud.setCoins(this.coins);
    this.hud.setResources(this.inventory);
    this._syncVitals();
    this._syncEquippedItem();
    this.hud.renderInventory(this.inventory);

    this.saves.migrateLegacySave();
    const worlds = this.saves.listWorlds();
    this.saveOpen = true;
    this.hud.setSaveOpen(true, worlds, null);
    this.hud.syncMultiplayerState(this.net.getSummary(), this.friendlyFire);

    const inviteCode = new URLSearchParams(window.location.search).get('room');
    if (inviteCode) {
      const clean = inviteCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
      if (clean.length >= 3) {
        if (this.hud.mpCodeInput) this.hud.mpCodeInput.value = clean;
        this.mpOpen = true;
        this.hud.setMultiplayerOpen(true, this.net.getSummary(), this.friendlyFire, false);
        this.hud.showBanner(`🔗 Invite Link ready for Room ${clean}! Click Join to play together.`, 4800);
      }
    } else {
      this.hud.showBanner(
        worlds.length > 0
          ? '🌍 Select a World, Create New, or Join/Host Multiplayer!'
          : '🌍 Create a New World, Import Save, or Join/Host Multiplayer!',
        4500
      );
    }

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame(this._loop);
  }

  _applyTuning(next) {
    this.tuning = { ...this.tuning, ...next };
    this.farm?.setGrowthDuration(this.tuning.wheatGrowthSeconds);
    this.world?.setTreeGrowthDuration(this.tuning.treeGrowthSeconds);
    this.tractor?.setMaxSpeed(this.tuning.tractorSpeed);
    this.vehicle?.setMaxSpeed(this.tuning.buggySpeed);
    this.tank?.setMaxSpeed(this.tuning.tankSpeed);
    this.zombies?.setWaveSettings({
      minDelayMin: this.tuning.zombieMinDelayMin,
      maxDelayMin: this.tuning.zombieMaxDelayMin,
      waveSeconds: this.tuning.zombieWaveSeconds,
    });
  }

  togglePause() {
    if (this.mpOpen) {
      this.toggleMultiplayer();
      return;
    }
    if (this.storageOpen) {
      this.toggleStorage();
      return;
    }
    if (this.layoutEditOpen) {
      this.closeLayoutEditor();
      return;
    }
    if (this.settingsOpen) {
      this.toggleSettings();
      return;
    }
    if (this.saveOpen) {
      if (!this.activeWorldId) return; // Require a world before entering play
      this.toggleSave();
      return;
    }
    if (this.controlsOpen) {
      this.toggleControls();
      return;
    }
    if (this.adminOpen) {
      this.toggleAdmin();
      return;
    }
    if (this.shopOpen) {
      this.toggleShop();
      return;
    }
    if (this.inventoryOpen) {
      this.toggleInventory();
      return;
    }
    this.paused = !this.paused;
    if (this.paused) {
      this.saveActiveWorld({ silent: true });
      const day = Math.floor((this.worldClockMinutes || 480) / 1440) + 1;
      this.hud.setActiveWorldName(this.activeWorldName, day);
      this.input.exitPointerLock();
      this.sound.updateEngineSound(false);
      this.hud.setFreeLook(false);
    }
    this.hud.setPaused(this.paused);
  }

  toggleStorage() {
    if (this.paused || this.inventoryOpen || this.shopOpen || this.adminOpen || this.controlsOpen || this.settingsOpen || this.layoutEditOpen || this.saveOpen) return;
    this.storageOpen = !this.storageOpen;
    if (this.storageOpen) {
      this.input.exitPointerLock();
      this.sound.updateEngineSound(false);
      this.hud.setFreeLook(false);
    }
    this.hud.setStorageOpen(this.storageOpen, this.storage, this.inventory);
  }

  _depositToStorage(id) {
    let totalMoved = 0;
    if (id === 'all') {
      for (const k of ['crop', 'wood', 'stone', 'gold']) {
        totalMoved += this.storage.depositFromInventory(this.inventory, k);
      }
    } else {
      totalMoved = this.storage.depositFromInventory(this.inventory, id);
    }
    if (totalMoved > 0) {
      this.sound.playPickup(false);
      this.hud.renderInventory(this.inventory);
      this.hud.setResources(this.inventory);
      this.hud.renderStorage(this.storage, this.inventory);
      this._emitWorldAction('storage_sync', { stored: { ...this.storage.stored } });
      this.hud.showBanner(`📥 Stored ${totalMoved} item(s) safely in Farm Silo!`, 1500);
    }
  }

  pickupNearestSilo() {
    if (!this.player || !this.world) return;
    const hasSpace = this.inventory.slots.some((s) => !s || (s.id === 'silo' && s.count < 3));
    if (!hasSpace) {
      this.hud.showBanner('Bag full! Free a slot to pack up your Grain Silo.', 1800);
      return;
    }
    if (this.world.removeNearestSilo(this.player.mesh.position, 6.2)) {
      this.inventory.addItem('silo', 1);
      this.storage.setLocations(this.world.silos);
      if (this.storageOpen) {
        this.storageOpen = false;
        this.hud.setStorageOpen(false, this.storage, this.inventory);
      }
      this.sound.playClick(520, 0.06);
      this.hud.renderInventory(this.inventory);
      this._syncEquippedItem();
      this._emitWorldAction('remove_silo', { x: this.player.mesh.position.x, z: this.player.mesh.position.z });
      this.hud.showBanner('🏛️ Packed Grain Silo! Select it & Left Click to place anywhere.', 2200);
    }
  }

  _withdrawFromStorage(id) {
    const moved = this.storage.withdrawToInventory(this.inventory, id);
    if (moved > 0) {
      this.sound.playPickup(false);
      this.hud.renderInventory(this.inventory);
      this.hud.setResources(this.inventory);
      this.hud.renderStorage(this.storage, this.inventory);
      this._emitWorldAction('storage_sync', { stored: { ...this.storage.stored } });
      this.hud.showBanner(`📤 Withdrew ${moved} ${id} into bag!`, 1500);
    } else if (this.storage.getCount(id) > 0) {
      this.hud.showBanner('Bag full! Free a slot or load directly into Tractor Crop Trolley.', 1800);
    }
  }

  toggleAdmin() {
    if (this.inventoryOpen || this.shopOpen || this.storageOpen || this.controlsOpen || this.settingsOpen || this.layoutEditOpen || this.saveOpen) return;
    if (this.paused) {
      this.paused = false;
      this.hud.setPaused(false);
    }
    this.adminOpen = !this.adminOpen;
    if (this.adminOpen) {
      this.input.exitPointerLock();
      this.sound.updateEngineSound(false);
      this.hud.setFreeLook(false);
    }
    this.hud.setAdminOpen(this.adminOpen, this.tuning);
  }

  toggleControls() {
    if (this.inventoryOpen || this.shopOpen || this.storageOpen || this.adminOpen || this.saveOpen || this.settingsOpen) return;
    if (this.paused) {
      this.paused = false;
      this.hud.setPaused(false);
    }
    this.controlsOpen = !this.controlsOpen;
    if (this.controlsOpen) {
      this.input.exitPointerLock();
      this.sound.updateEngineSound(false);
      this.hud.setFreeLook(false);
    }
    this.hud.setControlsOpen(this.controlsOpen);
  }

  toggleSettings() {
    if (this.inventoryOpen || this.shopOpen || this.storageOpen || this.adminOpen || this.saveOpen || this.controlsOpen) return;
    if (this.paused) {
      this.paused = false;
      this.hud.setPaused(false);
    }
    this.settingsOpen = !this.settingsOpen;
    if (this.settingsOpen) {
      this.input.exitPointerLock();
      this.sound.updateEngineSound(false);
      this.hud.setFreeLook(false);
    }
    this.hud.setSettingsOpen(this.settingsOpen, this.settingsManager.data);
  }

  openLayoutEditor() {
    if (this.settingsOpen) {
      this.settingsOpen = false;
      this.hud.setSettingsOpen(false);
    }
    this.layoutEditOpen = true;
    this.input.exitPointerLock();
    this.sound.updateEngineSound(false);
    this.hud.setLayoutEditMode(true);
  }

  closeLayoutEditor() {
    this.layoutEditOpen = false;
    this.hud.setLayoutEditMode(false);
    this.settingsManager.save();
    this.settingsOpen = true;
    this.hud.setSettingsOpen(true, this.settingsManager.data);
    this.hud.showBanner('💾 Control layout & alignment saved!', 1800);
  }

  _handleSettingsAction(action) {
    if (!action) return;
    if (action.type === 'gfxPreset') {
      this.settingsManager.applyGraphicsPreset(action.value);
    } else if (action.type === 'sensPreset') {
      this.settingsManager.applySensitivityPreset(action.value);
    } else if (action.type === 'layoutPreset') {
      this.settingsManager.applyControlPreset(action.value);
    } else if (action.type === 'graphics') {
      this.settingsManager.data.graphics[action.key] = action.value;
      this.settingsManager.save();
    } else if (action.type === 'sensitivity') {
      this.settingsManager.data.sensitivity[action.key] = action.value;
      if (action.key !== 'invertY') this.settingsManager.data.sensitivity.preset = 'custom';
      this.settingsManager.save();
    } else if (action.type === 'controls') {
      this.settingsManager.data.controls[action.key] = action.value;
      this.settingsManager.save();
    } else if (action.type === 'offset') {
      this.settingsManager.setOffset(action.key, action.x, action.y);
    } else if (action.type === 'resetAll') {
      this.settingsManager.resetAll();
      this.hud.showBanner('↺ Reset all Graphics, Sensitivity & Layout settings.', 1800);
    }
    this.applyUserSettings(this.settingsManager.data);
  }

  applyUserSettings(data) {
    if (!data) return;
    this.reducedMotion = Boolean(data.graphics.reducedMotion);
    this.engine.applyGraphics(data.graphics);
    this.world?.setShadowEnabled(data.graphics.shadows);
    this.hud.syncSettingsUI(data);
  }

  toggleMultiplayer() {
    if (this.inventoryOpen || this.shopOpen || this.storageOpen || this.adminOpen || this.controlsOpen || this.settingsOpen || this.layoutEditOpen) return;
    if (this.paused) {
      this.paused = false;
      this.hud.setPaused(false);
    }
    this.mpOpen = !this.mpOpen;
    if (this.mpOpen) {
      this.input.exitPointerLock();
      this.sound.updateEngineSound(false);
      this.hud.setFreeLook(false);
    }
    this.hud.setMultiplayerOpen(
      this.mpOpen,
      this.net.getSummary(),
      this.friendlyFire,
      Boolean(this.activeWorldId)
    );
  }

  backFromMultiplayer() {
    if (!this.mpOpen) return;
    this.mpOpen = false;
    this.hud.setMultiplayerOpen(false);
    if (this.activeWorldId) {
      this.paused = true;
      this.hud.setPaused(true);
    } else {
      this.saveOpen = true;
      this.hud.setSaveOpen(true, this.saves.listWorlds(), this.activeWorldId);
    }
  }

  setPlayerName(name) {
    const clean = String(name || '').trim().slice(0, 18) || 'Farmer';
    this.net.setLocalProfile({ name: clean });
    try {
      window.localStorage?.setItem('wildland.playerName', clean);
    } catch {
      // ignore
    }
    this.hud.syncMultiplayerState(this.net.getSummary(), this.friendlyFire);
  }

  hostMultiplayerRoom({ name = '', friendlyFire = false } = {}) {
    if (name) this.setPlayerName(name);
    if (!this.activeWorldId) {
      const worlds = this.saves.listWorlds();
      if (worlds.length > 0 && this.hud.selectedWorldId && worlds.some((w) => w.id === this.hud.selectedWorldId)) {
        this.playWorld(this.hud.selectedWorldId);
      } else {
        this.createAndStartWorld(`${this.net.localName}'s Island`);
      }
    }
    this.friendlyFire = Boolean(friendlyFire);
    const code = this.net.hostRoom({ name: this.net.localName });
    this.saveOpen = false;
    this.paused = false;
    this.hud.setSaveOpen(false, null, this.activeWorldId);
    this.hud.setPaused(false);
    this.hud.syncMultiplayerState(this.net.getSummary(), this.friendlyFire);
    this.hud.appendChatMessage({
      isSystem: true,
      text: `🏠 Room ${code} created (${this.friendlyFire ? '⚔️ PvP' : '🤝 Co-op'})! Share code or Invite Link.`,
    });
    this.hud.showBanner(`🌐 Hosting Room ${code} (${this.friendlyFire ? '⚔️ PvP' : '🤝 Co-op'})!`, 3200);
    return code;
  }

  joinMultiplayerRoom({ code = '', name = '' } = {}) {
    if (name) this.setPlayerName(name);
    const started = this.net.joinRoom({ code, name: this.net.localName });
    if (!started) {
      this.hud.showBanner('⚠️ Enter a valid Room Code (3-8 characters).', 2200);
    }
    this.hud.syncMultiplayerState(this.net.getSummary(), this.friendlyFire);
    return started;
  }

  leaveMultiplayerRoom() {
    const wasClient = this.net.mode === 'client';
    this.net.disconnect();
    this._disposeRemotePlayers();
    this.activeDrivers = { vehicle: null, tank: null, tractor: null };
    this.friendlyFire = false;
    if (this.mpOpen) {
      this.hud.setMultiplayerOpen(true, this.net.getSummary(), false, Boolean(this.activeWorldId));
    } else {
      this.hud.syncMultiplayerState(this.net.getSummary(), false);
    }
    if (wasClient) {
      this.activeWorldId = null;
      this.drivingMode = null;
      this.mpOpen = false;
      this.hud.setMultiplayerOpen(false);
      this.reset({ clearActiveWorld: true });
      this.saveOpen = true;
      this.hud.setSaveOpen(true, this.saves.listWorlds(), null);
    }
    this.hud.showBanner('🔌 Left multiplayer room (back to Solo).', 2000);
  }

  setFriendlyFire(enabled) {
    if (this.net.mode !== 'host') return;
    this.friendlyFire = Boolean(enabled);
    for (const rp of this.remotePlayers.values()) {
      rp.setFriendlyFire(this.friendlyFire);
    }
    this.net.broadcast({ kind: 'mode_update', friendlyFire: this.friendlyFire });
    this.hud.syncMultiplayerState(this.net.getSummary(), this.friendlyFire);
    const label = this.friendlyFire ? '⚔️ PvP Mode ON (Friendly Fire Enabled)!' : '🤝 Switched to Co-op Mode!';
    this.hud.appendChatMessage({ isSystem: true, text: label });
    this.hud.showBanner(label, 2400);
  }

  sendChatMessage(text) {
    const clean = String(text || '').trim().slice(0, 90);
    if (!clean || this.net.mode === 'solo') return;
    const msg = {
      kind: 'chat',
      sender: this.net.localName,
      color: this.net.localColor,
      text: clean,
    };
    this.hud.appendChatMessage(msg);
    this.net.broadcast(msg);
  }

  toggleSave() {
    if (this.inventoryOpen || this.shopOpen || this.storageOpen || this.adminOpen || this.controlsOpen) return;
    if (this.saveOpen && !this.activeWorldId) return;
    if (this.paused) {
      this.paused = false;
      this.hud.setPaused(false);
    }
    this.saveOpen = !this.saveOpen;
    if (this.saveOpen) {
      this.input.exitPointerLock();
      this.sound.updateEngineSound(false);
      this.hud.setFreeLook(false);
    }
    this.hud.setSaveOpen(this.saveOpen, this.saves.listWorlds(), this.activeWorldId);
  }

  openWorldsScreen() {
    this.saveActiveWorld({ silent: true });
    this.saveOpen = false;
    this.toggleSave();
  }

  saveActiveWorld({ silent = false } = {}) {
    if (!this.world || !this.player || !this.activeWorldId || this.net?.mode === 'client') return false;
    const payload = this.saves.buildPayload(this, this.activeWorldName);
    const ok = this.saves.saveWorld(this.activeWorldId, payload);
    if (ok && !silent) {
      this.sound.playClick(760, 0.05);
      this.hud.showBanner(`💾 Saved World "${this.activeWorldName}"!`, 1800);
    } else if (!ok && !silent) {
      this.hud.showBanner('⚠️ Browser storage full — click Export World (.json)!', 2400);
    }
    return ok;
  }

  createAndStartWorld(name = 'My WildLand Farm') {
    const cleanName = String(name || '').trim() || 'My WildLand Farm';
    if (this.activeWorldId) {
      this.saveActiveWorld({ silent: true });
    }
    this.reset({ clearActiveWorld: true });
    const worldId = this.saves.createWorldId(cleanName);
    this.activeWorldId = worldId;
    this.activeWorldName = cleanName;
    this.autoSaveTimer = 12;
    this.saveActiveWorld({ silent: true });

    this.saveOpen = false;
    this.paused = false;
    this.hud.setSaveOpen(false, null, this.activeWorldId);
    this.hud.setPaused(false);
    this.hud.setActiveWorldName(cleanName, 1);
    this.sound.playShopBuy();
    this.hud.showBanner(
      `🌍 Created "${cleanName}"! Progress auto-saves automatically like Minecraft.`,
      3800
    );
  }

  playWorld(worldId) {
    if (this.activeWorldId && this.activeWorldId !== worldId) {
      this.saveActiveWorld({ silent: true });
    }
    const data = this.saves.loadWorld(worldId);
    if (!data) {
      this.hud.showBanner('⚠️ Could not load selected world.', 2000);
      return false;
    }
    this.activeWorldId = worldId;
    this.activeWorldName = data.label || 'WildLand Island';
    this.autoSaveTimer = 12;
    this.applySavePayload(data);

    this.saveOpen = false;
    this.paused = false;
    this.hud.setSaveOpen(false, null, this.activeWorldId);
    this.hud.setPaused(false);
    this.hud.setActiveWorldName(this.activeWorldName, data.summary?.day || 1);
    this.sound.playShopBuy();
    this.hud.showBanner(
      `▶ Loaded "${this.activeWorldName}" (Day ${data.summary?.day || 1} · 🪙 ${this.coins})!`,
      2600
    );
    return true;
  }

  renameWorld(worldId, nextName) {
    const clean = String(nextName || '').trim();
    if (!clean) {
      this.hud.showBanner('Type the new world name in the box above first, then click Rename.', 2400);
      return;
    }
    if (this.saves.renameWorld(worldId, clean)) {
      if (this.activeWorldId === worldId) {
        this.activeWorldName = clean;
        const day = Math.floor((this.worldClockMinutes || 480) / 1440) + 1;
        this.hud.setActiveWorldName(clean, day);
      }
      this.sound.playClick(700, 0.04);
      this.hud.renderWorlds(this.saves.listWorlds(), this.activeWorldId);
      this.hud.showBanner(`✏️ Renamed world to "${clean}"!`, 1800);
    }
  }

  deleteWorld(worldId) {
    if (!worldId) return;
    this.saves.deleteWorld(worldId);
    if (this.activeWorldId === worldId) {
      this.activeWorldId = null;
      this.hud.setActiveWorldName('', 1);
    }
    this.sound.playClick(420, 0.05);
    this.hud.renderWorlds(this.saves.listWorlds(), this.activeWorldId);
    this.hud.showBanner('🗑️ World deleted.', 1600);
  }

  exportSaveFile(worldId = null) {
    const payload = worldId
      ? worldId === this.activeWorldId
        ? this.saves.buildPayload(this, this.activeWorldName)
        : this.saves.loadWorld(worldId)
      : this.saves.buildPayload(this, this.activeWorldName);
    if (!payload) {
      this.hud.showBanner('Select a saved world first to export.', 1500);
      return;
    }
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = this.saves.makeExportFilename(payload);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    this.sound.playPickup(false);
    this.hud.showBanner(`⬇️ Exported world file: ${a.download}`, 2400);
  }

  importSaveFile(jsonText) {
    const res = this.saves.validateSaveData(jsonText);
    if (!res.ok) {
      this.sound.playClick(240, 0.08);
      this.hud.showBanner(`⚠️ Import failed: ${res.error}`, 3000);
      return false;
    }
    const importedLabel = res.data.label || 'Imported World';
    const worldId = this.saves.createWorldId(importedLabel);
    this.saves.saveWorld(worldId, { ...res.data, label: importedLabel });
    this.playWorld(worldId);
    return true;
  }

  applySavePayload(raw, { sharedWorldOnly = false } = {}) {
    const res = this.saves.applyPayload(this, raw, {
      sharedWorldOnly,
      createSandCollector: (angle, savedSc) => {
        const sc = new SandCollector(angle, this.assets.clone('sandCollector'));
        sc.fuel = Math.max(0, Number(savedSc.fuel) || 0);
        sc.sandProgress = Math.max(0, Math.min(100, Number(savedSc.sandProgress) || 0));
        sc.completed = Boolean(savedSc.completed);
        sc.placeOnShore(this.world);
        this.engine.scene.add(sc.mesh);
        return sc;
      },
    });
    if (!res.ok) return false;

    this.cameraPivot.copy(this.player.mesh.position);
    this.hud.syncAdminLabels(this.tuning);
    this.hud.setKills(this.zombies?.kills || 0);
    this.hud.setWaveStatus(this.zombies.getSessionStatus());
    this.hud.setCoins(this.coins);
    this.hud.setResources(this.inventory);
    this.hud.renderInventory(this.inventory);
    this._syncVitals();
    this._syncEquippedItem();
    this.hud.setDead(Boolean(this.player.dead));
    this.hud.setFarmHUD(null);
    if (!this.drivingMode) {
      this.hud.setVehicleHUD(null);
    }
    return true;
  }

  _syncTouchHUD(weaponId, toolId, placeableId, nearCollector, adsActive) {
    if (!this.hud.touchEnabled) return;
    if (this.drivingMode) {
      const eq = this.tractor?.attachedEquipment || null;
      const nearEq = !eq ? this._findNearEquipment() : null;
      const nearStore = this.tractor ? this.world.isNearStore(this.tractor.mesh.position, 3.2) : false;
      const nearSilo = this.tractor ? this.storage.isNear(this.tractor.mesh.position, 5.5) : false;
      let refillLabel = '';
      if (eq?.type === 'seeder') refillLabel = '🌰 Seeds';
      else if (eq?.type === 'pump') refillLabel = '💧 Water';
      else if (eq?.type === 'trailer' && nearSilo) refillLabel = '📥 Load';
      else if (
        this.tractor &&
        this.tractor.fuel < this.tractor.maxFuel &&
        Math.hypot(this.tractor.mesh.position.x - FUEL_SPOT.x, this.tractor.mesh.position.z - FUEL_SPOT.z) <=
          FUEL_SPOT.interactRadius
      ) {
        refillLabel = '⛽ Fuel';
      } else if (
        this.tractor &&
        this.tractor.health < this.tractor.maxHealth &&
        Math.hypot(this.tractor.mesh.position.x - REPAIR_SPOT.x, this.tractor.mesh.position.z - REPAIR_SPOT.z) <=
          REPAIR_SPOT.interactRadius
      ) {
        refillLabel = '🔧 Repair';
      }

      this.hud.setTouchHUDState({
        drivingMode: this.drivingMode,
        hasAttached: Boolean(eq),
        canHitch: Boolean(eq || nearEq),
        toolActive: Boolean(this.tractor?.toolActive),
        canUndoPlow: eq?.type === 'plow',
        refillLabel,
        vehInteractLabel:
          eq?.type === 'trailer' && nearStore && eq.supply > 0
            ? '💲 Sell'
            : eq?.type === 'plow'
              ? this.plowRestoreMode
                ? '🌾 Plow Mode'
                : '🌱 Grass Mode'
              : '',
      });
      return;
    }

    const pos = this.player.mesh.position;
    const sel = this.inventory.getSelectedItem();
    const isConsumable = Boolean(sel?.meta?.heal || sel?.meta?.energy);
    const hasGun = weaponId === 'rifle' || weaponId === 'pistol';
    const hasPlace = Boolean(placeableId);
    const hasPrimaryAction = hasGun || Boolean(toolId) || hasPlace;
    const fireShortLabel = hasGun
      ? 'FIRE'
      : toolId === 'axe'
        ? 'CHOP'
        : toolId === 'pickaxe'
          ? 'MINE'
          : placeableId === 'fence'
            ? 'PLACE'
            : placeableId === 'sapling'
              ? 'PLANT'
              : placeableId === 'decostone'
                ? 'STONE'
                : placeableId === 'sandcollector'
                  ? 'DEPLOY'
                  : 'FIRE';

    let interactLabel = '';
    if (nearCollector) {
      interactLabel = nearCollector.completed ? '🏗️ Pick Up' : '🪵 Fuel Pump';
    } else if (this.storage.isNear(pos)) {
      interactLabel = '🏛️ Silo';
    } else if (this.world.isNearStore(pos)) {
      interactLabel = '🏪 Store';
    }

    let driveLabel = '';
    if (this.tractor?.isNear(pos)) driveLabel = '🚜 Tractor';
    else if (this.tank?.isNear(pos)) driveLabel = '🛡️ Tank';
    else if (this.vehicle?.isNear(pos)) driveLabel = '🚙 Buggy';

    this.hud.setTouchHUDState({
      drivingMode: null,
      hasPrimaryAction,
      fireShortLabel,
      hasAimAction: hasGun || placeableId === 'fence' || placeableId === 'decostone',
      aimIcon: hasGun ? '🎯' : '♻️',
      aimActive: adsActive,
      hasGun,
      canToggleMode: weaponId === 'rifle',
      fireModeLabel: this.weapons?.weaponStates?.[weaponId]?.mode || 'AUTO',
      hasConsumable: isConsumable,
      interactLabel,
      driveLabel,
    });
  }

  toggleInventory() {
    if (this.paused || this.shopOpen || this.adminOpen || this.controlsOpen || this.saveOpen || this.storageOpen) return;
    this.inventoryOpen = !this.inventoryOpen;
    if (this.inventoryOpen) {
      this.input.exitPointerLock();
      this.sound.updateEngineSound(false);
      this.hud.setFreeLook(false);
    }
    this.hud.renderInventory(this.inventory);
    this.hud.setInventoryOpen(this.inventoryOpen);
  }

  toggleShop() {
    if (this.paused || this.inventoryOpen || this.adminOpen || this.controlsOpen || this.storageOpen) return;
    if (!this.shopOpen && (!this.world || !this.world.isNearStore(this.player.mesh.position))) {
      this.hud.showBanner('Walk up to the Supply Store counter (West) to shop — or press O for Farming Hub!', 2000);
      return;
    }
    this.shopOpen = !this.shopOpen;
    if (this.shopOpen) {
      this.input.exitPointerLock();
      this.sound.updateEngineSound(false);
      this.hud.setFreeLook(false);
    }
    this.hud.setShopOpen(this.shopOpen, this.coins, this._getOwnership(), this.inventory);
  }

  toggleFarmHub(preferredTab = 'farming') {
    if (this.inventoryOpen || this.adminOpen || this.controlsOpen || this.storageOpen || this.saveOpen || this.mpOpen) return;
    if (this.paused) {
      this.paused = false;
      this.hud.setPaused(false);
    }
    this.shopOpen = !this.shopOpen;
    if (this.shopOpen) {
      this.input.exitPointerLock();
      this.sound.updateEngineSound(false);
      this.hud.setFreeLook(false);
    }
    this.hud.setShopOpen(this.shopOpen, this.coins, this._getOwnership(), this.inventory, preferredTab);
  }

  _findNearSandCollector(pos) {
    for (const sc of this.sandCollectors) {
      if (sc.isNear(pos)) return sc;
    }
    return null;
  }

  _handleInteractG() {
    if (this.drivingMode === 'tractor') {
      const eq = this.tractor?.attachedEquipment;
      if (eq?.type === 'plow') {
        this.plowRestoreMode = !this.plowRestoreMode;
        this.sound.playClick(this.plowRestoreMode ? 520 : 720, 0.06);
        this.hud.showBanner(
          this.plowRestoreMode
            ? '🌱 Plow Mode: RESTORE GRASS — Drive over accidental furrows (N active) to revert to grass!'
            : '🌾 Plow Mode: PLOW SOIL — Drive over island land to till new furrows.',
          2200
        );
        return;
      }
      if (eq?.type === 'trailer') {
        if (this.world.isNearStore(this.tractor.mesh.position, 3.2)) {
          this._sellTractorTrailerCargo();
          return;
        }
        if (this.storage.isNear(this.tractor.mesh.position, 5.2)) {
          this._refillTractorTool();
          return;
        }
        this.hud.showBanner('Drive Crop Trolley near the West Store to sell or near Silo (G/R) to load!', 2200);
      }
      return;
    }

    if (this.storage.isNear(this.player.mesh.position)) {
      this.toggleStorage();
      return;
    }

    if (this.world.isNearAlarmBell(this.player.mesh.position)) {
      this.sound.playClick(980, 0.14);
      const pStatus = this.pirates?.getStatus();
      if (!pStatus || pStatus.state === 'Idle' || pStatus.state === 'Cooldown') {
        const nextRaid = this.pirates?.triggerRaid({
          devMetrics: this._getIslandDevMetrics(),
          world: this.world,
        });
        if (nextRaid?.banner) {
          this.hud.showBanner(`🔔 Alarm Bell Rung! ${nextRaid.banner}`, 3500);
          this.hud.setPirateRaidStatus(this.pirates.getStatus());
        } else {
          this.hud.showBanner('🔔 Alarm Bell rung — Ocean horizon clear!', 2000);
        }
      } else {
        const f = pStatus.faction;
        this.hud.showBanner(
          `🔔 ${f?.name || 'Pirates'} (${f?.flagLabel || 'Hostile'}) · Phase: ${pStatus.state} · ${pStatus.alivePirates} Raiders`,
          3000
        );
      }
      return;
    }

    const collector = this._findNearSandCollector(this.player.mesh.position);
    if (collector) {
      if (collector.completed) {
        const leftover = this.inventory.addItem('sandcollector', 1);
        if (leftover > 0) {
          this.hud.showBanner('Inventory full! Free a slot to pick up Sand Collector.', 2000);
          return;
        }
        this.engine.scene.remove(collector.mesh);
        this.sandCollectors = this.sandCollectors.filter((c) => c !== collector);
        this.sound.playPickup(false);
        this.hud.renderInventory(this.inventory);
        this._emitWorldAction('pickup_collector', { angle: collector.angle });
        this.hud.showBanner(
          '🏗️ Picked up Sand Collector! Place it at a new ocean shore & feed Wood to expand again.',
          2600
        );
        return;
      }

      if (collector.fuel >= collector.maxFuel) {
        this.hud.showBanner(
          `🔥 Fuel Full (${Math.round(collector.fuel)}%) — Dredging sand: ${Math.round(collector.sandProgress)}%`,
          1600
        );
        return;
      }

      const woodCount = this.inventory.getItemCount('wood');
      if (woodCount <= 0) {
        this.hud.showBanner(
          '🪵 Sand Collector needs Wood fuel! Chop trees with Axe and bring 🪵 Wood.',
          2200
        );
        return;
      }

      const used = collector.addFuel(1);
      if (used > 0) {
        this.inventory.consumeItem('wood', used);
        this.sound.playChopWood();
        this.hud.renderInventory(this.inventory);
        this.hud.setResources(this.inventory);
        this._emitWorldAction('fuel_collector', { angle: collector.angle, amount: used });
        this.hud.showBanner(
          `🪵 Added Wood fuel! Fuel: ${Math.round(collector.fuel)}% · Sand: ${Math.round(collector.sandProgress)}%`,
          1800
        );
      }
      return;
    }
    this.toggleShop();
  }

  _getOwnership() {
    const equipmentsOwned = {};
    for (const eq of this.equipments) {
      equipmentsOwned[eq.type] = Boolean(eq.owned);
    }
    const fStats = this.farm?.getStats ? this.farm.getStats() : { total: 0, tilled: 0, growing: 0, ripe: 0 };
    const eq = this.tractor?.attachedEquipment || null;
    const canBuyHere = Boolean(this.world && this.player && this.world.isNearStore(this.player.mesh.position));
    return {
      tractorOwned: Boolean(this.tractor?.owned),
      vehicleOwned: Boolean(this.vehicle?.owned),
      tankOwned: Boolean(this.tank?.owned),
      equipmentsOwned,
      canBuyHere,
      farmStats: fStats,
      siloCropCount: this.storage?.getCount ? this.storage.getCount('crop') : 0,
      cropMarketPrice: this.market?.getPrice ? this.market.getPrice('crop') : 22,
      tractorStatus: {
        fuel: Math.round(this.tractor?.fuel ?? 0),
        maxFuel: Math.round(this.tractor?.maxFuel ?? 100),
        health: Math.round(this.tractor?.health ?? 100),
        maxHealth: Math.round(this.tractor?.maxHealth ?? 100),
        attachedName: eq?.name || 'None',
        attachedType: eq?.type || null,
        supply: eq?.supply ?? 0,
        maxSupply: eq?.maxSupply ?? 0,
        toolActive: Boolean(this.tractor?.toolActive),
      },
    };
  }

  purchaseShopItem(item) {
    if (this.world && this.player && !this.world.isNearStore(this.player.mesh.position)) {
      this.hud.showBanner('Walk up to the Supply Store counter (West) to purchase items!', 2000);
      return;
    }
    if (this.coins < item.price) {
      const deficit = item.price - this.coins;
      this.hud.showBanner(`Need 🪙 ${deficit} more Coins to buy ${item.name}!`, 2000);
      return;
    }

    if (item.type === 'tractor') {
      if (this.tractor.owned) return;
      this.coins -= item.price;
      this.tractor.spawnAt(-7.5, 8.5, Math.PI * 0.5);
      this.tractor.mesh.position.y = this.world.getFloorY(-7.5, 8.5);
      this.tractor.setOwned(true);
      this.sound.playShopBuy();
      this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
      this._emitWorldAction('purchase_shared', { itemType: 'tractor' });
      this.hud.showBanner('🚜 Vintage Tractor delivered to the Farm Bay! Press F near it to drive.', 3000);
      return;
    }

    if (item.type === 'equipment') {
      const eq = this.equipments.find((e) => e.type === item.equipmentType);
      if (!eq || eq.owned) return;
      this.coins -= item.price;
      eq.reset(this.engine.scene, (x, z) => this.world.getFloorY(x, z));
      eq.setOwned(true);
      this.sound.playShopBuy();
      this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
      this._emitWorldAction('purchase_shared', { itemType: 'equipment', equipmentType: eq.type });
      this.hud.showBanner(`${item.icon} ${item.name} placed in Farm Bay! Hitch with T, toggle work with N.`, 3000);
      return;
    }

    if (item.type === 'vehicle') {
      if (this.vehicle.owned) return;
      this.coins -= item.price;
      this.vehicle.spawnInParking(PARKING_SPOT.x, PARKING_SPOT.z, PARKING_SPOT.yaw);
      this.sound.playShopBuy();
      this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
      this._emitWorldAction('purchase_shared', { itemType: 'vehicle' });
      this.hud.showBanner('Off-Road Buggy parked in the Buggy Bay! Press F near it to drive.', 3000);
      return;
    }

    if (item.type === 'tank') {
      if (this.tank.owned) return;
      this.coins -= item.price;
      this.tank.spawnInParking(TANK_PARKING_SPOT.x, TANK_PARKING_SPOT.z, TANK_PARKING_SPOT.yaw);
      this.sound.playShopBuy();
      this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
      this._emitWorldAction('purchase_shared', { itemType: 'tank' });
      this.hud.showBanner('Armored Tank deployed to the Tank Bay! Press F near it to drive & fire!', 3000);
      return;
    }

    const leftover = this.inventory.addItem(item.id, item.amount);
    if (leftover === item.amount) {
      this.hud.showBanner('Inventory full! Free a slot first.', 2000);
      return;
    }

    this.coins -= item.price;
    this.sound.playShopBuy();
    this.hud.renderInventory(this.inventory);
    this.hud.setResources(this.inventory);
    this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
    this._syncEquippedItem();
    this.hud.showBanner(`Purchased ${item.name} x${item.amount - leftover}!`, 1800);
  }

  sellResource(id) {
    const unitPrice = this.market.getPrice(id);
    const count = this.inventory.getItemCount(id);
    if (!unitPrice || count <= 0) return;

    this.inventory.consumeItem(id, count);
    const earned = count * unitPrice;
    this.coins += earned;
    this.sound.playShopBuy();
    this.hud.renderInventory(this.inventory);
    this.hud.setResources(this.inventory);
    this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
    this.hud.showBanner(`Sold ${count} ${id} at 🪙 ${unitPrice} each (+🪙 ${earned})!`, 1800);
  }

  sellAllResources() {
    let totalEarned = 0;
    for (const id of Object.keys(SELL_VALUES)) {
      const unitPrice = this.market.getPrice(id);
      const count = this.inventory.getItemCount(id);
      if (count > 0) {
        this.inventory.consumeItem(id, count);
        totalEarned += count * unitPrice;
      }
    }
    if (totalEarned <= 0) return;
    this.coins += totalEarned;
    this.sound.playShopBuy();
    this.hud.renderInventory(this.inventory);
    this.hud.setResources(this.inventory);
    this.hud.renderShop(this.coins, this._getOwnership(), this.inventory);
    this.hud.showBanner(`Sold all resources at live Market Price (+🪙 ${totalEarned})!`, 2000);
  }

  _sellTractorTrailerCargo() {
    const eq = this.tractor?.attachedEquipment;
    if (!eq || eq.type !== 'trailer') return;
    if (eq.supply <= 0) {
      this.hud.showBanner('Crop Trolley is empty! Load Wheat from Silo/Bag (R) or harvest (N).', 2000);
      return;
    }
    const qty = eq.unloadAllCargo();
    const marketPrice = this.market.getPrice('crop');
    const trolleyUnit = Math.round(marketPrice * 1.1);
    const earned = qty * trolleyUnit;
    this.coins += earned;
    this.sound.playShopBuy();
    this.hud.setCoins(this.coins);
    this.hud.showBanner(
      `🛺 Trolley Export Sold! ${qty} Wheat x 🪙 ${trolleyUnit} (+10% Bonus) = +🪙 ${earned}!`,
      3200
    );
  }

  _claimVehicleSeat(vehKey) {
    const holder = this.activeDrivers[vehKey];
    if (holder && holder !== this.net?.localPeerId) {
      const rp = this.remotePlayers.get(holder);
      this.hud.showBanner(`⚠️ Already being driven by ${rp?.name || 'another player'}!`, 1800);
      return false;
    }
    if (this.net?.mode !== 'solo') {
      this.activeDrivers[vehKey] = this.net.localPeerId;
      this.net.broadcast({ kind: 'vehicle_claim', vehicle: vehKey, owner: this.net.localPeerId });
    }
    return true;
  }

  _releaseVehicleSeat(vehKey) {
    if (!vehKey) return;
    if (this.activeDrivers[vehKey] === this.net?.localPeerId) {
      this.activeDrivers[vehKey] = null;
    }
    if (this.net?.mode !== 'solo') {
      this.net.broadcast({ kind: 'vehicle_claim', vehicle: vehKey, owner: null });
    }
  }

  _toggleVehicleDrive() {
    const getMaxR = (x, z, m) => this.world.getWalkBoundaryAt(x, z, m);
    if (this.drivingMode === 'vehicle') {
      this._releaseVehicleSeat('vehicle');
      this.drivingMode = null;
      const exitPos = this.vehicle.getExitPosition(getMaxR);
      exitPos.y = this.world.getFloorY(exitPos.x, exitPos.z);
      this.player.mesh.position.copy(exitPos);
      this.player.mesh.visible = true;
      this.vehicle.speed = 0;
      this.sound.updateEngineSound(false);
      this.hud.showBanner('Exited Off-Road Buggy', 1300);
      return;
    }
    if (this.drivingMode === 'tank') {
      this._releaseVehicleSeat('tank');
      this.drivingMode = null;
      const exitPos = this.tank.getExitPosition(getMaxR);
      exitPos.y = this.world.getFloorY(exitPos.x, exitPos.z);
      this.player.mesh.position.copy(exitPos);
      this.player.mesh.visible = true;
      this.tank.speed = 0;
      this.sound.updateEngineSound(false);
      this.hud.showBanner('Exited Armored Tank', 1300);
      return;
    }
    if (this.drivingMode === 'tractor') {
      this._releaseVehicleSeat('tractor');
      this.drivingMode = null;
      this.tractor.toolActive = false;
      const exitPos = this.tractor.getExitPosition(getMaxR);
      exitPos.y = this.world.getFloorY(exitPos.x, exitPos.z);
      this.player.clearDrivingPose();
      this.player.mesh.position.copy(exitPos);
      this.player.mesh.visible = true;
      this.tractor.speed = 0;
      this.sound.updateEngineSound(false);
      this.hud.setFarmHUD(null);
      this.hud.showBanner('Exited Vintage Tractor', 1300);
      return;
    }

    const pos = this.player.mesh.position;
    if (this.tractor?.isNear(pos)) {
      if (!this._claimVehicleSeat('tractor')) return;
      this.drivingMode = 'tractor';
      this.player.mesh.visible = true;
      this.player.setEquippedWeapon(null);
      this.player.setSeatedDrivingPose(
        this.tractor.getDriverSeatWorldPosition(),
        this.tractor.yaw,
        this.tractor.steerAngle
      );
      this.moveYaw = this.tractor.yaw;
      this.cameraPitch = Math.max(0.24, Math.min(0.45, this.cameraPitch));
      this.tractorCamLookHoldTimer = 0;
      this.plowRestoreMode = false;
      this.hud.showBanner('Driving Tractor — T Attach Tool · N Start/Stop · G/X Undo Plow · C Center Cam · Q Exit', 2800);
    } else if (this.tank?.isNear(pos)) {
      if (!this._claimVehicleSeat('tank')) return;
      this.drivingMode = 'tank';
      this.player.mesh.visible = false;
      this.moveYaw = this.tank.yaw;
      this.hud.showBanner('Commanding Armored Tank — W/S Drive · A/D Turn · LMB Fire 120mm · Q Exit', 2800);
    } else if (this.vehicle?.isNear(pos)) {
      if (!this._claimVehicleSeat('vehicle')) return;
      this.drivingMode = 'vehicle';
      this.player.mesh.visible = false;
      this.moveYaw = this.vehicle.yaw;
      this.hud.showBanner('Driving Buggy — W/S Drive · A/D Steer · Space Brake · Q Exit', 2400);
    }
  }

  _toggleTractorAttachment() {
    if (this.drivingMode !== 'tractor') return;

    if (this.tractor.attachedEquipment) {
      this.plowRestoreMode = false;
      const detached = this.tractor.detach(this.engine.scene, (x, z) => this.world.getFloorY(x, z));
      this.sound.playClick(480, 0.06);
      this._emitWorldAction('tractor_detach', { type: detached.type, x: detached.x, z: detached.z, yaw: detached.yaw });
      this.hud.showBanner(`Detached ${detached.name}`, 1400);
      return;
    }

    const nearEq = this._findNearEquipment();
    if (nearEq) {
      this.tractor.attach(nearEq);
      this.sound.playClick(740, 0.06);
      this._emitWorldAction('tractor_attach', { type: nearEq.type });
      this.hud.showBanner(`Attached ${nearEq.name}! Press N when ready to START working.`, 2400);
    }
  }

  _toggleTractorTool() {
    if (this.drivingMode !== 'tractor') return;
    if (!this.tractor.attachedEquipment) {
      this.hud.showBanner('Attach a Tractor Plow, Seed Drill, or Water Sprayer first (T)!', 1800);
      return;
    }
    const active = this.tractor.toggleToolActive();
    this.sound.playClick(active ? 840 : 420, 0.06);
    this.hud.showBanner(
      active
        ? `▶️ ${this.tractor.attachedEquipment.name} STARTED! Drive over land/plots.`
        : `⏸️ ${this.tractor.attachedEquipment.name} STOPPED (Press N to resume).`,
      1600
    );
  }

  _refillTractorTool() {
    if (this.drivingMode !== 'tractor' || !this.tractor.attachedEquipment) return;
    const eq = this.tractor.attachedEquipment;
    if (eq.maxSupply <= 0) {
      this.hud.showBanner(`${eq.name} does not need refilling.`, 1400);
      return;
    }
    if (eq.supply >= eq.maxSupply) {
      this.hud.showBanner(`${eq.name} is already full (${eq.supply}/${eq.maxSupply})!`, 1400);
      return;
    }

    if (eq.type === 'seeder') {
      if (this.inventory.getItemCount('wheatseed') > 0) {
        this.inventory.consumeItem('wheatseed', 1);
      } else if (this.inventory.getItemCount('crop') > 0) {
        this.inventory.consumeItem('crop', 1);
      } else {
        this.hud.showBanner('Need 🌰 Wheat Seed Bag (buy at Store) or 🌾 Wheat to refill Seed Drill!', 2400);
        return;
      }
      eq.refillSupply();
      this.sound.playPickup(false);
      this.hud.renderInventory(this.inventory);
      this.hud.setResources(this.inventory);
      this.hud.showBanner(`🌰 Seed Drill refilled (${eq.supply}/${eq.maxSupply} Seeds)!`, 1800);
      return;
    }

    if (eq.type === 'pump') {
      const tPos = this.tractor.mesh.position;
      const poolDist = Math.hypot(tPos.x - WATER_POOL_SPOT.x, tPos.z - WATER_POOL_SPOT.z);
      const coastR = this.world.getCoastRadiusAt(Math.atan2(tPos.z, tPos.x));
      const nearOcean = Math.hypot(tPos.x, tPos.z) >= coastR - 3.6;
      if (poolDist > 7.5 && !nearOcean) {
        this.hud.showBanner('Drive near the East Oasis Pool or Ocean beach & press R to refill Water!', 2400);
        return;
      }
      eq.refillSupply();
      this.sound.playPickup(false);
      this.hud.showBanner(`💧 Water Sprayer refilled (${eq.supply}/${eq.maxSupply} Water)!`, 1800);
      return;
    }

    if (eq.type === 'trailer') {
      const space = eq.maxSupply - eq.supply;
      if (space <= 0) return;
      let loaded = 0;
      if (this.storage.isNear(this.tractor.mesh.position, 5.5) && this.storage.getCount('crop') > 0) {
        const taken = this.storage.takeDirect('crop', space);
        loaded += eq.loadCargo(taken);
      }
      if (eq.supply < eq.maxSupply && this.inventory.getItemCount('crop') > 0) {
        const want = eq.maxSupply - eq.supply;
        const fromBag = Math.min(want, this.inventory.getItemCount('crop'));
        this.inventory.consumeItem('crop', fromBag);
        loaded += eq.loadCargo(fromBag);
        this.hud.renderInventory(this.inventory);
        this.hud.setResources(this.inventory);
      }
      if (loaded > 0) {
        this.sound.playPickup(false);
        this.hud.showBanner(`🛺 Loaded ${loaded} Wheat into Crop Trolley (${eq.supply}/${eq.maxSupply})!`, 2000);
      } else {
        this.hud.showBanner('No Wheat in Silo or Bag to load into Trolley!', 1800);
      }
    }
  }

  _findNearEquipment() {
    const tPos = this.tractor.mesh.position;
    for (const eq of this.equipments) {
      if (eq.isNear(tPos, 4.0)) return eq;
    }
    return null;
  }

  useSelectedItem() {
    if (!this.player) return;
    const result = this.inventory.useSelected(this.player);
    if (result.message) {
      this.hud.showBanner(result.message, 2200);
    }
    if (result.used) {
      this.sound.playPickup(false);
      this.player.playCelebrate();
      this._syncVitals();
      this.hud.renderInventory(this.inventory);
      this.hud.setResources(this.inventory);
    }
  }

  dropSelectedItem() {
    if (!this.player || !this.world || this.drivingMode) return;
    const res = this.inventory.dropOneFromSelected();
    if (!res.dropped) {
      this.hud.showBanner('Select an item in your hotbar to throw (Q).', 1300);
      return;
    }
    const px = this.player.mesh.position.x;
    const py = this.player.mesh.position.y;
    const pz = this.player.mesh.position.z;
    const fwdX = -Math.sin(this.moveYaw);
    const fwdZ = -Math.cos(this.moveYaw);
    let dropX = px + fwdX * 2.2;
    let dropZ = pz + fwdZ * 2.2;
    const maxR = this.world.getWalkBoundaryAt(dropX, dropZ, 0.8);
    const dist = Math.hypot(dropX, dropZ);
    if (dist > maxR && dist > 0.001) {
      dropX *= maxR / dist;
      dropZ *= maxR / dist;
    }
    const drop = this.world.spawnDrop(res.id, 1, dropX, dropZ, null, {
      pickupDelay: 0.9,
      throwFrom: { x: px, y: py + 1.05, z: pz },
    });
    if (this.net?.mode !== 'solo') {
      this.net.broadcast({
        kind: 'item_drop',
        uid: drop.uid,
        itemId: res.id,
        count: 1,
        x: dropX,
        z: dropZ,
      });
    }
    this.sound.playClick(340, 0.05);
    this.hud.renderInventory(this.inventory);
    this.hud.setResources(this.inventory);
    this._syncEquippedItem();
    this.hud.showBanner(`Threw ${res.meta?.icon || ''} ${res.meta?.name || res.id}`, 1100);
  }

  _syncVitals() {
    this.hud.setVitals(
      this.player.health,
      this.player.maxHealth,
      this.player.energy,
      this.player.maxEnergy,
      this.player.getBoostState().tier
    );
    this.hud.setOxygen(this.player.oxygen, this.player.maxOxygen, this.player.underwater);
  }

  respawnPlayer() {
    if (!this.player) return;
    this.drivingMode = null;
    this.sound.updateEngineSound(false);
    this.player.reset();
    this.player.energy = 0;
    this.player.mesh.visible = true;
    this.cameraPivot.set(0, 0, 0);
    this.hud.setDead(false);
    this.hud.setUnderwater(false);
    this.hud.setFarmHUD(null);
    this._syncVitals();
    this._syncEquippedItem();
    this.hud.showBanner('Respawned on the island!', 2000);
  }

  reset({ clearActiveWorld = false } = {}) {
    if (!this.world || !this.player) return;
    this.coins = 150;
    this.drivingMode = null;
    this.toolCooldown = 0;
    this.placeCooldown = 0;
    this.placePreview.visible = false;
    this.moveYaw = 0;
    this.freeYawOffset = 0;
    this.freePitchOffset = 0;
    this.cameraPitch = GAME_SETTINGS.camera.defaultPitch;
    this.cameraDistance = GAME_SETTINGS.camera.distance;
    this.cameraPivot.set(0, 0, 0);
    this.currentFov = 60;
    this.sound.updateEngineSound(false);
    this.player.reset();
    this.player.mesh.visible = true;
    this.vehicle?.reset();
    this.tank?.reset();
    this.tractor?.detach(this.engine.scene, (x, z) => this.world.getFloorY(x, z));
    this.tractor?.spawnAt(-7.5, 8.5, Math.PI * 0.5);
    this.tractor?.setOwned(false);
    this.farm.reset();
    this.inventory.reset();
    this.market.reset();
    this.storage.reset();
    this.weapons.reset();
    this.zombies?.reset();
    this.pirates?.reset();
    this.world.reset();
    this.storage.setLocations(this.world.silos);
    for (const eq of this.equipments) {
      eq.reset(this.engine.scene, (x, z) => this.world.getFloorY(x, z));
      eq.setOwned(false);
    }
    for (const sc of this.sandCollectors) {
      this.engine.scene.remove(sc.mesh);
    }
    this.sandCollectors = [];
    this.hud.setKills(0);
    this.hud.setWaveStatus(this.zombies.getSessionStatus());
    this.hud.setPirateRaidStatus(this.pirates?.getStatus());
    this.hud.setCoins(this.coins);
    this.hud.setResources(this.inventory);
    this.hud.setInteractPrompt('');
    this.hud.setFarmHUD(null);
    this.hud.setVehicleHUD(null);
    this.worldClockMinutes = 8 * 60;
    this.driveSeconds = 0;
    this._syncVitals();
    this._syncEquippedItem();
    this.hud.renderInventory(this.inventory);
    this.hud.setFreeLook(false);
    this.hud.setDead(false);
    this.hud.setUnderwater(false);
    this.hud.hideBanner();
    if (this.storageOpen) this.toggleStorage();
    if (this.saveOpen && !clearActiveWorld) {
      this.saveOpen = false;
      this.hud.setSaveOpen(false, null, this.activeWorldId);
    }
    if (this.layoutEditOpen) this.closeLayoutEditor();
    if (this.settingsOpen) this.toggleSettings();
    if (this.controlsOpen) this.toggleControls();
    if (this.adminOpen) this.toggleAdmin();
    if (this.shopOpen) this.toggleShop();
    if (this.inventoryOpen) this.toggleInventory();
    if (this.paused) this.togglePause();
    if (!clearActiveWorld && this.activeWorldId) {
      this.saveActiveWorld({ silent: true });
    }
  }

  _loop(now) {
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;

    if (this.input.isPausePressed()) {
      this.togglePause();
    } else if (this.input.isQuickSavePressed() && !this.player?.dead && this.activeWorldId) {
      this.saveActiveWorld();
    } else if (this.input.isAdminPressed() && this.activeWorldId) {
      this.toggleAdmin();
    } else if (this.input.isChatPressed() && this.activeWorldId && this.net.mode !== 'solo' && !this.paused && !this.mpOpen) {
      this.hud.toggleChatDrawer();
    } else if (this.input.isResourcesTogglePressed() && !this.paused && !this.inventoryOpen && !this.shopOpen && !this.adminOpen && !this.controlsOpen && !this.saveOpen && !this.storageOpen && !this.mpOpen) {
      this.hud.toggleStatsDrawer();
    } else if (this.input.isShopPressed() && !this.player?.dead && this.activeWorldId) {
      this._handleInteractG();
    } else if (this.input.isFarmHubPressed() && !this.player?.dead && this.activeWorldId) {
      this.toggleFarmHub();
    } else if (this.input.isInventoryPressed() && this.activeWorldId) {
      this.toggleInventory();
    }

    const digit = this.input.getHotbarDigitPressed();
    if (digit !== null && !this.drivingMode && this.activeWorldId) {
      this.inventory.selectSlot(digit);
      this.hud.renderInventory(this.inventory);
      this._syncEquippedItem();
    }

    if (this.input.isUseItemPressed() && !this.paused && !this.shopOpen && !this.adminOpen && !this.controlsOpen && !this.saveOpen && !this.storageOpen && !this.drivingMode) {
      this.useSelectedItem();
    }

    if (this.settingsManager?.data?.graphics?.showFps) {
      this._fpsFrames += 1;
      this._fpsAccum += dt;
      if (this._fpsAccum >= 0.45) {
        this.hud.setFPS(this._fpsFrames / this._fpsAccum);
        this._fpsFrames = 0;
        this._fpsAccum = 0;
      }
    }

    if (this.activeWorldId && !this.paused && !this.inventoryOpen && !this.shopOpen && !this.adminOpen && !this.controlsOpen && !this.settingsOpen && !this.layoutEditOpen && !this.saveOpen && !this.storageOpen && !this.mpOpen && !this.player?.dead) {
      this.elapsed += dt;
      this._update(dt);
    } else {
      if (!this.activeWorldId) {
        this.elapsed += dt;
        this.moveYaw += dt * 0.14;
        this.world?.update(dt, this.elapsed, null, true, this.engine.camera.position);
        this.engine.setAtmosphere(this.elapsed, 560, 0);
        this._updateCamera(dt, false);
      }
      this.input.consumeLookDelta();
      this.input.consumeZoomDelta();
      this.hud.setCrosshair({ visible: false });
      this.hud.setTouchHUDState(null);
      this.sound.updateEngineSound(false);
    }

    if (this.net?.mode !== 'solo' && this.activeWorldId) {
      this._updateMultiplayer(dt);
    }

    this.engine.render();
    this.input.endFrame();
    this.rafId = requestAnimationFrame(this._loop);
  }

  _update(dt) {
    const { x: mouseX, y: mouseY } = this.input.consumeLookDelta();
    const zoomDelta = this.input.consumeZoomDelta();
    const turn = this.input.getCameraTurn();
    const freeLook = this.input.isFreeLookActive();

    const sens = this.settingsManager?.data?.sensitivity || { camera: 1, ads: 0.72, firing: 0.88, invertY: false };
    const equippedWep = this._getEquippedWeaponId();
    const isAdsCheck = Boolean(equippedWep) && !freeLook && this.input.isAiming();
    const isFireCheck = Boolean(equippedWep) && !freeLook && this.input.isFiring();
    const sensMult = isFireCheck && !this.drivingMode ? sens.firing : isAdsCheck ? sens.ads : sens.camera;

    const compassYaw = this.cameraController.updateLook(dt, {
      mouseX,
      mouseY,
      zoomDelta,
      turn,
      freeLook,
      sens: { ...sens, activeMult: sensMult },
      reducedMotion: this.reducedMotion,
      drivingMode: this.drivingMode,
      tractor: this.tractor,
      celebratePressed: this.input.isCelebratePressed(),
    });

    this.hud.setFreeLook(freeLook);
    this.hud.setCompass(compassYaw);

    if (this.input.isRestoreGrassPressed()) {
      const targetPos =
        this.drivingMode === 'tractor'
          ? this.tractor.getWorkWorldPosition()
          : { x: this.player.mesh.position.x, z: this.player.mesh.position.z };
      if (this.farm.restoreGrassAt(targetPos.x, targetPos.z)) {
        this.sound.playClick(520, 0.05);
        this._emitWorldAction('farm_apply', {
          eqType: 'restore',
          x: targetPos.x,
          z: targetPos.z,
          yaw: 0,
        });
        this.hud.showBanner('🌱 Restored grass over accidental plot!', 1400);
      } else {
        this.hud.showBanner('No accidental tilled/seeded plot under you to restore to grass.', 1500);
      }
    }

    if (this.input.isQuitOrThrowPressed()) {
      if (this.drivingMode) {
        this._toggleVehicleDrive();
      } else {
        this.dropSelectedItem();
      }
    } else if (!this.drivingMode && this.input.isVehicleInteractPressed()) {
      this._toggleVehicleDrive();
    }
    if (this.input.isAttachPressed()) {
      this._toggleTractorAttachment();
    }
    if (this.input.isToolTogglePressed()) {
      this._toggleTractorTool();
    }
    if (this.drivingMode && this.input.isControlsTogglePressed()) {
      this.hud.toggleVehicleControls();
    }
    if (this.drivingMode && this.input.isReloadPressed()) {
      const activeVeh =
        this.drivingMode === 'tractor'
          ? this.tractor
          : this.drivingMode === 'tank'
            ? this.tank
            : this.vehicle;
      const nearFuel =
        activeVeh &&
        Math.hypot(activeVeh.mesh.position.x - FUEL_SPOT.x, activeVeh.mesh.position.z - FUEL_SPOT.z) <=
          FUEL_SPOT.interactRadius;
      const nearRepair =
        activeVeh &&
        Math.hypot(activeVeh.mesh.position.x - REPAIR_SPOT.x, activeVeh.mesh.position.z - REPAIR_SPOT.z) <=
          REPAIR_SPOT.interactRadius;
      if (nearFuel && activeVeh.fuel < activeVeh.maxFuel) {
        activeVeh.refuel(activeVeh.maxFuel);
        this.sound.playPickup(false);
        this.hud.showBanner('⛽ Diesel Fuel Tank filled to 100%!', 1800);
      } else if (nearRepair && activeVeh.health < activeVeh.maxHealth) {
        activeVeh.repair(activeVeh.maxHealth);
        this.sound.playPickup(false);
        this.hud.showBanner('🔧 Vehicle repaired to 100%!', 1800);
      } else if (this.drivingMode === 'tractor') {
        this._refillTractorTool();
      }
    }

    const weaponId = this._getEquippedWeaponId();
    const toolId = this._getEquippedToolId();
    const placeableId = this._getEquippedPlaceableId();
    const adsActive = Boolean(weaponId) && !freeLook && this.input.isAiming();
    const firing = Boolean(weaponId) && !freeLook && this.input.isFiring();

    if (weaponId && weaponId !== 'tank' && this.input.isFireModePressed()) {
      const mode = this.weapons.toggleFireMode(weaponId);
      if (mode) this.hud.showBanner(`Fire mode: ${mode}`, 1200);
    }

    if (weaponId && weaponId !== 'tank' && this.input.isReloadPressed()) {
      this.weapons.startReload(weaponId, this.inventory);
    }

    const { forward, right } = this.input.getMoveAxes();
    const isMoving = forward !== 0 || right !== 0;

    if (this.drivingMode) {
      const activeVeh =
        this.drivingMode === 'tractor'
          ? this.tractor
          : this.drivingMode === 'tank'
            ? this.tank
            : this.vehicle;
      if (
        activeVeh &&
        activeVeh.fuel < activeVeh.maxFuel &&
        Math.hypot(activeVeh.mesh.position.x - FUEL_SPOT.x, activeVeh.mesh.position.z - FUEL_SPOT.z) <=
          FUEL_SPOT.interactRadius
      ) {
        activeVeh.refuel(activeVeh.maxFuel * 0.35 * dt);
      }
      if (
        activeVeh &&
        activeVeh.health < activeVeh.maxHealth &&
        Math.hypot(activeVeh.mesh.position.x - REPAIR_SPOT.x, activeVeh.mesh.position.z - REPAIR_SPOT.z) <=
          REPAIR_SPOT.interactRadius
      ) {
        activeVeh.repair(activeVeh.maxHealth * 0.35 * dt);
      }
    }

    if (this.drivingMode === 'vehicle') {
      this.vehicle.update(
        dt,
        this.input,
        this.world.obstacles,
        (x, z, refY = null) => this.world.getFloorY(x, z, refY),
        (x, z, m) => this.world.getVehicleBoundaryAt(x, z, m)
      );
      this.player.mesh.position.copy(this.vehicle.mesh.position);
      this.player.setEquippedWeapon(null);
      this.sound.updateEngineSound(true, this.vehicle.speed / this.vehicle.maxForwardSpeed, 'vehicle');
      this._pushEnemiesFromVehicle(this.vehicle);
    } else if (this.drivingMode === 'tank') {
      this.tank.update(
        dt,
        this.input,
        this.moveYaw,
        this.world.obstacles,
        (x, z, refY = null) => this.world.getFloorY(x, z, refY),
        (x, z, m) => this.world.getVehicleBoundaryAt(x, z, m)
      );
      this.player.mesh.position.copy(this.tank.mesh.position);
      this.player.setEquippedWeapon(null);
      this.sound.updateEngineSound(true, this.tank.speed / this.tank.maxForwardSpeed, 'tank');
      this._checkVehicleZombieImpact(this.tank, 100, 3.8, 2);
    } else if (this.drivingMode === 'tractor') {
      this.tractor.update(
        dt,
        this.input,
        this.world.obstacles,
        (x, z, refY = null) => this.world.getFloorY(x, z, refY),
        (x, z, m) => this.world.getVehicleBoundaryAt(x, z, m)
      );
      this.player.mesh.visible = true;
      this.player.setEquippedWeapon(null);
      this.player.setSeatedDrivingPose(
        this.tractor.getDriverSeatWorldPosition(),
        this.tractor.yaw,
        this.tractor.steerAngle
      );
      this.sound.updateEngineSound(true, this.tractor.speed / this.tractor.maxRoadSpeed, 'tractor');
      this._pushEnemiesFromVehicle(this.tractor);

      // Realistic diesel exhaust smoke & tire dust particles when driving Tractor
      this.tractorDustTimer = Math.max(0, this.tractorDustTimer - dt);
      if (!this.reducedMotion && Math.abs(this.tractor.speed) > 0.35 && this.tractorDustTimer <= 0) {
        this.tractorDustTimer = 0.22;
        const tires = this.tractor.getTireDustPositions();
        this.farm.spawnTireDust(tires[0].x, tires[0].y, tires[0].z);
        this.farm.spawnTireDust(tires[1].x, tires[1].y, tires[1].z);
        const ex = this.tractor.getExhaustWorldPosition();
        this.farm.spawnExhaustSmoke(ex.x, ex.y, ex.z);
      }

      // Only farm when tool is explicitly started with N key and has Seeds/Water!
      if (this.toolWarnTimer > 0) this.toolWarnTimer = Math.max(0, this.toolWarnTimer - dt);
      const eq = this.tractor.attachedEquipment;
      if (eq && this.tractor.toolActive && Math.abs(this.tractor.speed) > 0.25) {
        const workPos = this.tractor.getWorkWorldPosition();
        if (!this.reducedMotion && Math.random() < 0.32) {
          this.farm.spawnWorkDust(
            eq.type,
            workPos.x,
            this.world.getFloorY(workPos.x, workPos.z),
            workPos.z,
            this.tractor.yaw
          );
        }

        if (eq.type === 'trailer') {
          if (eq.supply < eq.maxSupply) {
            const harvestedIntoTrailer = this.farm.harvestRipeAt(workPos.x, workPos.z, 1.55);
            if (harvestedIntoTrailer > 0) {
              eq.loadCargo(harvestedIntoTrailer);
              this.sound.playHarvestCrop();
              this._emitWorldAction('farm_harvest', { x: workPos.x, z: workPos.z, radius: 1.55 });
              this.hud.showBanner(`🛺 Trolley harvested 🌾 +${harvestedIntoTrailer} Wheat (${eq.supply}/${eq.maxSupply})!`, 1800);
            }
          }
        } else if (!eq.hasSupply()) {
          if (this.toolWarnTimer <= 0) {
            this.toolWarnTimer = 3.2;
            this.hud.showBanner(
              eq.type === 'seeder'
                ? '⚠️ Seed Drill EMPTY! Press R with Wheat Seeds to refill.'
                : '⚠️ Water Sprayer EMPTY! Drive near Oasis Pool/Ocean & press R.',
              2400
            );
          }
        } else {
          const opType = eq.type === 'plow' && this.plowRestoreMode ? 'restore' : eq.type;
          const stageChanged = this.farm.applyEquipment(
            opType,
            workPos.x,
            workPos.z,
            this.world,
            this.tractor.yaw
          );
          if (stageChanged) {
            if (stageChanged !== 'restored') {
              eq.consumeSupply(1);
            }
            this._emitWorldAction('farm_apply', {
              eqType: opType,
              x: workPos.x,
              z: workPos.z,
              yaw: this.tractor.yaw,
            });
            if (stageChanged === 'tilled') this.sound.playChopWood();
            else if (stageChanged === 'seeded' || stageChanged === 'restored') this.sound.playClick(620, 0.04);
            else if (stageChanged === 'watered') this.sound.playPickup(false);

            if (eq.maxSupply > 0 && eq.supply === 0) {
              this.hud.showBanner(
                `⚠️ ${eq.name} is now EMPTY! Press R to refill.`,
                2400
              );
            }
          }
        }
      }
    } else {
      this.sound.updateEngineSound(false);
      this.player.update(
        dt,
        this.input,
        this.moveYaw,
        this.world.obstacles,
        this.reducedMotion,
        adsActive || firing,
        (x, z, refY) => this.world.getFloorY(x, z, refY),
        () => this.world.getSwimBoundary(),
        (px, pz, py, nx, nz, onG) => this.world.clampWatchtowerBarrier(px, pz, py, nx, nz, onG)
      );
      this.player.setAimPitch(weaponId || toolId ? -this.cameraPitch * 0.5 : 0);
    }

    if (this.player.dead) {
      this.drivingMode = null;
      this.hud.setVehicleHUD(null);
      this.sound.updateEngineSound(false);
      this.input.exitPointerLock();
      this.hud.setCrosshair({ visible: false });
      this._syncVitals();
      this.hud.setDead(true, 'You ran out of oxygen in deep water.');
      return;
    }

    // Tool harvesting (Axe on trees, Pickaxe on stone/gold, or melee vs Zombie)
    if (this.toolCooldown > 0) this.toolCooldown = Math.max(0, this.toolCooldown - dt);
    if (toolId && !freeLook && this.input.isFiring() && this.toolCooldown <= 0) {
      this.toolCooldown = 0.42;
      this.player.triggerToolSwing();
      this._recentSwing = true;
      this._handleToolAction(toolId);
    }

    // Building / Machine placement (Wooden Fence & Sand Collector)
    if (this.placeCooldown > 0) this.placeCooldown = Math.max(0, this.placeCooldown - dt);
    this._updatePlaceables(placeableId, freeLook);

    this._updateCamera(dt, adsActive, Boolean(weaponId));

    const muzzlePos =
      weaponId === 'tank'
        ? this.tank.getMuzzleWorldPosition()
        : weaponId
          ? this.player.getMuzzleWorldPosition()
          : null;

    const remotePlayerMeshes = this.friendlyFire ? this._getRemoteHitMeshes() : [];

    const weaponResult = this.weapons.update(dt, {
      weaponId,
      triggerDown: firing,
      adsActive,
      moving: isMoving,
      camera: this.engine.camera,
      muzzleWorldPos: muzzlePos,
      inventory: this.inventory,
      zombieMeshes: this.zombies.getHitMeshes(),
      pirateMeshes: this.pirates ? this.pirates.getHitMeshes() : [],
      worldMeshes: this.world.obstacleMeshes,
      remotePlayerMeshes,
    });

    this.player.setMuzzleFlash(this.drivingMode ? false : this.weapons.muzzleFlashTimer > 0);

    if (weaponResult.fired) {
      this._recentFire = true;
      this.player.triggerFireRecoil();
      if (weaponResult.bulletShot && this.net.mode !== 'solo') {
        this.net.broadcast({ kind: 'bullet_fx', shot: weaponResult.bulletShot });
      }
      this.cameraController.applyRecoil(weaponResult.recoilPitch, weaponResult.recoilYaw);
    }

    if (weaponResult.reloadCompleted) {
      this.hud.renderInventory(this.inventory);
    }

    if (weaponResult.hitResult) {
      this.hud.flashHitMarker(weaponResult.hitResult.isHead);
      if (weaponResult.hitResult.type === 'player' && this.friendlyFire) {
        const target = this.remotePlayers.get(weaponResult.hitResult.peerId);
        target?.flashDamage();
        this.net.sendToPeer(weaponResult.hitResult.peerId, {
          kind: 'player_hit',
          damage: weaponResult.hitResult.damage,
          attackerName: this.net.localName,
          isHead: Boolean(weaponResult.hitResult.isHead),
          source: `${weaponResult.hitResult.weaponId?.toUpperCase() || 'Gun'} PvP`,
        });
      } else if (weaponResult.hitResult.type === 'pirate') {
        if (weaponResult.hitResult.killed) {
          this._onPirateKilled(
            weaponResult.hitResult.x,
            weaponResult.hitResult.z,
            weaponResult.hitResult.isHead
          );
        }
      } else if (weaponResult.hitResult.type === 'zombie') {
        if (this.net.mode === 'client' && weaponResult.hitResult.zombieNetId) {
          this._emitWorldAction('hit_zombie', {
            zombieNetId: weaponResult.hitResult.zombieNetId,
            damage: weaponResult.hitResult.damage,
            isHead: Boolean(weaponResult.hitResult.isHead),
            fromX: weaponResult.hitResult.fromX,
            fromZ: weaponResult.hitResult.fromZ,
          });
        } else if (weaponResult.hitResult.killed) {
          this._onZombieKilled(weaponResult.hitResult.x, weaponResult.hitResult.z, weaponResult.hitResult.isHead);
        }
      }
    }

    if (weaponResult.fenceHits?.length > 0) {
      for (const fh of weaponResult.fenceHits) {
        const fRes = this.world.damageFence(fh.fenceId, fh.damage);
        if (fRes?.damaged) {
          this.sound.playChopWood();
          this._emitWorldAction('damage_fence', { x: fh.x, z: fh.z, damage: fh.damage });
          if (fRes.destroyed) {
            this.hud.showBanner('🪵 Fence destroyed by gunfire!', 1300);
          }
        }
      }
    }

    // Zombie Horde Session update & attack (Host authoritative in Multiplayer)
    const zombieReach =
      this.drivingMode === 'tank'
        ? 2.65
        : this.drivingMode === 'tractor'
          ? 2.15
          : this.drivingMode === 'vehicle'
            ? 2.05
            : 1.65;

    let zResult;
    if (this.net.mode === 'client') {
      this.zombies.stepPuppets(dt, this.engine.camera.position, this.reducedMotion);
      this.hud.setKills(this.zombies.kills);
      this.hud.setWaveStatus(this.zombies.getSessionStatus());
      zResult = { playerDamage: 0 };
    } else {
      const remoteTargets = [];
      for (const rp of this.remotePlayers.values()) {
        if (!rp.dead) {
          remoteTargets.push({
            peerId: rp.peerId,
            pos: rp.mesh.position,
            reach: rp.drivingMode ? 2.1 : 1.65,
            dead: rp.dead,
          });
        }
      }
      zResult = this.zombies.update(
        dt,
        this.player.mesh.position,
        this.engine.camera.position,
        this.world,
        this.reducedMotion,
        zombieReach,
        remoteTargets
      );
      if (zResult.remotePlayerHits?.length > 0) {
        for (const rHit of zResult.remotePlayerHits) {
          this.net.sendToPeer(rHit.peerId, {
            kind: 'player_hit',
            damage: rHit.damage,
            source: rHit.blastTriggered ? 'Blast Zombie' : rHit.arrowHit ? 'Zombie Arrow' : 'Zombie',
            blastTriggered: Boolean(rHit.blastTriggered),
            arrowHit: Boolean(rHit.arrowHit),
          });
        }
      }
    }
    if (zResult.waveStarted) {
      this.hud.showBanner('🧟 ZOMBIE HORDE WAVE STARTED (2:00)! Guard your land & fences!', 3600);
    } else if (zResult.waveEnded) {
      this.hud.showBanner('☀️ Zombie Wave ended! Calm time until the next wave.', 2800);
    }
    if (zResult.fuseStarted) this.sound.playFuseHiss();
    if (zResult.arrowFired) this.sound.playArrowShoot();
    if (zResult.arrowHit) this.sound.playArrowHit();
    if (zResult.fenceHit) this.sound.playChopWood();
    if (zResult.fenceDestroyed) {
      this.hud.showBanner('⚠️ Zombies broke down one of your Wooden Fences!', 2200);
    }
    if (zResult.blastTriggered) {
      this.sound.playExplosion();
      if (!zResult.playerDamage) {
        this.hud.showBanner('💥 Blast Zombie exploded nearby!', 1400);
      }
    }
    this.hud.setWaveStatus(this.zombies.getSessionStatus());

    if (zResult.playerDamage > 0 && this.player.takeDamage(zResult.playerDamage)) {
      if (this.drivingMode) {
        const activeVeh =
          this.drivingMode === 'tractor'
            ? this.tractor
            : this.drivingMode === 'tank'
              ? this.tank
              : this.vehicle;
        activeVeh?.damageVehicle?.(this.drivingMode === 'tank' ? 2 : 3);
      }
      this.sound.playPlayerHurt();
      if (this.player.dead) {
        this.drivingMode = null;
        this.tractor.toolActive = false;
        this.sound.updateEngineSound(false);
        this.input.exitPointerLock();
        this.hud.setCrosshair({ visible: false });
        this._syncVitals();
        this.hud.setDead(true, 'You were eliminated by Zombies.');
        return;
      }
      const hitSrc = zResult.blastTriggered
        ? 'Blast Zombie Explosion!'
        : zResult.arrowHit
          ? 'Zombie Arrow Hit!'
          : this.drivingMode
            ? 'Zombie attacked your vehicle!'
            : 'Zombie Attack!';
      this.hud.showBanner(`-${zResult.playerDamage} HP (${hitSrc})`, 1300);
    }

    // Pirate Raid & Island Defence update
    if (this.pirates) {
      const pResult = this.pirates.update(dt, this.elapsed, {
        playerPos: this.player.mesh.position,
        world: this.world,
        storage: this.storage,
        farm: this.farm,
        devMetrics: this._getIslandDevMetrics(),
        attackRangeOverride: this.drivingMode ? zombieReach : 0,
        cameraPos: this.engine.camera.position,
        reducedMotion: this.reducedMotion,
      });

      if (pResult.cannonExplosion) {
        this.sound.playExplosion();
      }
      if (pResult.fenceHit) {
        this.sound.playChopWood();
      }
      if (pResult.fenceDestroyed) {
        this.hud.showBanner('🏴‍☠️ Pirates broke down a Wooden Fence!', 2200);
      }
      if (pResult.banners?.length > 0) {
        this.hud.showBanner(pResult.banners[pResult.banners.length - 1], 3400);
      }

      if (pResult.rewards) {
        const rw = pResult.rewards;
        if (rw.coins > 0) {
          this.coins += rw.coins;
          this.hud.setCoins(this.coins);
        }
        for (const [id, count] of Object.entries(rw.items || {})) {
          if (count > 0) {
            this.inventory.addItem(id, count);
          }
        }
        if (rw.blueprint) {
          this.hud.showBanner(`✨ Rare Blueprint Unlocked: ${rw.blueprint}!`, 3800);
        }
        this.sound.playPickup(true);
        this.hud.renderInventory(this.inventory);
        this.hud.setResources(this.inventory);
      }

      if (pResult.playerDamage > 0 && this.player.takeDamage(pResult.playerDamage)) {
        if (this.drivingMode) {
          const activeVeh =
            this.drivingMode === 'tractor'
              ? this.tractor
              : this.drivingMode === 'tank'
                ? this.tank
                : this.vehicle;
          activeVeh?.damageVehicle?.(this.drivingMode === 'tank' ? 2 : 3);
        }
        this.sound.playPlayerHurt();
        if (this.player.dead) {
          this.drivingMode = null;
          this.tractor.toolActive = false;
          this.sound.updateEngineSound(false);
          this.input.exitPointerLock();
          this.hud.setCrosshair({ visible: false });
          this._syncVitals();
          this.hud.setDead(true, 'You fell defending the island against Pirates.');
          return;
        }
        this.hud.showBanner(`-${pResult.playerDamage} HP (🏴‍☠️ Pirate Attack!)`, 1300);
      }

      this.hud.setPirateRaidStatus(this.pirates.getStatus());
      this.hud.updatePirateRadar({
        pos: this.player.mesh.position,
        yaw: this.moveYaw,
        world: this.world,
        farm: this.farm,
        zombies: this.zombies,
        markers: this.pirates.getRadarMarkers(),
      });
    }

    // Farm crop growth & harvest
    const farmResult = this.farm.update(
      dt,
      this.drivingMode ? null : this.player.mesh.position,
      this.reducedMotion
    );
    if (farmResult.newlyRipe > 0) {
      this.hud.showBanner('🌾 Farm crops are ripe! Walk over them to harvest.', 2200);
    }
    if (farmResult.harvested > 0) {
      this.inventory.addItem('crop', farmResult.harvested);
      this.sound.playHarvestCrop();
      this.hud.renderInventory(this.inventory);
      this.hud.setResources(this.inventory);
      this.hud.showBanner(`Harvested 🌾 Wheat x${farmResult.harvested} (Sell at Store for 🪙 22 each!)`, 2000);
    }

    // Update all placed Sand Collectors; auto-expand 1 tile & alert player upon completion
    for (const sc of this.sandCollectors) {
      const scRes = sc.update(dt, this.reducedMotion);
      if (scRes?.justFinished) {
        const expansion = sc.triggerExpand();
        if (expansion) {
          this.world.expandIsland(expansion);
          for (const other of this.sandCollectors) {
            other.placeOnShore(this.world);
          }
          this._emitWorldAction('expand_island', expansion);
          this.sound.playShopBuy();
          this.hud.showBanner(
            '🔔 ALERT: Sand Collector completed 1-tile island expansion! Pick it up (G) & relocate to expand another shore!',
            6000
          );
        }
      }
    }

    this.hud.setCrosshair({
      visible: Boolean(weaponId) && !freeLook,
      spreadRatio: weaponResult.spreadRatio,
      adsActive,
    });
    this._syncEquippedItem();

    // Advance world clock (1 in-game min/sec), atmosphere, market shift, & track vehicle hours
    this.worldClockMinutes += dt;
    const waveNow = this.zombies.getSessionStatus().phase === 'active' ? 1 : 0;
    this.stormBlend = THREE.MathUtils.lerp(this.stormBlend || 0, waveNow, Math.min(1, dt * 1.5));
    const sunDir = this.engine.setAtmosphere(this.elapsed, this.worldClockMinutes, this.stormBlend);
    this.world.setSunAtmosphere(sunDir, this.stormBlend);
    if (this.drivingMode) {
      this.driveSeconds += dt;
    }
    this.autoSaveTimer -= dt;
    if (this.autoSaveTimer <= 0) {
      this.autoSaveTimer = 12;
      this.saveActiveWorld({ silent: true });
    }
    const mRes = this.market.update(dt);
    if (mRes.changed) {
      const surgeNote =
        mRes.bestMultiplier >= 1.5
          ? `🔥 ${mRes.bestItem.toUpperCase()} SURGE (${mRes.bestMultiplier}x)!`
          : '';
      this.hud.showBanner(`📈 Market Updated! Wheat now 🪙 ${mRes.cropPrice} · ${surgeNote}`, 3500);
    }

    // Dynamic In-Vehicle FS25 HUD + Foot Sand-Collector Card
    this._syncEnvironmentHUD();
    const nearCollector = this._findNearSandCollector(this.player.mesh.position);
    this._syncTouchHUD(weaponId, toolId, placeableId, nearCollector, adsActive);
    if (this.drivingMode) {
      this.hud.setFarmHUD(null);
      this.hud.setInteractPrompt('');
      this._vehHudSyncTimer = (this._vehHudSyncTimer || 0) - dt;
      if (this._vehHudSyncTimer <= 0) {
        this._vehHudSyncTimer = 0.065;
        this.hud.setVehicleHUD(this._buildVehicleHudData());
      }
    } else if (nearCollector) {
      this.hud.setVehicleHUD(null);
      const pct = Math.round(nearCollector.sandProgress);
      const fuelPct = Math.round(nearCollector.fuel);
      this.hud.setFarmHUD({
        title: '🏗️ Sand Collector',
        badge: nearCollector.completed ? '1-Tile Done ✅' : `Fuel: ${fuelPct}% 🔥`,
        sub: nearCollector.completed
          ? 'Completed! Press G to Pick Up & Reposition elsewhere.'
          : fuelPct <= 0
            ? `Needs Wood Fuel (${pct}% Sand) — Press G to feed 🪵 Wood!`
            : `Dredging Ocean Sand: ${pct}% · Press G to add Wood`,
      });
    } else {
      this.hud.setVehicleHUD(null);
      this.hud.setFarmHUD(null);
    }

    // Foot Context prompts (hidden when driving since Vehicle HUD handles controls & status)
    if (this.drivingMode) {
      // Vehicle HUD shows controls, gauges, seeding info & alerts
    } else if (placeableId === 'fence') {
      this.hud.setInteractPrompt('🪵 Wooden Fence · Left Click Place Barrier · Right Click Reclaim');
    } else if (placeableId === 'sapling') {
      this.hud.setInteractPrompt('🌲 Pine Sapling · Left Click Plant on Grass to Regrow Tree');
    } else if (placeableId === 'decostone') {
      this.hud.setInteractPrompt('🪨 Decorative Stone · Left Click Place Boulder · Right Click Reclaim');
    } else if (placeableId === 'silo') {
      this.hud.setInteractPrompt('🏛️ Grain Silo · Left Click Place on Land · Right Click Move');
    } else if (placeableId === 'sandcollector') {
      this.hud.setInteractPrompt('🏗️ Sand Collector · Walk near Ocean Beach & Left Click to Deploy');
    } else if (nearCollector) {
      this.hud.setInteractPrompt(
        nearCollector.completed
          ? '✅ Work Complete! Press G to Pick Up & Move Sand Collector to New Shore'
          : nearCollector.fuel <= 0
            ? `🪵 Fuel Empty (${Math.round(nearCollector.sandProgress)}% Sand) — Press G to Feed Wood!`
            : `🏗️ Sand ${Math.round(nearCollector.sandProgress)}% · Fuel ${Math.round(nearCollector.fuel)}% — Press G to Add Wood`
      );
    } else if (this.storage.isNear(this.player.mesh.position)) {
      this.hud.setInteractPrompt(
        `🏛️ Press G to Open Farm Grain Silo (${this.storage.getTotalStored()}/${this.storage.capacity} stored · Wheat 🪙 ${this.market.getPrice('crop')})`
      );
    } else if (this.world.isNearAlarmBell(this.player.mesh.position)) {
      this.hud.setInteractPrompt('🔔 Press G to Ring Village Alarm Bell & Scout Ocean');
    } else if (this.world.isNearStore(this.player.mesh.position)) {
      this.hud.setInteractPrompt('🏪 Press G to Open Supply Store');
    } else if (this.tractor?.isNear(this.player.mesh.position)) {
      this.hud.setInteractPrompt('🚜 Press F to Drive Vintage Tractor');
    } else if (this.tank?.isNear(this.player.mesh.position)) {
      this.hud.setInteractPrompt('🛡️ Press F to Command Armored Tank');
    } else if (this.vehicle?.isNear(this.player.mesh.position)) {
      this.hud.setInteractPrompt('🚙 Press F to Drive Off-Road Buggy');
    } else if (this.world.isInLava(this.player.mesh.position)) {
      this.hud.setInteractPrompt('🔥 MOLTEN LAVA HAZARD — Step back or burn!');
      const activeVeh =
        this.drivingMode === 'tractor'
          ? this.tractor
          : this.drivingMode === 'tank'
            ? this.tank
            : this.vehicle;
      const hazard = this.survival.stepEnvironmentHazards(this.player, dt, {
        inLava: true,
        activeVehicle: activeVeh,
        drivingMode: this.drivingMode,
      });
      if (hazard.damaged) {
        this.sound.playPlayerHurt();
        if (hazard.died) {
          this.drivingMode = null;
          this.tractor.toolActive = false;
          this.sound.updateEngineSound(false);
          this.input.exitPointerLock();
          this.hud.setCrosshair({ visible: false });
          this._syncVitals();
          this.hud.setDead(true, 'You burned in molten volcanic lava.');
          return;
        }
        this.hud.showBanner('-16 HP (🔥 Molten Lava Burn!)', 1100);
      }
    } else if (this.world.isInWater(this.player.mesh.position)) {
      this.survival.stepEnvironmentHazards(this.player, dt, { inWater: true });
      this.hud.setInteractPrompt('💧 Oasis Water Pool (+2.5 HP/s cooling)');
    } else if (this.player.underwater) {
      this.hud.setInteractPrompt(
        this.player.oxygen <= 0
          ? '⚠️ OUT OF OXYGEN — Swim up (Space) or return to shore!'
          : '🌊 Underwater — Hold Space to swim up for Oxygen'
      );
    } else {
      this.hud.setInteractPrompt('');
    }

    this._syncVitals();

    const collectedDrops = this.world.update(
      dt,
      this.elapsed,
      this.player.mesh.position,
      this.reducedMotion,
      this.engine.camera.position
    );
    if (collectedDrops.length > 0) {
      for (const drop of collectedDrops) {
        if (drop.uid) this._emitWorldAction('collect_drop', { uid: drop.uid });
        if (drop.id === 'coin') {
          this.coins += drop.count;
          this.sound.playPickup(true);
          this.hud.setCoins(this.coins);
          this.hud.showBanner(`+🪙 ${drop.count} Coins`, 1200);
        } else {
          this.inventory.addItem(drop.id, drop.count);
          this.sound.playPickup(drop.id === 'gold');
          this.hud.renderInventory(this.inventory);
          this.hud.setResources(this.inventory);
          this.hud.showBanner(`+${drop.count} ${drop.id.toUpperCase()}`, 1200);
        }
      }
    }
  }

  _updatePlaceables(placeableId, freeLook) {
    if (!placeableId || this.drivingMode) {
      this.placePreview.visible = false;
      return;
    }

    const pos = this.player.mesh.position;
    const tx = pos.x - Math.sin(this.moveYaw) * 2.6;
    const tz = pos.z - Math.cos(this.moveYaw) * 2.6;

    if (placeableId === 'fence') {
      const valid = this.world.canPlaceFenceAt(tx, tz);
      const floorY = this.world.getFloorY(tx, tz);
      this.placePreview.visible = true;
      this.placePreview.scale.set(1, 1, 1);
      this.placePreview.position.set(tx, floorY + 0.65, tz);
      this.placePreview.rotation.set(0, this.moveYaw, 0);
      this.placePreview.material.color.setHex(valid ? 0x22c55e : 0xef4444);

      if (!freeLook && this.placeCooldown <= 0) {
        if (this.input.isFiring()) {
          this.placeCooldown = 0.28;
          if (valid && this.world.placeFence(tx, tz, this.moveYaw)) {
            this.inventory.consumeItem('fence', 1);
            this.sound.playChopWood();
            this.hud.renderInventory(this.inventory);
            this._syncEquippedItem();
            this._emitWorldAction('place_fence', { x: tx, z: tz, yaw: this.moveYaw });
            this.hud.showBanner('🪵 Wooden Fence placed to block Zombies!', 1400);
          } else {
            this.hud.showBanner('Cannot place Fence here (stay on island land).', 1300);
          }
        } else if (this.input.isAiming()) {
          this.placeCooldown = 0.28;
          if (this.world.removeNearestFence(pos, 4.5)) {
            this.inventory.addItem('fence', 1);
            this.sound.playClick(520, 0.05);
            this.hud.renderInventory(this.inventory);
            this._emitWorldAction('remove_fence', { x: pos.x, z: pos.z });
            this.hud.showBanner('Reclaimed 🪵 Wooden Fence into inventory.', 1400);
          }
        }
      }
      return;
    }

    if (placeableId === 'silo') {
      const valid = this.world.canPlacePropAt(tx, tz);
      const floorY = this.world.getFloorY(tx, tz);
      this.placePreview.visible = true;
      this.placePreview.scale.set(1.25, 1.35, 3.8);
      this.placePreview.position.set(tx, floorY + 0.9, tz);
      this.placePreview.rotation.set(0, this.moveYaw, 0);
      this.placePreview.material.color.setHex(valid ? 0x22c55e : 0xef4444);

      if (!freeLook && this.placeCooldown <= 0) {
        if (this.input.isFiring()) {
          this.placeCooldown = 0.32;
          if (valid && this.world.placeSilo(tx, tz, this.moveYaw)) {
            this.storage.setLocations(this.world.silos);
            this.inventory.consumeItem('silo', 1);
            this.sound.playShopBuy();
            this.hud.renderInventory(this.inventory);
            this._syncEquippedItem();
            this._emitWorldAction('place_silo', { x: tx, z: tz, yaw: this.moveYaw });
            this.hud.showBanner('🏛️ Grain Silo placed! Press G near it to store items.', 2200);
          } else {
            this.hud.showBanner('Cannot place Grain Silo here (stay on open island land).', 1400);
          }
        } else if (this.input.isAiming()) {
          this.placeCooldown = 0.32;
          this.pickupNearestSilo();
        }
      }
      return;
    }

    if (placeableId === 'sandcollector') {
      const angle = Math.atan2(tz, tx);
      const coastR = this.world.getCoastRadiusAt(angle);
      const radDist = Math.hypot(tx, tz);
      const valid = Math.abs(radDist - coastR) <= 4.8;
      const sx = Math.cos(angle) * (coastR + 0.35);
      const sz = Math.sin(angle) * (coastR + 0.35);
      const shoreY = Math.max(-0.15, this.world.getFloorY(sx, sz));

      this.placePreview.visible = true;
      this.placePreview.scale.set(0.85, 1.15, 7.2);
      this.placePreview.position.set(sx, shoreY + 0.75, sz);
      this.placePreview.rotation.set(0, Math.atan2(-Math.cos(angle), -Math.sin(angle)), 0);
      this.placePreview.material.color.setHex(valid ? 0x22c55e : 0xef4444);

      if (!freeLook && this.input.isFiring() && this.placeCooldown <= 0) {
        this.placeCooldown = 0.35;
        if (!valid) {
          this.hud.showBanner('Walk near the Ocean shore/beach to deploy the Sand Collector!', 1800);
          return;
        }
        const collector = new SandCollector(angle, this.assets.clone('sandCollector'));
        collector.placeOnShore(this.world);
        this.engine.scene.add(collector.mesh);
        this.sandCollectors.push(collector);
        this.inventory.consumeItem('sandcollector', 1);
        this.sound.playShopBuy();
        this.hud.renderInventory(this.inventory);
        this._syncEquippedItem();
        this._emitWorldAction('place_collector', { angle });
        this.hud.showBanner('🏗️ Sand Collector deployed at ocean! Press G with 🪵 Wood to fuel it.', 3000);
      }
      return;
    }

    if (placeableId === 'sapling') {
      const valid = this.world.canPlacePropAt(tx, tz);
      const floorY = this.world.getFloorY(tx, tz);
      this.placePreview.visible = true;
      this.placePreview.scale.set(0.45, 0.75, 2.8);
      this.placePreview.position.set(tx, floorY + 0.5, tz);
      this.placePreview.rotation.set(0, 0, 0);
      this.placePreview.material.color.setHex(valid ? 0x22c55e : 0xef4444);

      if (!freeLook && this.input.isFiring() && this.placeCooldown <= 0) {
        this.placeCooldown = 0.28;
        if (valid && this.world.plantSapling(tx, tz)) {
          this.inventory.consumeItem('sapling', 1);
          this.sound.playPickup(false);
          this.hud.renderInventory(this.inventory);
          this._syncEquippedItem();
          this._emitWorldAction('plant_sapling', { x: tx, z: tz });
          this.hud.showBanner('🌲 Pine Sapling planted! It will grow into a full tree.', 1800);
        } else {
          this.hud.showBanner('Cannot plant Sapling here (stay on island grass).', 1400);
        }
      }
      return;
    }

    if (placeableId === 'decostone') {
      const valid = this.world.canPlacePropAt(tx, tz);
      const floorY = this.world.getFloorY(tx, tz);
      this.placePreview.visible = true;
      this.placePreview.scale.set(0.65, 0.85, 4.2);
      this.placePreview.position.set(tx, floorY + 0.55, tz);
      this.placePreview.rotation.set(0, this.moveYaw, 0);
      this.placePreview.material.color.setHex(valid ? 0x22c55e : 0xef4444);

      if (!freeLook && this.placeCooldown <= 0) {
        if (this.input.isFiring()) {
          this.placeCooldown = 0.28;
          if (valid && this.world.placeDecoStone(tx, tz)) {
            this.inventory.consumeItem('decostone', 1);
            this.sound.playMineStone(false);
            this.hud.renderInventory(this.inventory);
            this._syncEquippedItem();
            this._emitWorldAction('place_stone', { x: tx, z: tz });
            this.hud.showBanner('🪨 Decorative Stone placed!', 1400);
          } else {
            this.hud.showBanner('Cannot place Decorative Stone here.', 1300);
          }
        } else if (this.input.isAiming()) {
          this.placeCooldown = 0.28;
          if (this.world.removeNearestDecoStone(pos, 4.5)) {
            this.inventory.addItem('decostone', 1);
            this.sound.playClick(520, 0.05);
            this.hud.renderInventory(this.inventory);
            this._emitWorldAction('remove_stone', { x: pos.x, z: pos.z });
            this.hud.showBanner('Reclaimed 🪨 Decorative Stone into inventory.', 1400);
          }
        }
      }
    }
  }

  _computeEnvDisplay() {
    const totalMins = Math.floor(this.worldClockMinutes);
    const day = Math.floor(totalMins / 1440) + 1;
    const minsOfDay = totalMins % 1440;
    const hh = String(Math.floor(minsOfDay / 60)).padStart(2, '0');
    const mm = String(minsOfDay % 60).padStart(2, '0');
    const clockStr = `${hh}:${mm}`;
    const dateStr = `Aug ${day}`;

    const waveStatus = this.zombies.getSessionStatus();
    const waveActive = waveStatus.phase === 'active';
    const hour = minsOfDay / 60;
    const solarTemp = Math.round(18 + Math.max(0, Math.sin(((hour - 6) / 14) * Math.PI)) * 9);
    const weatherIcon = waveActive ? '⛈️' : hour >= 18 || hour < 6 ? '🌤️' : '☀️';
    const weatherText = waveActive
      ? `Storm ${solarTemp - 3}°C`
      : hour >= 17.5
        ? `Evening ${solarTemp}°C`
        : `Clear ${solarTemp}°C`;
    const weatherLabel = waveActive
      ? `Horde Storm · ${solarTemp - 3}°C`
      : hour >= 17.5
        ? `Evening · ${solarTemp}°C`
        : `Clear · ${solarTemp}°C`;

    return { clockStr, dateStr, weatherIcon, weatherText, weatherLabel, waveStatus, waveActive };
  }

  _syncEnvironmentHUD() {
    const { clockStr, dateStr, weatherIcon, weatherText } = this._computeEnvDisplay();
    this.hud.setEnvironment({ weatherIcon, weatherText, clockStr, dateStr });
  }

  _buildVehicleHudData() {
    const { clockStr, dateStr, weatherIcon, weatherLabel, waveStatus, waveActive } = this._computeEnvDisplay();

    const { forward } = this.input.getMoveAxes();
    const handbrake = this.input.isDown('Space');
    const fStats = this.farm.getStats();
    const fieldProgressPct =
      fStats.total > 0 ? Math.round(((fStats.ripe + fStats.growing * 0.5) / fStats.total) * 100) : 0;

    const base = {
      mode: this.drivingMode,
      clockStr,
      dateStr,
      weatherIcon,
      weatherLabel,
      coins: this.coins,
      waveActive,
      throttle: forward !== 0,
      handbrake,
      driveSeconds: this.driveSeconds,
      world: this.world,
      farm: this.farm,
      zombies: this.zombies,
      pirateMarkers: this.pirates?.getRadarMarkers?.() || [],
    };

    if (this.drivingMode === 'tractor') {
      const eq = this.tractor.attachedEquipment;
      const nearEq = !eq ? this._findNearEquipment() : null;
      const fuelPct = (this.tractor.fuel / Math.max(1, this.tractor.maxFuel)) * 100;
      let equipIcon = '🚜';
      let equipName = 'Vintage Tractor';
      let equipState = 'No Implement Attached';
      let equipStateClass = 'is-warn';
      let equipBarPct = 100;
      let equipRows = [
        ['Hitch Status', 'Empty (Press T near tool)'],
        ['Field 1 Progress', `${fieldProgressPct}% (${fStats.ripe}/${fStats.total} ripe)`, fStats.ripe > 0],
        ['Diesel Fuel', `${Math.round(this.tractor.fuel)} / ${this.tractor.maxFuel} L`, fuelPct > 25],
      ];

      let alert2Title = 'No Tool';
      let alert2Sub = nearEq ? `Press T to attach ${nearEq.name}` : 'Drive near farm tool';
      let alert3Title = waveActive ? `Zombie Wave ${waveStatus.waveNumber}!` : '';
      let alert3Sub = waveActive ? `${waveStatus.aliveCount} zombies active` : '';

      if (eq) {
        const workingNow = this.tractor.toolActive && Math.abs(this.tractor.speed) > 0.25;
        if (eq.type === 'seeder') {
          const pct = Math.round((eq.supply / eq.maxSupply) * 100);
          equipIcon = '🌱';
          equipName = 'Seed Drill';
          equipState =
            eq.supply <= 0
              ? 'Seeds Empty — Press R'
              : workingNow
                ? 'Seeding'
                : this.tractor.toolActive
                  ? 'Active (Drive to Plant)'
                  : 'Standby (Press N)';
          equipStateClass = eq.supply <= 0 ? 'is-empty' : workingNow ? '' : 'is-warn';
          equipBarPct = pct;
          equipRows = [
            ['Seed Level', `${pct}%`, pct > 20],
            ['Remaining Seed', `${eq.supply} / ${eq.maxSupply} plots`, eq.supply > 3],
            ['Working Width', '1.15 m'],
            ['Seed Rate', '180 kg/ha · 1/tile'],
            ['Field 1 Progress', `${fieldProgressPct}% (${fStats.tilled} tilled · ${fStats.growing} grow)`],
          ];
          alert2Title = eq.name;
          alert2Sub = workingNow ? 'Seeding...' : this.tractor.toolActive ? 'Ready (Drive)' : 'Paused (N)';
          if (eq.supply <= 4) {
            alert3Title = eq.supply === 0 ? 'Seed Hopper Empty' : 'Seeds Low';
            alert3Sub = 'Press R with Wheat Seeds to refill';
          }
        } else if (eq.type === 'pump') {
          const pct = Math.round((eq.supply / eq.maxSupply) * 100);
          equipIcon = '💧';
          equipName = 'Water Sprayer';
          equipState =
            eq.supply <= 0
              ? 'Water Empty — Refill (R)'
              : workingNow
                ? 'Irrigating'
                : this.tractor.toolActive
                  ? 'Active (Drive to Spray)'
                  : 'Standby (Press N)';
          equipStateClass = eq.supply <= 0 ? 'is-empty' : workingNow ? '' : 'is-warn';
          equipBarPct = pct;
          equipRows = [
            ['Water Level', `${pct}%`, pct > 20],
            ['Remaining Water', `${eq.supply} / ${eq.maxSupply} plots`, eq.supply > 3],
            ['Working Width', '1.15 m'],
            ['Spray Rate', '1 unit / tile'],
            ['Farm Plots', `${fStats.growing} growing · ${fStats.ripe} ripe`],
          ];
          alert2Title = eq.name;
          alert2Sub = workingNow ? 'Spraying...' : this.tractor.toolActive ? 'Ready (Drive)' : 'Paused (N)';
          if (eq.supply <= 4) {
            alert3Title = eq.supply === 0 ? 'Water Tank Empty' : 'Water Low';
            alert3Sub = 'Refill at Oasis Pool / Ocean (R)';
          }
        } else if (eq.type === 'trailer') {
          const pct = Math.round((eq.supply / eq.maxSupply) * 100);
          const cropPrice = this.market.getPrice('crop');
          const trolleyUnit = Math.round(cropPrice * 1.1);
          const estValue = eq.supply * trolleyUnit;
          const nearStore = this.world.isNearStore(this.tractor.mesh.position, 3.2);
          const nearSilo = this.storage.isNear(this.tractor.mesh.position, 5.5);

          equipIcon = '🛺';
          equipName = 'Crop Trolley';
          equipState = nearStore && eq.supply > 0
            ? 'At Store — Press G to Sell!'
            : workingNow
              ? 'Auto-Harvesting Ripe Wheat'
              : `Hauling (${eq.supply}/${eq.maxSupply})`;
          equipStateClass = eq.supply === 0 ? 'is-warn' : '';
          equipBarPct = pct;
          equipRows = [
            ['Cargo Fill', `${pct}% (${eq.supply}/${eq.maxSupply})`, eq.supply > 0],
            ['Market Price', `🪙 ${trolleyUnit}/crop (+10%)`],
            ['Cargo Value', `🪙 ${estValue}`, estValue > 0],
            ['Actions', 'R Load Silo/Bag · G Sell Store'],
          ];
          if (nearStore && eq.supply > 0) {
            alert3Title = `Sell ${eq.supply} Wheat (+🪙 ${estValue})`;
            alert3Sub = 'Press G to unload & sell at Store!';
          } else if (nearSilo && this.storage.getCount('crop') > 0 && eq.supply < eq.maxSupply) {
            alert3Title = `Silo Has ${this.storage.getCount('crop')} Wheat`;
            alert3Sub = 'Press R or G to load Trolley!';
          }
        } else {
          equipIcon = this.plowRestoreMode ? '🌱' : '🌾';
          equipName = 'Tractor Plow';
          equipState = workingNow
            ? this.plowRestoreMode
              ? 'Restoring Grass'
              : 'Plowing Furrows'
            : this.tractor.toolActive
              ? this.plowRestoreMode
                ? 'Grass Undo (Drive over plow)'
                : 'Lowered (Drive to Till)'
              : 'Raised (Press N)';
          equipStateClass = workingNow ? '' : 'is-warn';
          equipBarPct = 100;
          equipRows = [
            ['Plow Mode (G)', this.plowRestoreMode ? '🌱 Restore Grass' : '🌾 Plow Soil', this.plowRestoreMode],
            ['Undo Tile', 'Press X anywhere'],
            ['Working Width', '1.15 m (3 Shares)'],
            ['Tilled Plots', `${fStats.tilled} plots`],
            ['Total Farm Area', `${fStats.total} plots`, true],
          ];
          alert2Title = eq.name;
          alert2Sub = workingNow
            ? this.plowRestoreMode
              ? 'Restoring grass...'
              : 'Tilling soil...'
            : this.tractor.toolActive
              ? 'Ready (Drive)'
              : 'Raised (N)';
        }
      }

      if (!alert3Title && fuelPct <= 20) {
        alert3Title = 'Fuel Low';
        alert3Sub = 'Drive to Red Fuel Pump near Parking';
      } else if (!alert3Title && this.tractor.health <= 25) {
        alert3Title = 'Tractor Damaged';
        alert3Sub = 'Drive to Blue Repair Box near Parking';
      }

      const healthPct = (this.tractor.health / Math.max(1, this.tractor.maxHealth)) * 100;
      return {
        ...base,
        attachedType: eq?.type || null,
        speedMs: this.tractor.speed,
        maxSpeedMs: this.tractor.maxRoadSpeed,
        fuelPct,
        healthPct,
        gearLabel: this.tractor.getGearLabel(this.input),
        pos: this.tractor.mesh.position,
        yaw: this.tractor.yaw,
        equipIcon,
        equipName,
        equipState,
        equipStateClass,
        equipBarPct,
        equipRows: [...equipRows, ['Vehicle Health', `${Math.round(healthPct)}%`, healthPct > 30]],
        alert1Title: nearEq ? `Press T to Attach ${nearEq.name}` : '',
        alert1Sub: nearEq ? 'Hitch tool to tractor' : '',
        alert3Title,
        alert3Sub,
      };
    }

    if (this.drivingMode === 'tank') {
      const tankHpPct = (this.tank.health / Math.max(1, this.tank.maxHealth)) * 100;
      return {
        ...base,
        speedMs: this.tank.speed,
        maxSpeedMs: this.tank.maxForwardSpeed,
        fuelPct: this.tank.fuel,
        healthPct: tankHpPct,
        gearLabel: 'Armored Treads',
        pos: this.tank.mesh.position,
        yaw: this.tank.yaw,
        equipIcon: '🛡️',
        equipName: 'Armored Tank',
        equipState: '120mm Cannon Ready',
        equipStateClass: '',
        equipBarPct: 100,
        equipRows: [
          ['Main Gun', '120mm HE (120 DMG)', true],
          ['Ammunition', 'Unlimited HE'],
          ['Diesel Fuel', `${Math.round(this.tank.fuel)}%`, this.tank.fuel > 25],
          ['Armor Integrity', `${Math.round(tankHpPct)}%`, tankHpPct > 30],
        ],
        alert1Title: '',
        alert1Sub: '',
        alert3Title: waveActive
          ? `Wave ${waveStatus.waveNumber} Active`
          : this.tank.fuel <= 20
            ? 'Fuel Low'
            : tankHpPct <= 25
              ? 'Armor Damaged'
              : '',
        alert3Sub: waveActive
          ? `${waveStatus.aliveCount} zombies nearby`
          : tankHpPct <= 25
            ? 'Drive to Blue Repair Box near Store'
            : 'Drive to Fuel Pump near Store',
      };
    }

    const buggyHpPct = (this.vehicle.health / Math.max(1, this.vehicle.maxHealth)) * 100;
    return {
      ...base,
      speedMs: this.vehicle.speed,
      maxSpeedMs: this.vehicle.maxForwardSpeed,
      fuelPct: this.vehicle.fuel,
      healthPct: buggyHpPct,
      gearLabel: 'Off-Road 4x4',
      pos: this.vehicle.mesh.position,
      yaw: this.vehicle.yaw,
      equipIcon: '🚙',
      equipName: 'Off-Road Buggy',
      equipState: 'All-Terrain Drive',
      equipStateClass: '',
      equipBarPct: 100,
      equipRows: [
        ['Drivetrain', '4x4 Off-Road'],
        ['Top Speed', `${Math.round(this.vehicle.maxForwardSpeed * 3.6)} km/h`, true],
        ['Diesel Fuel', `${Math.round(this.vehicle.fuel)}%`, this.vehicle.fuel > 25],
        ['Vehicle Health', `${Math.round(buggyHpPct)}%`, buggyHpPct > 30],
      ],
      alert1Title: '',
      alert1Sub: '',
      alert3Title: waveActive
        ? `Wave ${waveStatus.waveNumber} Active`
        : this.vehicle.fuel <= 20
          ? 'Fuel Low'
          : buggyHpPct <= 25
            ? 'Buggy Damaged'
            : '',
      alert3Sub: waveActive
        ? `${waveStatus.aliveCount} zombies nearby`
        : buggyHpPct <= 25
          ? 'Drive to Blue Repair Box near Store'
          : 'Drive to Fuel Pump near Store',
    };
  }

  _pushEnemiesFromVehicle(veh, pushRadius = 2.2) {
    if (!veh || Math.abs(veh.speed) < 0.35) return;
    const vehPos = veh.mesh.position;
    const minDistSq = pushRadius * pushRadius;
    const pushList = (arr) => {
      if (!arr) return;
      for (const enemy of arr) {
        if (enemy.dead) continue;
        const dx = enemy.mesh.position.x - vehPos.x;
        const dz = enemy.mesh.position.z - vehPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < minDistSq) {
          const d = Math.sqrt(dSq);
          const nx = d > 1e-4 ? dx / d : -Math.sin(veh.yaw || 0);
          const nz = d > 1e-4 ? dz / d : -Math.cos(veh.yaw || 0);
          enemy.mesh.position.x = vehPos.x + nx * (pushRadius + 0.08);
          enemy.mesh.position.z = vehPos.z + nz * (pushRadius + 0.08);
        }
      }
    };
    pushList(this.zombies?.zombies);
    pushList(this.pirates?.pirates);
  }

  _checkVehicleZombieImpact(veh, dmg, minSpeed = 3.8, selfDamage = 3) {
    if (!veh || Math.abs(veh.speed) < minSpeed) return;
    const vehPos = veh.mesh.position;

    for (const z of this.zombies.zombies) {
      if (z.dead) continue;
      const dx = z.mesh.position.x - vehPos.x;
      const dz = z.mesh.position.z - vehPos.z;
      if (dx * dx + dz * dz <= 2.3 * 2.3) {
        const canDamageVeh = this.elapsed - (z._lastVehHitAt ?? -9) >= 0.55;
        const res = z.takeDamage(dmg, false, vehPos);
        if (res && canDamageVeh) {
          z._lastVehHitAt = this.elapsed;
          veh.damageVehicle?.(selfDamage);
        }
        if (res?.killed) {
          this.sound.playZombieDeath();
          this._onZombieKilled(z.mesh.position.x, z.mesh.position.z, false);
        } else if (res) {
          this.sound.playZombieHit();
        }
      }
    }

    if (this.pirates) {
      for (const p of this.pirates.pirates) {
        if (p.dead) continue;
        const dx = p.mesh.position.x - vehPos.x;
        const dz = p.mesh.position.z - vehPos.z;
        if (dx * dx + dz * dz <= 2.3 * 2.3) {
          const canDamageVeh = this.elapsed - (p._lastVehHitAt ?? -9) >= 0.55;
          const res = p.takeDamage(dmg, false, vehPos);
          if (res && canDamageVeh) {
            p._lastVehHitAt = this.elapsed;
            veh.damageVehicle?.(selfDamage);
          }
          if (res?.killed) {
            this.sound.playZombieDeath();
            this._onPirateKilled(p.mesh.position.x, p.mesh.position.z, false);
          } else if (res) {
            this.sound.playZombieHit();
          }
        }
      }
    }
  }

  _handleToolAction(toolId) {
    const pos = this.player.mesh.position;
    const node = this.world.findHarvestableNear(pos, toolId, 3.3);
    if (node) {
      if (node.type === 'tree') {
        this.sound.playChopWood();
        this.weapons.spawnSparks(new THREE.Vector3(node.x, node.y + 1.0, node.z), 0x8b5a2b);
      } else {
        this.sound.playMineStone(node.type === 'gold');
        this.weapons.spawnSparks(
          new THREE.Vector3(node.x, node.y + 0.6, node.z),
          node.type === 'gold' ? 0xfacc15 : 0x94a3b8
        );
      }

      const res = node.hit(25);
      this._emitWorldAction('hit_node', { x: node.x, z: node.z, damage: 25 });
      if (res?.destroyed) {
        const d1 = this.world.spawnDrop(res.dropId, res.dropCount, res.x, res.z);
        this._emitWorldAction('spawn_drop', { uid: d1.uid, itemId: res.dropId, count: res.dropCount, x: res.x, z: res.z });
        if (res.saplingCount > 0) {
          const d2 = this.world.spawnDrop('sapling', res.saplingCount, res.x + 0.45, res.z - 0.35);
          this._emitWorldAction('spawn_drop', { uid: d2.uid, itemId: 'sapling', count: res.saplingCount, x: res.x + 0.45, z: res.z - 0.35 });
          this.hud.showBanner(`Harvested ${res.dropId} + ${res.saplingCount} Sapling(s)!`, 1800);
        } else {
          this.hud.showBanner(`Harvested ${res.dropId}! Pick up the drop.`, 1400);
        }
      }
      return;
    }

    const nearFence = this.world.findNearestFence(pos, 3.2);
    if (nearFence) {
      const dmg = toolId === 'axe' ? 50 : 30;
      this.sound.playChopWood();
      this.weapons.spawnSparks(new THREE.Vector3(nearFence.x, 0.7, nearFence.z), 0x8b5a2b);
      const fRes = this.world.damageFence(nearFence.id, dmg);
      this._emitWorldAction('damage_fence', { x: nearFence.x, z: nearFence.z, damage: dmg });
      if (fRes?.destroyed) {
        const df = this.world.spawnDrop('wood', 1, nearFence.x, nearFence.z);
        this._emitWorldAction('spawn_drop', { uid: df.uid, itemId: 'wood', count: 1, x: nearFence.x, z: nearFence.z });
        this.hud.showBanner('🪵 Broke Wooden Fence!', 1400);
      }
      return;
    }

    if (this.friendlyFire && this.net.mode !== 'solo') {
      for (const rp of this.remotePlayers.values()) {
        if (rp.dead || rp.drivingMode) continue;
        const dx = rp.mesh.position.x - pos.x;
        const dz = rp.mesh.position.z - pos.z;
        if (dx * dx + dz * dz <= 2.4 * 2.4) {
          this.hud.flashHitMarker(false);
          rp.flashDamage();
          this.net.sendToPeer(rp.peerId, {
            kind: 'player_hit',
            damage: 22,
            attackerName: this.net.localName,
            source: toolId === 'axe' ? 'Axe Melee' : 'Pickaxe Melee',
          });
          return;
        }
      }
    }

    for (const z of this.zombies.zombies) {
      if (z.dead) continue;
      const dx = z.mesh.position.x - pos.x;
      const dz = z.mesh.position.z - pos.z;
      if (dx * dx + dz * dz <= 2.5 * 2.5) {
        if (this.net.mode === 'client' && z.netId) {
          this.hud.flashHitMarker(false);
          this._emitWorldAction('hit_zombie', {
            zombieNetId: z.netId,
            damage: 30,
            isHead: false,
            fromX: pos.x,
            fromZ: pos.z,
          });
        } else {
          const res = z.takeDamage(30, false, pos);
          if (res) {
            this.hud.flashHitMarker(false);
            if (res.killed) {
              this.sound.playZombieDeath();
              this._onZombieKilled(z.mesh.position.x, z.mesh.position.z, false);
            } else {
              this.sound.playZombieHit();
            }
          }
        }
        break;
      }
    }

    if (this.pirates) {
      const nearPirate = this.pirates.findNearestPirate(pos, 2.5);
      if (nearPirate) {
        const res = nearPirate.takeDamage(30, false, pos);
        if (res) {
          this.hud.flashHitMarker(false);
          if (res.killed) {
            this.sound.playZombieDeath();
            this._onPirateKilled(nearPirate.mesh.position.x, nearPirate.mesh.position.z, false);
          } else {
            this.sound.playZombieHit();
          }
        }
      }
    }
  }

  _getIslandDevMetrics() {
    return {
      coins: this.coins,
      storedTotal: this.storage?.getTotalStored() || 0,
      defenseCount: (this.world?.fences?.length || 0) + 1,
      hasWatchtower: true,
      hasTank: Boolean(this.tank?.owned),
      hasRifle: this.inventory.getItemCount('rifle') > 0,
    };
  }

  _onPirateKilled(x, z, isHead) {
    this.hud.setKills((this.zombies?.kills || 0) + (this.pirates?.pirateKills || 0));
    const cCount = isHead ? 35 : 25;
    const dCoin = this.world.spawnDrop('coin', cCount, x, z);
    this._emitWorldAction('spawn_drop', { uid: dCoin.uid, itemId: 'coin', count: cCount, x, z });
  }

  _onZombieKilled(x, z, isHead) {
    this.zombies.kills += 1;
    this.hud.setKills(this.zombies.kills);
    const cCount = isHead ? 30 : 20;
    const dCoin = this.world.spawnDrop('coin', cCount, x, z);
    this._emitWorldAction('spawn_drop', { uid: dCoin.uid, itemId: 'coin', count: cCount, x, z });
    if (Math.random() < 0.35) {
      const dGold = this.world.spawnDrop('gold', 1, x + 0.5, z + 0.5);
      this._emitWorldAction('spawn_drop', { uid: dGold.uid, itemId: 'gold', count: 1, x: x + 0.5, z: z + 0.5 });
    }
  }

  _getEquippedWeaponId() {
    if (this.drivingMode === 'tank') return 'tank';
    if (this.drivingMode) return null;
    return this.inventory.getSelectedItem()?.meta?.weaponId || null;
  }

  _getEquippedToolId() {
    if (this.drivingMode) return null;
    return this.inventory.getSelectedItem()?.meta?.toolId || null;
  }

  _getEquippedPlaceableId() {
    if (this.drivingMode) return null;
    return this.inventory.getSelectedItem()?.meta?.placeable || null;
  }

  _syncEquippedItem() {
    const weaponId = this._getEquippedWeaponId();
    const toolId = this._getEquippedToolId();
    if (this.player) {
      this.player.setEquippedWeapon(this.drivingMode ? null : weaponId || toolId);
    }
    if (!weaponId || this.drivingMode) {
      this.hud.setWeaponHUD(null);
      return;
    }

    const spec = this.weapons.getWeaponSpec(weaponId);
    const state = this.weapons.getWeaponState(weaponId);
    const reloading = this.weapons.reloadingWeaponId === weaponId;
    const reloadProgress = reloading
      ? 1 - Math.max(0, this.weapons.reloadTimer) / spec.reloadTime
      : 0;

    this.hud.setWeaponHUD({
      name: spec.name,
      mode: state.mode,
      canToggleMode: spec.modes.length > 1,
      mag: spec.infiniteAmmo ? '∞' : state.mag,
      magSize: spec.magSize,
      reserve: spec.infiniteAmmo ? '∞' : this.inventory.getItemCount(spec.ammoId),
      ammoLabel: spec.ammoLabel,
      reloading,
      reloadProgress,
    });
  }

  _updateCamera(dt, adsActive = false, hasWeapon = false) {
    const followTarget =
      this.drivingMode === 'tank'
        ? this.tank.mesh.position
        : this.drivingMode === 'tractor'
          ? this.tractor.mesh.position
          : this.drivingMode === 'vehicle'
            ? this.vehicle.mesh.position
            : this.player.mesh.position;

    const { camUnderwater } = this.cameraController.updateView(dt, {
      camera: this.engine.camera,
      followTarget,
      drivingMode: this.drivingMode,
      adsActive,
      hasWeapon,
      baseFov: this.settingsManager?.data?.graphics?.fov || 60,
      reducedMotion: this.reducedMotion,
      getFloorY: this.world ? (x, z) => this.world.getFloorY(x, z) : null,
      playerUnderwater: Boolean(this.player?.underwater),
    });
    this.hud.setUnderwater(camUnderwater);
  }

  get moveYaw() { return this.cameraController.moveYaw; }
  set moveYaw(v) { this.cameraController.moveYaw = v; }
  get freeYawOffset() { return this.cameraController.freeYawOffset; }
  set freeYawOffset(v) { this.cameraController.freeYawOffset = v; }
  get freePitchOffset() { return this.cameraController.freePitchOffset; }
  set freePitchOffset(v) { this.cameraController.freePitchOffset = v; }
  get cameraPitch() { return this.cameraController.cameraPitch; }
  set cameraPitch(v) { this.cameraController.cameraPitch = v; }
  get cameraDistance() { return this.cameraController.cameraDistance; }
  set cameraDistance(v) { this.cameraController.cameraDistance = v; }
  get cameraPivot() { return this.cameraController.cameraPivot; }
  set cameraPivot(v) { if (v) this.cameraController.cameraPivot.copy(v); }
  get currentFov() { return this.cameraController.currentFov; }
  set currentFov(v) { this.cameraController.currentFov = v; }
  get tractorCamLookHoldTimer() { return this.cameraController.tractorCamLookHoldTimer; }
  set tractorCamLookHoldTimer(v) { this.cameraController.tractorCamLookHoldTimer = v; }

  _emitWorldAction(action, data = {}) {
    if (this.net?.mode === 'solo') return;
    this.net.broadcast({ kind: 'world_action', action, data });
  }

  _getRemoteHitMeshes() {
    const meshes = [];
    for (const rp of this.remotePlayers.values()) {
      if (!rp.dead && !rp.drivingMode) {
        meshes.push(...rp.hitMeshes);
      }
    }
    return meshes;
  }

  _createRemotePlayerProxy(info) {
    if (!info?.peerId || this.remotePlayers.has(info.peerId)) return this.remotePlayers.get(info.peerId);
    const { model, animations } = this.assets.createInstance('player');
    const rp = new RemotePlayer(
      this.engine.scene,
      {
        peerId: info.peerId,
        name: info.name || 'Survivor',
        color: info.color || '#38bdf8',
        isHost: Boolean(info.isHost),
      },
      model,
      animations,
      {
        rifle: this.assets.clone('rifle'),
        pistol: this.assets.clone('pistol'),
        axe: this.assets.clone('axe'),
        pickaxe: this.assets.clone('pickaxe'),
      }
    );
    rp.setFriendlyFire(this.friendlyFire);
    this.remotePlayers.set(info.peerId, rp);
    return rp;
  }

  _disposeRemotePlayers() {
    for (const rp of this.remotePlayers.values()) {
      rp.dispose();
    }
    this.remotePlayers.clear();
  }

  _onMpPeerJoined(peer) {
    if (this.net.mode !== 'host' || !peer) return;
    this._createRemotePlayerProxy(peer);

    const existingPlayers = [
      {
        peerId: this.net.localPeerId,
        name: this.net.localName,
        color: this.net.localColor,
        isHost: true,
      },
    ];
    for (const rp of this.remotePlayers.values()) {
      if (rp.peerId !== peer.peerId) {
        existingPlayers.push({
          peerId: rp.peerId,
          name: rp.name,
          color: rp.color,
          isHost: rp.isHost,
        });
      }
    }

    const snapshot = this.saves.buildPayload(this, this.activeWorldName);
    this.net.sendToPeer(peer.peerId, {
      kind: 'welcome',
      hostName: this.net.localName,
      hostColor: this.net.localColor,
      worldName: this.activeWorldName,
      friendlyFire: this.friendlyFire,
      players: existingPlayers,
      activeDrivers: this.activeDrivers,
      snapshot,
    });

    // Notify existing peers about the newly joined player
    this.net.broadcast(
      {
        kind: 'peer_join',
        peer: { peerId: peer.peerId, name: peer.name, color: peer.color, isHost: false },
      },
      { excludePeerId: peer.peerId }
    );

    this.hud.syncMultiplayerState(this.net.getSummary(), this.friendlyFire);
    this.hud.appendChatMessage({ isSystem: true, text: `🟢 ${peer.name} joined the island!` });
    this.hud.showBanner(`👥 ${peer.name} joined the island!`, 2400);
  }

  _onMpPeerLeft(peerId, reason = '') {
    const rp = this.remotePlayers.get(peerId);
    const label = rp?.name || 'Player';
    if (rp) {
      rp.dispose();
      this.remotePlayers.delete(peerId);
    }
    for (const k of ['vehicle', 'tank', 'tractor']) {
      if (this.activeDrivers[k] === peerId) this.activeDrivers[k] = null;
    }

    if (this.net.mode === 'host') {
      this.net.broadcast({ kind: 'peer_leave', peerId });
      this.hud.appendChatMessage({ isSystem: true, text: `🔴 ${label} left the island.` });
      this.hud.showBanner(`👋 ${label} disconnected.`, 2000);
      this.hud.syncMultiplayerState(this.net.getSummary(), this.friendlyFire);
    } else if (peerId === this.net.hostPeerId) {
      this.leaveMultiplayerRoom();
      this.hud.showBanner(`⚠️ ${reason || 'Host closed the multiplayer room.'}`, 3000);
    }
  }

  _onMpWelcome(msg) {
    if (!msg?.snapshot) return;
    this.friendlyFire = Boolean(msg.friendlyFire);
    if (msg.activeDrivers) this.activeDrivers = { ...msg.activeDrivers };

    // Apply shared world snapshot cleanly while keeping local player spawn, HP & bag
    this.player.reset();
    this.player.mesh.visible = true;
    this.drivingMode = null;
    this.applySavePayload(msg.snapshot, { sharedWorldOnly: true });

    this.activeWorldId = `mp-client-${this.net.roomCode}`;
    this.activeWorldName = msg.worldName || 'Multiplayer Island';
    this.saveOpen = false;
    this.mpOpen = false;
    this.paused = false;
    this.hud.setSaveOpen(false, null, this.activeWorldId);
    this.hud.setMultiplayerOpen(false);
    this.hud.setPaused(false);
    this.hud.setActiveWorldName(this.activeWorldName, msg.snapshot?.summary?.day || 1);

    this._disposeRemotePlayers();
    if (Array.isArray(msg.players)) {
      for (const p of msg.players) {
        if (p.peerId && p.peerId !== this.net.localPeerId) {
          this._createRemotePlayerProxy(p);
        }
      }
    }

    this.sound.playShopBuy();
    this.hud.syncMultiplayerState(this.net.getSummary(), this.friendlyFire);
    this.hud.appendChatMessage({
      isSystem: true,
      text: `🟢 Joined ${msg.hostName}'s "${this.activeWorldName}" (${this.friendlyFire ? '⚔️ PvP' : '🤝 Co-op'})!`,
    });
    this.hud.showBanner(
      `🟢 Joined "${this.activeWorldName}" (${this.friendlyFire ? '⚔️ PvP Mode' : '🤝 Co-op Mode'})!`,
      3200
    );
  }

  _onMpPacket(msg) {
    if (!msg || !msg.kind) return;

    if (msg.kind === 'peer_join' && msg.peer) {
      if (msg.peer.peerId !== this.net.localPeerId) {
        this._createRemotePlayerProxy(msg.peer);
        this.hud.appendChatMessage({ isSystem: true, text: `🟢 ${msg.peer.name} joined!` });
      }
      return;
    }

    if (msg.kind === 'peer_leave' && msg.peerId) {
      const rp = this.remotePlayers.get(msg.peerId);
      if (rp) {
        rp.dispose();
        this.remotePlayers.delete(msg.peerId);
      }
      for (const k of ['vehicle', 'tank', 'tractor']) {
        if (this.activeDrivers[k] === msg.peerId) this.activeDrivers[k] = null;
      }
      return;
    }

    if (msg.kind === 'player_state' && msg.from) {
      let rp = this.remotePlayers.get(msg.from);
      if (!rp) {
        rp = this._createRemotePlayerProxy({
          peerId: msg.from,
          name: msg.name || 'Survivor',
          color: msg.color || '#38bdf8',
          isHost: msg.from === this.net.hostPeerId,
        });
      }
      rp.applyNetworkState(msg);
      return;
    }

    if (msg.kind === 'mode_update') {
      this.friendlyFire = Boolean(msg.friendlyFire);
      for (const rp of this.remotePlayers.values()) {
        rp.setFriendlyFire(this.friendlyFire);
      }
      this.hud.syncMultiplayerState(this.net.getSummary(), this.friendlyFire);
      const label = this.friendlyFire ? '⚔️ PvP Mode ON (Friendly Fire Enabled)!' : '🤝 Switched to Co-op Mode!';
      this.hud.appendChatMessage({ isSystem: true, text: label });
      this.hud.showBanner(label, 2400);
      return;
    }

    if (msg.kind === 'chat') {
      this.hud.appendChatMessage({
        sender: msg.sender || 'Player',
        text: msg.text || '',
        color: msg.color || '#38bdf8',
      });
      this.sound.playClick(620, 0.03);
      return;
    }

    if (msg.kind === 'bullet_fx' && msg.shot) {
      this.weapons.spawnRemoteBullet(msg.shot);
      return;
    }

    if (msg.kind === 'vehicle_claim') {
      if (msg.vehicle in this.activeDrivers) {
        this.activeDrivers[msg.vehicle] = msg.owner || null;
      }
      return;
    }

    if (msg.kind === 'vehicle_drive') {
      if (this.drivingMode === msg.vehicle) return;
      const veh =
        msg.vehicle === 'tractor' ? this.tractor : msg.vehicle === 'tank' ? this.tank : this.vehicle;
      if (!veh) return;
      veh.mesh.position.set(msg.x, msg.y, msg.z);
      veh.yaw = msg.yaw;
      veh.mesh.rotation.y = msg.yaw;
      veh.speed = msg.speed || 0;
      if (msg.fuel !== undefined) veh.fuel = msg.fuel;
      if (msg.vehicle === 'tank' && msg.turretWorldYaw !== undefined) {
        veh.turretWorldYaw = msg.turretWorldYaw;
        if (veh.turret) veh.turret.rotation.y = msg.turretWorldYaw - msg.yaw;
      }
      if (msg.vehicle === 'tractor') {
        veh.toolActive = Boolean(msg.toolActive);
        if (typeof veh._syncEquipmentTransform === 'function') veh._syncEquipmentTransform();
      }
      return;
    }

    if (msg.kind === 'player_hit') {
      if (this.player && !this.player.dead && this.player.takeDamage(Number(msg.damage) || 0)) {
        this.sound.playPlayerHurt();
        if (this.player.dead) {
          this._releaseVehicleSeat(this.drivingMode);
          this.drivingMode = null;
          if (this.tractor) this.tractor.toolActive = false;
          this.sound.updateEngineSound(false);
          this.input.exitPointerLock();
          this.hud.setCrosshair({ visible: false });
          this._syncVitals();
          const reason = msg.attackerName
            ? `Eliminated by ${msg.attackerName} (${msg.source || 'PvP'})`
            : `Eliminated by ${msg.source || 'Zombies'}`;
          this.hud.setDead(true, reason);
          this.sendChatMessage(`💀 Was eliminated (${reason})`);
        } else {
          this._syncVitals();
          const by = msg.attackerName ? `${msg.attackerName}: ` : '';
          this.hud.showBanner(`-${msg.damage} HP (${by}${msg.source || 'Hit'})`, 1300);
        }
      }
      return;
    }

    if (msg.kind === 'world_action') {
      this._handleWorldAction(msg.action, msg.data || {});
      return;
    }

    if (msg.kind === 'world_state' && this.net.mode === 'client') {
      if (msg.clock !== undefined) this.worldClockMinutes = msg.clock;
      if (msg.friendlyFire !== undefined && msg.friendlyFire !== this.friendlyFire) {
        this.friendlyFire = Boolean(msg.friendlyFire);
        for (const rp of this.remotePlayers.values()) rp.setFriendlyFire(this.friendlyFire);
        this.hud.syncMultiplayerState(this.net.getSummary(), this.friendlyFire);
      }
      if (msg.activeDrivers) {
        for (const k of ['vehicle', 'tank', 'tractor']) {
          if (this.drivingMode !== k) this.activeDrivers[k] = msg.activeDrivers[k] || null;
        }
      }
      const v = msg.vehicles || {};
      if (v.buggy && this.drivingMode !== 'vehicle' && this.vehicle) {
        if (v.buggy.owned && !this.vehicle.owned) {
          this.vehicle.spawnInParking(v.buggy.x, v.buggy.z, v.buggy.yaw);
        }
        if (this.vehicle.owned) {
          this.vehicle.mesh.position.set(v.buggy.x, this.world.getFloorY(v.buggy.x, v.buggy.z), v.buggy.z);
          this.vehicle.yaw = v.buggy.yaw;
          this.vehicle.mesh.rotation.y = v.buggy.yaw;
          this.vehicle.fuel = v.buggy.fuel;
        }
      }
      if (v.tank && this.drivingMode !== 'tank' && this.tank) {
        if (v.tank.owned && !this.tank.owned) {
          this.tank.spawnInParking(v.tank.x, v.tank.z, v.tank.yaw);
        }
        if (this.tank.owned) {
          this.tank.mesh.position.set(v.tank.x, this.world.getFloorY(v.tank.x, v.tank.z), v.tank.z);
          this.tank.yaw = v.tank.yaw;
          this.tank.mesh.rotation.y = v.tank.yaw;
          this.tank.turretWorldYaw = v.tank.turretWorldYaw ?? v.tank.yaw;
          if (this.tank.turret) this.tank.turret.rotation.y = this.tank.turretWorldYaw - v.tank.yaw;
          this.tank.fuel = v.tank.fuel;
        }
      }
      if (v.tractor && this.drivingMode !== 'tractor' && this.tractor) {
        if (v.tractor.owned && !this.tractor.owned) this.tractor.setOwned(true);
        if (this.tractor.owned) {
          this.tractor.mesh.position.set(v.tractor.x, this.world.getFloorY(v.tractor.x, v.tractor.z), v.tractor.z);
          this.tractor.yaw = v.tractor.yaw;
          this.tractor.mesh.rotation.y = v.tractor.yaw;
          this.tractor.fuel = v.tractor.fuel;
          this.tractor.toolActive = Boolean(v.tractor.toolActive);
          this.tractor._syncEquipmentTransform?.();
        }
      }
      if (msg.zombies && this.zombies) {
        this.zombies.syncFromNetwork(msg.zombies, this.engine.camera.position, this.reducedMotion, 0);
      }
    }
  }

  _handleWorldAction(action, data) {
    if (!this.world) return;
    switch (action) {
      case 'hit_node': {
        const node = this.world.findNodeNear(data.x, data.z, 0.9);
        node?.hit(data.damage || 25);
        break;
      }
      case 'spawn_drop': {
        if (data.itemId && data.count > 0) {
          this.world.spawnDrop(data.itemId, data.count, data.x, data.z, data.uid || null);
        }
        break;
      }
      case 'collect_drop': {
        if (data.uid) this.world.removeDropByUid(data.uid);
        break;
      }
      case 'place_fence': {
        this.world.placeFence(data.x, data.z, data.yaw || 0);
        break;
      }
      case 'remove_fence': {
        this.world.removeNearestFence(new THREE.Vector3(data.x, 0, data.z), 4.6);
        break;
      }
      case 'damage_fence': {
        const nf = this.world.findNearestFence(new THREE.Vector3(data.x, 0, data.z), 2.5);
        if (nf) this.world.damageFence(nf.id, data.damage || 25);
        break;
      }
      case 'plant_sapling': {
        this.world.plantSapling(data.x, data.z);
        break;
      }
      case 'place_stone': {
        this.world.placeDecoStone(data.x, data.z);
        break;
      }
      case 'remove_stone': {
        this.world.removeNearestDecoStone(new THREE.Vector3(data.x, 0, data.z), 4.6);
        break;
      }
      case 'place_silo': {
        this.world.placeSilo(data.x, data.z, data.yaw || 0);
        this.storage.setLocations(this.world.silos);
        break;
      }
      case 'remove_silo': {
        this.world.removeNearestSilo(new THREE.Vector3(data.x, 0, data.z), 6.2);
        this.storage.setLocations(this.world.silos);
        break;
      }
      case 'farm_apply': {
        this.farm.applyEquipment(data.eqType, data.x, data.z, this.world, data.yaw || 0);
        break;
      }
      case 'farm_harvest': {
        this.farm.harvestRipeAt(data.x, data.z, data.radius || 1.6);
        break;
      }
      case 'place_collector': {
        const sc = new SandCollector(data.angle, this.assets.clone('sandCollector'));
        sc.placeOnShore(this.world);
        this.engine.scene.add(sc.mesh);
        this.sandCollectors.push(sc);
        break;
      }
      case 'fuel_collector': {
        const sc = this.sandCollectors.find((c) => Math.abs(c.angle - data.angle) < 0.15);
        sc?.addFuel(data.amount || 1);
        break;
      }
      case 'pickup_collector': {
        const sc = this.sandCollectors.find((c) => Math.abs(c.angle - data.angle) < 0.15);
        if (sc) {
          this.engine.scene.remove(sc.mesh);
          this.sandCollectors = this.sandCollectors.filter((c) => c !== sc);
        }
        break;
      }
      case 'expand_island': {
        this.world.expandIsland(data);
        for (const other of this.sandCollectors) other.placeOnShore(this.world);
        break;
      }
      case 'purchase_shared': {
        if (data.itemType === 'tractor' && !this.tractor.owned) {
          this.tractor.spawnAt(-7.5, 8.5, Math.PI * 0.5);
          this.tractor.mesh.position.y = this.world.getFloorY(-7.5, 8.5);
          this.tractor.setOwned(true);
        } else if (data.itemType === 'equipment') {
          const eq = this.equipments.find((e) => e.type === data.equipmentType);
          if (eq && !eq.owned) {
            eq.reset(this.engine.scene, (x, z) => this.world.getFloorY(x, z));
            eq.setOwned(true);
          }
        } else if (data.itemType === 'vehicle' && !this.vehicle.owned) {
          this.vehicle.spawnInParking(PARKING_SPOT.x, PARKING_SPOT.z, PARKING_SPOT.yaw);
        } else if (data.itemType === 'tank' && !this.tank.owned) {
          this.tank.spawnInParking(TANK_PARKING_SPOT.x, TANK_PARKING_SPOT.z, TANK_PARKING_SPOT.yaw);
        }
        break;
      }
      case 'storage_sync': {
        if (data.stored) {
          for (const k of ['crop', 'wood', 'stone', 'gold']) {
            if (data.stored[k] !== undefined) this.storage.stored[k] = Number(data.stored[k]) || 0;
          }
          if (this.storageOpen) this.hud.renderStorage(this.storage, this.inventory);
        }
        break;
      }
      case 'tractor_attach': {
        const eq = this.equipments.find((e) => e.type === data.type);
        if (eq) this.tractor.attach(eq);
        break;
      }
      case 'tractor_detach': {
        if (this.tractor.attachedEquipment) {
          this.tractor.detach(this.engine.scene, (x, z) => this.world.getFloorY(x, z));
        }
        break;
      }
      case 'hit_zombie': {
        if (this.net.mode === 'host' && data.zombieNetId) {
          const z = this.zombies.findByNetId(data.zombieNetId);
          if (z && !z.dead) {
            const res = this.zombies.damageZombieById(
              data.zombieNetId,
              data.damage || 30,
              Boolean(data.isHead),
              data.fromX !== undefined ? new THREE.Vector3(data.fromX, 0, data.fromZ) : null
            );
            if (res?.killed) {
              this._onZombieKilled(z.mesh.position.x, z.mesh.position.z, Boolean(data.isHead));
            }
          }
        }
        break;
      }
      case 'trigger_wave': {
        if (this.zombies) {
          this.zombies.triggerWaveNow();
          this.hud.setWaveStatus(this.zombies.getSessionStatus());
        }
        break;
      }
      case 'end_wave': {
        if (this.zombies) {
          this.zombies.endWaveNow();
          this.hud.setWaveStatus(this.zombies.getSessionStatus());
        }
        break;
      }
      default:
        break;
    }
  }

  _updateMultiplayer(dt) {
    for (const rp of this.remotePlayers.values()) {
      rp.update(dt, this.reducedMotion);
    }

    if (this.net.mode === 'solo' || !this.player) return;

    this._netPlayerSyncTimer -= dt;
    if (this._netPlayerSyncTimer <= 0) {
      this._netPlayerSyncTimer = 0.065; // ~15 Hz player sync
      const equippedId = this._getEquippedWeaponId() || this._getEquippedToolId() || this._getEquippedPlaceableId();
      this.net.broadcast({
        kind: 'player_state',
        name: this.net.localName,
        color: this.net.localColor,
        x: Number(this.player.mesh.position.x.toFixed(3)),
        y: Number(this.player.mesh.position.y.toFixed(3)),
        z: Number(this.player.mesh.position.z.toFixed(3)),
        yaw: Number(this.player.mesh.rotation.y.toFixed(3)),
        aimPitch: Number(this.player.weaponMount.rotation.x.toFixed(3)),
        animState: this.player.currentState || 'Idle',
        equippedId: equippedId || null,
        firing: this._recentFire,
        swinging: this._recentSwing,
        dead: Boolean(this.player.dead),
        health: Math.round(this.player.health),
        maxHealth: Math.round(this.player.maxHealth),
        drivingMode: this.drivingMode || null,
      });
      this._recentFire = false;
      this._recentSwing = false;

      if (this.drivingMode) {
        const veh =
          this.drivingMode === 'tractor'
            ? this.tractor
            : this.drivingMode === 'tank'
              ? this.tank
              : this.vehicle;
        if (veh) {
          this.net.broadcast({
            kind: 'vehicle_drive',
            vehicle: this.drivingMode,
            x: Number(veh.mesh.position.x.toFixed(3)),
            y: Number(veh.mesh.position.y.toFixed(3)),
            z: Number(veh.mesh.position.z.toFixed(3)),
            yaw: Number(veh.yaw.toFixed(3)),
            speed: Number((veh.speed || 0).toFixed(2)),
            fuel: Number((veh.fuel || 0).toFixed(1)),
            turretWorldYaw: this.tank?.turretWorldYaw,
            toolActive: Boolean(this.tractor?.toolActive),
          });
        }
      }
    }

    if (this.net.mode === 'host') {
      this._netWorldSyncTimer -= dt;
      if (this._netWorldSyncTimer <= 0) {
        this._netWorldSyncTimer = 0.09; // ~11 Hz world state sync
        this.net.broadcast({
          kind: 'world_state',
          clock: Number(this.worldClockMinutes.toFixed(2)),
          friendlyFire: this.friendlyFire,
          activeDrivers: this.activeDrivers,
          vehicles: {
            buggy: {
              owned: Boolean(this.vehicle?.owned),
              x: Number(this.vehicle?.mesh.position.x.toFixed(2) || 0),
              z: Number(this.vehicle?.mesh.position.z.toFixed(2) || 0),
              yaw: Number(this.vehicle?.yaw.toFixed(3) || 0),
              fuel: Number(this.vehicle?.fuel.toFixed(1) || 100),
            },
            tank: {
              owned: Boolean(this.tank?.owned),
              x: Number(this.tank?.mesh.position.x.toFixed(2) || 0),
              z: Number(this.tank?.mesh.position.z.toFixed(2) || 0),
              yaw: Number(this.tank?.yaw.toFixed(3) || 0),
              turretWorldYaw: Number(this.tank?.turretWorldYaw.toFixed(3) || 0),
              fuel: Number(this.tank?.fuel.toFixed(1) || 100),
            },
            tractor: {
              owned: Boolean(this.tractor?.owned),
              x: Number(this.tractor?.mesh.position.x.toFixed(2) || 0),
              z: Number(this.tractor?.mesh.position.z.toFixed(2) || 0),
              yaw: Number(this.tractor?.yaw.toFixed(3) || 0),
              fuel: Number(this.tractor?.fuel.toFixed(1) || 100),
              toolActive: Boolean(this.tractor?.toolActive),
            },
          },
          zombies: this.zombies ? this.zombies.exportLiveState() : null,
        });
      }
    }
  }

  dispose() {
    this.net?.disconnect({ silent: true });
    this._disposeRemotePlayers();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
    }
    window.removeEventListener('resize', this._onResize);
    this.input.dispose();
    this.engine.dispose();
  }
}
