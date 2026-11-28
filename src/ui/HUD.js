import { ITEMS } from '../entities/Inventory.js';
import { SELL_VALUES, SHOP_CATALOG, SHOP_CATEGORIES } from '../entities/ShopCatalog.js';

/**
 * Manages the accessible HUD: top stats/wave timer/buttons, categorized Store UI,
 * Admin tuning panel, PUBG vitals & Minecraft hotbar, crosshair, and overlays.
 */
export class HUD {
  constructor({
    onTogglePause,
    onToggleInventory,
    onToggleShop,
    onToggleAdmin,
    onPurchaseItem,
    onSellResource,
    onSellAll,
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
    onEndWave,
    onGiveCoins,
    onResetTuning,
  }) {
    this.killsValueEl = document.getElementById('kills-value');
    this.waveDisplayEl = document.getElementById('wave-display');
    this.waveTextEl = document.getElementById('wave-text');
    this.woodValueEl = document.getElementById('wood-value');
    this.stoneValueEl = document.getElementById('stone-value');
    this.goldValueEl = document.getElementById('gold-value');
    this.cropValueEl = document.getElementById('crop-value');
    this.compassTextEl = document.getElementById('compass-text');
    this.farmHudEl = document.getElementById('farm-hud');
    this.farmTitleEl = document.getElementById('farm-title');
    this.farmBadgeEl = document.getElementById('farm-badge');
    this.farmSubEl = document.getElementById('farm-sub');
    this.coinsValueEl = document.getElementById('coins-value');
    this.shopCoinsEl = document.getElementById('shop-coins');
    this.shopSellBarEl = document.getElementById('shop-sell-bar');
    this.shopTabsEl = document.getElementById('shop-tabs');
    this.soundToggleBtn = document.getElementById('sound-toggle');
    this.adminToggleBtn = document.getElementById('admin-toggle');
    this.interactPromptEl = document.getElementById('interact-prompt');
    this.shopMenuEl = document.getElementById('shop-menu');
    this.shopGridEl = document.getElementById('shop-grid');
    this.shopCloseBtn = document.getElementById('shop-close');
    this.freeLookBadgeEl = document.getElementById('freelook-badge');

    // Admin modal controls
    this.adminMenuEl = document.getElementById('admin-menu');
    this.adminCloseBtn = document.getElementById('admin-close');
    this.adminWheatInput = document.getElementById('admin-wheat-input');
    this.adminWheatVal = document.getElementById('admin-wheat-val');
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
    this.reducedMotionToggle = document.getElementById('reduced-motion-toggle');
    this.highContrastToggle = document.getElementById('high-contrast-toggle');
    this.bannerEl = document.getElementById('status-banner');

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
    this.onAdminChange = onAdminChange;
    this.activeShopCategory = 'all';
    this.lastShopState = { coins: 150, ownership: {}, inventory: null };
    this.pickedSlotIndex = null;
    this.bannerTimer = null;

    this.menuToggleBtn.addEventListener('click', onTogglePause);
    this.resumeBtn.addEventListener('click', onTogglePause);
    this.resetBtn.addEventListener('click', onReset);
    this.bagToggleBtn.addEventListener('click', onToggleInventory);
    this.inventoryCloseBtn.addEventListener('click', onToggleInventory);
    this.shopCloseBtn.addEventListener('click', onToggleShop);
    this.adminToggleBtn?.addEventListener('click', () => onToggleAdmin?.());
    this.adminCloseBtn?.addEventListener('click', () => onToggleAdmin?.());
    this.useItemBtn.addEventListener('click', onUseSelectedItem);
    this.respawnBtn?.addEventListener('click', onRespawn);
    this.soundToggleBtn?.addEventListener('click', () => {
      const muted = onToggleMute?.();
      this.soundToggleBtn.textContent = muted ? '🔇 Muted' : '🔊 SFX';
      this.soundToggleBtn.setAttribute('aria-pressed', String(Boolean(muted)));
    });

    this.reducedMotionToggle.addEventListener('change', (e) => {
      onToggleReducedMotion(e.target.checked);
    });
    this.highContrastToggle.addEventListener('change', (e) => {
      document.body.classList.toggle('high-contrast', e.target.checked);
      onToggleHighContrast(e.target.checked);
    });

    this._bindAdminEvents({ onTriggerWave, onEndWave, onGiveCoins, onResetTuning });
  }

  _bindAdminEvents({ onTriggerWave, onEndWave, onGiveCoins, onResetTuning }) {
    const emit = () => {
      const minD = Number(this.adminZMinInput?.value || 5);
      let maxD = Number(this.adminZMaxInput?.value || 15);
      if (maxD < minD) {
        maxD = minD;
        if (this.adminZMaxInput) this.adminZMaxInput.value = String(maxD);
      }
      const next = {
        wheatGrowthSeconds: Number(this.adminWheatInput?.value || 45),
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
    this.adminEndWaveBtn?.addEventListener('click', () => onEndWave?.());
    this.adminGiveCoinsBtn?.addEventListener('click', () => onGiveCoins?.());
    this.adminResetTuningBtn?.addEventListener('click', () => onResetTuning?.());
  }

  syncAdminLabels(tuning) {
    if (this.adminWheatInput) this.adminWheatInput.value = String(tuning.wheatGrowthSeconds);
    if (this.adminWheatVal) this.adminWheatVal.textContent = `${tuning.wheatGrowthSeconds} s`;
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
    }
  }

  renderShop(coins, ownership = {}, inventory = null) {
    this.lastShopState = { coins, ownership, inventory };
    const {
      tractorOwned = false,
      vehicleOwned = false,
      tankOwned = false,
      equipmentsOwned = {},
    } = ownership;
    this.setCoins(coins);

    if (this.shopSellBarEl && inventory) {
      this.shopSellBarEl.innerHTML = '';
      const sellSpecs = [
        { id: 'wood', icon: '🪵', label: 'Wood' },
        { id: 'stone', icon: '🪨', label: 'Stone' },
        { id: 'gold', icon: '✨', label: 'Gold' },
        { id: 'crop', icon: '🌾', label: 'Wheat' },
      ];
      let totalValue = 0;
      for (const spec of sellSpecs) {
        const count = inventory.getItemCount(spec.id);
        const unitPrice = SELL_VALUES[spec.id];
        totalValue += count * unitPrice;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sell-btn';
        btn.disabled = count <= 0;
        btn.textContent = `Sell ${spec.icon} ${spec.label} (${count}) · +🪙 ${count * unitPrice}`;
        btn.addEventListener('click', () => this.onSellResource?.(spec.id));
        this.shopSellBarEl.appendChild(btn);
      }
      const allBtn = document.createElement('button');
      allBtn.type = 'button';
      allBtn.className = 'sell-btn';
      allBtn.disabled = totalValue <= 0;
      allBtn.textContent = `💰 Sell All · +🪙 ${totalValue}`;
      allBtn.addEventListener('click', () => this.onSellAll?.());
      this.shopSellBarEl.appendChild(allBtn);
    }

    if (this.shopTabsEl) {
      this.shopTabsEl.innerHTML = '';
      for (const cat of SHOP_CATEGORIES) {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'shop-tab';
        if (this.activeShopCategory === cat.id) tab.classList.add('is-active');
        tab.textContent = cat.label;
        tab.addEventListener('click', () => {
          this.activeShopCategory = cat.id;
          this.renderShop(
            this.lastShopState.coins,
            this.lastShopState.ownership,
            this.lastShopState.inventory
          );
        });
        this.shopTabsEl.appendChild(tab);
      }
    }

    this.shopGridEl.innerHTML = '';
    const sections = SHOP_CATEGORIES.filter(
      (c) => c.id !== 'all' && (this.activeShopCategory === 'all' || this.activeShopCategory === c.id)
    );

    for (const section of sections) {
      const items = SHOP_CATALOG.filter((item) => item.category === section.id);
      if (items.length === 0) continue;

      const secEl = document.createElement('div');
      const titleEl = document.createElement('h3');
      titleEl.className = 'shop-section-title';
      titleEl.textContent = section.label;
      secEl.appendChild(titleEl);

      const gridEl = document.createElement('div');
      gridEl.className = 'shop-grid';

      for (const item of items) {
        const card = document.createElement('div');
        card.className = 'shop-card';

        const head = document.createElement('div');
        head.className = 'shop-card-head';
        head.textContent = `${item.icon} ${item.name}`;

        const inBagCount =
          item.type === 'item' && inventory ? inventory.getItemCount(item.id) : 0;
        if (inBagCount > 0) {
          const badge = document.createElement('span');
          badge.className = 'shop-card-badge';
          badge.textContent = `Bag: ${inBagCount}`;
          head.appendChild(badge);
        }

        const desc = document.createElement('p');
        desc.className = 'shop-card-desc';
        desc.textContent = item.description;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'shop-buy-btn';

        const isOwnedUnique =
          (item.type === 'tractor' && tractorOwned) ||
          (item.type === 'vehicle' && vehicleOwned) ||
          (item.type === 'tank' && tankOwned) ||
          (item.type === 'equipment' && Boolean(equipmentsOwned[item.equipmentType]));

        if (isOwnedUnique) {
          btn.textContent = item.type === 'tractor' || item.type === 'equipment'
            ? 'In Farm Bay ✅'
            : 'Parked in Bay ✅';
          btn.disabled = true;
        } else if (coins < item.price) {
          btn.textContent = `Need 🪙 ${item.price}`;
          btn.disabled = true;
        } else {
          btn.textContent = `Buy · 🪙 ${item.price}`;
          btn.addEventListener('click', () => this.onPurchaseItem(item));
        }

        card.append(head, desc, btn);
        gridEl.appendChild(card);
      }

      secEl.appendChild(gridEl);
      this.shopGridEl.appendChild(secEl);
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
      const consumable = selected.meta.heal || selected.meta.energy;
      this.selectedItemLabelEl.textContent = consumable
        ? `${selected.meta.name} — ${selected.meta.description} (F)`
        : `${selected.meta.name} — ${selected.meta.description}`;
    } else {
      this.selectedItemLabelEl.textContent = 'Empty Slot';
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
