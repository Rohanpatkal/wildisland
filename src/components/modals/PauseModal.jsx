import React, { useEffect, useState } from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';
import { Modal } from '../common/Modal.jsx';

/**
 * Minecraft-style Pause Menu with clean sub-option screens (`main`, `options`, `worlds`, `accessibility`).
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

  const [subPage, setSubPage] = useState('main');

  useEffect(() => {
    if (!pause.open) {
      setSubPage('main');
    }
  }, [pause.open]);

  const summary = mp.summary || {};
  const isLive = summary.mode === 'host' || (summary.mode === 'client' && summary.status === 'connected');
  const mpBadge = isLive ? `${summary.playerCount}P (${summary.roomCode}) ›` : 'Solo ›';
  const baseSubtitle = pause.worldName ? `World: ${pause.worldName} · Day ${pause.day}` : 'Game Paused';
  const pageTitles = {
    main: 'WILDLAND',
    options: 'Options',
    worlds: 'Worlds & Online',
    accessibility: 'Accessibility Settings',
  };

  return (
    <Modal
      id="pause-menu"
      panelClassName="panel game-menu-panel"
      titleId="menu-title"
      open={pause.open}
    >
      <div className="game-menu-hero">
        <span className="game-menu-kicker">
          {subPage === 'main' ? 'GAME MENU' : 'GAME MENU › SUB-OPTIONS'}
        </span>
        <h1 id="menu-title">{pageTitles[subPage] || 'WILDLAND'}</h1>
        <p className="subtitle" id="menu-world-subtitle">
          {baseSubtitle}
        </p>
      </div>

      {subPage === 'main' && (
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
            id="menu-options-sub"
            className="game-menu-btn"
            type="button"
            onClick={() => setSubPage('options')}
          >
            <span>⚙️ Options...</span>
            <span className="game-menu-arrow">›</span>
          </button>

          <button
            id="menu-worlds-sub"
            className="game-menu-btn"
            type="button"
            onClick={() => setSubPage('worlds')}
          >
            <span>🌐 Worlds &amp; Multiplayer...</span>
            <span className="game-menu-arrow">{mpBadge}</span>
          </button>

          <button
            id="quit-game-button"
            className="game-menu-btn is-danger"
            type="button"
            onClick={() => actions.onQuitGame?.()}
          >
            <span>🚪 Quit Game</span>
            <span className="game-menu-arrow">↩</span>
          </button>
        </div>
      )}

      {subPage === 'options' && (
        <div className="game-menu-stack">
          <button
            id="settings-toggle"
            className="game-menu-btn"
            type="button"
            aria-expanded={settings.open}
            aria-controls="settings-menu"
            onClick={() => actions.onToggleSettings?.()}
          >
            <span>🛠️ Video, Sensitivity &amp; Touch Layout...</span>
            <span className="game-menu-arrow">›</span>
          </button>

          <button
            id="controls-toggle"
            className="game-menu-btn"
            type="button"
            aria-expanded={controls.open}
            aria-controls="controls-menu"
            onClick={() => actions.onToggleControls?.()}
          >
            <span>🎮 Controls &amp; Keybinds...</span>
            <span className="game-menu-arrow">›</span>
          </button>

          <button
            id="sound-toggle"
            className="game-menu-btn"
            type="button"
            aria-pressed={pause.muted}
            onClick={() => actions.onToggleMuteUI?.()}
          >
            <span>{pause.muted ? '🔇 Music & Sounds: OFF' : '🔊 Music & Sounds: ON'}</span>
            <span className="game-menu-arrow">●</span>
          </button>

          <button
            id="menu-accessibility-sub"
            className="game-menu-btn"
            type="button"
            onClick={() => setSubPage('accessibility')}
          >
            <span>♿ Accessibility Settings...</span>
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
            <span>🔧 World Tuning...</span>
            <kbd>F9</kbd>
          </button>

          <button
            id="options-back-btn"
            className="game-menu-btn is-primary"
            type="button"
            onClick={() => setSubPage('main')}
          >
            <span>← Done</span>
            <span className="game-menu-arrow">↩</span>
          </button>
        </div>
      )}

      {subPage === 'worlds' && (
        <div className="game-menu-stack">
          <button
            id="save-toggle"
            className="game-menu-btn"
            type="button"
            aria-expanded={save.open}
            aria-controls="save-menu"
            onClick={() => actions.onToggleSave?.()}
          >
            <span>💾 Save &amp; Switch Worlds...</span>
            <span className="game-menu-arrow">›</span>
          </button>

          <button
            id="multiplayer-toggle"
            className="game-menu-btn"
            type="button"
            aria-expanded={mp.open}
            aria-controls="multiplayer-menu"
            onClick={() => actions.onToggleMultiplayer?.()}
          >
            <span>🌐 Multiplayer (Co-op / PvP)...</span>
            <span className="game-menu-arrow" id="menu-mp-badge">
              {mpBadge}
            </span>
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

          <button
            id="reset-button"
            className="game-menu-btn is-danger"
            type="button"
            onClick={() => actions.onReset?.()}
          >
            <span>↺ Reset Current World</span>
            <span className="game-menu-arrow">⚠</span>
          </button>

          <button
            id="worlds-back-btn"
            className="game-menu-btn is-primary"
            type="button"
            onClick={() => setSubPage('main')}
          >
            <span>← Done</span>
            <span className="game-menu-arrow">↩</span>
          </button>
        </div>
      )}

      {subPage === 'accessibility' && (
        <div className="game-menu-stack">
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

          <button
            id="accessibility-back-btn"
            className="game-menu-btn is-primary"
            type="button"
            onClick={() => setSubPage('options')}
          >
            <span>← Done</span>
            <span className="game-menu-arrow">↩</span>
          </button>
        </div>
      )}
    </Modal>
  );
}
