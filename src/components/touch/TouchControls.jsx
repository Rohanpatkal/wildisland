import React, { useEffect, useRef } from 'react';
import { TouchControlsUI } from '../../ui/panels/TouchControlsUI.js';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';

/**
 * Mobile Touch Controls & Layout Drag Editor React Component.
 * Binds passive:false touch listeners via TouchControlsUI so camera/joystick dragging
 * never hits passive-event browser warnings.
 */
export function TouchControls() {
  const touch = useUISlice('touch');
  const uiConfig = useUISlice('uiConfig');
  const shop = useUISlice('shop');
  const storage = useUISlice('storage');
  const inv = useUISlice('inventory');
  const pause = useUISlice('pause');
  const settings = useUISlice('settings');
  const save = useUISlice('save');
  const mp = useUISlice('mp');
  const controls = useUISlice('controls');
  const admin = useUISlice('admin');

  const modalOpen = Boolean(
    shop.open ||
      storage.open ||
      inv.open ||
      pause.open ||
      settings.open ||
      save.open ||
      mp.open ||
      controls.open ||
      admin.open
  );
  const s = touch.hudState || {};
  const touchActive = Boolean(touch.enabled && !modalOpen && touch.hudState);
  const driving = Boolean(s.drivingMode);
  const isTractor = s.drivingMode === 'tractor' || s.drivingMode === 'harvester';
  const isHarvester = s.drivingMode === 'harvester';
  const isTank = s.drivingMode === 'tank';
  const showTractorRow =
    isTractor &&
    Boolean(
      s.canHitch ||
        s.hasAttached ||
        isHarvester ||
        s.canUndoPlow ||
        s.refillLabel ||
        s.vehInteractLabel
    );

  const refs = {
    rootEl: useRef(null),
    footLeftEl: useRef(null),
    footRightEl: useRef(null),
    vehLeftEl: useRef(null),
    vehRightEl: useRef(null),
    joyBaseEl: useRef(null),
    joyKnobEl: useRef(null),
    sprintLockEl: useRef(null),
    vehSteerBaseEl: useRef(null),
    vehSteerKnobEl: useRef(null),
    fireBtn: useRef(null),
    fireLabelEl: useRef(null),
    fireLeftBtn: useRef(null),
    aimBtn: useRef(null),
    jumpBtn: useRef(null),
    reloadBtn: useRef(null),
    modeBtn: useRef(null),
    useBtn: useRef(null),
    interactBtn: useRef(null),
    driveBtn: useRef(null),
    exitBtn: useRef(null),
    tractorRowEl: useRef(null),
    tankRowEl: useRef(null),
    hitchBtn: useRef(null),
    toolBtn: useRef(null),
    undoBtn: useRef(null),
    refillBtn: useRef(null),
    vehInteractBtn: useRef(null),
    tankFireBtn: useRef(null),
    fwdBtn: useRef(null),
    bwdBtn: useRef(null),
  };

  const editingRef = useRef(touch.editingLayout);
  editingRef.current = touch.editingLayout;

  const offsetsRef = useRef(touch.offsets);
  offsetsRef.current = touch.offsets;

  const touchUIRef = useRef(null);

  useEffect(() => {
    const resolvedRefs = {};
    for (const [k, r] of Object.entries(refs)) {
      resolvedRefs[k] = r.current;
    }
    resolvedRefs.weaponModeEl = document.getElementById('weapon-mode');

    const touchUI = new TouchControlsUI({
      refs: resolvedRefs,
      uiConfig: uiConfig?.touch || {},
      isEditingLayoutFn: () => Boolean(editingRef.current),
    });
    touchUIRef.current = touchUI;
    if (touch.input) {
      touchUI.bindInput(touch.input);
    }

    // Bind draggable Layout Alignment controls onto the touch triggers
    const dragItems = [
      { el: resolvedRefs.joyBaseEl, key: 'joy', name: 'Move Joystick' },
      { el: resolvedRefs.fireLeftBtn, key: 'fireLeft', name: 'Left Quick Fire' },
      { el: resolvedRefs.fireBtn, key: 'fireRight', name: 'Right Fire Trigger' },
      { el: resolvedRefs.aimBtn, key: 'aim', name: 'Scope / Aim' },
      { el: resolvedRefs.jumpBtn, key: 'jump', name: 'Jump' },
      { el: resolvedRefs.reloadBtn, key: 'reload', name: 'Reload' },
    ];
    const cleanups = [];
    for (const item of dragItems) {
      if (!item.el) continue;
      let startX = 0;
      let startY = 0;
      let baseOffX = 0;
      let baseOffY = 0;
      let dragging = false;

      const begin = (cx, cy) => {
        if (!editingRef.current) return;
        dragging = true;
        startX = cx;
        startY = cy;
        const cur = offsetsRef.current?.[item.key] || { x: 0, y: 0 };
        baseOffX = cur.x || 0;
        baseOffY = cur.y || 0;
        item.el.classList.add('is-dragging');
        defaultUIStore.actions.onSetLayoutSelectedLabel?.(
          `Aligning: ${item.name} (${baseOffX}px, ${baseOffY}px)`
        );
      };
      const move = (cx, cy) => {
        if (!dragging || !editingRef.current) return;
        const nx = Math.round(Math.max(-340, Math.min(340, baseOffX + (cx - startX))));
        const ny = Math.round(Math.max(-300, Math.min(200, baseOffY + (cy - startY))));
        defaultUIStore.actions.onUpdateTouchOffset?.(item.key, nx, ny, item.name);
      };
      const end = () => {
        if (!dragging) return;
        dragging = false;
        item.el.classList.remove('is-dragging');
      };

      const onMouseDown = (e) => {
        if (!editingRef.current) return;
        e.preventDefault();
        begin(e.clientX, e.clientY);
      };
      const onMouseMove = (e) => move(e.clientX, e.clientY);
      const onTouchStart = (e) => {
        if (!editingRef.current || e.changedTouches.length === 0) return;
        if (e.cancelable) e.preventDefault();
        begin(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      };
      const onTouchMove = (e) => {
        if (!dragging || !editingRef.current || e.changedTouches.length === 0) return;
        move(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      };

      item.el.addEventListener('mousedown', onMouseDown);
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', end);
      item.el.addEventListener('touchstart', onTouchStart, { passive: false });
      window.addEventListener('touchmove', onTouchMove, { passive: false });
      window.addEventListener('touchend', end);
      window.addEventListener('touchcancel', end);

      cleanups.push(() => {
        item.el.removeEventListener('mousedown', onMouseDown);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', end);
        item.el.removeEventListener('touchstart', onTouchStart);
        window.removeEventListener('touchmove', onTouchMove);
        window.removeEventListener('touchend', end);
        window.removeEventListener('touchcancel', end);
      });
    }

    return () => {
      for (const fn of cleanups) fn();
      touchUI.destroy();
      if (touchUIRef.current === touchUI) {
        touchUIRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (touchUIRef.current && touch.input) {
      touchUIRef.current.bindInput(touch.input);
    }
  }, [touch.input]);

  useEffect(() => {
    const active = Boolean(touch.enabled && !modalOpen);
    touchUIRef.current?.updateState(active, touch.hudState);
    if (!active) {
      touch.input?.clearTouchInput?.();
    }
  }, [touch.enabled, touch.hudState, touch.input, modalOpen, shop.coins, inv.slots]);

  return (
    <section
      ref={refs.rootEl}
      id="touch-controls"
      className="touch-controls"
      aria-label="Touch screen controls"
      hidden={!touchActive}
    >
      <div ref={refs.footLeftEl} id="touch-foot-left" className="touch-left-zone" hidden={driving}>
        <button
          ref={refs.fireLeftBtn}
          id="touch-fire-left"
          className="touch-btn pubg-circle-btn pubg-left-fire"
          type="button"
          aria-label="Left Thumb Fire"
          hidden={driving || !s.hasPrimaryAction}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M13 3l-2 4v11h4V7l-2-4zm-6 9l-1.5 3v4H8v-4L7 12zm10 0l-1 3v4h2.5v-4L17 12z"
            />
          </svg>
        </button>
        <div ref={refs.joyBaseEl} id="touch-joy-base" className="touch-joy-base" aria-label="Movement joystick">
          <div ref={refs.sprintLockEl} id="touch-sprint-lock" className="touch-sprint-lock" aria-hidden="true">
            🏃<span>LOCK</span>
          </div>
          <div ref={refs.joyKnobEl} id="touch-joy-knob" className="touch-joy-knob" />
          <span className="touch-joy-hint">MOVE</span>
        </div>
      </div>

      <div ref={refs.vehLeftEl} id="touch-veh-left" className="touch-left-zone touch-veh-left" hidden={!driving}>
        <div
          ref={refs.vehSteerBaseEl}
          id="touch-veh-steer-base"
          className="touch-veh-steer-joy"
          role="slider"
          aria-label="Vehicle Steering Joystick"
          aria-valuemin={-100}
          aria-valuemax={100}
          aria-valuenow={0}
        >
          <span className="steer-arrow is-left" aria-hidden="true">
            ◀
          </span>
          <div ref={refs.vehSteerKnobEl} id="touch-veh-steer-knob" className="touch-veh-steer-knob" />
          <span className="steer-arrow is-right" aria-hidden="true">
            ▶
          </span>
        </div>
      </div>

      <div ref={refs.footRightEl} id="touch-foot-right" className="touch-right-zone" hidden={driving}>
        <div className="touch-context-row">
          <button ref={refs.interactBtn} id="touch-interact-btn" className="touch-btn touch-ctx-btn" type="button" hidden={driving || !s.interactLabel}>
            {s.interactLabel || '🤝 Interact'}
          </button>
          <button ref={refs.driveBtn} id="touch-drive-btn" className="touch-btn touch-ctx-btn" type="button" hidden={driving || !s.driveLabel}>
            {s.driveLabel || '🚜 Drive'}
          </button>
          <button ref={refs.useBtn} id="touch-use-btn" className="touch-btn touch-ctx-btn" type="button" hidden={driving || !s.hasConsumable}>
            💊 Use
          </button>
          <button ref={refs.modeBtn} id="touch-mode-btn" className="touch-btn touch-ctx-btn" type="button" hidden={driving || !s.canToggleMode}>
            {s.canToggleMode ? `🔁 ${s.fireModeLabel || 'AUTO'}` : '🔁 AUTO'}
          </button>
        </div>
        <div className="pubg-action-arc">
          <button
            ref={refs.aimBtn}
            id="touch-aim-btn"
            className="touch-btn pubg-circle-btn pubg-arc-aim"
            type="button"
            aria-label="Scope / Aim"
            hidden={driving || !s.hasAimAction}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="12" cy="12" r="6.5" fill="none" stroke="currentColor" strokeWidth="2" />
              <circle cx="12" cy="12" r="1.8" fill="currentColor" />
              <path
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                d="M12 2.5V6M12 18V21.5M2.5 12H6M18 12H21.5"
              />
            </svg>
          </button>
          <button
            ref={refs.jumpBtn}
            id="touch-jump-btn"
            className="touch-btn pubg-circle-btn pubg-arc-jump"
            type="button"
            aria-label="Jump"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M12 4.5l-6.2 6.2 1.8 1.8 3.1-3.1V19.5h2.6V9.4l3.1 3.1 1.8-1.8L12 4.5z"
              />
            </svg>
          </button>
          <button
            ref={refs.reloadBtn}
            id="touch-reload-btn"
            className="touch-btn pubg-circle-btn pubg-arc-reload"
            type="button"
            aria-label={s.canRefillCan ? 'Refill Water' : 'Reload'}
            hidden={driving || !(s.hasGun || s.canRefillCan)}
          >
            {s.canRefillCan ? (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M12 3.2S6.5 9.8 6.5 14a5.5 5.5 0 0 0 11 0c0-4.2-5.5-10.8-5.5-10.8z"
                />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M17.65 6.35A7.95 7.95 0 0 0 12 4a8 8 0 1 0 7.75 10h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"
                />
              </svg>
            )}
          </button>
          <button
            ref={refs.fireBtn}
            id="touch-fire-btn"
            className="touch-btn pubg-fire-trigger ff-fire-trigger"
            type="button"
            aria-label="Fire / Action"
            hidden={driving || !s.hasPrimaryAction}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M12 2.5L9.4 7.8v10.7a1.5 1.5 0 0 0 1.5 1.5h2.2a1.5 1.5 0 0 0 1.5-1.5V7.8L12 2.5zm-5.2 9.2L5.3 15v5h2v-5l-.5-3.3zm10.4 0L16.7 15v5h2v-5l-1.5-3.3z"
              />
            </svg>
            <span ref={refs.fireLabelEl} id="touch-fire-label">
              {s.fireShortLabel || 'FIRE'}
            </span>
          </button>
        </div>
      </div>

      <div ref={refs.vehRightEl} id="touch-veh-right" className="touch-right-zone touch-veh-right" hidden={!driving}>
        <div className="touch-veh-side-stack">
          <div className="touch-veh-top-pills">
            <button
              ref={refs.exitBtn}
              id="touch-exit-btn"
              className="touch-btn touch-ctx-btn touch-exit-pill"
              type="button"
              aria-label="Exit Vehicle"
            >
              🚪 Exit
            </button>
          </div>
          <div ref={refs.tractorRowEl} id="touch-tractor-row" className="touch-context-row" hidden={!showTractorRow}>
            <button ref={refs.hitchBtn} id="touch-hitch-btn" className="touch-btn touch-ctx-btn" type="button" hidden={!isTractor || isHarvester || !s.canHitch}>
              {s.hasAttached ? '🔓 Detach' : '🔗 Hitch'}
            </button>
            <button ref={refs.toolBtn} id="touch-tool-btn" className="touch-btn touch-ctx-btn" type="button" hidden={!isTractor || (!s.hasAttached && !isHarvester)}>
              {s.toolActive ? '⏸️ Stop' : isHarvester ? '🌾 Cut ON' : '▶️ Start'}
            </button>
            <button ref={refs.undoBtn} id="touch-undo-btn" className="touch-btn touch-ctx-btn" type="button" hidden={!isTractor || !s.canUndoPlow}>
              ↩ Undo
            </button>
            <button ref={refs.refillBtn} id="touch-refill-btn" className="touch-btn touch-ctx-btn" type="button" hidden={!isTractor || !s.refillLabel}>
              {s.refillLabel || '💧 Refill'}
            </button>
            <button
              ref={refs.vehInteractBtn}
              id="touch-veh-interact-btn"
              className="touch-btn touch-ctx-btn"
              type="button"
              hidden={!isTractor || !s.vehInteractLabel}
            >
              {s.vehInteractLabel || '💲 Sell'}
            </button>
          </div>
          <div ref={refs.tankRowEl} id="touch-tank-row" className="touch-context-row" hidden={!isTank}>
            <button
              ref={refs.tankFireBtn}
              id="touch-tank-fire-btn"
              className="touch-btn touch-primary-btn touch-cannon-btn"
              type="button"
            >
              💥 Fire 120mm
            </button>
          </div>
        </div>

        <div id="touch-veh-throttle-pill" className="touch-veh-throttle-pill" aria-label="Forward and backward controls">
          <button
            ref={refs.fwdBtn}
            id="touch-fwd-btn"
            className="touch-btn touch-throttle-btn is-fwd"
            type="button"
            aria-label="Forward"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M12 5.4l-6.6 6.6 1.8 1.8L12 9l4.8 4.8 1.8-1.8L12 5.4zm0 6.2l-6.6 6.6 1.8 1.8L12 15.2l4.8 4.8 1.8-1.8-6.6-6.6z"
              />
            </svg>
          </button>
          <div className="touch-throttle-divider" aria-hidden="true" />
          <button
            ref={refs.bwdBtn}
            id="touch-bwd-btn"
            className="touch-btn touch-throttle-btn is-bwd"
            type="button"
            aria-label="Backward"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M12 18.6l6.6-6.6-1.8-1.8L12 15l-4.8-4.8-1.8 1.8 6.6 6.6zm0-6.2l6.6-6.6-1.8-1.8L12 8.8 7.2 4 5.4 5.8 12 12.4z"
              />
            </svg>
          </button>
        </div>
      </div>
    </section>
  );
}
