/**
 * Dynamic vehicle engine & drivetrain audio responding to RPM, throttle load, ignition start/stop,
 * tire surface rolling, refueling, and repair actions.
 */
export class VehicleAudio {
  constructor(manager) {
    this.manager = manager;
    this._wasActive = false;
    this._activeMode = null;
    this.engineOsc = null;
    this.engineFilter = null;
    this.engineGain = null;
  }

  updateEngine(active, speedRatio = 0, mode = 'vehicle', load = 0) {
    const absSpeed = Math.min(1.25, Math.abs(Number(speedRatio) || 0));
    const workLoad = Math.max(0, Math.min(1, Number(load) || 0));

    if (active && !this._wasActive) {
      this._wasActive = true;
      this._activeMode = mode;
      this.playStart();
    } else if (!active && this._wasActive) {
      this._wasActive = false;
      this.playStop();
    }

    if (!active || this.manager.muted) {
      this._fadeSynthOut();
      this.manager.updateLoop('veh_engine', 'veh_buggy_loop', { active: false });
      this.manager.updateLoop('veh_tires', 'veh_tire_dirt', { active: false });
      return;
    }

    const loopId =
      mode === 'tractor'
        ? 'veh_tractor_loop'
        : mode === 'harvester'
          ? 'veh_harvester_loop'
          : mode === 'tank'
            ? 'veh_tank_loop'
            : 'veh_buggy_loop';

    // RPM & mechanical load pitch modulation: heavy farm implements / throttle load lower base pitch slightly while adding drive power
    const rpmFactor = Math.min(1.4, absSpeed * 0.72 + workLoad * 0.25);
    const rate =
      mode === 'tractor'
        ? 0.78 + rpmFactor * 0.44
        : mode === 'harvester'
          ? 0.82 + rpmFactor * 0.36
          : mode === 'tank'
            ? 0.72 + rpmFactor * 0.38
            : 0.86 + rpmFactor * 0.62;
    const gainScale = 0.65 + Math.min(0.65, absSpeed * 0.45 + workLoad * 0.22);

    const hasBufferedLoop = this.manager.loader.hasBuffer(loopId);
    if (hasBufferedLoop) {
      this._fadeSynthOut();
      this.manager.updateLoop('veh_engine', loopId, {
        active: true,
        gainScale,
        pitchScale: rate,
      });
    } else {
      // Queue lazy download and smoothly run lightweight Web Audio procedural engine fallback in the meantime
      const ctx = this.manager._ensureContext?.(false);
      if (ctx) this.manager.loader.load(loopId, ctx);
      this._updateSynthFallback(absSpeed, mode, workLoad);
    }

    // Tire dirt / surface rolling loop above idle speed
    const rolling = absSpeed > 0.14;
    this.manager.updateLoop('veh_tires', 'veh_tire_dirt', {
      active: rolling,
      gainScale: rolling ? Math.min(1.0, absSpeed * 0.85) : 0,
      pitchScale: 0.85 + absSpeed * 0.45,
    });
  }

  _updateSynthFallback(speedRatio, mode, load) {
    const ctx = this.manager._getCtx();
    if (!ctx) return;

    if (!this.engineOsc) {
      this.engineOsc = ctx.createOscillator();
      this.engineFilter = ctx.createBiquadFilter();
      this.engineGain = ctx.createGain();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 210;
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 48;
      this.engineGain.gain.value = 0;
      this.engineOsc.connect(this.engineFilter);
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.manager._getBusNode('sfx'));
      this.engineOsc.start();
    }

    const baseFreq = mode === 'tank' ? 38 : mode === 'tractor' ? 31 : mode === 'harvester' ? 34 : 55;
    const pitchRange = mode === 'vehicle' ? 75 : mode === 'tractor' ? 28 : 42;
    const targetFreq = baseFreq + Math.min(1, speedRatio + load * 0.35) * pitchRange;
    const targetVol = 0.032 + Math.min(1, speedRatio + load * 0.25) * 0.04;
    this.engineOsc.frequency.setTargetAtTime(targetFreq, ctx.currentTime, 0.08);
    this.engineGain.gain.setTargetAtTime(targetVol, ctx.currentTime, 0.08);
  }

  _fadeSynthOut() {
    if (this.engineGain && this.manager.ctx) {
      this.engineGain.gain.setTargetAtTime(0, this.manager.ctx.currentTime, 0.07);
    }
  }

  playStart() {
    this.manager.play('veh_engine_start', {
      fallback: () => this.manager._tone(65, 130, 0.24, 'sawtooth', 0.1),
    });
  }

  playStop() {
    this.manager.play('veh_engine_stop', {
      fallback: () => this.manager._tone(110, 42, 0.28, 'sawtooth', 0.08),
    });
  }

  playRefuel() {
    this.manager.play('veh_refuel', {
      fallback: () => this.manager._tone(480, 720, 0.14, 'sine', 0.11),
    });
  }

  playRepair() {
    this.manager.play('veh_repair', {
      fallback: () => this.manager._tone(740, 520, 0.12, 'triangle', 0.12),
    });
  }

  dispose() {
    if (this.engineOsc) {
      try {
        this.engineOsc.stop();
        this.engineOsc.disconnect();
        this.engineFilter?.disconnect();
        this.engineGain?.disconnect();
      } catch {
        // ignore
      }
      this.engineOsc = null;
      this.engineFilter = null;
      this.engineGain = null;
    }
  }
}
