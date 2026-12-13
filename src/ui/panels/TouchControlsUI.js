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
    this._input = input;
    let joyTouchId = null;
    let joyMouseDown = false;
    let steerTouchId = null;
    let steerMouseDown = false;
    const maxRadius = this.uiConfig?.joystickMaxRadiusPx ?? 44;
    const steerRadius = this.uiConfig?.steerJoystickMaxRadiusPx ?? 40;

    const resetJoy = () => {
      joyTouchId = null;
      joyMouseDown = false;
      input.setTouchMove(0, 0);
      if (r.joyKnobEl) {
        r.joyKnobEl.style.transform = 'translate(0px, 0px)';
      }
    };

    const resetSteer = () => {
      steerTouchId = null;
      steerMouseDown = false;
      input.setTouchMove(0, 0);
      if (r.vehSteerKnobEl) {
        r.vehSteerKnobEl.style.transform = 'translate(0px, 0px)';
      }
    };
    const activeResetFns = [];
    this._resetJoysticks = () => {
      resetJoy();
      resetSteer();
      for (const fn of activeResetFns) fn();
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

    const updateSteerPoint = (clientX, clientY) => {
      if (!r.vehSteerBaseEl) return;
      const rect = r.vehSteerBaseEl.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const { dx: rawDx } = mapTouchToGameAxes(clientX - cx, clientY - cy, isCssLandscapeRotated());
      const dx = Math.max(-steerRadius, Math.min(steerRadius, rawDx));
      if (r.vehSteerKnobEl) {
        r.vehSteerKnobEl.style.transform = `translate(${dx.toFixed(1)}px, 0px)`;
      }
      // Horizontal steering only; forward/backward comes strictly from right throttle pill
      input.setTouchMove(0, dx / steerRadius);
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
      r.joyBaseEl.addEventListener('mousedown', (e) => {
        if (this.isEditingLayout()) return;
        e.preventDefault();
        joyMouseDown = true;
        updateJoyPoint(e.clientX, e.clientY);
      });
      window.addEventListener('mousemove', (e) => {
        if (joyMouseDown) updateJoyPoint(e.clientX, e.clientY);
      });
      window.addEventListener('mouseup', () => {
        if (joyMouseDown) resetJoy();
      });
    }

    if (r.vehSteerBaseEl) {
      r.vehSteerBaseEl.addEventListener(
        'touchstart',
        (e) => {
          if (this.isEditingLayout()) return;
          if (e.cancelable) e.preventDefault();
          if (steerTouchId === null && e.changedTouches.length > 0) {
            const t = e.changedTouches[0];
            steerTouchId = t.identifier;
            updateSteerPoint(t.clientX, t.clientY);
          }
        },
        { passive: false }
      );
      r.vehSteerBaseEl.addEventListener(
        'touchmove',
        (e) => {
          if (this.isEditingLayout()) return;
          for (const t of e.changedTouches) {
            if (t.identifier === steerTouchId) {
              if (e.cancelable) e.preventDefault();
              updateSteerPoint(t.clientX, t.clientY);
              break;
            }
          }
        },
        { passive: false }
      );
      const endSteer = (e) => {
        for (const t of e.changedTouches) {
          if (t.identifier === steerTouchId) {
            if (e.cancelable) e.preventDefault();
            resetSteer();
            break;
          }
        }
      };
      r.vehSteerBaseEl.addEventListener('touchend', endSteer, { passive: false });
      r.vehSteerBaseEl.addEventListener('touchcancel', endSteer, { passive: false });
      r.vehSteerBaseEl.addEventListener('mousedown', (e) => {
        if (this.isEditingLayout()) return;
        e.preventDefault();
        steerMouseDown = true;
        updateSteerPoint(e.clientX, e.clientY);
      });
      window.addEventListener('mousemove', (e) => {
        if (steerMouseDown) updateSteerPoint(e.clientX, e.clientY);
      });
      window.addEventListener('mouseup', () => {
        if (steerMouseDown) resetSteer();
      });
    }

    const bindHold = (btn, holdName) => {
      if (!btn) return;
      const activeTouchIds = new Set();
      let mouseActive = false;
      const syncHold = () => {
        const isHeld = activeTouchIds.size > 0 || mouseActive;
        btn.classList.toggle('is-active', isHeld);
        input.setTouchHold(holdName, isHeld);
      };
      btn.addEventListener(
        'touchstart',
        (e) => {
          if (this.isEditingLayout()) return;
          if (e.cancelable) e.preventDefault();
          for (const t of e.changedTouches) activeTouchIds.add(t.identifier);
          syncHold();
        },
        { passive: false }
      );
      const onTouchEnd = (e) => {
        if (e.cancelable) e.preventDefault();
        for (const t of e.changedTouches) activeTouchIds.delete(t.identifier);
        syncHold();
      };
      btn.addEventListener('touchend', onTouchEnd, { passive: false });
      btn.addEventListener('touchcancel', onTouchEnd, { passive: false });
      btn.addEventListener('mousedown', (e) => {
        if (this.isEditingLayout()) return;
        e.preventDefault();
        mouseActive = true;
        syncHold();
      });
      const onMouseEnd = () => {
        if (!mouseActive) return;
        mouseActive = false;
        syncHold();
      };
      btn.addEventListener('mouseup', onMouseEnd);
      btn.addEventListener('mouseleave', onMouseEnd);
      window.addEventListener('mouseup', onMouseEnd);
      const resetThisHold = () => {
        activeTouchIds.clear();
        mouseActive = false;
        syncHold();
      };
      activeResetFns.push(resetThisHold);
      window.addEventListener('blur', resetThisHold);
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
    bindHold(r.fwdBtn, 'gas');
    bindHold(r.bwdBtn, 'rev');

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
    bindTap(r.useBtn, 'KeyV');
    bindTap(r.interactBtn, 'KeyG');
    bindTap(r.driveBtn, 'KeyF');
    bindTap(r.exitBtn, 'KeyQ');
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
      this._resetJoysticks?.();
      this._input?.clearTouchInput?.();
      return;
    }

    r.rootEl.hidden = false;
    const driving = Boolean(state.drivingMode);
    if (this._lastDriving !== driving) {
      this._lastDriving = driving;
      this._resetJoysticks?.();
      this._input?.clearTouchInput?.();
    }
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
      if (r.reloadBtn) {
        r.reloadBtn.hidden = !(state.hasGun || state.canRefillCan);
        r.reloadBtn.textContent = state.canRefillCan ? '💧' : '🔄';
      }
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

    const isTractor = state.drivingMode === 'tractor' || state.drivingMode === 'harvester';
    const isHarvester = state.drivingMode === 'harvester';
    const isTank = state.drivingMode === 'tank';
    const showTractorRow =
      isTractor &&
      Boolean(
        state.canHitch ||
          state.hasAttached ||
          isHarvester ||
          state.canUndoPlow ||
          state.refillLabel ||
          state.vehInteractLabel
      );
    if (r.tractorRowEl) r.tractorRowEl.hidden = !showTractorRow;
    if (r.tankRowEl) r.tankRowEl.hidden = !isTank;

    if (isTractor) {
      if (r.hitchBtn) {
        r.hitchBtn.hidden = isHarvester || !state.canHitch;
        r.hitchBtn.textContent = state.hasAttached ? '🔓 Detach' : '🔗 Hitch';
      }
      if (r.toolBtn) {
        r.toolBtn.hidden = !(state.hasAttached || isHarvester);
        r.toolBtn.textContent = state.toolActive ? '⏸️ Stop' : isHarvester ? '🌾 Cut ON' : '▶️ Start';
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
