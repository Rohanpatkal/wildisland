/**
 * Tracks keyboard and mouse state for movement, mouse look, PUBG free look, firing, ADS, and zoom.
 */
export class InputManager {
  constructor(canvas = null, { canLockPointer = () => true } = {}) {
    this.canvas = canvas;
    this.canLockPointer = canLockPointer;
    this.keys = new Set();
    this.justPressed = new Set();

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
    }
  }

  _onKeyDown(event) {
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (
      ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'AltLeft', 'AltRight', 'Tab'].includes(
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
    this.isDragging = false;
    this.leftMouseDown = false;
    this.rightMouseDown = false;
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
    this.isDragging = false;
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    if (this.canvas && document.pointerLockElement === this.canvas && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  isDown(code) {
    return this.keys.has(code);
  }

  wasPressed(code) {
    return this.justPressed.has(code);
  }

  getMoveAxes() {
    const forward =
      (this.isDown('KeyW') || this.isDown('ArrowUp') ? 1 : 0) -
      (this.isDown('KeyS') || this.isDown('ArrowDown') ? 1 : 0);
    const right =
      (this.isDown('KeyD') || this.isDown('ArrowRight') ? 1 : 0) -
      (this.isDown('KeyA') || this.isDown('ArrowLeft') ? 1 : 0);

    return { forward, right };
  }

  getCameraTurn() {
    return (this.isDown('KeyQ') ? 1 : 0) - (this.isDown('KeyE') ? 1 : 0);
  }

  isFreeLookActive() {
    return this.isDown('AltLeft') || this.isDown('AltRight');
  }

  isFiring() {
    return (this.leftMouseDown && !this.justLockedClick) || this.isDown('KeyJ');
  }

  isAiming() {
    return this.rightMouseDown || this.isDown('KeyK');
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
    return this.isDown('ShiftLeft') || this.isDown('ShiftRight');
  }

  isCelebratePressed() {
    return this.wasPressed('KeyC');
  }

  isShopPressed() {
    return this.wasPressed('KeyG');
  }

  isVehicleInteractPressed() {
    return this.wasPressed('KeyV');
  }

  isAttachPressed() {
    return this.wasPressed('KeyT');
  }

  isToolTogglePressed() {
    return this.wasPressed('KeyN');
  }

  isControlsTogglePressed() {
    return this.wasPressed('KeyH');
  }

  isResourcesTogglePressed() {
    return this.wasPressed('KeyU');
  }

  isAdminPressed() {
    return this.wasPressed('Backquote') || this.wasPressed('F9');
  }

  isInventoryPressed() {
    return this.wasPressed('KeyI') || this.wasPressed('Tab');
  }

  isUseItemPressed() {
    return this.wasPressed('KeyF');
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
    }
  }
}
