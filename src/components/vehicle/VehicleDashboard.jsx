import React, { useEffect, useRef } from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';

function getControlRows(mode) {
  const rows = [
    ['W / S', 'Drive / Reverse'],
    ['A / D', 'Steer Left / Right'],
    ['SPACE', 'Hand Brake'],
  ];
  if (mode === 'tractor') {
    rows.push(['SHIFT', 'Creep Gear']);
    rows.push(['T / N', 'Hitch / Start Tool']);
    rows.push(['G / X', 'Grass Undo / Mode']);
    rows.push(['R / C', 'Refill / Center Cam']);
  } else if (mode === 'tank') {
    rows.push(['LMB', 'Fire 120mm Cannon']);
  }
  rows.push(['V / H', 'Exit / Hide Help']);
  return rows;
}

/**
 * In-Vehicle & Tractor Dashboard HUD React Component.
 */
export function VehicleDashboard() {
  const { visible, controlsCollapsed, data } = useUISlice('vehicleHud');
  const minimapRef = useRef(null);
  const actions = defaultUIStore.actions;

  useEffect(() => {
    defaultUIStore.setRef('vehMinimapCanvas', minimapRef.current);
    return () => defaultUIStore.setRef('vehMinimapCanvas', null);
  }, [visible]);

  if (!visible || !data) {
    return (
      <section id="vehicle-hud" className="veh-hud" aria-label="Vehicle dashboard" hidden />
    );
  }

  const equipPct = Math.max(0, Math.min(100, Math.round(data.equipBarPct ?? 100)));
  const absSpeed = Math.abs(data.speedMs || 0);
  const kph = Math.round(absSpeed * 3.6);
  const ratio = Math.min(1, absSpeed / Math.max(1, data.maxSpeedMs || 1));
  const rpm = Math.round(850 + ratio * 1500 + (data.throttle ? 160 : 0));
  const hours = ((data.driveSeconds || 0) / 360).toFixed(1);
  const arcTotal = 273;
  const dashOffset = Math.round(arcTotal * (1 - ratio));
  const gear = data.speedMs > 0.15 ? 'D' : data.speedMs < -0.15 ? 'R' : 'N';
  const fuelPct = Math.max(0, Math.min(100, Math.round(data.fuelPct ?? 100)));
  const healthPct = Math.max(0, Math.min(100, Math.round(data.healthPct ?? 100)));
  const gearLabel = data.handbrake
    ? 'HAND BRAKE'
    : fuelPct <= 0
      ? 'LOW FUEL LIMP'
      : healthPct <= 0
        ? 'DAMAGED LIMP'
        : data.gearLabel;
  const controlRows = getControlRows(data.mode);

  return (
    <section id="vehicle-hud" className="veh-hud" aria-label="Vehicle dashboard">
      <button
        id="veh-controls-toggle"
        className={`hud-button veh-help-pill${!controlsCollapsed ? ' is-active' : ''}`}
        type="button"
        title="Toggle Vehicle Controls [H]"
        aria-expanded={!controlsCollapsed}
        aria-controls="veh-controls-card"
        onClick={() => actions.onToggleVehicleControls?.()}
      >
        ⌨️ Controls [H]
      </button>

      <aside
        className="veh-controls-card"
        id="veh-controls-card"
        aria-label="Vehicle driving controls"
        hidden={controlsCollapsed}
      >
        <div className="veh-card-title">
          <span>CONTROLS</span>
          <span className="veh-controls-hint">[H]</span>
        </div>
        <ul className="veh-controls-list" id="veh-controls-list">
          {controlRows.map(([k, label]) => (
            <li key={k}>
              <kbd>{k}</kbd>
              <span>{label}</span>
            </li>
          ))}
        </ul>
      </aside>

      <div className="veh-topright-stack">
        <div className="veh-status-bar" id="veh-status-bar">
          <span id="veh-weather-icon">{data.weatherIcon || '☀️'}</span>
          <strong id="veh-weather-text">{data.weatherLabel || 'Clear · 24°C'}</strong>
          <span className="veh-sep">|</span>
          <strong id="veh-clock">{data.clockStr}</strong>
          <span className="veh-sep">|</span>
          <span>
            📅 <strong id="veh-date">{data.dateStr}</strong>
          </span>
        </div>

        <aside className="veh-equip-card" id="veh-equip-card">
          <div className="veh-equip-head">
            <div className="veh-equip-icon" id="veh-equip-icon">
              {data.equipIcon}
            </div>
            <div>
              <div className="veh-equip-name" id="veh-equip-name">
                {data.equipName}
              </div>
              <div
                className={`veh-equip-state ${data.equipStateClass || ''}`.trim()}
                id="veh-equip-state"
              >
                {data.equipState}
              </div>
            </div>
          </div>
          <div className="veh-equip-bar">
            <div
              className={`veh-equip-fill${equipPct <= 20 ? ' is-low' : ''}`}
              id="veh-equip-fill"
              style={{ width: `${equipPct}%` }}
            />
          </div>
          <div className="veh-equip-rows" id="veh-equip-rows">
            {(data.equipRows || []).map(([label, value, accent], idx) => (
              <div key={idx} className="veh-equip-row">
                <span>{label}</span>
                <strong className={accent ? 'is-accent' : ''}>{value}</strong>
              </div>
            ))}
          </div>
        </aside>
      </div>

      <aside className="veh-minimap-card" aria-label="Island radar map">
        <canvas ref={minimapRef} id="veh-minimap" width={168} height={168} />
        <div className="veh-minimap-coords" id="veh-minimap-coords" />
      </aside>

      <div className="veh-alerts-strip" id="veh-alerts-strip">
        <div className="veh-alert-pill is-info" id="veh-alert-1" hidden={!data.alert1Title}>
          <span>ℹ️</span>
          <div>
            <strong id="veh-alert-1-title">{data.alert1Title}</strong>
            <span id="veh-alert-1-sub">{data.alert1Sub}</span>
          </div>
        </div>
        <div className="veh-alert-pill is-warn" id="veh-alert-3" hidden={!data.alert3Title}>
          <span>⚠️</span>
          <div>
            <strong id="veh-alert-3-title">{data.alert3Title}</strong>
            <span id="veh-alert-3-sub">{data.alert3Sub}</span>
          </div>
        </div>
      </div>

      <aside className="veh-speedo-card" aria-label="Vehicle speedometer">
        <div className="veh-speedo-main">
          <svg className="veh-speedo-svg" viewBox="0 0 150 150" aria-hidden="true">
            <circle className="speedo-bg-arc" cx="75" cy="75" r="58" strokeDasharray="273 365" />
            <circle
              id="veh-speedo-arc"
              className="speedo-fill-arc"
              cx="75"
              cy="75"
              r="58"
              strokeDasharray="273 365"
              strokeDashoffset={dashOffset}
              style={{ stroke: ratio > 0.85 ? '#facc15' : '#84cc16' }}
            />
          </svg>
          <div className="veh-speedo-center">
            <div className="veh-kph-num" id="veh-kph">
              {kph}
            </div>
            <div className="veh-kph-unit">KPH</div>
            <div className="veh-rpm-text" id="veh-rpm">
              {rpm} RPM
            </div>
            <div className="veh-hrs-text" id="veh-hrs">
              ⏱️ {hours} h
            </div>
          </div>
        </div>

        <div className="veh-gear-rail" aria-label="Transmission gear">
          <span id="veh-gear-d" className={`veh-gear-letter${gear === 'D' ? ' is-active' : ''}`}>
            D
          </span>
          <span id="veh-gear-n" className={`veh-gear-letter${gear === 'N' ? ' is-active' : ''}`}>
            N
          </span>
          <span id="veh-gear-r" className={`veh-gear-letter${gear === 'R' ? ' is-active' : ''}`}>
            R
          </span>
        </div>

        <div className="veh-fuel-rail" aria-label="Vehicle fuel gauge">
          <span className="veh-fuel-icon" title="Diesel Fuel">
            ⛽
          </span>
          <div className="veh-fuel-track">
            <div
              id="veh-fuel-fill"
              className={`veh-fuel-fill${fuelPct <= 20 ? ' is-low' : ''}`}
              style={{ height: `${fuelPct}%` }}
            />
          </div>
          <span id="veh-fuel-pct" className="veh-fuel-pct">
            {fuelPct}%
          </span>
        </div>

        <div className="veh-fuel-rail veh-repair-rail" aria-label="Vehicle durability gauge">
          <span className="veh-fuel-icon" title="Vehicle Integrity">
            🔧
          </span>
          <div className="veh-fuel-track">
            <div
              id="veh-health-fill"
              className={`veh-fuel-fill veh-repair-fill${healthPct <= 25 ? ' is-low' : ''}`}
              style={{ height: `${healthPct}%` }}
            />
          </div>
          <span id="veh-health-pct" className="veh-fuel-pct">
            {healthPct}%
          </span>
        </div>

        <div className="veh-speedo-footer">
          <span className="veh-gear-pill" id="veh-gear-label">
            {gearLabel}
          </span>
        </div>
      </aside>
    </section>
  );
}
