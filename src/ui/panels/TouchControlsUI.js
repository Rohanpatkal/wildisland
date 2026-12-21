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
    this._cleanups = [];
  }

  /**
   * Removes all element and global listeners registered by `bindInput`.
   */
  destroy() {
    this._resetJoysticks?.();
    this._input?.clearTouchInput?.();
    for (let i = 0; i < this._cleanups.length; i += 1) {
      this._cleanups[i]();
    }
    this._cleanups.length = 0;
    this.bound = false;
  }

  /**
   * Attaches touch & pointer handlers to `InputManager`.
   * @param {import('../../core/InputManager.js').InputManager} input
   */
  bindInput(input) {
    if (!input) return;
    if (this.bound) {
      if (this._input === input) return;
      this.destroy();
    }
    this.bound = true;

    const win = typeof window !== 'undefined' ? window : null;
    const doc = typeof document !== 'undefined' ? document : null;
    const listen = (target, type, handler, opts) => {
      if (!target?.addEventListener) return;
      target.addEventListener(type, handler, opts);
      this._cleanups.push(() => target.removeEventListener?.(type, handler, opts));
    };

    const r = this.refs;
    this._input = input;
    let joyTouchId = null;
    let joyMouseDown = false;
    let sprintLocked = false;
    let steerTouchId = null;
    let steerMouseDown = false;
    const maxRadius = this.uiConfig?.joystickMaxRadiusPx ?? 44;
    const steerRadius = this.uiConfig?.steerJoystickMaxRadiusPx ?? 40;

    const setSprintLockUI = (locked) => {
      sprintLocked = Boolean(locked);
      input.setTouchSprintLock?.(sprintLocked);
      r.joyBaseEl?.classList?.toggle('is-sprint-locked', sprintLocked);
      r.sprintLockEl?.classList?.toggle('is-active', sprintLocked);
      if (sprintLocked && r.joyKnobEl) {
        r.joyKnobEl.style.transform = `translate(0px, ${(-maxRadius * 0.92).toFixed(1)}px)`;
      }
    };

    const resetJoy = ({ keepLock = false } = {}) => {
      joyTouchId = null;
      joyMouseDown = false;
      if (keepLock && sprintLocked) {
        input.setTouchMove(1, 0);
        r.joyBaseEl?.classList?.add('is-sprinting');
        r.joyBaseEl?.classList?.remove('is-sprint-ready');
        if (r.joyKnobEl) {
          r.joyKnobEl.style.transform = `translate(0px, ${(-maxRadius * 0.92).toFixed(1)}px)`;
        }
        return;
      }
      setSprintLockUI(false);
      input.setTouchMove(0, 0);
      r.joyBaseEl?.classList?.remove('is-sprinting', 'is-sprint-ready');
      if (r.joyKnobEl) {
        r.joyKnobEl.style.transform = 'translate(0px, 0px)';
      }
    };

    const resetSteer = () => {
      steerTouchId = null;
      steerMouseDown = false;
      input.setTouchSteer(0);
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
      const mapped = mapTouchToGameAxes(clientX - cx, clientY - cy, isCssLandscapeRotated());
      let dx = mapped.dx;
      let dy = mapped.dy;
      const rawDy = dy;
      const rawDx = dx;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        const s = maxRadius / dist;
        dx *= s;
        dy *= s;
      }
      if (r.joyKnobEl) {
        r.joyKnobEl.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
      }
      // Show Sprint Lock badge above joystick when pulling upward; lock when pulled past the upper edge
      const pullingUp = rawDy < -maxRadius * 0.35;
      r.joyBaseEl.classList?.toggle('is-sprint-ready', pullingUp);
      if (rawDy <= -maxRadius * 1.05 && Math.abs(rawDx) <= maxRadius * 0.85) {
        setSprintLockUI(true);
      } else if (sprintLocked && rawDy > -maxRadius * 0.22) {
        setSprintLockUI(false);
      }
      r.joyBaseEl.classList?.toggle('is-sprinting', sprintLocked || Math.min(1, dist / maxRadius) >= 0.85);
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
      // Horizontal steering only; preserves forward axis while FS16 throttle handles gas/reverse
      input.setTouchSteer(dx / steerRadius);
    };

    if (r.joyBaseEl) {
      listen(
        r.joyBaseEl,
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
      listen(
        r.joyBaseEl,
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
        if (joyTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === joyTouchId) {
            if (e.cancelable && e.target === r.joyBaseEl) e.preventDefault();
            resetJoy({ keepLock: true });
            break;
          }
        }
      };
      if (r.sprintLockEl) {
        listen(
          r.sprintLockEl,
          'touchstart',
          (e) => {
            if (this.isEditingLayout()) return;
            if (e.cancelable) e.preventDefault();
            if (sprintLocked) {
              setSprintLockUI(false);
              resetJoy({ keepLock: false });
            } else {
              setSprintLockUI(true);
              resetJoy({ keepLock: true });
            }
          },
          { passive: false }
        );
      }
      listen(r.joyBaseEl, 'touchend', endJoy, { passive: false });
      listen(r.joyBaseEl, 'touchcancel', () => resetJoy({ keepLock: false }), { passive: false });
      listen(win, 'touchend', endJoy, { passive: true });
      listen(win, 'touchcancel', () => resetJoy({ keepLock: false }), { passive: true });
      listen(r.joyBaseEl, 'mousedown', (e) => {
        if (this.isEditingLayout()) return;
        e.preventDefault();
        joyMouseDown = true;
        updateJoyPoint(e.clientX, e.clientY);
      });
      listen(win, 'mousemove', (e) => {
        if (joyMouseDown) updateJoyPoint(e.clientX, e.clientY);
      });
      listen(win, 'mouseup', () => {
        if (joyMouseDown) resetJoy({ keepLock: true });
      });
    }

    if (r.vehSteerBaseEl) {
      listen(
        r.vehSteerBaseEl,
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
      listen(
        r.vehSteerBaseEl,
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
        if (steerTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === steerTouchId) {
            if (e.cancelable && e.target === r.vehSteerBaseEl) e.preventDefault();
            resetSteer();
            break;
          }
        }
      };
      listen(r.vehSteerBaseEl, 'touchend', endSteer, { passive: false });
      listen(r.vehSteerBaseEl, 'touchcancel', endSteer, { passive: false });
      listen(win, 'touchend', endSteer, { passive: true });
      listen(win, 'touchcancel', endSteer, { passive: true });
      listen(r.vehSteerBaseEl, 'mousedown', (e) => {
        if (this.isEditingLayout()) return;
        e.preventDefault();
        steerMouseDown = true;
        updateSteerPoint(e.clientX, e.clientY);
      });
      listen(win, 'mousemove', (e) => {
        if (steerMouseDown) updateSteerPoint(e.clientX, e.clientY);
      });
      listen(win, 'mouseup', () => {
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
      listen(
        btn,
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
        let changed = false;
        for (const t of e.changedTouches) {
          if (activeTouchIds.delete(t.identifier)) changed = true;
        }
        if (changed) {
          if (e.cancelable && e.target === btn) e.preventDefault();
          syncHold();
        }
      };
      listen(btn, 'touchend', onTouchEnd, { passive: false });
      listen(btn, 'touchcancel', onTouchEnd, { passive: false });
      listen(win, 'touchend', onTouchEnd, { passive: true });
      listen(win, 'touchcancel', onTouchEnd, { passive: true });
      listen(btn, 'mousedown', (e) => {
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
      listen(btn, 'mouseup', onMouseEnd);
      listen(btn, 'mouseleave', onMouseEnd);
      listen(win, 'mouseup', onMouseEnd);
      const resetThisHold = () => {
        activeTouchIds.clear();
        mouseActive = false;
        syncHold();
      };
      activeResetFns.push(resetThisHold);
      listen(win, 'blur', resetThisHold);
    };

    const bindTap = (btn, keyCode) => {
      if (!btn) return;
      const fireTap = (e) => {
        if (this.isEditingLayout()) return;
        if (e.cancelable) e.preventDefault();
        input.triggerTouchKey(keyCode);
      };
      listen(btn, 'touchstart', fireTap, { passive: false });
      listen(btn, 'click', (e) => {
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

      const resetFire = () => {
        fireTouchId = null;
        r.fireBtn.classList.remove('is-active');
        input.setTouchHold('fire', false);
      };
      activeResetFns.push(resetFire);

      listen(
        r.fireBtn,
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
      listen(
        r.fireBtn,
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
        if (fireTouchId === null) return;
        for (const t of e.changedTouches) {
          if (t.identifier === fireTouchId) {
            if (e.cancelable && e.target === r.fireBtn) e.preventDefault();
            resetFire();
            break;
          }
        }
      };
      listen(r.fireBtn, 'touchend', endFire, { passive: false });
      listen(r.fireBtn, 'touchcancel', endFire, { passive: false });
      listen(win, 'touchend', endFire, { passive: true });
      listen(win, 'touchcancel', endFire, { passive: true });
      listen(r.fireBtn, 'mousedown', (e) => {
        if (this.isEditingLayout()) return;
        e.preventDefault();
        r.fireBtn.classList.add('is-active');
        input.setTouchHold('fire', true);
      });
      const stopMouseFire = () => {
        r.fireBtn.classList.remove('is-active');
        input.setTouchHold('fire', false);
      };
      listen(r.fireBtn, 'mouseup', stopMouseFire);
      listen(r.fireBtn, 'mouseleave', stopMouseFire);
      listen(win, 'mouseup', stopMouseFire);
    }

    if (r.aimBtn) {
      const onAimToggle = (e) => {
        if (this.isEditingLayout()) return;
        if (e.cancelable) e.preventDefault();
        const active = input.toggleTouchAim();
        r.aimBtn.classList.toggle('is-active', active);
      };
      listen(r.aimBtn, 'touchstart', onAimToggle, { passive: false });
      listen(r.aimBtn, 'click', (e) => {
        if (e.detail > 0) onAimToggle(e);
      });
    }

    if (r.weaponModeEl) {
      listen(
        r.weaponModeEl,
        'touchstart',
        (e) => {
          if (e.cancelable) e.preventDefault();
          input.triggerTouchKey('KeyB');
        },
        { passive: false }
      );
      listen(r.weaponModeEl, 'click', (e) => {
        if (e.detail > 0) input.triggerTouchKey('KeyB');
      });
    }

    const onVisChange = () => {
      if (doc?.hidden) {
        this._resetJoysticks?.();
        input.clearTouchInput();
      }
    };
    listen(doc, 'visibilitychange', onVisChange);
    listen(win, 'blur', () => {
      this._resetJoysticks?.();
      input.clearTouchInput();
    });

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
        r.aimBtn.classList.toggle('is-active', Boolean(state.aimActive));
      }
      if (r.reloadBtn) {
        r.reloadBtn.hidden = !(state.hasGun || state.canRefillCan);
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
