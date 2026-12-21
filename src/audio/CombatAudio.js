/**
 * Combat sound effects: firearms, tank cannon, reloads, empty magazine dry-fire,
 * surface-aware impacts, melee swings, arrows, fuse hiss, and 3D explosions.
 */
export class CombatAudio {
  constructor(manager) {
    this.manager = manager;
  }

  playGunshot(kind = 'rifle', worldPos = null, listenerPos = null) {
    if (kind === 'tank') {
      this.manager.play('wep_tank_cannon', {
        worldPos,
        listenerPos,
        fallback: () => {
          this.manager._tone(135, 32, 0.34, 'sawtooth', 0.28);
          this.manager._noiseBurst(0.28, 380, 0.26);
        },
      });
      return;
    }
    const id = kind === 'pistol' ? 'wep_pistol_shot' : 'wep_rifle_shot';
    this.manager.play(id, {
      worldPos,
      listenerPos,
      fallback: () =>
        this.manager._noiseBurst(kind === 'rifle' ? 0.11 : 0.085, kind === 'rifle' ? 1100 : 1450, 0.22),
    });
  }

  playReload() {
    this.manager.play('wep_reload', {
      fallback: () => {
        this.manager._tone(420, 260, 0.07, 'triangle', 0.09);
        this.manager._tone(580, 740, 0.08, 'triangle', 0.08, 0.18);
      },
    });
  }

  playEmptyClick() {
    this.manager.play('wep_empty_click', {
      fallback: () => this.manager._tone(900, 700, 0.03, 'square', 0.06),
    });
  }

  playBulletImpact(surface = 'stone', worldPos = null, listenerPos = null) {
    const id =
      surface === 'metal'
        ? 'wep_impact_metal'
        : surface === 'wood'
          ? 'wep_impact_wood'
          : 'wep_impact_stone';
    this.manager.play(id, {
      worldPos,
      listenerPos,
      fallback: () => this.manager._noiseBurst(0.05, surface === 'metal' ? 2200 : 1100, 0.1),
    });
  }

  playMeleeSwing() {
    this.manager.play('melee_swing', {
      fallback: () => this.manager._noiseBurst(0.09, 680, 0.11),
    });
  }

  playExplosion(worldPos = null, listenerPos = null) {
    if (!this.manager._canPlay('boom', 120)) return;
    this.manager.play('combat_explosion', {
      worldPos,
      listenerPos,
      fallback: () => {
        this.manager._tone(125, 26, 0.55, 'sawtooth', 0.34);
        this.manager._noiseBurst(0.48, 280, 0.36);
      },
    });
  }

  playFuseHiss(worldPos = null, listenerPos = null) {
    if (!this.manager._canPlay('fuse', 160)) return;
    this.manager.play('combat_fuse_hiss', {
      worldPos,
      listenerPos,
      fallback: () => {
        this.manager._tone(680, 1180, 0.22, 'triangle', 0.12);
        this.manager._noiseBurst(0.18, 2800, 0.11);
      },
    });
  }

  playArrowShoot(worldPos = null, listenerPos = null) {
    this.manager.play('combat_arrow_shoot', {
      worldPos,
      listenerPos,
      fallback: () => {
        this.manager._tone(340, 160, 0.11, 'triangle', 0.14);
        this.manager._noiseBurst(0.08, 2200, 0.1);
      },
    });
  }

  playArrowHit(worldPos = null, listenerPos = null) {
    this.manager.play('combat_arrow_hit', {
      worldPos,
      listenerPos,
      fallback: () => this.manager._tone(210, 95, 0.08, 'triangle', 0.15),
    });
  }
}
