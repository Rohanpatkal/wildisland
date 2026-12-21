import { AUDIO_MANIFEST } from './AudioConfig.js';

/**
 * Asynchronous audio fetch + Web Audio decode cache supporting tiered essential/lazy loading
 * and graceful missing-file handling without runtime errors.
 */
export class AudioLoader {
  constructor(manifest = AUDIO_MANIFEST) {
    this.manifest = manifest;
    this.buffers = new Map();
    this.inFlight = new Map();
    this.failedIds = new Set();
    this._essentialQueued = false;
  }

  getSpec(id) {
    return this.manifest[id] || null;
  }

  getCached(id) {
    return this.buffers.get(id) || null;
  }

  hasBuffer(id) {
    return this.buffers.has(id);
  }

  async load(id, ctx) {
    if (!id || !ctx || this.failedIds.has(id)) return null;
    const cached = this.buffers.get(id);
    if (cached) return cached;

    const existing = this.inFlight.get(id);
    if (existing) return existing;

    const spec = this.manifest[id];
    if (!spec?.url || typeof fetch !== 'function') return null;

    const promise = (async () => {
      try {
        const res = await fetch(spec.url);
        if (!res.ok) {
          this.failedIds.add(id);
          return null;
        }
        const arrayBuf = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arrayBuf);
        this.buffers.set(id, decoded);
        return decoded;
      } catch {
        this.failedIds.add(id);
        return null;
      } finally {
        this.inFlight.delete(id);
      }
    })();

    this.inFlight.set(id, promise);
    return promise;
  }

  preloadTier(tier = 'essential', ctx) {
    if (!ctx) return;
    if (tier === 'essential' && this._essentialQueued) return;
    if (tier === 'essential') this._essentialQueued = true;

    const ids = Object.keys(this.manifest).filter((id) => this.manifest[id]?.tier === tier);
    for (let i = 0; i < ids.length; i += 1) {
      this.load(ids[i], ctx);
    }
  }

  dispose() {
    this.buffers.clear();
    this.inFlight.clear();
    this.failedIds.clear();
    this._essentialQueued = false;
  }
}
