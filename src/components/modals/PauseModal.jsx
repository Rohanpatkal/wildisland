import React from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';
import { Modal } from '../common/Modal.jsx';

/**
 * Grouped Game-Style Pause Menu Modal React Component.
 */
export function PauseModal() {
  const pause = useUISlice('pause');
  const mp = useUISlice('mp');
  const touch = useUISlice('touch');
  const controls = useUISlice('controls');
  const settings = useUISlice('settings');
  const save = useUISlice('save');
  const admin = useUISlice('admin');
  const actions = defaultUIStore.actions;

  const summary = mp.summary || {};
  const isLive = summary.mode === 'host' || (summary.mode === 'client' && summary.status === 'connected');
  const mpBadge = isLive ? `${summary.playerCount}P (${summary.roomCode}) ›` : 'Solo ›';
  const subtitle = pause.worldName ? `World: ${pause.worldName} · Day ${pause.day}` : 'Game Paused';

  return (
    <Modal
      id="pause-menu"
      panelClassName="panel game-menu-panel"
      titleId="menu-title"
      open={pause.open}
    >
      <div className="game-menu-hero">
        <span className="game-menu-kicker">FARMING · SURVIVAL · ISLAND</span>
        <h1 id="menu-title">WILDLAND</h1>
        <p className="subtitle" id="menu-world-subtitle">
          {subtitle}
        </p>
      </div>

      <div className="game-menu-stack">
        <button
          id="resume-button"
          className="game-menu-btn is-primary"
          type="button"
          onClick={() => actions.onTogglePause?.()}
        >
          <span>▶ Back to Game</span>
          <kbd>Esc</kbd>
        </button>

        <div className="game-menu-group-label">Gameplay &amp; Farming</div>
        <button
          id="menu-farm-toggle"
          className="game-menu-btn"
          type="button"
          onClick={() => actions.onToggleFarmHub?.()}
        >
          <span>🌾 Farming Manager</span>
          <kbd>O</kbd>
        </button>
        <button
          id="controls-toggle"
          className="game-menu-btn"
          type="button"
          aria-expanded={controls.open}
          aria-controls="controls-menu"
          onClick={() => actions.onToggleControls?.()}
        >
          <span>🎮 Keybinds &amp; Help</span>
          <span className="game-menu-arrow">›</span>
        </button>

        <div className="game-menu-group-label">Worlds &amp; Online</div>
        <button
          id="multiplayer-toggle"
          className="game-menu-btn"
          type="button"
          aria-expanded={mp.open}
          aria-controls="multiplayer-menu"
          onClick={() => actions.onToggleMultiplayer?.()}
        >
          <span>🌐 Multiplayer (Co-op / PvP)</span>
          <span className="game-menu-arrow" id="menu-mp-badge">
            {mpBadge}
          </span>
        </button>
        <button
          id="save-toggle"
          className="game-menu-btn"
          type="button"
          aria-expanded={save.open}
          aria-controls="save-menu"
          onClick={() => actions.onToggleSave?.()}
        >
          <span>💾 Save &amp; Switch Worlds</span>
          <span className="game-menu-arrow">›</span>
        </button>
        <button
          id="menu-export-btn"
          className="game-menu-btn"
          type="button"
          onClick={() => actions.onExportSaveFile?.(null)}
        >
          <span>⬇️ Export World Backup (.json)</span>
          <kbd>F5</kbd>
        </button>

        <div className="game-menu-group-label">Settings &amp; System</div>
        <button
          id="settings-toggle"
          className="game-menu-btn"
          type="button"
          aria-expanded={settings.open}
          aria-controls="settings-menu"
          onClick={() => actions.onToggleSettings?.()}
        >
          <span>🛠️ Graphics, Sensitivity &amp; Touch Layout</span>
          <span className="game-menu-arrow">›</span>
        </button>
        <button
          id="admin-toggle"
          className="game-menu-btn"
          type="button"
          aria-expanded={admin.open}
          aria-controls="admin-menu"
          onClick={() => actions.onToggleAdmin?.()}
        >
          <span>⚙️ World Tuning</span>
          <kbd>F9</kbd>
        </button>
        <button
          id="sound-toggle"
          className="game-menu-btn"
          type="button"
          aria-pressed={pause.muted}
          onClick={() => actions.onToggleMuteUI?.()}
        >
          <span>{pause.muted ? '🔇 Sound Effects: OFF' : '🔊 Sound Effects: ON'}</span>
          <span className="game-menu-arrow">●</span>
        </button>
        <button
          id="reset-button"
          className="game-menu-btn is-danger"
          type="button"
          onClick={() => actions.onReset?.()}
        >
          <span>↺ Reset World</span>
          <span className="game-menu-arrow">⚠</span>
        </button>
      </div>

      <section className="game-menu-prefs" aria-labelledby="accessibility-heading">
        <h2 id="accessibility-heading">Accessibility &amp; Input</h2>
        <label className="toggle-row">
          <input
            type="checkbox"
            id="touch-controls-toggle"
            checked={touch.enabled}
            onChange={(e) => actions.onSetTouchEnabled?.(e.target.checked)}
          />
          <span>Touch screen controls (Android / Tablet)</span>
        </label>
        <label className="toggle-row">
          <input
            type="checkbox"
            id="reduced-motion-toggle"
            checked={pause.reducedMotion}
            onChange={(e) => actions.onToggleReducedMotionUI?.(e.target.checked)}
          />
          <span>Reduced motion</span>
        </label>
        <label className="toggle-row">
          <input
            type="checkbox"
            id="high-contrast-toggle"
            checked={pause.highContrast}
            onChange={(e) => actions.onToggleHighContrastUI?.(e.target.checked)}
          />
          <span>High contrast HUD</span>
        </label>
      </section>
    </Modal>
  );
}
