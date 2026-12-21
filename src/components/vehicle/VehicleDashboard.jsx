import React, { useEffect, useRef } from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';

/**
 * Unified In-Vehicle & Tractor Dashboard HUD React Component.
 * Displays compact upper-left square minimap, upper-right Vehicle Health only,
 * and bottom-center Speed (KPH) + Fuel (%) dashboard across Desktop and Mobile.
 */
export function VehicleDashboard() {
  const { visible, data } = useUISlice('vehicleHud');
  const minimapRef = useRef(null);

  useEffect(() => {
    defaultUIStore.setRef('vehMinimapCanvas', minimapRef.current);
    return () => defaultUIStore.setRef('vehMinimapCanvas', null);
  }, [visible]);

  if (!visible || !data) {
    return (
      <section id="vehicle-hud" className="veh-hud" aria-label="Vehicle dashboard" hidden />
    );
  }

  const absSpeed = Math.abs(data.speedMs || 0);
  const kph = Math.round(absSpeed * 3.6);
  const ratio = Math.min(1, absSpeed / Math.max(1, data.maxSpeedMs || 1));
  const arcTotal = 273;
  const dashOffset = Math.round(arcTotal * (1 - ratio));
  const fuelPct = Math.max(0, Math.min(100, Math.round(data.fuelPct ?? 100)));
  const healthPct = Math.max(0, Math.min(100, Math.round(data.healthPct ?? 100)));
  const gearLabel = (data.speedMs || 0) > 0.25 ? 'FWD' : (data.speedMs || 0) < -0.25 ? 'REV' : 'P';
  const showImplement =
    (data.mode === 'tractor' || data.mode === 'harvester') && Boolean(data.equipName);
  const equipBarPct = Math.max(0, Math.min(100, Math.round(data.equipBarPct ?? 0)));

  return (
    <section id="vehicle-hud" className="veh-hud is-mobile-hud" aria-label="Vehicle dashboard">
      <aside className="veh-health-only-card" id="veh-health-card" aria-label="Vehicle Health">
        <div className="veh-health-shield" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <path
              fill="currentColor"
              d="M12 2L4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3zm-1.1 13.3L7.6 12l1.4-1.4 1.9 1.9 4.1-4.1 1.4 1.4-5.5 5.5z"
            />
          </svg>
        </div>
        <div className="veh-health-meta">
          <span className="veh-health-title">Vehicle Health</span>
          <div className="veh-health-row">
            <div
              className="veh-health-bar-track"
              role="progressbar"
              aria-label="Vehicle Health"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={healthPct}
            >
              <div
                id="veh-health-only-fill"
                className={`veh-health-bar-fill${healthPct <= 25 ? ' is-low' : healthPct <= 50 ? ' is-warn' : ''}`}
                style={{ width: `${healthPct}%` }}
              />
            </div>
            <strong id="veh-health-only-pct" className="veh-health-pct-text">
              {healthPct}%
            </strong>
          </div>
        </div>
      </aside>

      <aside className="veh-minimap-card is-mobile-minimap" aria-label="Island tactical minimap">
        <canvas ref={minimapRef} id="veh-minimap" width={168} height={168} />
        <span className="radar-dir radar-n">N</span>
        <span className="radar-dir radar-e">E</span>
        <span className="radar-dir radar-s">S</span>
        <span className="radar-dir radar-w">W</span>
      </aside>

      <aside className="veh-speedo-card is-mobile-compact" aria-label="Vehicle speedometer">
        {showImplement ? (
          <div className="veh-implement-chip" id="veh-implement-chip" aria-label="Implement and Hopper">
            <div className="veh-imp-top">
              <span className="veh-imp-name">
                {data.equipIcon || '🚜'} {data.equipName}
              </span>
              <span className={`veh-imp-state${data.equipStateClass ? ` ${data.equipStateClass}` : ''}`}>
                {data.equipState}
              </span>
            </div>
            <div className="veh-imp-bar">
              <div className="veh-imp-fill" style={{ width: `${equipBarPct}%` }} />
            </div>
          </div>
        ) : null}
        <div className="veh-mobile-stat is-speed">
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
          <div className="veh-mobile-speed-center">
            <div className="veh-kph-num" id="veh-kph">
              {kph}
            </div>
            <div className="veh-kph-unit">KPH · {gearLabel}</div>
          </div>
        </div>

        <div className="veh-mobile-divider" aria-hidden="true" />

        <div className="veh-mobile-stat is-fuel">
          <svg
            className={`veh-mobile-icon is-fuel-icon${fuelPct <= 20 ? ' is-low' : ''}`}
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path
              fill="currentColor"
              d="M19.77 7.23l.01-.01-3.72-3.72L15 4.56l2.11 2.11c-.94.36-1.61 1.26-1.61 2.33a2.5 2.5 0 0 0 2.5 2.5c.36 0 .69-.08 1-.21v7.21a1 1 0 0 1-2 0V14a2 2 0 0 0-2-2h-1V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v16h10v-7.5h1.5v5a2.5 2.5 0 0 0 5 0V9c0-.69-.28-1.32-.73-1.77zM12 10H6V5h6v5z"
            />
          </svg>
          <strong id="veh-fuel-pct" className={`veh-mobile-val${fuelPct <= 20 ? ' is-low' : ''}`}>
            {fuelPct}%
          </strong>
        </div>
      </aside>
    </section>
  );
}
