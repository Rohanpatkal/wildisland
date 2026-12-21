export const SAVE_VERSION = 1;
export const AUTOSAVE_SLOT_ID = 'auto';
export const MANUAL_SLOT_IDS = ['1', '2', '3'];
const AUTOSAVE_KEY = 'wildland_autosave_v1';
const SLOT_KEY_PREFIX = 'wildland_slot_v1_';
const WORLDS_INDEX_KEY = 'wildland_worlds_v1';
const WORLD_DATA_PREFIX = 'wildland_world_v1_';

function cloneSlotEntry(entry) {
  if (!entry || typeof entry !== 'object' || !entry.id) return null;
  const count = Number(entry.count);
  if (!Number.isFinite(count) || count <= 0) return null;
  const slot = { id: String(entry.id), count: Math.floor(count) };
  if (entry.water !== undefined) {
    const w = Number(entry.water);
    if (Number.isFinite(w) && w >= 0) slot.water = Math.floor(w);
  }
  if (entry.seeds !== undefined) {
    const s = Number(entry.seeds);
    if (Number.isFinite(s) && s >= 1) slot.seeds = Math.floor(s);
  }
  return slot;
}

/**
 * Handles versioned serialization, schema validation, Minecraft-style per-world
 * storage with continuous auto-save, plus downloadable/importable JSON save files.
 */
export class SaveSystem {
  constructor(storageBackend = null) {
    if (storageBackend !== null) {
      this.storage = storageBackend;
    } else if (typeof window !== 'undefined' && window.localStorage) {
      this.storage = window.localStorage;
    } else {
      this.storage = null;
    }
    this._providers = new Map();
  }

  /**
   * Registers an independent subsystem save serializer `{ exportState(), importState(state) }`.
   * Allows migrating subsystems cleanly without reading private `Game` fields.
   * @param {string} id
   * @param {{ exportState: Function, importState?: Function }} provider
   */
  registerProvider(id, provider) {
    if (id && provider && typeof provider.exportState === 'function') {
      this._providers.set(id, provider);
    }
  }

  unregisterProvider(id) {
    this._providers.delete(id);
  }

  exportRegisteredState() {
    const subsystems = {};
    this._providers.forEach((provider, id) => {
      try {
        subsystems[id] = provider.exportState();
      } catch (err) {
        console.warn(`SaveSystem provider "${id}" export failed:`, err);
      }
    });
    return subsystems;
  }

  importRegisteredState(subsystems = {}) {
    if (!subsystems || typeof subsystems !== 'object') return;
    this._providers.forEach((provider, id) => {
      if (subsystems[id] !== undefined && typeof provider.importState === 'function') {
        provider.importState(subsystems[id]);
      }
    });
  }

  _getStorageKey(slotId) {
    return slotId === AUTOSAVE_SLOT_ID ? AUTOSAVE_KEY : `${SLOT_KEY_PREFIX}${slotId}`;
  }

  _getWorldDataKey(worldId) {
    return `${WORLD_DATA_PREFIX}${worldId}`;
  }

  createWorldId(name = 'world') {
    const slug = String(name)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 18) || 'world';
    const rand = Math.random().toString(36).slice(2, 6);
    return `${slug}-${Date.now().toString(36)}-${rand}`;
  }

  listWorlds() {
    if (!this.storage) return [];
    try {
      const raw = this.storage.getItem(WORLDS_INDEX_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed
        .filter((w) => w && w.id)
        .sort((a, b) => String(b.savedAt || '').localeCompare(String(a.savedAt || '')));
    } catch {
      return [];
    }
  }

  _writeWorldsIndex(list) {
    if (!this.storage) return false;
    try {
      this.storage.setItem(WORLDS_INDEX_KEY, JSON.stringify(list));
      return true;
    } catch {
      return false;
    }
  }

  saveWorld(worldId, payload) {
    if (!this.storage || !worldId || !payload) return false;
    try {
      const entryData = { ...payload, worldId };
      this.storage.setItem(this._getWorldDataKey(worldId), JSON.stringify(entryData));

      const index = this.listWorlds().filter((w) => w.id !== worldId);
      index.unshift({
        id: worldId,
        name: payload.label || 'WildLand Island',
        savedAt: payload.savedAt || new Date().toISOString(),
        summary: payload.summary || {},
      });
      this._writeWorldsIndex(index);
      return true;
    } catch {
      return false;
    }
  }

  loadWorld(worldId) {
    if (!this.storage || !worldId) return null;
    try {
      const raw = this.storage.getItem(this._getWorldDataKey(worldId));
      if (!raw) return null;
      const res = this.validateSaveData(raw);
      return res.ok ? res.data : null;
    } catch {
      return null;
    }
  }

  renameWorld(worldId, newName) {
    const cleanName = String(newName || '').trim();
    if (!this.storage || !worldId || !cleanName) return false;
    const payload = this.loadWorld(worldId);
    if (!payload) return false;
    payload.label = cleanName;
    payload.savedAt = new Date().toISOString();
    return this.saveWorld(worldId, payload);
  }

  deleteWorld(worldId) {
    if (!this.storage || !worldId) return false;
    try {
      this.storage.removeItem(this._getWorldDataKey(worldId));
      const index = this.listWorlds().filter((w) => w.id !== worldId);
      this._writeWorldsIndex(index);
      return true;
    } catch {
      return false;
    }
  }

  migrateLegacySave() {
    if (!this.storage || this.listWorlds().length > 0) return null;
    const legacy = this.loadSlot(AUTOSAVE_SLOT_ID);
    if (!legacy) return null;
    const id = this.createWorldId(legacy.label || 'Saved Island');
    this.saveWorld(id, legacy);
    return id;
  }

  buildPayload(game, label = '') {
    const totalMins = Math.floor(game.worldClockMinutes || 480);
    const day = Math.floor(totalMins / 1440) + 1;
    const minsOfDay = totalMins % 1440;
    const hh = String(Math.floor(minsOfDay / 60)).padStart(2, '0');
    const mm = String(Math.floor(minsOfDay % 60)).padStart(2, '0');
    const fStats = game.farm.getStats();
    const zStatus = game.zombies ? game.zombies.getSessionStatus() : { waveNumber: 0 };
    const cleanLabel = String(label || '').trim() || `Day ${day} · ${hh}:${mm}`;

    const serializeTractor = (tr, fallbackX = -7.5, fallbackZ = 8.5) => {
      const pos = tr?.mesh?.position;
      const att = tr?.attachedEquipment || null;
      return {
        owned: Boolean(tr?.owned),
        x: Number(pos?.x ?? fallbackX),
        z: Number(pos?.z ?? fallbackZ),
        yaw: Number(tr?.yaw ?? Math.PI * 0.5),
        fuel: Number(tr?.fuel ?? tr?.maxFuel ?? 300),
        health: Number(tr?.health ?? tr?.maxHealth ?? 100),
        toolActive: Boolean(tr?.toolActive),
        attachedType: att?.type || null,
      };
    };
    const serializeHarvester = (hv, fallbackX = -19.5, fallbackZ = 0.4) => {
      const pos = hv?.mesh?.position;
      return {
        owned: Boolean(hv?.owned),
        x: Number(pos?.x ?? fallbackX),
        z: Number(pos?.z ?? fallbackZ),
        yaw: Number(hv?.yaw ?? -Math.PI * 0.5),
        fuel: Number(hv?.fuel ?? hv?.maxFuel ?? 360),
        health: Number(hv?.health ?? hv?.maxHealth ?? 150),
        headerActive: Boolean(hv?.headerActive),
        hopper: Number(hv?.hopper ?? 0),
      };
    };
    const bgPos = game.vehicle?.mesh?.position;
    const tkPos = game.tank?.mesh?.position;
    const pPos = game.player?.mesh?.position;

    return {
      version: SAVE_VERSION,
      savedAt: new Date().toISOString(),
      label: cleanLabel,
      summary: {
        day,
        clockStr: `${hh}:${mm}`,
        coins: Math.floor(game.coins || 0),
        difficulty: game.difficulty || 'normal',
        kills: game.zombies?.kills || 0,
        waveNumber: zStatus.waveNumber || 0,
        plotsTotal: fStats.total,
        ripePlots: fStats.ripe,
        expansions: game.world?.expansions?.length || 0,
      },
      economy: {
        coins: Math.floor(game.coins || 0),
        difficulty: game.difficulty || 'normal',
        storeLevel: Math.max(1, Math.min(3, Math.floor(Number(game.storeLevel) || 1))),
        worldClockMinutes: Number(game.worldClockMinutes || 480),
        driveSeconds: Number(game.driveSeconds || 0),
        elapsed: Number(game.elapsed || 0),
      },
      tuning: { ...(game.tuning || {}) },
      player: {
        x: Number(pPos?.x || 0),
        y: Number(pPos?.y || 0),
        z: Number(pPos?.z || 0),
        moveYaw: Number(game.moveYaw || 0),
        health: Number(game.player?.health ?? 100),
        energy: Number(game.player?.energy ?? 25),
        oxygen: Number(game.player?.oxygen ?? 100),
        armor: Number(game.player?.armor ?? 0),
        maxArmor: Number(game.player?.maxArmor ?? 0),
        armorLevel: Number(game.player?.armorLevel ?? 0),
        dead: Boolean(game.player?.dead),
      },
      inventory: {
        selectedSlot: Number(game.inventory?.selectedSlot || 0),
        slots: (game.inventory?.slots || []).map(cloneSlotEntry),
      },
      weapons: JSON.parse(JSON.stringify(game.weapons?.weaponStates || {})),
      storage: { ...(game.storage?.stored || { crop: 0, wood: 0, stone: 0, gold: 0 }) },
      market: {
        shiftTimer: Number(game.market?.shiftTimer ?? 50),
        shiftCount: Number(game.market?.shiftCount ?? 0),
        multipliers: { ...(game.market?.multipliers || { crop: 1, wood: 1, stone: 1, gold: 1 }) },
      },
      vehicles: {
        drivingMode: game.drivingMode || null,
        activeTractorId: game.activeTractor?.id || 'tractor',
        activeHarvesterId: game.activeHarvester?.id || 'harvester',
        tractor: serializeTractor(game.tractor),
        tractor2: serializeTractor(game.tractor2, -19.5, 0.4),
        tractor3: serializeTractor(game.tractor3, -19.5, 5.6),
        harvester: serializeHarvester(game.harvester, -19.5, 0.4),
        harvester2: serializeHarvester(game.harvester2, -19.5, 5.6),
        buggy: {
          owned: Boolean(game.vehicle?.owned),
          x: Number(bgPos?.x ?? -19.5),
          z: Number(bgPos?.z ?? 0.4),
          yaw: Number(game.vehicle?.yaw ?? -Math.PI * 0.5),
          fuel: Number(game.vehicle?.fuel ?? 100),
          health: Number(game.vehicle?.health ?? 100),
        },
        tank: {
          owned: Boolean(game.tank?.owned),
          x: Number(tkPos?.x ?? -19.5),
          z: Number(tkPos?.z ?? 5.6),
          yaw: Number(game.tank?.yaw ?? -Math.PI * 0.5),
          turretWorldYaw: Number(game.tank?.turretWorldYaw ?? -Math.PI * 0.5),
          fuel: Number(game.tank?.fuel ?? 100),
          health: Number(game.tank?.health ?? 100),
        },
      },
      equipments: (game.equipments || []).map((eq) => ({
        type: eq.type,
        owned: Boolean(eq.owned),
        attached: Boolean(eq.attached),
        x: Number(eq.x || 0),
        z: Number(eq.z || 0),
        yaw: Number(eq.yaw || 0),
        supply: Number(eq.supply || 0),
      })),
      sandCollectors: (game.sandCollectors || []).map((sc) => ({
        angle: Number(sc.angle || 0),
        level: Number(sc.level || 1),
        fuel: Number(sc.fuel || 0),
        sandProgress: Number(sc.sandProgress || 0),
        completed: Boolean(sc.completed),
        expansionsDone: Number(sc.expansionsDone || 0),
        appliedSteps: Number(sc.appliedSteps || 0),
        activeExpansionKey: sc.activeExpansionKey || null,
      })),
      farm: game.farm?.exportPlots ? game.farm.exportPlots() : [],
      world: game.world?.exportState ? game.world.exportState() : { expansions: [] },
      zombies: game.zombies?.exportState ? game.zombies.exportState() : { kills: 0 },
      mpPeerProfiles:
        game.mpPeerProfiles && typeof game.mpPeerProfiles === 'object'
          ? JSON.parse(JSON.stringify(game.mpPeerProfiles))
          : {},
      subsystems: this.exportRegisteredState(),
    };
  }

  validateSaveData(raw) {
    let data = raw;
    if (typeof raw === 'string') {
      try {
        data = JSON.parse(raw);
      } catch {
        return { ok: false, error: 'Invalid JSON file format.' };
      }
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { ok: false, error: 'Save data must be a JSON object.' };
    }
    if (data.version !== SAVE_VERSION) {
      return { ok: false, error: `Unsupported save version: ${data.version ?? 'unknown'}.` };
    }
    if (!data.player || !Array.isArray(data.inventory?.slots) || !data.world) {
      return { ok: false, error: 'Save file is missing required WildLand data sections.' };
    }
    return { ok: true, data };
  }

  saveSlot(slotId, payload) {
    if (!this.storage) return false;
    try {
      this.storage.setItem(this._getStorageKey(slotId), JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  loadSlot(slotId) {
    if (!this.storage) return null;
    try {
      const raw = this.storage.getItem(this._getStorageKey(slotId));
      if (!raw) return null;
      const res = this.validateSaveData(raw);
      return res.ok ? res.data : null;
    } catch {
      return null;
    }
  }

  deleteSlot(slotId) {
    if (!this.storage) return false;
    try {
      this.storage.removeItem(this._getStorageKey(slotId));
      return true;
    } catch {
      return false;
    }
  }

  listSlots() {
    const ids = [AUTOSAVE_SLOT_ID, ...MANUAL_SLOT_IDS];
    return ids.map((slotId) => {
      const data = this.loadSlot(slotId);
      if (!data) {
        return { slotId, empty: true };
      }
      return {
        slotId,
        empty: false,
        label: data.label || (slotId === AUTOSAVE_SLOT_ID ? 'Auto-Save' : `Slot ${slotId}`),
        savedAt: data.savedAt || null,
        summary: data.summary || {},
      };
    });
  }

  makeExportFilename(payload) {
    const slug = String(payload?.label || 'wildland')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 24) || 'wildland';
    const day = payload?.summary?.day || 1;
    const stamp = new Date().toISOString().slice(0, 10);
    return `${slug}-day${day}-${stamp}.json`;
  }

  normalizePlayerProfileKey(name) {
    return String(name || 'survivor').trim().toLowerCase() || 'survivor';
  }

  serializePlayerProfile(game, name = '') {
    const pPos = game.player?.mesh?.position;
    return {
      name: String(name || 'Survivor').trim() || 'Survivor',
      savedAt: new Date().toISOString(),
      coins: Math.max(0, Math.floor(Number(game.coins) || 0)),
      player: {
        x: Number(pPos?.x || 0),
        y: Number(pPos?.y || 0),
        z: Number(pPos?.z || 0),
        moveYaw: Number(game.moveYaw || 0),
        health: Number(game.player?.health ?? 100),
        energy: Number(game.player?.energy ?? 25),
        oxygen: Number(game.player?.oxygen ?? 100),
        armor: Number(game.player?.armor ?? 0),
        maxArmor: Number(game.player?.maxArmor ?? 0),
        armorLevel: Number(game.player?.armorLevel ?? 0),
        dead: Boolean(game.player?.dead),
      },
      inventory: {
        selectedSlot: Number(game.inventory?.selectedSlot || 0),
        slots: (game.inventory?.slots || []).map(cloneSlotEntry),
      },
      weapons: JSON.parse(JSON.stringify(game.weapons?.weaponStates || {})),
    };
  }

  applyPlayerProfile(target, profile) {
    if (!target || !profile || typeof profile !== 'object') return false;
    if (profile.coins !== undefined) {
      target.coins = Math.max(0, Math.floor(Number(profile.coins) || 0));
    }
    if (target.inventory && profile.inventory && Array.isArray(profile.inventory.slots)) {
      for (let i = 0; i < target.inventory.totalSize; i += 1) {
        target.inventory.slots[i] = cloneSlotEntry(profile.inventory.slots[i]);
      }
      const sel = Math.floor(Number(profile.inventory.selectedSlot) || 0);
      target.inventory.selectedSlot = Math.max(0, Math.min(target.inventory.hotbarSize - 1, sel));
    }
    if (target.weapons && profile.weapons) {
      for (const wid of ['rifle', 'pistol', 'tank']) {
        const ws = profile.weapons[wid];
        if (ws && target.weapons.weaponStates[wid]) {
          target.weapons.weaponStates[wid].mag = Math.max(0, Number(ws.mag) || 0);
          if (ws.mode) target.weapons.weaponStates[wid].mode = ws.mode;
        }
      }
    }
    if (target.player && profile.player) {
      const sp = profile.player;
      if (Number.isFinite(Number(sp.x)) && Number.isFinite(Number(sp.z))) {
        const floorY = target.world ? target.world.getFloorY(Number(sp.x), Number(sp.z)) : 0;
        target.player.mesh?.position?.set(Number(sp.x), Math.max(floorY, Number(sp.y) || floorY), Number(sp.z));
      }
      if (sp.moveYaw !== undefined) target.moveYaw = Number(sp.moveYaw) || 0;
      target.player.health = Math.max(0, Math.min(target.player.maxHealth || 100, Number(sp.health ?? 100)));
      target.player.energy = Math.max(0, Math.min(target.player.maxEnergy || 100, Number(sp.energy ?? 25)));
      target.player.oxygen = Math.max(0, Math.min(target.player.maxOxygen || 100, Number(sp.oxygen ?? 100)));
      target.player.armorLevel = Math.max(0, Math.min(3, Math.floor(Number(sp.armorLevel) || 0)));
      target.player.maxArmor = Math.max(0, Math.round(Number(sp.maxArmor) || 0));
      target.player.armor = Math.max(0, Math.min(target.player.maxArmor, Number(sp.armor ?? 0)));
      target.player.dead = Boolean(sp.dead);
    }
    return true;
  }

  /**
   * Restores a validated save payload onto live game entities & systems.
   */
  applyPayload(target, raw, { createSandCollector = null, sharedWorldOnly = false } = {}) {
    const check = this.validateSaveData(raw);
    if (!check.ok) return check;
    const data = check.data;

    if (data.tuning && typeof target._applyTuning === 'function') {
      target._applyTuning({ ...target.tuning, ...data.tuning });
    }

    // 1. World terrain expansions, resource nodes, trees, saplings, fences & drops
    if (target.world?.importState) {
      target.world.importState(data.world);
      target.storage?.setLocations?.(target.world.silos || []);
    }

    // 2. Farming soil stages & crop growth
    if (target.farm?.importPlots) {
      target.farm.importPlots(data.farm, target.world);
    }

    // 3. Economy clock, difficulty, store level, market & Farm Grain Silo (keep personal coins if sharedWorldOnly)
    const savedDiff = data.economy?.difficulty || data.summary?.difficulty || 'normal';
    if (typeof target.setDifficulty === 'function') {
      target.setDifficulty(savedDiff);
    } else {
      target.difficulty = savedDiff;
    }
    if (data.economy) {
      if (!sharedWorldOnly) {
        target.coins = Math.max(0, Math.floor(Number(data.economy.coins) || 0));
        target.driveSeconds = Math.max(0, Number(data.economy.driveSeconds) || 0);
      }
      target.storeLevel = Math.max(1, Math.min(3, Math.floor(Number(data.economy.storeLevel) || 1)));
      target.world?.setStoreLevel?.(target.storeLevel);
      target.worldClockMinutes = Math.max(0, Number(data.economy.worldClockMinutes) || 480);
      if (data.economy.elapsed !== undefined) {
        target.elapsed = Math.max(0, Number(data.economy.elapsed) || 0);
      }
    } else {
      target.storeLevel = 1;
      target.world?.setStoreLevel?.(1);
    }
    if (target.market && data.market) {
      target.market.shiftTimer = Number(data.market.shiftTimer ?? 50);
      target.market.shiftCount = Number(data.market.shiftCount ?? 0);
      if (data.market.multipliers) {
        target.market.multipliers = { ...target.market.multipliers, ...data.market.multipliers };
      }
    }
    if (target.storage && data.storage) {
      for (const k of ['crop', 'wood', 'stone', 'gold']) {
        target.storage.stored[k] = Math.max(0, Math.floor(Number(data.storage[k]) || 0));
      }
    }

    // 4. Inventory & Weapons (skip when syncing shared world only)
    if (!sharedWorldOnly) {
      if (target.inventory && data.inventory) {
        for (let i = 0; i < target.inventory.totalSize; i += 1) {
          target.inventory.slots[i] = cloneSlotEntry(data.inventory.slots[i]);
        }
        const sel = Math.floor(Number(data.inventory.selectedSlot) || 0);
        target.inventory.selectedSlot = Math.max(0, Math.min(target.inventory.hotbarSize - 1, sel));
      }
      if (target.weapons && data.weapons) {
        for (const wid of ['rifle', 'pistol', 'tank']) {
          const ws = data.weapons[wid];
          if (ws && target.weapons.weaponStates[wid]) {
            target.weapons.weaponStates[wid].mag = Math.max(0, Number(ws.mag) || 0);
            if (ws.mode) target.weapons.weaponStates[wid].mode = ws.mode;
          }
        }
      }
      target.mpPeerProfiles =
        data.mpPeerProfiles && typeof data.mpPeerProfiles === 'object'
          ? JSON.parse(JSON.stringify(data.mpPeerProfiles))
          : {};
    }

    // 5. Sand Collectors
    if (Array.isArray(target.sandCollectors)) {
      for (const sc of target.sandCollectors) {
        target.engine?.scene?.remove(sc.mesh);
      }
      target.sandCollectors = [];
      if (Array.isArray(data.sandCollectors) && createSandCollector) {
        for (const savedSc of data.sandCollectors) {
          const sc = createSandCollector(Number(savedSc.angle) || 0, savedSc);
          if (sc) target.sandCollectors.push(sc);
        }
      }
    }

    // 6. Vehicles, Tractors, Harvesters & Farm Equipments
    const vData = data.vehicles || {};
    const tractorList = Array.isArray(target.tractors) && target.tractors.length > 0
      ? target.tractors
      : target.tractor
        ? [target.tractor]
        : [];
    for (const tr of tractorList) {
      tr.detach?.(target.engine?.scene, (x, z) => target.world?.getFloorY(x, z) ?? 0);
      const saved = vData[tr.id || 'tractor'] || (tr === target.tractor ? vData.tractor : null) || {};
      tr.spawnAt(
        Number(saved.x ?? -7.5),
        Number(saved.z ?? 8.5),
        Number(saved.yaw ?? Math.PI * 0.5)
      );
      tr.fuel = Math.max(0, Math.min(tr.maxFuel, Number(saved.fuel ?? tr.maxFuel)));
      tr.health = Math.max(0, Math.min(tr.maxHealth, Number(saved.health ?? tr.maxHealth)));
      tr.setOwned(Boolean(saved.owned));
    }

    const harvesterList = Array.isArray(target.harvesters) ? target.harvesters : [];
    for (const hv of harvesterList) {
      const saved = vData[hv.id] || {};
      hv.spawnAt(
        Number(saved.x ?? -19.5),
        Number(saved.z ?? 0.4),
        Number(saved.yaw ?? -Math.PI * 0.5)
      );
      hv.fuel = Math.max(0, Math.min(hv.maxFuel, Number(saved.fuel ?? hv.maxFuel)));
      hv.health = Math.max(0, Math.min(hv.maxHealth, Number(saved.health ?? hv.maxHealth)));
      hv.hopper = Math.max(0, Math.min(hv.hopperCapacity, Math.floor(Number(saved.hopper ?? 0))));
      hv.headerActive = Boolean(saved.headerActive);
      hv.setOwned(Boolean(saved.owned));
    }

    if (target.equipments && Array.isArray(data.equipments)) {
      for (const eq of target.equipments) {
        eq.reset?.(target.engine?.scene, (x, z) => target.world?.getFloorY(x, z) ?? 0);
        const savedEq = data.equipments.find((e) => e.type === eq.type);
        if (savedEq) {
          eq.setOwned(Boolean(savedEq.owned));
          eq.x = Number(savedEq.x ?? eq.startX);
          eq.z = Number(savedEq.z ?? eq.startZ);
          eq.yaw = Number(savedEq.yaw ?? eq.startYaw);
          const y = target.world ? target.world.getFloorY(eq.x, eq.z) : 0;
          eq.mesh.position.set(eq.x, y, eq.z);
          eq.mesh.rotation.set(0, eq.yaw, 0);
          eq.supply = Math.max(0, Math.min(eq.maxSupply || 0, Number(savedEq.supply ?? 0)));
          eq._syncCargoVisual?.();
        } else {
          eq.setOwned(false);
        }
      }
      for (const tr of tractorList) {
        const saved = vData[tr.id || 'tractor'] || (tr === target.tractor ? vData.tractor : null) || {};
        const attachedType = saved.attachedType;
        if (attachedType) {
          const hitched = target.equipments.find((e) => e.type === attachedType && e.owned && !e.attached);
          if (hitched) {
            tr.attach(hitched);
            tr.toolActive = Boolean(saved.toolActive);
          }
        }
      }
    }
    if (vData.activeTractorId && tractorList.length > 0) {
      target.activeTractor = tractorList.find((t) => t.id === vData.activeTractorId) || target.tractor;
    }
    if (vData.activeHarvesterId && harvesterList.length > 0) {
      target.activeHarvester = harvesterList.find((h) => h.id === vData.activeHarvesterId) || harvesterList[0];
    }

    if (target.vehicle) {
      const b = vData.buggy || {};
      target.vehicle.reset();
      if (b.owned) {
        target.vehicle.spawnInParking(Number(b.x ?? -19.5), Number(b.z ?? 0.4), Number(b.yaw ?? -Math.PI * 0.5));
        target.vehicle.fuel = Math.max(0, Math.min(target.vehicle.maxFuel, Number(b.fuel ?? 100)));
        target.vehicle.health = Math.max(0, Math.min(target.vehicle.maxHealth, Number(b.health ?? 100)));
      }
    }

    if (target.tank) {
      const tk = vData.tank || {};
      target.tank.reset();
      if (tk.owned) {
        target.tank.spawnInParking(Number(tk.x ?? -19.5), Number(tk.z ?? 5.6), Number(tk.yaw ?? -Math.PI * 0.5));
        target.tank.turretWorldYaw = Number(tk.turretWorldYaw ?? target.tank.yaw);
        target.tank.fuel = Math.max(0, Math.min(target.tank.maxFuel, Number(tk.fuel ?? 100)));
        target.tank.health = Math.max(0, Math.min(target.tank.maxHealth, Number(tk.health ?? 100)));
      }
    }

    // 7. Player position, vitals & driving state
    if (!sharedWorldOnly) {
      if (target.player && data.player) {
        target.player.health = Math.max(1, Math.min(target.player.maxHealth, Number(data.player.health ?? 100)));
        target.player.energy = Math.max(0, Math.min(target.player.maxEnergy, Number(data.player.energy ?? 25)));
        target.player.oxygen = Math.max(0, Math.min(target.player.maxOxygen, Number(data.player.oxygen ?? 100)));
        target.player.armorLevel = Math.max(0, Math.min(3, Math.floor(Number(data.player.armorLevel) || 0)));
        target.player.maxArmor = Math.max(0, Math.round(Number(data.player.maxArmor) || 0));
        target.player.armor = Math.max(0, Math.min(target.player.maxArmor, Number(data.player.armor ?? 0)));
        target.player.dead = Boolean(data.player.dead);
        const px = Number(data.player.x || 0);
        const pz = Number(data.player.z || 0);
        const py = Number(data.player.y ?? (target.world ? target.world.getFloorY(px, pz) : 0));
        target.player.mesh.position.set(px, py, pz);
        target.moveYaw = Number(data.player.moveYaw || 0);
        target.player.mesh.rotation.y = target.moveYaw;
        target.player.mesh.visible = !vData.drivingMode;
      }

      target.drivingMode = vData.drivingMode || null;
    }

    // 8. Zombies wave state & kill count
    if (target.zombies?.importState && data.zombies) {
      target.zombies.importState(data.zombies);
    }

    // 9. Registered modular subsystem providers
    if (data.subsystems) {
      this.importRegisteredState(data.subsystems);
    }

    return { ok: true, data };
  }
}

export { SaveSystem as SaveManager };
