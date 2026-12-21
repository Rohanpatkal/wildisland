/**
 * Handles surface-aware footsteps, jump/landing transitions, swimming strokes,
 * drowning gasps, item consumption (eat/drink/heal), gathering, hurt, death, and respawn.
 */
export class PlayerAudio {
  constructor(manager) {
    this.manager = manager;
    this._stepDist = 0;
    this._prevOnGround = true;
    this._wasDead = false;
    this._lastDrownWarnAt = 0;
  }

  updateLocomotion(dt, {
    player,
    moveDist = 0,
    surface = 'grass',
    sprinting = false,
  } = {}) {
    if (!player || player.dead) {
      if (player?.dead && !this._wasDead) {
        this._wasDead = true;
        this.playDeath();
      }
      return;
    }

    if (this._wasDead && !player.dead) {
      this._wasDead = false;
      this.playRespawn();
    }

    // Ground landing transition
    if (!this._prevOnGround && player.onGround && !player.inDeepWater) {
      this.playLand();
    }
    this._prevOnGround = Boolean(player.onGround);

    // Drowning low-oxygen warning pulse
    if (player.underwater && player.oxygen <= 18) {
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      if (now - this._lastDrownWarnAt > 2400) {
        this._lastDrownWarnAt = now;
        this.playDrownGasp();
      }
    }

    // Swim strokes in deep water OR surface footsteps when moving on ground
    if (moveDist > 0.004) {
      this._stepDist += moveDist;
      const stride = player.inDeepWater ? 1.85 : sprinting ? 1.65 : 1.95;
      if (this._stepDist >= stride) {
        this._stepDist = 0;
        if (player.inDeepWater) {
          this.playSwim();
        } else if (player.onGround) {
          this.playFootstep(surface, sprinting);
        }
      }
    }
  }

  playFootstep(surface = 'grass', sprinting = false) {
    const id =
      surface === 'sand'
        ? 'step_sand'
        : surface === 'stone'
          ? 'step_stone'
          : surface === 'wood'
            ? 'step_wood'
            : 'step_grass';
    this.manager.play(id, {
      volumeScale: sprinting ? 1.12 : 0.85,
      pitchScale: sprinting ? 1.08 : 1.0,
      fallback: () => this.manager._noiseBurst(0.04, surface === 'sand' ? 900 : 480, 0.045),
    });
  }

  playJump() {
    this.manager.play('player_jump', {
      fallback: () => this.manager._tone(210, 340, 0.09, 'sine', 0.06),
    });
  }

  playLand() {
    this.manager.play('player_land', {
      fallback: () => this.manager._noiseBurst(0.06, 260, 0.08),
    });
  }

  playSwim() {
    this.manager.play('player_swim', {
      fallback: () => this.manager._noiseBurst(0.11, 520, 0.07),
    });
  }

  playDrownGasp() {
    this.manager.play('player_drown_gasp', {
      fallback: () => this.manager._tone(320, 140, 0.16, 'triangle', 0.12),
    });
  }

  playConsume(itemId = 'crop') {
    if (itemId === 'crop') {
      this.manager.play('player_eat', {
        fallback: () => this.manager._noiseBurst(0.08, 1200, 0.08),
      });
    } else if (itemId === 'energydrink' || itemId === 'painkiller') {
      this.manager.play('player_consume_drink', {
        fallback: () => this.manager._tone(520, 820, 0.14, 'sine', 0.09),
      });
    } else {
      this.manager.play('player_heal', {
        fallback: () => this.manager._tone(420, 660, 0.16, 'triangle', 0.09),
      });
    }
  }

  playGatherWood() {
    if (!this.manager._canPlay('chop', 70)) return;
    this.manager.play('gather_wood', {
      fallback: () => {
        this.manager._tone(190, 75, 0.09, 'triangle', 0.18);
        this.manager._noiseBurst(0.06, 550, 0.14);
      },
    });
  }

  playGatherStone(isGold = false) {
    this.manager.play('gather_stone', {
      pitchScale: isGold ? 1.18 : 1.0,
      fallback: () => {
        this.manager._tone(isGold ? 1320 : 960, isGold ? 1680 : 620, 0.1, 'sine', 0.14);
        this.manager._noiseBurst(0.05, 1900, 0.1);
      },
    });
  }

  playHurt() {
    if (!this.manager._canPlay('phurt', 140)) return;
    this.manager.play('player_hurt', {
      fallback: () => this.manager._tone(170, 75, 0.16, 'sawtooth', 0.18),
    });
  }

  playDeath() {
    this.manager.play('player_death', {
      fallback: () => this.manager._tone(240, 62, 0.35, 'sawtooth', 0.18),
    });
  }

  playRespawn() {
    this.manager.play('player_respawn', {
      fallback: () => this.manager._tone(440, 880, 0.22, 'sine', 0.11),
    });
  }
}
