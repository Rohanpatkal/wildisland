/**
 * Event-driven audio for tractor farming equipment, crop harvesting, trailer hitching,
 * hand farming actions, and 3D positional Sand Collector machinery.
 */
export class FarmingAudio {
  constructor(manager) {
    this.manager = manager;
    this._activeWorkTimer = 0;
  }

  update(dt, {
    drivingMode = null,
    activeTractor = null,
    activeHarvester = null,
    sandCollectors = null,
    playerPos = null,
    paused = false,
  } = {}) {
    if (paused) {
      this.stopAllCollectors(sandCollectors);
      return;
    }

    // 1. Active farming machine work sounds (only when actively operating & moving/engaging)
    this._activeWorkTimer = Math.max(0, this._activeWorkTimer - dt);
    if (this._activeWorkTimer <= 0) {
      if (drivingMode === 'tractor' && activeTractor?.toolActive && activeTractor?.attachedEquipment && Math.abs(activeTractor.speed) > 0.25) {
        const eqType = activeTractor.attachedEquipment.baseType || activeTractor.attachedEquipment.type;
        if (eqType === 'plow' || eqType === 'restore') {
          this.manager.play('farm_plow_soil', { volumeScale: 0.9 });
        } else if (eqType === 'seeder' && activeTractor.attachedEquipment.hasSupply?.()) {
          this.manager.play('farm_seeder_click', { volumeScale: 0.8 });
        } else if (eqType === 'pump' && activeTractor.attachedEquipment.hasSupply?.()) {
          this.manager.play('farm_water_spray', { volumeScale: 0.85 });
        }
        this._activeWorkTimer = 0.34;
      } else if (drivingMode === 'harvester' && activeHarvester?.headerActive && Math.abs(activeHarvester.speed) > 0.25) {
        this.manager.play('farm_harvester_reel', { volumeScale: 0.8 });
        this._activeWorkTimer = 0.38;
      }
    }

    // 2. 3D positional Sand Collector loops (nearest active machine within hearing distance)
    if (Array.isArray(sandCollectors) && sandCollectors.length > 0 && playerPos) {
      let nearest = null;
      let nearestDistSq = Infinity;
      for (let i = 0; i < sandCollectors.length; i += 1) {
        const sc = sandCollectors[i];
        if (!sc?.mesh?.position || sc.completed || sc.fuel <= 0) continue;
        const dx = sc.mesh.position.x - playerPos.x;
        const dz = sc.mesh.position.z - playerPos.z;
        const dSq = dx * dx + dz * dz;
        if (dSq < nearestDistSq) {
          nearestDistSq = dSq;
          nearest = sc;
        }
      }
      if (nearest && nearestDistSq <= 28 * 28) {
        this.manager.updateLoop('sand_collector_nearest', 'sand_collector_loop', {
          active: true,
          gainScale: Math.max(0.15, 1 - Math.sqrt(nearestDistSq) / 28),
          pitchScale: 0.92 + ((nearest.level || 1) - 1) * 0.12,
          worldPos: nearest.mesh.position,
        });
      } else {
        this.manager.updateLoop('sand_collector_nearest', 'sand_collector_loop', { active: false });
      }
    } else {
      this.manager.updateLoop('sand_collector_nearest', 'sand_collector_loop', { active: false });
    }
  }

  stopAllCollectors() {
    this.manager.updateLoop('sand_collector_nearest', 'sand_collector_loop', { active: false });
  }

  playHitchAttach() {
    this.manager.play('farm_hitch_attach', {
      fallback: () => this.manager._tone(310, 460, 0.12, 'triangle', 0.12),
    });
  }

  playPlowStep() {
    this.manager.play('farm_plow_soil', {
      fallback: () => this.manager._noiseBurst(0.08, 420, 0.12),
    });
  }

  playSeederPlant() {
    this.manager.play('farm_seeder_click', {
      fallback: () => this.manager._tone(680, 680, 0.04, 'triangle', 0.08),
    });
  }

  playWaterSpray() {
    this.manager.play('farm_water_spray', {
      fallback: () => this.manager._noiseBurst(0.12, 1600, 0.1),
    });
  }

  playHarvestCrop() {
    this.manager.play('farm_harvester_reel', {
      fallback: () => this.manager._tone(520, 780, 0.12, 'triangle', 0.11),
    });
  }

  playSandCollectorUpgrade() {
    this.manager.play('sand_collector_upgrade', {
      fallback: () => {
        this.manager._tone(440, 660, 0.1, 'triangle', 0.12);
        this.manager._tone(660, 990, 0.14, 'triangle', 0.1, 0.08);
      },
    });
  }
}
