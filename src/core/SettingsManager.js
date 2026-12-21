import { defaultConfigManager } from './ConfigManager.js';
import { AUDIO_DEFAULTS, clamp01 } from '../audio/AudioConfig.js';

export const SETTINGS_STORAGE_KEY = 'wildland_user_settings_v1';

const configuredPresets = defaultConfigManager.get('graphics', 'presets', {});

export const GRAPHICS_PRESETS = {
  low: configuredPresets.low || { quality: 'low', resolutionScale: 0.75, shadows: false, fov: 60 },
  medium: configuredPresets.medium || { quality: 'medium', resolutionScale: 0.88, shadows: true, fov: 60 },
  high: configuredPresets.high || { quality: 'high', resolutionScale: 1.0, shadows: true, fov: 62 },
  ultra: configuredPresets.ultra || { quality: 'ultra', resolutionScale: 1.0, shadows: true, fov: 65 },
};

export const SENSITIVITY_PRESETS = {
  low: { preset: 'low', camera: 0.65, ads: 0.5, firing: 0.6 },
  medium: { preset: 'medium', camera: 1.0, ads: 0.72, firing: 0.88 },
  high: { preset: 'high', camera: 1.45, ads: 0.95, firing: 1.15 },
  pro: { preset: 'pro', camera: 1.9, ads: 1.15, firing: 1.45 },
};

export const CONTROL_LAYOUT_PRESETS = {
  classic: {
    preset: 'classic',
    leftHanded: false,
    buttonScale: 1.0,
    buttonOpacity: 0.92,
    offsets: {
      joy: { x: 0, y: 0 },
      fireLeft: { x: 0, y: 0 },
      fireRight: { x: 0, y: 0 },
      aim: { x: 0, y: 0 },
      jump: { x: 0, y: 0 },
      reload: { x: 0, y: 0 },
      hotbar: { x: 0, y: 0 },
    },
  },
  claw: {
    preset: 'claw',
    leftHanded: false,
    buttonScale: 1.06,
    buttonOpacity: 0.95,
    offsets: {
      joy: { x: 0, y: 0 },
      fireLeft: { x: 18, y: -120 },
      fireRight: { x: -10, y: -14 },
      aim: { x: -12, y: -10 },
      jump: { x: 4, y: -12 },
      reload: { x: -14, y: 0 },
      hotbar: { x: 0, y: 0 },
    },
  },
  lefthanded: {
    preset: 'lefthanded',
    leftHanded: true,
    buttonScale: 1.0,
    buttonOpacity: 0.92,
    offsets: {
      joy: { x: 0, y: 0 },
      fireLeft: { x: 0, y: 0 },
      fireRight: { x: 0, y: 0 },
      aim: { x: 0, y: 0 },
      jump: { x: 0, y: 0 },
      reload: { x: 0, y: 0 },
      hotbar: { x: 0, y: 0 },
    },
  },
};

export function createDefaultSettings() {
  return {
    graphics: {
      quality: 'high',
      resolutionScale: 1.0,
      shadows: true,
      fov: 62,
      showFps: false,
      reducedMotion: false,
      highContrast: false,
    },
    sensitivity: {
      preset: 'medium',
      camera: 1.0,
      ads: 0.72,
      firing: 0.88,
      invertY: false,
    },
    controls: {
      touchMode: 'auto', // 'auto' | 'on' | 'off'
      preset: 'classic',
      leftHanded: false,
      buttonScale: 1.0,
      buttonOpacity: 0.92,
      offsets: JSON.parse(JSON.stringify(CONTROL_LAYOUT_PRESETS.classic.offsets)),
    },
    audio: { ...AUDIO_DEFAULTS },
  };
}

function clamp(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

/**
 * Manages persisted PUBG-style Graphics, Aim Sensitivity, and Customizable Control Alignments.
 */
export class SettingsManager {
  constructor(storageBackend = null) {
    if (storageBackend !== null) {
      this.storage = storageBackend;
    } else if (typeof window !== 'undefined' && window.localStorage) {
      this.storage = window.localStorage;
    } else {
      this.storage = null;
    }
    this.data = this.load();
  }

  load() {
    const defaults = createDefaultSettings();
    if (!this.storage) return defaults;
    try {
      const raw = this.storage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      return this._mergeNormalized(defaults, parsed);
    } catch {
      return defaults;
    }
  }

  _mergeNormalized(base, incoming) {
    if (!incoming || typeof incoming !== 'object') return base;
    const g = incoming.graphics || {};
    const s = incoming.sensitivity || {};
    const c = incoming.controls || {};
    const a = incoming.audio || {};

    const offsets = { ...base.controls.offsets };
    if (c.offsets && typeof c.offsets === 'object') {
      for (const key of Object.keys(offsets)) {
        const entry = c.offsets[key];
        if (entry && typeof entry === 'object') {
          offsets[key] = {
            x: clamp(entry.x, -360, 360, 0),
            y: clamp(entry.y, -320, 220, 0),
          };
        }
      }
    }

    return {
      graphics: {
        quality: ['low', 'medium', 'high', 'ultra'].includes(g.quality) ? g.quality : base.graphics.quality,
        resolutionScale: clamp(g.resolutionScale, 0.5, 1.0, base.graphics.resolutionScale),
        shadows: g.shadows !== undefined ? Boolean(g.shadows) : base.graphics.shadows,
        fov: clamp(g.fov, 55, 80, base.graphics.fov),
        showFps: Boolean(g.showFps),
        reducedMotion: Boolean(g.reducedMotion),
        highContrast: Boolean(g.highContrast),
      },
      sensitivity: {
        preset: ['low', 'medium', 'high', 'pro', 'custom'].includes(s.preset) ? s.preset : 'custom',
        camera: clamp(s.camera, 0.35, 2.5, base.sensitivity.camera),
        ads: clamp(s.ads, 0.25, 2.2, base.sensitivity.ads),
        firing: clamp(s.firing, 0.25, 2.2, base.sensitivity.firing),
        invertY: Boolean(s.invertY),
      },
      controls: {
        touchMode: ['auto', 'on', 'off'].includes(c.touchMode) ? c.touchMode : base.controls.touchMode,
        preset: ['classic', 'claw', 'lefthanded', 'custom'].includes(c.preset) ? c.preset : base.controls.preset,
        leftHanded: Boolean(c.leftHanded),
        buttonScale: clamp(c.buttonScale, 0.75, 1.35, base.controls.buttonScale),
        buttonOpacity: clamp(c.buttonOpacity, 0.35, 1.0, base.controls.buttonOpacity),
        offsets,
      },
      audio: {
        master: clamp01(a.master, base.audio.master),
        music: clamp01(a.music, base.audio.music),
        sfx: clamp01(a.sfx, base.audio.sfx),
        environment: clamp01(a.environment, base.audio.environment),
        muted: a.muted !== undefined ? Boolean(a.muted) : Boolean(base.audio.muted),
      },
    };
  }

  save() {
    if (!this.storage) return false;
    try {
      this.storage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this.data));
      return true;
    } catch {
      return false;
    }
  }

  applyGraphicsPreset(name) {
    const p = GRAPHICS_PRESETS[name];
    if (!p) return this.data;
    this.data.graphics = { ...this.data.graphics, ...p };
    this.save();
    return this.data;
  }

  applySensitivityPreset(name) {
    const p = SENSITIVITY_PRESETS[name];
    if (!p) return this.data;
    this.data.sensitivity = { ...this.data.sensitivity, ...p };
    this.save();
    return this.data;
  }

  applyControlPreset(name) {
    const p = CONTROL_LAYOUT_PRESETS[name];
    if (!p) return this.data;
    this.data.controls = {
      ...this.data.controls,
      preset: p.preset,
      leftHanded: p.leftHanded,
      buttonScale: p.buttonScale,
      buttonOpacity: p.buttonOpacity,
      offsets: JSON.parse(JSON.stringify(p.offsets)),
    };
    this.save();
    return this.data;
  }

  setOffset(key, x, y) {
    if (!this.data.controls.offsets[key]) return;
    this.data.controls.offsets[key] = {
      x: clamp(x, -360, 360, 0),
      y: clamp(y, -320, 220, 0),
    };
    this.data.controls.preset = 'custom';
    this.save();
  }

  resetAll() {
    this.data = createDefaultSettings();
    this.save();
    return this.data;
  }
}
