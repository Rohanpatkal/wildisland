/**
 * UI, inventory, shop, crafting/building, save/load, and notification sound cues.
 */
export class UIAudio {
  constructor(manager) {
    this.manager = manager;
  }

  playClick(freq = 640, dur = 0.045) {
    // Preserve frequency semantic hints for legacy callers (low freq = fail/buzz, high freq = alert)
    if (freq <= 260) {
      this.playBuyFail();
      return;
    }
    this.manager.play('ui_click', {
      fallback: () => this.manager._tone(freq, freq, dur, 'triangle', 0.08),
    });
  }

  playMenuOpen() {
    this.manager.play('ui_menu_open', {
      fallback: () => this.manager._tone(480, 680, 0.06, 'triangle', 0.07),
    });
  }

  playMenuClose() {
    this.manager.play('ui_menu_close', {
      fallback: () => this.manager._tone(640, 420, 0.06, 'triangle', 0.07),
    });
  }

  playInventorySwap() {
    this.manager.play('ui_inv_swap', {
      fallback: () => this.manager._tone(540, 620, 0.04, 'triangle', 0.07),
    });
  }

  playPickup(isGold = false) {
    this.manager.play('ui_item_pickup', {
      pitchScale: isGold ? 1.15 : 1.0,
      fallback: () => this.manager._tone(isGold ? 880 : 660, isGold ? 1320 : 990, 0.14, 'sine', 0.12),
    });
  }

  playDrop() {
    this.manager.play('ui_item_drop', {
      fallback: () => this.manager._tone(360, 220, 0.08, 'triangle', 0.09),
    });
  }

  playCraftBuild() {
    this.manager.play('ui_craft_build', {
      fallback: () => this.manager._tone(240, 140, 0.1, 'triangle', 0.12),
    });
  }

  playShopBuy() {
    this.manager.play('ui_buy_success', {
      fallback: () => {
        // Sample-accurate Web Audio scheduling (eliminates setTimeout jitter)
        this.manager._tone(587, 880, 0.1, 'sine', 0.12, 0);
        this.manager._tone(880, 1175, 0.12, 'sine', 0.11, 0.065);
      },
    });
  }

  playBuyFail() {
    this.manager.play('ui_buy_fail', {
      fallback: () => this.manager._tone(240, 160, 0.09, 'sawtooth', 0.08),
    });
  }

  playNotify() {
    this.manager.play('ui_notify', {
      fallback: () => this.manager._tone(780, 960, 0.14, 'sine', 0.1),
    });
  }

  playSaveLoad() {
    this.manager.play('ui_save_load', {
      fallback: () => {
        this.manager._tone(520, 780, 0.1, 'sine', 0.1, 0);
        this.manager._tone(780, 1040, 0.12, 'sine', 0.09, 0.07);
      },
    });
  }
}
