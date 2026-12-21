import { useSyncExternalStore } from 'react';
import { defaultConfigManager } from '../core/ConfigManager.js';
import { SHOP_CATALOG } from '../entities/ShopCatalog.js';

function createInitialState() {
  const uiCfg = defaultConfigManager.getDomain('ui') || {};
  return {
    uiConfig: uiCfg,
    topHud: {
      statsVisible: false,
      kills: 0,
      resources: { wood: 0, stone: 0, gold: 0, crop: 0 },
      wave: { phase: 'waiting', remainingSeconds: 300, waveNumber: 1, aliveCount: 0 },
      pirateRaid: null,
      coins: 100,
      freeLook: false,
      fps: null,
      compassText: 'N · 0°',
      weatherIcon: '☀️',
      weatherText: 'Clear 24°C',
      clockStr: '06:30',
      dateStr: 'Aug 1',
    },
    vitals: {
      health: 100,
      maxHealth: 100,
      energy: 0,
      maxEnergy: 100,
      boostTier: 0,
      armor: 0,
      maxArmor: 0,
      armorLevel: 0,
      oxygen: 100,
      maxOxygen: 100,
      underwater: false,
      showOxygen: false,
    },
    inventory: {
      open: false,
      hotbarSize: 9,
      totalSize: 18,
      selectedSlot: 0,
      pickedSlotIndex: null,
      selectedLabel: '',
      slots: Array(18).fill(null),
    },
    weapon: null,
    crosshair: { visible: false, spreadRatio: 0.4, adsActive: false },
    hitMarker: { visible: false, isHead: false, damage: 0 },
    damageFlash: { active: false },
    interactPrompt: '',
    banner: { message: '', visible: false },
    farmHud: null,
    vehicleHud: {
      visible: false,
      controlsCollapsed: uiCfg?.hud?.collapseVehicleControlsByDefault ?? true,
      data: null,
    },
    touch: {
      enabled: false,
      editingLayout: false,
      selectedAlignLabel: 'Selected: Drag a control',
      offsets: {
        joy: { x: 0, y: 0 },
        fireLeft: { x: 0, y: 0 },
        fireRight: { x: 0, y: 0 },
        aim: { x: 0, y: 0 },
        jump: { x: 0, y: 0 },
        reload: { x: 0, y: 0 },
      },
      hudState: null,
      input: null,
      portraitDismissed: false,
    },
    shop: {
      open: false,
      activeTopTab: 'store',
      activeCategory: 'all',
      activeFarmSubTab: 'farm_overview',
      searchQuery: '',
      selectedItemId: null,
      pendingConfirmItemId: null,
      coins: 100,
      ownership: {},
      inventorySnapshot: null,
      sellPrices: { wood: 4, stone: 6, gold: 16, crop: 6 },
      trendLabels: { wood: '—', stone: '—', gold: '—', crop: '—' },
    },
    storage: {
      open: false,
      totalStored: 0,
      capacity: 200,
      remainingCapacity: 200,
      counts: { crop: 0, wood: 0, stone: 0, gold: 0 },
      bagCounts: { crop: 0, wood: 0, stone: 0, gold: 0 },
      sellPrices: { crop: 6, wood: 4, stone: 6, gold: 16 },
      trendLabels: { crop: '—', wood: '—', stone: '—', gold: '—' },
    },
    pause: {
      open: false,
      worldName: 'My WildLand Farm',
      day: 1,
      muted: false,
      reducedMotion: false,
      highContrast: false,
    },
    settings: {
      open: false,
      activeTab: 'graphics',
      data: {
        graphics: {
          quality: 'high',
          resolutionScale: 1.0,
          shadows: true,
          fov: 62,
          showFps: false,
          reducedMotion: false,
          highContrast: false,
        },
        sensitivity: {
          preset: 'medium',
          camera: 1.0,
          ads: 0.72,
          firing: 0.88,
          invertY: false,
        },
        controls: {
          touchMode: 'auto',
          preset: 'classic',
          leftHanded: false,
          buttonScale: 1.0,
          buttonOpacity: 0.92,
          offsets: {
            joy: { x: 0, y: 0 },
            fireLeft: { x: 0, y: 0 },
            fireRight: { x: 0, y: 0 },
            aim: { x: 0, y: 0 },
            jump: { x: 0, y: 0 },
            reload: { x: 0, y: 0 },
          },
        },
      },
    },
    controls: { open: false },
    admin: {
      open: false,
      tuning: {
        wheatGrowthSeconds: 240,
        treeGrowthSeconds: 300,
        tractorSpeed: 4.6,
        buggySpeed: 20,
        tankSpeed: 13,
        zombieMinDelayMin: 5,
        zombieMaxDelayMin: 15,
        zombieWaveSeconds: 120,
      },
    },
    save: {
      open: false,
      hasActiveWorld: false,
      activeWorldId: null,
      selectedWorldId: null,
      worldNameInput: 'My WildLand Farm',
      worldDifficulty: 'normal',
      worlds: [],
    },
    mp: {
      open: false,
      hasActiveWorld: true,
      joinCode: '',
      summary: {
        mode: 'solo',
        status: 'offline',
        statusText: 'Offline (Solo)',
        roomCode: '',
        playerCount: 1,
        localName: 'Farmer',
        localColor: '#38bdf8',
        peers: [],
      },
      friendlyFire: false,
      chatOpen: false,
      chatMessages: [],
    },
    death: {
      dead: false,
      reason: 'You ran out of oxygen in deep water.',
    },
  };
}

/**
 * Lightweight external store bridging the Three.js Game loop with React 19 UI components.
 * Supports slice-level subscriptions via `useSyncExternalStore` so high-frequency HUD
 * updates never force unrelated modal trees to re-render.
 */
export class UIStore {
  constructor() {
    this.state = createInitialState();
    this.sliceListeners = new Map();
    this.globalListeners = new Set();
    this.actions = {};
    this.domRefs = {
      pirateRadarCanvas: null,
      vehMinimapCanvas: null,
      storePreview: null,
    };
  }

  getState() {
    return this.state;
  }

  setActions(actions) {
    Object.assign(this.actions, actions);
  }

  setRef(key, value) {
    this.domRefs[key] = value;
  }

  getSlice(sliceKey) {
    return this.state[sliceKey];
  }

  /**
   * Patches a single top-level slice (`topHud`, `vitals`, `shop`, etc.) and notifies
   * only subscribers listening to that slice plus global subscribers.
   * @param {string} sliceKey
   * @param {object | ((prev: any) => any)} updater
   */
  updateSlice(sliceKey, updater) {
    const prev = this.state[sliceKey];
    const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
    if (Object.is(prev, next)) return;
    this.state = { ...this.state, [sliceKey]: next };
    const subs = this.sliceListeners.get(sliceKey);
    if (subs) {
      for (const fn of subs) fn();
    }
    for (const fn of this.globalListeners) fn();
  }

  /**
   * Sets a top-level slice directly (used for nullable slices like `weapon`, `farmHud`).
   * @param {string} sliceKey
   * @param {*} nextValue
   */
  setSlice(sliceKey, nextValue) {
    if (Object.is(this.state[sliceKey], nextValue)) return;
    this.state = { ...this.state, [sliceKey]: nextValue };
    const subs = this.sliceListeners.get(sliceKey);
    if (subs) {
      for (const fn of subs) fn();
    }
    for (const fn of this.globalListeners) fn();
  }

  subscribeSlice(sliceKey, listener) {
    if (!this.sliceListeners.has(sliceKey)) {
      this.sliceListeners.set(sliceKey, new Set());
    }
    const set = this.sliceListeners.get(sliceKey);
    set.add(listener);
    return () => set.delete(listener);
  }

  reset() {
    this.state = createInitialState();
    for (const subs of this.sliceListeners.values()) {
      for (const fn of subs) fn();
    }
    for (const fn of this.globalListeners) fn();
  }
}

export const defaultUIStore = new UIStore();

/**
 * React 19 hook subscribing exclusively to a single UI state slice.
 * @param {string} sliceKey
 * @param {UIStore} [store]
 */
export function useUISlice(sliceKey, store = defaultUIStore) {
  return useSyncExternalStore(
    (onStoreChange) => store.subscribeSlice(sliceKey, onStoreChange),
    () => store.getSlice(sliceKey),
    () => store.getSlice(sliceKey)
  );
}
