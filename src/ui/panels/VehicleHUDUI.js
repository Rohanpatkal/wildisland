/**
 * Modular In-Vehicle & Tractor Dashboard HUD controller.
 * Manages desktop control hints (collapsed by default via ui.config.json),
 * weather/time strip, attached equipment status, radial speedometer, and minimap.
 */
export class VehicleHUDUI {
  /**
   * @param {object} options
   */
  constructor({
    rootEl,
    controlsCardEl,
    controlsListEl,
    controlsToggleBtn,
    weatherIconEl,
    weatherTextEl,
    clockEl,
    dateEl,
    equipIconEl,
    equipNameEl,
    equipStateEl,
    equipFillEl,
    equipRowsEl,
    minimapCtx,
    minimapCoordsEl,
    kphEl,
    rpmEl,
    hrsEl,
    speedoArcEl,
    gearDEl,
    gearNEl,
    gearREl,
    gearLabelEl,
    fuelFillEl,
    fuelPctEl,
    healthFillEl,
    healthPctEl,
    alert1El,
    alert1TitleEl,
    alert1SubEl,
    alert3El,
    alert3TitleEl,
    alert3SubEl,
    renderMinimapFn,
    uiConfig = {},
  }) {
    this.rootEl = rootEl;
    this.controlsCardEl = controlsCardEl;
    this.controlsListEl = controlsListEl;
    this.controlsToggleBtn = controlsToggleBtn;
    this.weatherIconEl = weatherIconEl;
    this.weatherTextEl = weatherTextEl;
    this.clockEl = clockEl;
    this.dateEl = dateEl;
    this.equipIconEl = equipIconEl;
    this.equipNameEl = equipNameEl;
    this.equipStateEl = equipStateEl;
    this.equipFillEl = equipFillEl;
    this.equipRowsEl = equipRowsEl;
    this.minimapCtx = minimapCtx;
    this.minimapCoordsEl = minimapCoordsEl;
    this.kphEl = kphEl;
    this.rpmEl = rpmEl;
    this.hrsEl = hrsEl;
    this.speedoArcEl = speedoArcEl;
    this.gearDEl = gearDEl;
    this.gearNEl = gearNEl;
    this.gearREl = gearREl;
    this.gearLabelEl = gearLabelEl;
    this.fuelFillEl = fuelFillEl;
    this.fuelPctEl = fuelPctEl;
    this.healthFillEl = healthFillEl;
    this.healthPctEl = healthPctEl;
    this.alert1El = alert1El;
    this.alert1TitleEl = alert1TitleEl;
    this.alert1SubEl = alert1SubEl;
    this.alert3El = alert3El;
    this.alert3TitleEl = alert3TitleEl;
    this.alert3SubEl = alert3SubEl;
    this.renderMinimapFn = renderMinimapFn;
    this.uiConfig = uiConfig;

    this.controlsCollapsed = uiConfig?.collapseVehicleControlsByDefault ?? true;
    this.lastControlKey = null;
  }

  /**
   * Toggles the desktop keyboard-controls cheat card (`[H]`).
   */
  toggleControls() {
    this.controlsCollapsed = !this.controlsCollapsed;
    if (this.controlsCardEl) {
      this.controlsCardEl.hidden = this.controlsCollapsed;
    }
    if (this.controlsToggleBtn) {
      this.controlsToggleBtn.setAttribute('aria-expanded', String(!this.controlsCollapsed));
      this.controlsToggleBtn.classList.toggle('is-active', !this.controlsCollapsed);
    }
  }

  /**
   * Updates all vehicle dashboard panels from `Game._buildVehicleHudData()`.
   * @param {object | null} data
   */
  update(data) {
    if (!this.rootEl) return;
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('is-driving', Boolean(data));
    }
    if (!data) {
      this.rootEl.hidden = true;
      return;
    }

    this.rootEl.hidden = false;
    if (this.controlsCardEl) {
      this.controlsCardEl.hidden = this.controlsCollapsed;
    }
    if (this.controlsToggleBtn) {
      this.controlsToggleBtn.setAttribute('aria-expanded', String(!this.controlsCollapsed));
      this.controlsToggleBtn.classList.toggle('is-active', !this.controlsCollapsed);
    }

    // 1. Desktop Controls Card (rebuilt only when vehicle mode or attachment changes)
    const controlKey = `${data.mode}:${data.attachedType || 'none'}`;
    if (this.controlsListEl && this.lastControlKey !== controlKey && typeof document !== 'undefined') {
      this.lastControlKey = controlKey;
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
      } else if (data.mode === 'harvester') {
        rows.push(['SHIFT', 'Creep Gear']);
        rows.push(['N', 'Toggle Header Cutter']);
        rows.push(['R', 'Move Wheat to Bag']);
        rows.push(['G / C', 'Unload/Sell / Center Cam']);
      } else if (data.mode === 'tank') {
        rows.push(['LMB', 'Fire 120mm Cannon']);
      }
      rows.push(['Q / H', 'Exit / Hide Help']);
      this.controlsListEl.innerHTML = '';
      for (const [key, label] of rows) {
        const li = document.createElement('li');
        li.innerHTML = `<kbd>${key}</kbd><span>${label}</span>`;
        this.controlsListEl.appendChild(li);
      }
    }

    // 2. Weather, Clock, Date (coins omitted — shown in top-center HUD pill)
    if (this.weatherIconEl) this.weatherIconEl.textContent = data.weatherIcon || '☀️';
    if (this.weatherTextEl) this.weatherTextEl.textContent = data.weatherLabel || 'Clear · 24°C';
    if (this.clockEl) this.clockEl.textContent = data.clockStr;
    if (this.dateEl) this.dateEl.textContent = data.dateStr;

    // 3. Equipment & Field Info Card
    if (this.equipIconEl) this.equipIconEl.textContent = data.equipIcon;
    if (this.equipNameEl) this.equipNameEl.textContent = data.equipName;
    if (this.equipStateEl) {
      this.equipStateEl.textContent = data.equipState;
      this.equipStateEl.className = `veh-equip-state ${data.equipStateClass || ''}`.trim();
    }
    if (this.equipFillEl) {
      const pct = Math.max(0, Math.min(100, Math.round(data.equipBarPct)));
      this.equipFillEl.style.width = `${pct}%`;
      this.equipFillEl.classList.toggle('is-low', pct <= 20);
    }
    if (this.equipRowsEl && typeof document !== 'undefined') {
      this.equipRowsEl.innerHTML = '';
      for (const [label, value, accent] of data.equipRows || []) {
        const row = document.createElement('div');
        row.className = 'veh-equip-row';
        row.innerHTML = `<span>${label}</span><strong class="${accent ? 'is-accent' : ''}">${value}</strong>`;
        this.equipRowsEl.appendChild(row);
      }
    }

    // 4. Radial Speedometer, Gear, Fuel & Durability
    const absSpeed = Math.abs(data.speedMs);
    const kph = Math.round(absSpeed * 3.6);
    const ratio = Math.min(1, absSpeed / Math.max(1, data.maxSpeedMs));
    const rpm = Math.round(850 + ratio * 1500 + (data.throttle ? 160 : 0));
    const hours = (data.driveSeconds / 360).toFixed(1);

    if (this.kphEl) this.kphEl.textContent = String(kph);
    if (this.rpmEl) this.rpmEl.textContent = `${rpm} RPM`;
    if (this.hrsEl) this.hrsEl.textContent = `⏱️ ${hours} h`;
    if (this.speedoArcEl) {
      const arcTotal = 273;
      this.speedoArcEl.style.strokeDashoffset = String(Math.round(arcTotal * (1 - ratio)));
      this.speedoArcEl.style.stroke = ratio > 0.85 ? '#facc15' : '#84cc16';
    }

    const gear = data.speedMs > 0.15 ? 'D' : data.speedMs < -0.15 ? 'R' : 'N';
    this.gearDEl?.classList.toggle('is-active', gear === 'D');
    this.gearNEl?.classList.toggle('is-active', gear === 'N');
    this.gearREl?.classList.toggle('is-active', gear === 'R');

    const fuelPct = Math.max(0, Math.min(100, Math.round(data.fuelPct ?? 100)));
    const healthPct = Math.max(0, Math.min(100, Math.round(data.healthPct ?? 100)));
    if (this.gearLabelEl) {
      this.gearLabelEl.textContent = data.handbrake
        ? 'HAND BRAKE'
        : fuelPct <= 0
          ? 'LOW FUEL LIMP'
          : healthPct <= 0
            ? 'DAMAGED LIMP'
            : data.gearLabel;
    }
    if (this.fuelFillEl) {
      this.fuelFillEl.style.height = `${fuelPct}%`;
      this.fuelFillEl.classList.toggle('is-low', fuelPct <= 20);
    }
    if (this.fuelPctEl) this.fuelPctEl.textContent = `${fuelPct}%`;
    if (this.healthFillEl) {
      this.healthFillEl.style.height = `${healthPct}%`;
      this.healthFillEl.classList.toggle('is-low', healthPct <= 25);
    }
    if (this.healthPctEl) this.healthPctEl.textContent = `${healthPct}%`;

    // 5. Contextual Action Prompts (Alert 1 & Alert 3)
    if (this.alert1El) {
      if (data.alert1Title) {
        this.alert1El.hidden = false;
        this.alert1TitleEl.textContent = data.alert1Title;
        this.alert1SubEl.textContent = data.alert1Sub;
      } else {
        this.alert1El.hidden = true;
      }
    }
    if (this.alert3El) {
      if (data.alert3Title) {
        this.alert3El.hidden = false;
        this.alert3TitleEl.textContent = data.alert3Title;
        this.alert3SubEl.textContent = data.alert3Sub;
      } else {
        this.alert3El.hidden = true;
      }
    }

    // 6. Mini-Map
    if (this.renderMinimapFn) {
      this.renderMinimapFn(this.minimapCtx, data, this.minimapCoordsEl);
    }
  }
}
