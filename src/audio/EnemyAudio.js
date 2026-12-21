/**
 * 3D positional audio for Zombies (idle groans, wave growls, attacks, Boss telegraph & slam)
 * and Pirate Factions (raid war horn, ship hull creaks, landing cries, sword & combat cues).
 */
export class EnemyAudio {
  constructor(manager) {
    this.manager = manager;
    this._zombieAmbientTimer = 2.8;
    this._pirateCreakTimer = 3.2;
  }

  update(dt, { zombies = null, pirates = null, playerPos = null, paused = false } = {}) {
    if (paused || !playerPos) return;

    // 1. Periodic 3D positional groan from closest living zombie (low overhead, never spams)
    if (Array.isArray(zombies) && zombies.length > 0) {
      this._zombieAmbientTimer -= dt;
      if (this._zombieAmbientTimer <= 0) {
        this._zombieAmbientTimer = 3.2 + Math.random() * 3.6;
        let closest = null;
        let minDistSq = 28 * 28;
        for (let i = 0; i < zombies.length; i += 1) {
          const z = zombies[i];
          if (!z || z.dead || !z.mesh?.position) continue;
          const dx = z.mesh.position.x - playerPos.x;
          const dz = z.mesh.position.z - playerPos.z;
          const dSq = dx * dx + dz * dz;
          if (dSq < minDistSq) {
            minDistSq = dSq;
            closest = z;
          }
        }
        if (closest) {
          this.manager.play('zombie_idle_groan', {
            worldPos: closest.mesh.position,
            listenerPos: playerPos,
          });
        }
      }
    }

    // 2. Pirate ship creak while ships are approaching / anchored
    if (pirates?.ships && pirates.ships.length > 0) {
      this._pirateCreakTimer -= dt;
      if (this._pirateCreakTimer <= 0) {
        this._pirateCreakTimer = 4.5 + Math.random() * 3.5;
        const ship = pirates.ships[0];
        if (ship?.mesh?.position) {
          this.manager.play('pirate_ship_creak', {
            worldPos: ship.mesh.position,
            listenerPos: playerPos,
          });
        }
      }
    }
  }

  playZombieWaveStart() {
    this.manager.play('zombie_aggro_growl', {
      fallback: () => this.manager._tone(160, 82, 0.34, 'sawtooth', 0.16),
    });
  }

  playZombieHit(worldPos = null, listenerPos = null) {
    if (!this.manager._canPlay('zhit', 55)) return;
    this.manager.play('zombie_hit', {
      worldPos,
      listenerPos,
      fallback: () => this.manager._tone(260, 110, 0.09, 'sawtooth', 0.12),
    });
  }

  playZombieAttack(worldPos = null, listenerPos = null) {
    this.manager.play('zombie_attack', {
      worldPos,
      listenerPos,
      fallback: () => this.manager._tone(200, 120, 0.14, 'sawtooth', 0.11),
    });
  }

  playZombieDeath(worldPos = null, listenerPos = null) {
    if (!this.manager._canPlay('zdeath', 90)) return;
    this.manager.play('zombie_death', {
      worldPos,
      listenerPos,
      fallback: () => this.manager._tone(210, 55, 0.24, 'sawtooth', 0.14),
    });
  }

  playBossSpawn() {
    this.manager.play('zombie_boss_telegraph', {
      fallback: () => this.manager._tone(120, 58, 0.45, 'sawtooth', 0.22),
    });
  }

  playBossSlam(worldPos = null, listenerPos = null) {
    this.manager.play('zombie_boss_slam', {
      worldPos,
      listenerPos,
      fallback: () => {
        this.manager._tone(110, 28, 0.42, 'sawtooth', 0.28);
        this.manager._noiseBurst(0.32, 260, 0.25);
      },
    });
  }

  playPirateRaidWarning() {
    this.manager.play('pirate_raid_horn', {
      fallback: () => this.manager._tone(220, 165, 0.55, 'sawtooth', 0.2),
    });
  }

  playPirateLanding(worldPos = null, listenerPos = null) {
    this.manager.play('pirate_landing_shout', {
      worldPos,
      listenerPos,
      fallback: () => this.manager._tone(260, 320, 0.22, 'triangle', 0.15),
    });
  }

  playPirateSword(worldPos = null, listenerPos = null) {
    this.manager.play('pirate_sword_attack', {
      worldPos,
      listenerPos,
      fallback: () => this.manager._tone(880, 520, 0.08, 'triangle', 0.11),
    });
  }

  playPirateHit(worldPos = null, listenerPos = null) {
    this.manager.play('pirate_hit', {
      worldPos,
      listenerPos,
      fallback: () => this.manager._tone(280, 130, 0.09, 'sawtooth', 0.12),
    });
  }

  playPirateDeath(worldPos = null, listenerPos = null) {
    this.manager.play('pirate_death', {
      worldPos,
      listenerPos,
      fallback: () => this.manager._tone(230, 70, 0.22, 'sawtooth', 0.14),
    });
  }
}
