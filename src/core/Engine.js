import * as THREE from 'three';
import { GAME_SETTINGS } from '../config/settings.js';
import { defaultConfigManager } from './ConfigManager.js';

/**
 * Wraps the Three.js Scene, PerspectiveCamera, and WebGLRenderer.
 */
export class Engine {
  constructor(canvas) {
    this.canvas = canvas;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(GAME_SETTINGS.world.skyColor);
    this.scene.fog = new THREE.Fog(
      GAME_SETTINGS.world.skyColor,
      GAME_SETTINGS.world.fogNear,
      GAME_SETTINGS.world.fogFar
    );

    const width = window.innerWidth;
    const height = window.innerHeight;

    const { distance, defaultPitch, targetHeight } = GAME_SETTINGS.camera;
    this.camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 550);
    this.camera.position.set(
      0,
      targetHeight + Math.sin(defaultPitch) * distance,
      Math.cos(defaultPitch) * distance
    );

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
    });
    this.renderer.setSize(width, height, false);
    const maxPixelRatio = Number(defaultConfigManager.get('graphics', 'maxPixelRatio', 2));
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    this.sunDir = new THREE.Vector3(0.48, 0.76, 0.42).normalize();
    this._createSkyAndClouds();
  }

  _createSkyAndClouds() {
    this.skyUniforms = {
      uZenithColor: { value: new THREE.Color(0x3b82c4) },
      uHorizonColor: { value: new THREE.Color(0xc4e2f7) },
      uSunColor: { value: new THREE.Color(0xfff4c2) },
      uSunDir: { value: this.sunDir.clone() },
    };

    const skyGeo = new THREE.SphereGeometry(275, 24, 14);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: this.skyUniforms,
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunColor;
        uniform vec3 uSunDir;
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y, 0.0, 1.0);
          vec3 sky = mix(uHorizonColor, uZenithColor, pow(h, 0.58));
          float sunDot = max(dot(normalize(vWorldDir), normalize(uSunDir)), 0.0);
          float halo = pow(sunDot, 16.0) * 0.28 + smoothstep(0.9965, 0.9994, sunDot) * 0.85;
          sky += uSunColor * halo;
          gl_FragColor = vec4(sky, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(skyGeo, skyMat);
    this.skyDome.frustumCulled = false;
    this.scene.add(this.skyDome);

    // Lightweight drifting countryside cumulus clouds
    this.clouds = [];
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.82,
      fog: false,
    });
    const puffGeo = new THREE.DodecahedronGeometry(3.6, 0);
    for (let i = 0; i < 9; i += 1) {
      const cluster = new THREE.Group();
      const angle = (i / 9) * Math.PI * 2;
      const dist = 62 + (i % 3) * 26;
      const y = 46 + (i % 4) * 5;
      for (let p = 0; p < 3; p += 1) {
        const puff = new THREE.Mesh(puffGeo, cloudMat);
        puff.position.set((p - 1) * 3.8, p === 1 ? 0.9 : 0, (p % 2) * 1.4);
        puff.scale.set(p === 1 ? 1.35 : 0.95, 0.55, 0.95);
        cluster.add(puff);
      }
      cluster.position.set(Math.cos(angle) * dist, y, Math.sin(angle) * dist);
      this.scene.add(cluster);
      this.clouds.push({ group: cluster, angle, dist, y, speed: 0.008 + (i % 3) * 0.004 });
    }
    this._cloudMat = cloudMat;
    this._puffGeo = puffGeo;
  }

  setAtmosphere(elapsed, clockMinutes = 480, stormMix = 0) {
    const mins = clockMinutes % 1440;
    // Gentle sun arc across the sky while keeping clear daylight readability
    const dayPhase = ((mins - 360) / 720) * Math.PI; // sunrise ~06:00, noon ~12:00, sunset ~18:00
    const sunElev = Math.max(0.32, Math.sin(Math.max(0.18, Math.min(Math.PI - 0.18, dayPhase))));
    const sunAzimuth = ((mins / 1440) * Math.PI * 2) - 0.7;
    this.sunDir.set(Math.cos(sunAzimuth) * 0.75, sunElev, Math.sin(sunAzimuth) * 0.75).normalize();

    const goldenMix = Math.max(0, 1 - (sunElev - 0.32) / 0.42) * 0.55;
    const zenith = new THREE.Color(0x3a82c4)
      .lerp(new THREE.Color(0x4c6896), goldenMix)
      .lerp(new THREE.Color(0x364354), stormMix * 0.65);
    const horizon = new THREE.Color(0xc5e3f6)
      .lerp(new THREE.Color(0xf7cda0), goldenMix)
      .lerp(new THREE.Color(0x6c7c8e), stormMix * 0.65);

    this.skyUniforms.uZenithColor.value.copy(zenith);
    this.skyUniforms.uHorizonColor.value.copy(horizon);
    this.skyUniforms.uSunDir.value.copy(this.sunDir);

    if (this.scene.fog) {
      this.scene.fog.color.copy(horizon);
    }

    for (const c of this.clouds) {
      const a = c.angle + elapsed * c.speed;
      c.group.position.set(Math.cos(a) * c.dist, c.y, Math.sin(a) * c.dist);
      c.group.lookAt(0, c.y, 0);
    }
    return this.sunDir;
  }

  applyGraphics({ quality = 'high', resolutionScale = 1.0, shadows = true, fov = 62 } = {}) {
    if (this.renderer) {
      const cap = quality === 'ultra' ? 2 : quality === 'high' ? 1.75 : quality === 'medium' ? 1.35 : 1.0;
      const isCompactViewport =
        typeof window !== 'undefined' &&
        (window.matchMedia?.('(pointer: coarse)')?.matches || window.innerWidth <= 900);
      const effCap = isCompactViewport ? Math.min(cap, 1.35) : cap;
      const dpr = Math.min(window.devicePixelRatio || 1, effCap);
      this.renderer.setPixelRatio(Math.max(0.5, dpr * resolutionScale));
      this.renderer.shadowMap.enabled = Boolean(shadows);
      this.renderer.shadowMap.type =
        quality === 'low' || quality === 'medium' ? THREE.BasicShadowMap : THREE.PCFSoftShadowMap;
      this.renderer.shadowMap.needsUpdate = true;
    }

    if (this.scene?.fog) {
      const fogFarMap = { low: 115, medium: 160, high: 215, ultra: 265 };
      const fogNearMap = { low: 45, medium: 55, high: 65, ultra: 75 };
      this.scene.fog.near = fogNearMap[quality] ?? 65;
      this.scene.fog.far = fogFarMap[quality] ?? 215;
    }

    if (Array.isArray(this.clouds)) {
      const limit = quality === 'low' ? 3 : quality === 'medium' ? 6 : this.clouds.length;
      this.clouds.forEach((c, idx) => {
        c.group.visible = idx < limit;
      });
    }

    if (this.camera && Number.isFinite(fov)) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
  }

  resize() {
    const forcedRotated =
      typeof document !== 'undefined' &&
      document.body.classList.contains('force-landscape') &&
      window.innerHeight > window.innerWidth;
    const width = forcedRotated
      ? Math.max(window.innerWidth, window.innerHeight)
      : this.canvas?.clientWidth || window.innerWidth;
    const height = forcedRotated
      ? Math.min(window.innerWidth, window.innerHeight)
      : this.canvas?.clientHeight || window.innerHeight;
    if (!width || !height) return;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    if (this.skyDome) {
      this.skyDome.geometry?.dispose?.();
      this.skyDome.material?.dispose?.();
    }
    this._puffGeo?.dispose?.();
    this._cloudMat?.dispose?.();
    this.renderer.dispose();
  }
}

export { Engine as SceneManager };
