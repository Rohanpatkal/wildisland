import * as THREE from 'three';
import { ITEM_SVG_SHAPES, serializeSvgShapes } from '../lib/ItemSvgShapes.js';

const SVG_CARD_COLORS = {
  wheatseed: ['#713f12', '#facc15', '🌰'],
  ammo9: ['#7c2d12', '#fb923c', '🟧'],
  ammo556: ['#365314', '#eab308', '🟨'],
  bandage: ['#7f1d1d', '#f87171', '🩹'],
  firstaid: ['#991b1b', '#ef4444', '🧰'],
  medkit: ['#065f46', '#34d399', '🏥'],
  energydrink: ['#1e3a8a', '#38bdf8', '🥤'],
  painkiller: ['#581c87', '#c084fc', '💊'],
  vest1: ['#78350f', '#f59e0b', '🦺'],
  vest2: ['#0f172a', '#38bdf8', '🦺'],
  vest3: ['#1e293b', '#facc15', '🛡️'],
};

/**
 * Renders 3D PNG thumbnails and an interactive rotating 3D inspector viewport
 * using a single shared WebGLRenderer context to avoid browser context limits.
 */
export class StorePreview {
  constructor() {
    this.thumbCache = new Map();
    this.assets = null;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(34, 1.35, 0.1, 100);
    this.pivot = new THREE.Group();
    this.scene.add(this.pivot);

    const hemi = new THREE.HemisphereLight(0xfef9c3, 0x334155, 1.25);
    const key = new THREE.DirectionalLight(0xffffff, 1.65);
    key.position.set(4, 6, 5);
    const rim = new THREE.DirectionalLight(0x84cc16, 0.7);
    rim.position.set(-4, 3, -4);
    this.scene.add(hemi, key, rim);

    this.renderer = null;
    this.activeModel = null;
    this.yaw = 0.65;
    this.pitch = 0.28;
    this.dragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.rafId = null;
    this._onWindowMouseUp = null;
    this._onWindowMouseMove = null;
  }

  _ensureRenderer() {
    if (this.renderer) return true;
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        preserveDrawingBuffer: true,
      });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.domElement.className = 'inspector-canvas';
      this._bindCanvasEvents(this.renderer.domElement);
      return true;
    } catch {
      return false;
    }
  }

  _bindCanvasEvents(canvas) {
    canvas.style.touchAction = 'none';
    canvas.addEventListener('mousedown', (e) => {
      this.dragging = true;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
    });
    this._onWindowMouseUp = () => {
      this.dragging = false;
    };
    this._onWindowMouseMove = (e) => {
      if (!this.dragging) return;
      const dx = e.clientX - this.lastX;
      const dy = e.clientY - this.lastY;
      this.lastX = e.clientX;
      this.lastY = e.clientY;
      this.yaw += dx * 0.012;
      this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.008, -0.35, 0.85);
    };
    window.addEventListener('mouseup', this._onWindowMouseUp);
    window.addEventListener('mousemove', this._onWindowMouseMove);
    canvas.addEventListener(
      'touchstart',
      (e) => {
        if (e.cancelable) e.preventDefault();
        if (e.changedTouches.length > 0) {
          this.dragging = true;
          this.lastX = e.changedTouches[0].clientX;
          this.lastY = e.changedTouches[0].clientY;
        }
      },
      { passive: false }
    );
    canvas.addEventListener(
      'touchmove',
      (e) => {
        if (!this.dragging || e.changedTouches.length === 0) return;
        if (e.cancelable) e.preventDefault();
        const t = e.changedTouches[0];
        const dx = t.clientX - this.lastX;
        const dy = t.clientY - this.lastY;
        this.lastX = t.clientX;
        this.lastY = t.clientY;
        this.yaw += dx * 0.014;
        this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.01, -0.35, 0.85);
      },
      { passive: false }
    );
    const stopTouch = () => {
      this.dragging = false;
    };
    canvas.addEventListener('touchend', stopTouch);
    canvas.addEventListener('touchcancel', stopTouch);
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
      },
      { passive: false }
    );
  }

  setAssets(assets) {
    this.assets = assets;
  }

  _mountModelForFrame(model) {
    this.pivot.clear();
    if (!model) return false;

    model.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(model);
    if (box.isEmpty()) return false;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const center = sphere.center;
    const radius = Math.max(0.2, sphere.radius);
    const scale = 0.92 / radius;

    model.scale.multiplyScalar(scale);
    model.position.sub(center.multiplyScalar(scale));

    this.pivot.add(model);
    this.activeModel = model;
    return true;
  }

  _frameCameraForSize(width, height, yOffset = 0.72) {
    const aspect = Math.max(0.65, width / Math.max(1, height));
    this.camera.aspect = aspect;
    const halfFovRad = THREE.MathUtils.degToRad(this.camera.fov * 0.5);
    const minSpan = Math.min(1, aspect) * Math.sin(halfFovRad);
    const dist = Math.max(3.6, (1.12 / Math.max(0.18, minSpan)));
    this.camera.position.set(0, yOffset, dist);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateProjectionMatrix();
  }

  getThumbnailUrl(item) {
    if (this.thumbCache.has(item.id)) {
      return this.thumbCache.get(item.id);
    }

    if (item.modelKey && this.assets && this._ensureRenderer()) {
      const cloned = this.assets.clone(item.modelKey);
      if (cloned && this._mountModelForFrame(cloned)) {
        const w = 220;
        const h = 155;
        this.renderer.setSize(w, h, false);
        this._frameCameraForSize(w, h, 0.78);

        this.pivot.rotation.set(0.16, 0.72, 0);
        this.renderer.render(this.scene, this.camera);
        const url = this.renderer.domElement.toDataURL('image/png');
        this.thumbCache.set(item.id, url);
        return url;
      }
    }

    const fallback = this._buildStyledBadgeSvg(item);
    this.thumbCache.set(item.id, fallback);
    return fallback;
  }

  _buildStyledBadgeSvg(item) {
    const [c1, c2, emoji] = SVG_CARD_COLORS[item.id] || ['#1e293b', '#84cc16', item.icon];
    const shapes = ITEM_SVG_SHAPES[item.id];
    const artwork = shapes
      ? `<g transform="translate(62 27) scale(3)">${serializeSvgShapes(shapes)}</g>`
      : `<text x="110" y="92" font-size="62" text-anchor="middle">${emoji}</text>`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="150" viewBox="0 0 220 150">
      <defs>
        <radialGradient id="g" cx="50%" cy="48%" r="55%">
          <stop offset="0%" stop-color="${c2}" stop-opacity="0.38"/>
          <stop offset="100%" stop-color="${c1}" stop-opacity="0.15"/>
        </radialGradient>
      </defs>
      <rect x="8" y="8" width="204" height="134" rx="16" fill="url(#g)" stroke="${c2}" stroke-opacity="0.45" stroke-width="2"/>
      ${artwork}
    </svg>`;
    return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  }

  showInspector(containerEl, item) {
    if (!containerEl) return;
    containerEl.innerHTML = '';

    if (item?.modelKey && this.assets && this._ensureRenderer()) {
      const cloned = this.assets.clone(item.modelKey);
      if (cloned && this._mountModelForFrame(cloned)) {
        const w = Math.max(180, Math.round(containerEl.clientWidth || 250));
        const h = Math.max(150, Math.round(containerEl.clientHeight || 190));
        this.renderer.setSize(w, h, false);
        this._frameCameraForSize(w, h, 0.72);
        this.yaw = 0.65;
        this.pitch = 0.18;
        containerEl.appendChild(this.renderer.domElement);
        this._startLoop();
        return;
      }
    }

    this.stopInspectorLoop();
    const img = document.createElement('img');
    img.className = 'inspector-fallback-img';
    img.src = this.getThumbnailUrl(item);
    img.alt = item?.name || '';
    containerEl.appendChild(img);
  }

  _startLoop() {
    if (this.rafId !== null) return;
    const tick = () => {
      if (!this.renderer || !this.renderer.domElement.isConnected) {
        this.rafId = null;
        return;
      }
      if (!this.dragging) {
        this.yaw += 0.009;
      }
      this.pivot.rotation.set(this.pitch, this.yaw, 0);
      this.renderer.render(this.scene, this.camera);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stopInspectorLoop() {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  dispose() {
    this.stopInspectorLoop();
    if (typeof window !== 'undefined') {
      if (this._onWindowMouseUp) window.removeEventListener('mouseup', this._onWindowMouseUp);
      if (this._onWindowMouseMove) window.removeEventListener('mousemove', this._onWindowMouseMove);
    }
    this._onWindowMouseUp = null;
    this._onWindowMouseMove = null;
    this.pivot.clear();
    this.thumbCache.clear();
    this.renderer?.dispose?.();
    this.renderer = null;
  }
}
