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

  const refs = {
    rootEl: useRef(null),
    footLeftEl: useRef(null),
    footRightEl: useRef(null),
    vehLeftEl: useRef(null),
    vehRightEl: useRef(null),
    joyBaseEl: useRef(null),
    joyKnobEl: useRef(null),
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
    steerLeftBtn: useRef(null),
    steerRightBtn: useRef(null),
    exitBtn: useRef(null),
    camBtn: useRef(null),
    tractorRowEl: useRef(null),
    tankRowEl: useRef(null),
    hitchBtn: useRef(null),
    toolBtn: useRef(null),
    undoBtn: useRef(null),
    refillBtn: useRef(null),
    vehInteractBtn: useRef(null),
    tankFireBtn: useRef(null),
    brakeBtn: useRef(null),
    revBtn: useRef(null),
    gasBtn: useRef(null),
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
    };
  }, []);

  useEffect(() => {
    if (touchUIRef.current && touch.input) {
      touchUIRef.current.bindInput(touch.input);
    }
  }, [touch.input]);

  useEffect(() => {
    touchUIRef.current?.updateState(touch.enabled, touch.hudState);
  }, [touch.enabled, touch.hudState]);

  return (
    <section
      ref={refs.rootEl}
      id="touch-controls"
      className="touch-controls"
      aria-label="Touch screen controls"
      hidden
    >
      <div ref={refs.footLeftEl} id="touch-foot-left" className="touch-left-zone">
        <button
          ref={refs.fireLeftBtn}
          id="touch-fire-left"
          className="touch-btn pubg-circle-btn pubg-left-fire"
          type="button"
          aria-label="Left Thumb Fire"
          hidden
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="currentColor"
              d="M13 3l-2 4v11h4V7l-2-4zm-6 9l-1.5 3v4H8v-4L7 12zm10 0l-1 3v4h2.5v-4L17 12z"
            />
          </svg>
        </button>
        <div ref={refs.joyBaseEl} id="touch-joy-base" className="touch-joy-base" aria-label="Movement joystick">
          <div ref={refs.joyKnobEl} id="touch-joy-knob" className="touch-joy-knob" />
          <span className="touch-joy-hint">MOVE</span>
        </div>
      </div>

      <div ref={refs.vehLeftEl} id="touch-veh-left" className="touch-left-zone" hidden>
        <div className="touch-veh-steer-row">
          <button
            ref={refs.steerLeftBtn}
            id="touch-steer-left"
            className="touch-btn touch-steer-btn"
            type="button"
            aria-label="Steer Left"
          >
            ◀
          </button>
          <button
            ref={refs.steerRightBtn}
            id="touch-steer-right"
            className="touch-btn touch-steer-btn"
            type="button"
            aria-label="Steer Right"
          >
            ▶
          </button>
        </div>
        <div className="touch-veh-actions-row">
          <button ref={refs.exitBtn} id="touch-exit-btn" className="touch-btn touch-pill-btn" type="button">
            🚪 Exit
          </button>
          <button ref={refs.camBtn} id="touch-cam-btn" className="touch-btn touch-pill-btn" type="button" hidden>
            🎥 Cam
          </button>
        </div>
      </div>

      <div ref={refs.footRightEl} id="touch-foot-right" className="touch-right-zone">
        <div className="touch-context-row">
          <button ref={refs.interactBtn} id="touch-interact-btn" className="touch-btn touch-ctx-btn" type="button" hidden>
            🤝 Interact
          </button>
          <button ref={refs.driveBtn} id="touch-drive-btn" className="touch-btn touch-ctx-btn" type="button" hidden>
            🚜 Drive
          </button>
          <button ref={refs.useBtn} id="touch-use-btn" className="touch-btn touch-ctx-btn" type="button" hidden>
            💊 Use
          </button>
          <button ref={refs.modeBtn} id="touch-mode-btn" className="touch-btn touch-ctx-btn" type="button" hidden>
            🔁 AUTO
          </button>
        </div>
        <div className="pubg-action-arc">
          <button
            ref={refs.aimBtn}
            id="touch-aim-btn"
            className="touch-btn pubg-circle-btn pubg-arc-aim"
            type="button"
            aria-label="Scope / Aim"
          >
            🎯
          </button>
          <button
            ref={refs.jumpBtn}
            id="touch-jump-btn"
            className="touch-btn pubg-circle-btn pubg-arc-jump"
            type="button"
            aria-label="Jump"
          >
            ⬆️
          </button>
          <button
            ref={refs.reloadBtn}
            id="touch-reload-btn"
            className="touch-btn pubg-circle-btn pubg-arc-reload"
            type="button"
            aria-label="Reload"
            hidden
          >
            🔄
          </button>
          <button
            ref={refs.fireBtn}
            id="touch-fire-btn"
            className="touch-btn pubg-fire-trigger"
            type="button"
            aria-label="Fire / Action"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M12 2L9.5 7v11.5a1.5 1.5 0 0 0 1.5 1.5h2a1.5 1.5 0 0 0 1.5-1.5V7L12 2zm-5 9.5L5.5 15v5h2v-5L7 11.5zm10 0L16.5 15v5h2v-5L17 11.5z"
              />
            </svg>
            <span ref={refs.fireLabelEl} id="touch-fire-label">
              FIRE
            </span>
          </button>
        </div>
      </div>

      <div ref={refs.vehRightEl} id="touch-veh-right" className="touch-right-zone" hidden>
        <div ref={refs.tractorRowEl} id="touch-tractor-row" className="touch-context-row" hidden>
          <button ref={refs.hitchBtn} id="touch-hitch-btn" className="touch-btn touch-ctx-btn" type="button">
            🔗 Hitch
          </button>
          <button ref={refs.toolBtn} id="touch-tool-btn" className="touch-btn touch-ctx-btn" type="button">
            ▶️ Start
          </button>
          <button ref={refs.undoBtn} id="touch-undo-btn" className="touch-btn touch-ctx-btn" type="button" hidden>
            ↩ Undo
          </button>
          <button ref={refs.refillBtn} id="touch-refill-btn" className="touch-btn touch-ctx-btn" type="button">
            💧 Refill
          </button>
          <button
            ref={refs.vehInteractBtn}
            id="touch-veh-interact-btn"
            className="touch-btn touch-ctx-btn"
            type="button"
            hidden
          >
            💲 Sell
          </button>
        </div>
        <div ref={refs.tankRowEl} id="touch-tank-row" className="touch-context-row" hidden>
          <button
            ref={refs.tankFireBtn}
            id="touch-tank-fire-btn"
            className="touch-btn touch-primary-btn touch-cannon-btn"
            type="button"
          >
            💥 Fire 120mm
          </button>
        </div>
        <div className="touch-pedals-row">
          <button ref={refs.brakeBtn} id="touch-brake-btn" className="touch-btn touch-pedal-btn is-brake" type="button">
            🛑
          </button>
          <button ref={refs.revBtn} id="touch-rev-btn" className="touch-btn touch-pedal-btn is-rev" type="button">
            ▼ Rev
          </button>
          <button ref={refs.gasBtn} id="touch-gas-btn" className="touch-btn touch-pedal-btn is-gas" type="button">
            ▲ Gas
          </button>
        </div>
      </div>
    </section>
  );
}
