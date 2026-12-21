import React, { useEffect, useRef } from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';

/**
 * Contextual combat, radar, prompt, underwater tint, status banner, and foot-mode card overlays.
 */
export function CombatOverlays() {
  const topHud = useUISlice('topHud');
  const vitals = useUISlice('vitals');
  const weapon = useUISlice('weapon');
  const crosshair = useUISlice('crosshair');
  const hitMarker = useUISlice('hitMarker');
  const damageFlash = useUISlice('damageFlash');
  const interactPrompt = useUISlice('interactPrompt');
  const banner = useUISlice('banner');
  const farmHud = useUISlice('farmHud');
  const touch = useUISlice('touch');
  const radarCanvasRef = useRef(null);

  useEffect(() => {
    defaultUIStore.setRef('pirateRadarCanvas', radarCanvasRef.current);
    return () => defaultUIStore.setRef('pirateRadarCanvas', null);
  }, []);

  const gapPx = Math.round(4 + (crosshair.spreadRatio ?? 0.4) * 18);

  const handleWeaponModeTap = (e) => {
    if (e.cancelable) e.preventDefault();
    touch.input?.triggerTouchKey?.('KeyB');
  };

  return (
    <>
      <div id="underwater-tint" className="underwater-tint" aria-hidden="true" hidden={!vitals.underwater} />
      <div
        id="damage-vignette"
        className={`damage-vignette${damageFlash.active ? ' is-active' : ''}`}
        aria-hidden="true"
      />

      <div id="status-banner" className="banner" role="status" aria-live="polite" hidden={!banner.visible}>
        {banner.message}
      </div>

      <div id="interact-prompt" className="interact-prompt" role="status" aria-live="polite" hidden={!interactPrompt}>
        {interactPrompt}
      </div>

      <aside className="pirate-radar-box" id="pirate-radar-box" aria-label="Island tactical radar">
        <canvas
          ref={radarCanvasRef}
          id="pirate-radar-canvas"
          width={168}
          height={168}
        />
        <span className="radar-dir radar-n">N</span>
        <span className="radar-dir radar-e">E</span>
        <span className="radar-dir radar-s">S</span>
        <span className="radar-dir radar-w">W</span>
      </aside>

      <div
        id="crosshair"
        className={`crosshair${crosshair.adsActive ? ' is-ads' : ''}`}
        aria-hidden="true"
        hidden={!crosshair.visible}
        style={{ '--ch-gap': `${gapPx}px` }}
      >
        <span className="ch-tick ch-top" />
        <span className="ch-tick ch-bottom" />
        <span className="ch-tick ch-left" />
        <span className="ch-tick ch-right" />
      </div>

      <div
        id="hit-marker"
        className={`hit-marker${hitMarker.isHead ? ' is-head' : ''}`}
        aria-hidden="true"
        hidden={!hitMarker.visible}
      >
        <span />
        <span />
        <span />
        <span />
        {hitMarker.damage > 0 ? (
          <strong className={`hit-damage-pop${hitMarker.isHead ? ' is-head' : ''}`}>
            {hitMarker.isHead ? `CRIT -${hitMarker.damage}` : `-${hitMarker.damage}`}
          </strong>
        ) : null}
      </div>

      {weapon ? (
        <aside id="weapon-hud" className="weapon-hud" aria-label="Equipped weapon">
          <div className="weapon-top">
            <strong id="weapon-name">{weapon.name}</strong>
            <span
              id="weapon-mode"
              className="weapon-mode"
              onTouchStart={handleWeaponModeTap}
              onClick={(e) => {
                if (e.detail > 0) handleWeaponModeTap(e);
              }}
            >
              {weapon.canToggleMode ? `${weapon.mode} (B)` : weapon.mode}
            </span>
          </div>
          <div className="weapon-ammo">
            <span
              id="weapon-mag"
              className={`ammo-mag${weapon.mag <= Math.ceil(weapon.magSize * 0.2) ? ' is-low' : ''}`}
            >
              {weapon.mag}
            </span>
            <span className="ammo-sep">/</span>
            <span id="weapon-reserve" className="ammo-reserve">
              {weapon.reserve}
            </span>
            <span id="weapon-caliber" className="ammo-caliber">
              {weapon.ammoLabel}
            </span>
          </div>
          <div id="reload-track" className="reload-track" hidden={!weapon.reloading}>
            <div
              id="reload-fill"
              className="reload-fill"
              style={{ width: `${weapon.reloading ? Math.round((weapon.reloadProgress || 0) * 100) : 0}%` }}
            />
          </div>
        </aside>
      ) : null}

      {farmHud ? (
        <aside id="farm-hud" className="weapon-hud farm-hud" aria-label="Farming and expansion status">
          <div className="weapon-top">
            <strong id="farm-title">{farmHud.title}</strong>
            <span id="farm-badge" className="weapon-mode">
              {farmHud.badge}
            </span>
          </div>
          <div className="farm-sub" id="farm-sub">
            {farmHud.sub}
          </div>
        </aside>
      ) : null}
    </>
  );
}
