/**
 * Tracks keyboard and mouse state for movement, mouse look, PUBG free look, firing, ADS, and zoom.
 */
export class InputManager {
  constructor(canvas = null, { canLockPointer = () => true } = {}) {
    this.canvas = canvas;
    this.canLockPointer = canLockPointer;
    this.keys = new Set();
    this.justPressed = new Set();
    this.touchButtons = new Set();
    this.touchJustPressed = new Set();
    this.touchMove = { forward: 0, right: 0 };
    this.touchSprintLocked = false;
    this.touchAimToggle = false;
    this.cameraTouch = null;

    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    this.zoomDelta = 0;
    this.isDragging = false;
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    this.justLockedClick = false;

    this._onKeyDown = this._onKeyDown.bind(this);
    this._onKeyUp = this._onKeyUp.bind(this);
    this._onBlur = this._onBlur.bind(this);
    this._onMouseDown = this._onMouseDown.bind(this);
    this._onMouseUp = this._onMouseUp.bind(this);
    this._onMouseMove = this._onMouseMove.bind(this);
    this._onWheel = this._onWheel.bind(this);
    this._onTouchStart = this._onTouchStart.bind(this);
    this._onTouchMove = this._onTouchMove.bind(this);
    this._onTouchEnd = this._onTouchEnd.bind(this);
    this._onContextMenu = (e) => e.preventDefault();

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('mousemove', this._onMouseMove);

    if (this.canvas) {
      this.canvas.addEventListener('mousedown', this._onMouseDown);
      this.canvas.addEventListener('wheel', this._onWheel, { passive: false });
      this.canvas.addEventListener('contextmenu', this._onContextMenu);
      this.canvas.addEventListener('touchstart', this._onTouchStart, { passive: false });
      this.canvas.addEventListener('touchmove', this._onTouchMove, { passive: false });
      this.canvas.addEventListener('touchend', this._onTouchEnd, { passive: false });
      this.canvas.addEventListener('touchcancel', this._onTouchEnd, { passive: false });
    }
  }

  _onKeyDown(event) {
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'AltLeft', 'AltRight', 'Tab', 'F5'].includes(
        event.code
      )
    ) {
      event.preventDefault();
    }
    if (!this.keys.has(event.code)) {
      this.justPressed.add(event.code);
    }
    this.keys.add(event.code);
  }

  _onKeyUp(event) {
    this.keys.delete(event.code);
  }

  _onBlur() {
    this.keys.clear();
    this.justPressed.clear();
    this.clearTouchInput();
    this.isDragging = false;
    this.leftMouseDown = false;
    this.rightMouseDown = false;
  }

  _onTouchStart(event) {
    if (event.target !== this.canvas) return;
    if (event.cancelable) event.preventDefault();
    if (this.cameraTouch === null && event.changedTouches.length > 0) {
      const t = event.changedTouches[0];
      this.cameraTouch = { id: t.identifier, lastX: t.clientX, lastY: t.clientY };
    }
  }

  _isCssLandscapeRotated() {
    return (
      typeof document !== 'undefined' &&
      typeof window !== 'undefined' &&
      document.body.classList.contains('force-landscape') &&
      window.innerHeight > window.innerWidth
    );
  }

  _onTouchMove(event) {
    if (!this.cameraTouch) return;
    const rotated = this._isCssLandscapeRotated();
    for (const t of event.changedTouches) {
      if (t.identifier === this.cameraTouch.id) {
        if (event.cancelable) event.preventDefault();
        const rawDx = t.clientX - this.cameraTouch.lastX;
        const rawDy = t.clientY - this.cameraTouch.lastY;
        const dx = rotated ? rawDy : rawDx;
        const dy = rotated ? -rawDx : rawDy;
        this.lookDeltaX += dx * 1.45;
        this.lookDeltaY += dy * 1.25;
        this.cameraTouch.lastX = t.clientX;
        this.cameraTouch.lastY = t.clientY;
        break;
      }
    }
  }

  _onTouchEnd(event) {
    if (!this.cameraTouch) return;
    for (const t of event.changedTouches) {
      if (t.identifier === this.cameraTouch.id) {
        this.cameraTouch = null;
        break;
      }
    }
  }

  setTouchMove(forward = 0, right = 0) {
    this.touchMove.forward = Math.max(-1, Math.min(1, Number(forward) || 0));
    this.touchMove.right = Math.max(-1, Math.min(1, Number(right) || 0));
  }

  setTouchSprintLock(locked) {
    this.touchSprintLocked = Boolean(locked);
  }

  setTouchSteer(right = 0) {
    this.touchMove.right = Math.max(-1, Math.min(1, Number(right) || 0));
  }

  setTouchHold(name, active) {
    if (active) this.touchButtons.add(name);
    else this.touchButtons.delete(name);
  }

  addTouchLookDelta(dx = 0, dy = 0) {
    this.lookDeltaX += dx * 1.35;
    this.lookDeltaY += dy * 1.15;
  }

  toggleTouchAim() {
    this.touchAimToggle = !this.touchAimToggle;
    return this.touchAimToggle;
  }

  triggerTouchKey(code) {
    if (code) this.touchJustPressed.add(code);
  }

  clearTouchInput() {
    this.touchButtons.clear();
    this.touchJustPressed.clear();
    this.touchMove.forward = 0;
    this.touchMove.right = 0;
    this.touchSprintLocked = false;
    this.touchAimToggle = false;
    this.cameraTouch = null;
  }

  _onMouseDown(event) {
    if (event.button === 0) {
      const wasLocked = this.canvas && document.pointerLockElement === this.canvas;
      this.leftMouseDown = true;
      this.isDragging = true;

      if (
        this.canvas &&
        this.canLockPointer() &&
        !wasLocked &&
        this.canvas.requestPointerLock
      ) {
        this.justLockedClick = true;
        try {
          this.canvas.requestPointerLock();
        } catch {
          // Fallback to drag look if pointer lock is blocked
        }
      }
    } else if (event.button === 2) {
      this.rightMouseDown = true;
    }
  }

  _onMouseUp(event) {
    if (event.button === 0) {
      this.isDragging = false;
      this.leftMouseDown = false;
      this.justLockedClick = false;
    } else if (event.button === 2) {
      this.rightMouseDown = false;
    }
  }

  _onMouseMove(event) {
    const locked = this.canvas && document.pointerLockElement === this.canvas;
    if (!locked && !this.isDragging) return;
    this.lookDeltaX += event.movementX || 0;
    this.lookDeltaY += event.movementY || 0;
  }

  _onWheel(event) {
    event.preventDefault();
    this.zoomDelta += event.deltaY;
  }

  exitPointerLock() {
    this.clearTouchInput();
    this.isDragging = false;
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    if (this.canvas && document.pointerLockElement === this.canvas && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  isDown(code) {
    if (code === 'Space' && this.touchButtons.has('brake')) return true;
    return this.keys.has(code);
  }

  wasPressed(code) {
    return this.justPressed.has(code) || this.touchJustPressed.has(code);
  }

  getMoveAxes() {
    const kbForward =
      (this.isDown('KeyW') || this.isDown('ArrowUp') ? 1 : 0) -
      (this.isDown('KeyS') || this.isDown('ArrowDown') ? 1 : 0);
    const kbRight =
      (this.isDown('KeyD') || this.isDown('ArrowRight') ? 1 : 0) -
      (this.isDown('KeyA') || this.isDown('ArrowLeft') ? 1 : 0);

    const pedalForward =
      (this.touchButtons.has('gas') ? 1 : 0) - (this.touchButtons.has('rev') ? 1 : 0);
    const pedalRight =
      (this.touchButtons.has('steerRight') ? 1 : 0) - (this.touchButtons.has('steerLeft') ? 1 : 0);

    const lockForward = this.touchSprintLocked ? 1 : 0;
    const forward = Math.max(-1, Math.min(1, kbForward + (this.touchMove.forward || lockForward) + pedalForward));
    const right = Math.max(-1, Math.min(1, kbRight + this.touchMove.right + pedalRight));

    return { forward, right };
  }

  getCameraTurn() {
    return 0;
  }

  isFreeLookActive() {
    return this.isDown('AltLeft') || this.isDown('AltRight');
  }

  isFiring() {
    return (this.leftMouseDown && !this.justLockedClick) || this.isDown('KeyJ') || this.touchButtons.has('fire');
  }

  isAiming() {
    return this.rightMouseDown || this.isDown('KeyK') || this.touchButtons.has('aim') || this.touchAimToggle;
  }

  isReloadPressed() {
    return this.wasPressed('KeyR');
  }

  isFireModePressed() {
    return this.wasPressed('KeyB');
  }

  consumeLookDelta() {
    const delta = { x: this.lookDeltaX, y: this.lookDeltaY };
    this.lookDeltaX = 0;
    this.lookDeltaY = 0;
    return delta;
  }

  consumeZoomDelta() {
    const delta = this.zoomDelta;
    this.zoomDelta = 0;
    return delta;
  }

  isJumpPressed() {
    return this.wasPressed('Space');
  }

  isSprinting() {
    return (
      this.touchSprintLocked ||
      this.isDown('ShiftLeft') ||
      this.isDown('ShiftRight') ||
      this.touchButtons.has('sprint') ||
      Math.hypot(this.touchMove.forward, this.touchMove.right) >= 0.85
    );
  }

  isCelebratePressed() {
    return this.wasPressed('KeyC');
  }

  isShopPressed() {
    return this.wasPressed('KeyG');
  }

  isFarmHubPressed() {
    return this.wasPressed('KeyO');
  }

  isVehicleInteractPressed() {
    return this.wasPressed('KeyF');
  }

  isQuitOrThrowPressed() {
    return this.wasPressed('KeyQ');
  }

  isAttachPressed() {
    return this.wasPressed('KeyT');
  }

  isToolTogglePressed() {
    return this.wasPressed('KeyN');
  }

  isRestoreGrassPressed() {
    return this.wasPressed('KeyX');
  }

  isControlsTogglePressed() {
    return this.wasPressed('KeyH');
  }

  isChatPressed() {
    return this.wasPressed('KeyM');
  }

  isResourcesTogglePressed() {
    return this.wasPressed('KeyU');
  }

  isAdminPressed() {
    return this.wasPressed('Backquote') || this.wasPressed('F9');
  }

  isQuickSavePressed() {
    return this.wasPressed('F5');
  }

  isInventoryPressed() {
    return this.wasPressed('KeyE') || this.wasPressed('Tab');
  }

  isUseItemPressed() {
    return this.wasPressed('KeyV');
  }

  getHotbarDigitPressed() {
    for (let i = 1; i <= 9; i += 1) {
      if (this.wasPressed(`Digit${i}`)) {
        return i - 1;
      }
    }
    return null;
  }

  isPausePressed() {
    return this.wasPressed('Escape') || this.wasPressed('KeyP');
  }

  endFrame() {
    this.justPressed.clear();
    this.touchJustPressed.clear();
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    if (this.canvas) {
      this.canvas.removeEventListener('mousedown', this._onMouseDown);
      this.canvas.removeEventListener('wheel', this._onWheel);
      this.canvas.removeEventListener('contextmenu', this._onContextMenu);
      this.canvas.removeEventListener('touchstart', this._onTouchStart);
      this.canvas.removeEventListener('touchmove', this._onTouchMove);
      this.canvas.removeEventListener('touchend', this._onTouchEnd);
      this.canvas.removeEventListener('touchcancel', this._onTouchEnd);
    }
  }
}
