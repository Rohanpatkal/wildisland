/**
 * Maps physical screen touch offsets/deltas into game-space coordinates when CSS
 * portrait-to-landscape rotation (`transform: rotate(90deg)`) is active.
 * @param {number} dxScreen
 * @param {number} dyScreen
 * @param {boolean} isCssRotated
 * @returns {{ dx: number, dy: number }}
 */
export function mapTouchToGameAxes(dxScreen, dyScreen, isCssRotated) {
  if (!isCssRotated) return { dx: dxScreen, dy: dyScreen };
  return { dx: dyScreen, dy: -dxScreen };
}

function isCssLandscapeRotated() {
  return (
    typeof document !== 'undefined' &&
    typeof window !== 'undefined' &&
    document.body.classList.contains('force-landscape') &&
    window.innerHeight > window.innerWidth
  );
}

/**
 * Modular Touch Controls UI controller for Mobile Combat, Vehicle Driving, and Tractor Farming.
 * Isolates joystick/pedal/action bindings and contextual visibility from HUD.js.
 */
export class TouchControlsUI {
  /**
   * @param {object} options
   */
  constructor({ refs, uiConfig = {}, isEditingLayoutFn = () => false }) {
    this.refs = refs;
    this.uiConfig = uiConfig;
    this.isEditingLayout = isEditingLayoutFn;
    this.bound = false;
  }

  /**
   * Attaches touch & pointer handlers to `InputManager`.
   * @param {import('../../core/InputManager.js').InputManager} input
   */
  bindInput(input) {
    if (!input || this.bound) return;
    this.bound = true;

    const r = this.refs;
    let joyTouchId = null;
    const maxRadius = this.uiConfig?.joystickMaxRadiusPx ?? 44;

    const resetJoy = () => {
      joyTouchId = null;
      input.setTouchMove(0, 0);
      if (r.joyKnobEl) {
        r.joyKnobEl.style.transform = 'translate(0px, 0px)';
      }
    };

    const updateJoyPoint = (clientX, clientY) => {
      if (!r.joyBaseEl) return;
      const rect = r.joyBaseEl.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      let { dx, dy } = mapTouchToGameAxes(clientX - cx, clientY - cy, isCssLandscapeRotated());
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        const s = maxRadius / dist;
        dx *= s;
        dy *= s;
      }
      if (r.joyKnobEl) {
        r.joyKnobEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
      }
      input.setTouchMove(-dy / maxRadius, dx / maxRadius);
    };

    if (r.joyBaseEl) {
      r.joyBaseEl.addEventListener(
        'touchstart',
        (e) => {
          if (this.isEditingLayout()) return;
          if (e.cancelable) e.preventDefault();
          if (joyTouchId === null && e.changedTouches.length > 0) {
            const t = e.changedTouches[0];
            joyTouchId = t.identifier;
            updateJoyPoint(t.clientX, t.clientY);
          }
        },
        { passive: false }
      );
      r.joyBaseEl.addEventListener(
        'touchmove',
        (e) => {
          if (this.isEditingLayout()) return;
          for (const t of e.changedTouches) {
            if (t.identifier === joyTouchId) {
              if (e.cancelable) e.preventDefault();
              updateJoyPoint(t.clientX, t.clientY);
              break;
            }
          }
        },
        { passive: false }
      );
      const endJoy = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === joyTouchId) {
            if (e.cancelable) e.preventDefault();
            resetJoy();
            break;
          }
        }
      };
      r.joyBaseEl.addEventListener('touchend', endJoy, { passive: false });
      r.joyBaseEl.addEventListener('touchcancel', endJoy, { passive: false });
    }

    const bindHold = (btn, holdName) => {
      if (!btn) return;
      const onStart = (e) => {
        if (this.isEditingLayout()) return;
        if (e.cancelable) e.preventDefault();
        btn.classList.add('is-active');
        input.setTouchHold(holdName, true);
      };
      const onEnd = (e) => {
        if (this.isEditingLayout()) return;
        if (e.cancelable) e.preventDefault();
        btn.classList.remove('is-active');
        input.setTouchHold(holdName, false);
      };
      btn.addEventListener('touchstart', onStart, { passive: false });
      btn.addEventListener('touchend', onEnd, { passive: false });
      btn.addEventListener('touchcancel', onEnd, { passive: false });
      btn.addEventListener('mousedown', onStart);
      btn.addEventListener('mouseup', onEnd);
      btn.addEventListener('mouseleave', onEnd);
    };

    const bindTap = (btn, keyCode) => {
      if (!btn) return;
      const fireTap = (e) => {
        if (this.isEditingLayout()) return;
        if (e.cancelable) e.preventDefault();
        input.triggerTouchKey(keyCode);
      };
      btn.addEventListener('touchstart', fireTap, { passive: false });
      btn.addEventListener('click', (e) => {
        if (this.isEditingLayout()) return;
        if (e.detail > 0) input.triggerTouchKey(keyCode);
      });
    };

    bindHold(r.fireLeftBtn, 'fire');
    bindHold(r.tankFireBtn, 'fire');
    bindHold(r.gasBtn, 'gas');
    bindHold(r.revBtn, 'rev');
    bindHold(r.brakeBtn, 'brake');
    bindHold(r.steerLeftBtn, 'steerLeft');
    bindHold(r.steerRightBtn, 'steerRight');

    // Right Fire Trigger supports Drag-to-Aim while firing cleanly without colliding with swipe zone
    if (r.fireBtn) {
      let fireTouchId = null;
      let fireLastX = 0;
      let fireLastY = 0;

      r.fireBtn.addEventListener(
        'touchstart',
        (e) => {
          if (this.isEditingLayout()) return;
          if (e.cancelable) e.preventDefault();
          if (fireTouchId === null && e.changedTouches.length > 0) {
            const t = e.changedTouches[0];
            fireTouchId = t.identifier;
            fireLastX = t.clientX;
            fireLastY = t.clientY;
            r.fireBtn.classList.add('is-active');
            input.setTouchHold('fire', true);
          }
        },
        { passive: false }
      );
      r.fireBtn.addEventListener(
        'touchmove',
        (e) => {
          if (this.isEditingLayout()) return;
          for (const t of e.changedTouches) {
            if (t.identifier === fireTouchId) {
              if (e.cancelable) e.preventDefault();
              const { dx, dy } = mapTouchToGameAxes(
                t.clientX - fireLastX,
                t.clientY - fireLastY,
                isCssLandscapeRotated()
              );
              input.addTouchLookDelta(dx, dy);
              fireLastX = t.clientX;
              fireLastY = t.clientY;
              break;
            }
          }
        },
        { passive: false }
      );
      const endFire = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === fireTouchId) {
            if (e.cancelable) e.preventDefault();
            fireTouchId = null;
            r.fireBtn.classList.remove('is-active');
            input.setTouchHold('fire', false);
            break;
          }
        }
      };
      r.fireBtn.addEventListener('touchend', endFire, { passive: false });
      r.fireBtn.addEventListener('touchcancel', endFire, { passive: false });
      r.fireBtn.addEventListener('mousedown', (e) => {
        if (this.isEditingLayout()) return;
        e.preventDefault();
        r.fireBtn.classList.add('is-active');
        input.setTouchHold('fire', true);
      });
      const stopMouseFire = () => {
        r.fireBtn.classList.remove('is-active');
        input.setTouchHold('fire', false);
      };
      r.fireBtn.addEventListener('mouseup', stopMouseFire);
      r.fireBtn.addEventListener('mouseleave', stopMouseFire);
    }

    if (r.aimBtn) {
      const onAimToggle = (e) => {
        if (this.isEditingLayout()) return;
        if (e.cancelable) e.preventDefault();
        const active = input.toggleTouchAim();
        r.aimBtn.classList.toggle('is-active', active);
      };
      r.aimBtn.addEventListener('touchstart', onAimToggle, { passive: false });
      r.aimBtn.addEventListener('click', (e) => {
        if (e.detail > 0) onAimToggle(e);
      });
    }

    if (r.weaponModeEl) {
      r.weaponModeEl.addEventListener(
        'touchstart',
        (e) => {
          if (e.cancelable) e.preventDefault();
          input.triggerTouchKey('KeyB');
        },
        { passive: false }
      );
      r.weaponModeEl.addEventListener('click', (e) => {
        if (e.detail > 0) input.triggerTouchKey('KeyB');
      });
    }

    bindTap(r.jumpBtn, 'Space');
    bindTap(r.reloadBtn, 'KeyR');
    bindTap(r.modeBtn, 'KeyB');
    bindTap(r.useBtn, 'KeyF');
    bindTap(r.interactBtn, 'KeyG');
    bindTap(r.driveBtn, 'KeyV');
    bindTap(r.exitBtn, 'KeyV');
    bindTap(r.camBtn, 'KeyC');
    bindTap(r.hitchBtn, 'KeyT');
    bindTap(r.toolBtn, 'KeyN');
    bindTap(r.undoBtn, 'KeyX');
    bindTap(r.refillBtn, 'KeyR');
    bindTap(r.vehInteractBtn, 'KeyG');
  }

  /**
   * Updates visible contextual touch buttons cleanly for Foot Combat vs Driving Modes.
   * @param {boolean} touchEnabled
   * @param {object | null} state
   */
  updateState(touchEnabled, state) {
    const r = this.refs;
    if (!r.rootEl) return;
    if (!touchEnabled || !state) {
      r.rootEl.hidden = true;
      return;
    }

    r.rootEl.hidden = false;
    const driving = Boolean(state.drivingMode);
    if (r.footLeftEl) r.footLeftEl.hidden = driving;
    if (r.footRightEl) r.footRightEl.hidden = driving;
    if (r.vehLeftEl) r.vehLeftEl.hidden = !driving;
    if (r.vehRightEl) r.vehRightEl.hidden = !driving;

    if (!driving) {
      if (r.fireBtn) r.fireBtn.hidden = !state.hasPrimaryAction;
      if (r.fireLabelEl) r.fireLabelEl.textContent = state.fireShortLabel || 'FIRE';
      if (r.fireLeftBtn) r.fireLeftBtn.hidden = !state.hasPrimaryAction;
      if (r.aimBtn) {
        r.aimBtn.hidden = !state.hasAimAction;
        r.aimBtn.textContent = state.aimIcon || '🎯';
        r.aimBtn.classList.toggle('is-active', Boolean(state.aimActive));
      }
      if (r.reloadBtn) r.reloadBtn.hidden = !state.hasGun;
      if (r.modeBtn) {
        r.modeBtn.hidden = !state.canToggleMode;
        if (state.canToggleMode) {
          r.modeBtn.textContent = `🔁 ${state.fireModeLabel || 'AUTO'}`;
        }
      }
      if (r.useBtn) r.useBtn.hidden = !state.hasConsumable;
      if (r.interactBtn) {
        r.interactBtn.hidden = !state.interactLabel;
        if (state.interactLabel) r.interactBtn.textContent = state.interactLabel;
      }
      if (r.driveBtn) {
        r.driveBtn.hidden = !state.driveLabel;
        if (state.driveLabel) r.driveBtn.textContent = state.driveLabel;
      }
      return;
    }

    const isTractor = state.drivingMode === 'tractor';
    const isTank = state.drivingMode === 'tank';
    if (r.tractorRowEl) r.tractorRowEl.hidden = !isTractor;
    if (r.tankRowEl) r.tankRowEl.hidden = !isTank;
    if (r.camBtn) r.camBtn.hidden = !isTractor;

    if (isTractor) {
      if (r.hitchBtn) {
        r.hitchBtn.hidden = !state.canHitch;
        r.hitchBtn.textContent = state.hasAttached ? '🔓 Detach' : '🔗 Hitch';
      }
      if (r.toolBtn) {
        r.toolBtn.hidden = !state.hasAttached;
        r.toolBtn.textContent = state.toolActive ? '⏸️ Stop' : '▶️ Start';
        r.toolBtn.classList.toggle('is-active', Boolean(state.toolActive));
      }
      if (r.undoBtn) {
        r.undoBtn.hidden = !state.canUndoPlow;
      }
      if (r.refillBtn) {
        r.refillBtn.hidden = !state.refillLabel;
        if (state.refillLabel) r.refillBtn.textContent = state.refillLabel;
      }
      if (r.vehInteractBtn) {
        r.vehInteractBtn.hidden = !state.vehInteractLabel;
        if (state.vehInteractLabel) r.vehInteractBtn.textContent = state.vehInteractLabel;
      }
    }
  }
}
