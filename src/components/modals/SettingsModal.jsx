import React from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';
import { Modal } from '../common/Modal.jsx';

/**
 * PUBG-Style Graphics, Sensitivity, and Touch Control Layout Modal + Floating Alignment Bar.
 */
export function SettingsModal() {
  const settings = useUISlice('settings');
  const touch = useUISlice('touch');
  const actions = defaultUIStore.actions;

  const data = settings.data || {};
  const g = data.graphics || {};
  const s = data.sensitivity || {};
  const c = data.controls || {};
  const a = data.audio || {};
  const activeTab = settings.activeTab || 'graphics';

  const applySetting = (type, value) => actions.onApplySettingsAction?.({ type, value });
  const applyAudio = (key, value) => actions.onApplySettingsAction?.({ type: 'audio', key, value });

  return (
    <>
      <Modal
        id="settings-menu"
        panelClassName="panel settings-panel"
        titleId="settings-modal-title"
        open={settings.open}
      >
        <div className="inventory-header">
          <div>
            <h2 id="settings-modal-title">🛠️ Game Settings</h2>
            <p className="inventory-hint">
              Tune Graphics FPS, PUBG Aim Sensitivity, and Custom Touch Button Alignment.
            </p>
          </div>
          <div className="controls-header-actions">
            <button
              id="settings-back"
              className="secondary-button menu-opt-btn modal-close-btn"
              type="button"
              onClick={() => actions.onBackToMenuFromSettings?.()}
            >
              ← Menu
            </button>
            <button
              id="settings-close"
              className="hud-button modal-close-btn"
              type="button"
              onClick={() => actions.onToggleSettings?.()}
            >
              ✕ Close
            </button>
          </div>
        </div>

        <div className="settings-tabs" id="settings-tabs" role="tablist">
          {[
            ['graphics', '🎨 Graphics'],
            ['audio', '🔊 Audio'],
            ['sensitivity', '🎯 Sensitivity'],
            ['controls', '🎮 Control Layout'],
          ].map(([tabId, label]) => (
            <button
              key={tabId}
              type="button"
              className={`settings-tab${activeTab === tabId ? ' is-active' : ''}`}
              data-stab={tabId}
              role="tab"
              aria-selected={activeTab === tabId}
              onClick={() => actions.onSetSettingsTab?.(tabId)}
            >
              {label}
            </button>
          ))}
        </div>

        <section id="settings-tab-graphics" className="settings-pane" hidden={activeTab !== 'graphics'}>
          <div className="settings-preset-row">
            <span>Graphics Quality</span>
            <div className="settings-pills" id="gfx-quality-pills">
              {['low', 'medium', 'high', 'ultra'].map((q) => (
                <button
                  key={q}
                  type="button"
                  className={`settings-pill${g.quality === q ? ' is-active' : ''}`}
                  data-gfx-preset={q}
                  onClick={() => applySetting('gfxPreset', q)}
                >
                  {q[0].toUpperCase() + q.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="admin-grid">
            <label className="admin-control">
              <div className="admin-label-row">
                <span>🖥️ Resolution Scale</span>
                <strong id="set-res-val">{Math.round((g.resolutionScale ?? 1) * 100)}%</strong>
              </div>
              <input
                id="set-res-input"
                type="range"
                min="50"
                max="100"
                step="5"
                value={Math.round((g.resolutionScale ?? 1) * 100)}
                onChange={(e) => applySetting('resScale', Number(e.target.value) / 100)}
              />
            </label>

            <label className="admin-control">
              <div className="admin-label-row">
                <span>🔭 Camera FOV</span>
                <strong id="set-fov-val">{Math.round(g.fov ?? 62)}°</strong>
              </div>
              <input
                id="set-fov-input"
                type="range"
                min="55"
                max="80"
                step="1"
                value={Math.round(g.fov ?? 62)}
                onChange={(e) => applySetting('fov', Number(e.target.value))}
              />
            </label>
          </div>

          <div className="settings-toggles-grid">
            <label className="toggle-row">
              <input
                type="checkbox"
                id="set-shadows-toggle"
                checked={Boolean(g.shadows)}
                onChange={(e) => applySetting('shadows', e.target.checked)}
              />
              <span>☀️ Dynamic Shadows</span>
            </label>
            <label className="toggle-row">
              <input
                type="checkbox"
                id="set-fps-toggle"
                checked={Boolean(g.showFps)}
                onChange={(e) => applySetting('showFps', e.target.checked)}
              />
              <span>⚡ Show FPS Counter</span>
            </label>
            <label className="toggle-row">
              <input
                type="checkbox"
                id="set-reduced-motion"
                checked={Boolean(g.reducedMotion)}
                onChange={(e) => applySetting('reducedMotion', e.target.checked)}
              />
              <span>🌿 Reduced Motion</span>
            </label>
            <label className="toggle-row">
              <input
                type="checkbox"
                id="set-high-contrast"
                checked={Boolean(g.highContrast)}
                onChange={(e) => applySetting('highContrast', e.target.checked)}
              />
              <span>🌓 High Contrast HUD</span>
            </label>
          </div>
        </section>

        <section
          id="settings-tab-sensitivity"
          className="settings-pane"
          hidden={activeTab !== 'sensitivity'}
        >
          <div className="settings-preset-row">
            <span>Sensitivity Preset</span>
            <div className="settings-pills" id="sens-preset-pills">
              {['low', 'medium', 'high', 'pro'].map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`settings-pill${s.preset === p ? ' is-active' : ''}`}
                  data-sens-preset={p}
                  onClick={() => applySetting('sensPreset', p)}
                >
                  {p[0].toUpperCase() + p.slice(1)}
                </button>
              ))}
            </div>
          </div>

          <div className="admin-grid">
            <label className="admin-control">
              <div className="admin-label-row">
                <span>👁️ Camera Look</span>
                <strong id="set-sens-cam-val">{Math.round((s.camera ?? 1) * 100)}%</strong>
              </div>
              <input
                id="set-sens-cam-input"
                type="range"
                min="40"
                max="250"
                step="5"
                value={Math.round((s.camera ?? 1) * 100)}
                onChange={(e) => applySetting('sensCamera', Number(e.target.value) / 100)}
              />
            </label>

            <label className="admin-control">
              <div className="admin-label-row">
                <span>🎯 Scope / ADS Aim</span>
                <strong id="set-sens-ads-val">{Math.round((s.ads ?? 0.72) * 100)}%</strong>
              </div>
              <input
                id="set-sens-ads-input"
                type="range"
                min="25"
                max="200"
                step="5"
                value={Math.round((s.ads ?? 0.72) * 100)}
                onChange={(e) => applySetting('sensAds', Number(e.target.value) / 100)}
              />
            </label>

            <label className="admin-control">
              <div className="admin-label-row">
                <span>🔥 Spray / While Firing</span>
                <strong id="set-sens-fire-val">{Math.round((s.firing ?? 0.88) * 100)}%</strong>
              </div>
              <input
                id="set-sens-fire-input"
                type="range"
                min="25"
                max="200"
                step="5"
                value={Math.round((s.firing ?? 0.88) * 100)}
                onChange={(e) => applySetting('sensFiring', Number(e.target.value) / 100)}
              />
            </label>

            <div className="admin-control">
              <label className="toggle-row" style={{ marginTop: 2 }}>
                <input
                  type="checkbox"
                  id="set-invert-y"
                  checked={Boolean(s.invertY)}
                  onChange={(e) => applySetting('invertY', e.target.checked)}
                />
                <span>↕️ Invert Vertical Look (Y)</span>
              </label>
            </div>
          </div>
        </section>

        <section
          id="settings-tab-audio"
          className="settings-pane"
          hidden={activeTab !== 'audio'}
        >
          <div className="settings-preset-row">
            <span>Audio Output</span>
            <div className="settings-pills">
              <button
                id="set-audio-muted"
                type="button"
                className={`settings-pill${a.muted ? ' is-active' : ''}`}
                onClick={() => applyAudio('muted', !a.muted)}
              >
                {a.muted ? '🔇 Muted (Tap to Unmute)' : '🔊 Audio Enabled'}
              </button>
            </div>
          </div>

          <div className="admin-grid">
            <label className="admin-control">
              <div className="admin-label-row">
                <span>🔊 Master Volume</span>
                <strong id="set-audio-master-val">{Math.round((a.master ?? 0.85) * 100)}%</strong>
              </div>
              <input
                id="set-audio-master"
                type="range"
                min="0"
                max="100"
                step="5"
                value={Math.round((a.master ?? 0.85) * 100)}
                onChange={(e) => applyAudio('master', Number(e.target.value) / 100)}
              />
            </label>

            <label className="admin-control">
              <div className="admin-label-row">
                <span>🎵 Music Volume</span>
                <strong id="set-audio-music-val">{Math.round((a.music ?? 0.35) * 100)}%</strong>
              </div>
              <input
                id="set-audio-music"
                type="range"
                min="0"
                max="100"
                step="5"
                value={Math.round((a.music ?? 0.35) * 100)}
                onChange={(e) => applyAudio('music', Number(e.target.value) / 100)}
              />
            </label>

            <label className="admin-control">
              <div className="admin-label-row">
                <span>💥 Sound Effects</span>
                <strong id="set-audio-sfx-val">{Math.round((a.sfx ?? 0.9) * 100)}%</strong>
              </div>
              <input
                id="set-audio-sfx"
                type="range"
                min="0"
                max="100"
                step="5"
                value={Math.round((a.sfx ?? 0.9) * 100)}
                onChange={(e) => applyAudio('sfx', Number(e.target.value) / 100)}
              />
            </label>

            <label className="admin-control">
              <div className="admin-label-row">
                <span>🌊 Environment</span>
                <strong id="set-audio-env-val">{Math.round((a.environment ?? 0.65) * 100)}%</strong>
              </div>
              <input
                id="set-audio-env"
                type="range"
                min="0"
                max="100"
                step="5"
                value={Math.round((a.environment ?? 0.65) * 100)}
                onChange={(e) => applyAudio('environment', Number(e.target.value) / 100)}
              />
            </label>
          </div>
        </section>

        <section
          id="settings-tab-controls"
          className="settings-pane"
          hidden={activeTab !== 'controls'}
        >
          <div className="settings-preset-row">
            <span>Touch Screen UI</span>
            <div className="settings-pills" id="touch-mode-pills">
              {[
                ['auto', 'Auto'],
                ['on', 'Always On'],
                ['off', 'Off'],
              ].map(([m, label]) => (
                <button
                  key={m}
                  type="button"
                  className={`settings-pill${c.touchMode === m ? ' is-active' : ''}`}
                  data-touch-mode={m}
                  onClick={() => applySetting('touchMode', m)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="settings-preset-row">
            <span>Layout Preset</span>
            <div className="settings-pills" id="layout-preset-pills">
              {[
                ['classic', 'Classic'],
                ['claw', '3-Finger Claw'],
                ['lefthanded', 'Left-Handed'],
              ].map(([p, label]) => (
                <button
                  key={p}
                  type="button"
                  className={`settings-pill${c.preset === p ? ' is-active' : ''}`}
                  data-layout-preset={p}
                  onClick={() => applySetting('layoutPreset', p)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="admin-grid">
            <label className="admin-control">
              <div className="admin-label-row">
                <span>📐 Button Scale</span>
                <strong id="set-btn-scale-val">{Math.round((c.buttonScale ?? 1) * 100)}%</strong>
              </div>
              <input
                id="set-btn-scale-input"
                type="range"
                min="75"
                max="135"
                step="5"
                value={Math.round((c.buttonScale ?? 1) * 100)}
                onChange={(e) => applySetting('btnScale', Number(e.target.value) / 100)}
              />
            </label>

            <label className="admin-control">
              <div className="admin-label-row">
                <span>💧 Button Opacity</span>
                <strong id="set-btn-opacity-val">{Math.round((c.buttonOpacity ?? 0.92) * 100)}%</strong>
              </div>
              <input
                id="set-btn-opacity-input"
                type="range"
                min="35"
                max="100"
                step="5"
                value={Math.round((c.buttonOpacity ?? 0.92) * 100)}
                onChange={(e) => applySetting('btnOpacity', Number(e.target.value) / 100)}
              />
            </label>
          </div>

          <div className="actions" style={{ marginTop: 14 }}>
            <button
              id="open-layout-editor-btn"
              className="primary-button"
              type="button"
              onClick={() => actions.onOpenLayoutEditor?.()}
            >
              ✋ Customize &amp; Drag Button Positions
            </button>
            <button
              id="settings-reset-btn"
              className="secondary-button"
              type="button"
              onClick={() => applySetting('resetAll', true)}
            >
              ↺ Reset All Settings
            </button>
          </div>
        </section>
      </Modal>

      {touch.editingLayout ? (
        <div id="layout-editor-bar" className="layout-editor-bar">
          <div className="layout-editor-info">
            <strong>✋ Drag any button or joystick to align</strong>
            <span id="layout-selected-label">{touch.selectedAlignLabel}</span>
          </div>
          <div className="layout-editor-actions">
            <button
              id="layout-reset-btn"
              className="secondary-button menu-opt-btn"
              type="button"
              onClick={() => applySetting('layoutPreset', 'classic')}
            >
              ↺ Reset Positions
            </button>
            <button
              id="layout-done-btn"
              className="primary-button menu-opt-btn"
              type="button"
              onClick={() => actions.onCloseLayoutEditor?.()}
            >
              💾 Save &amp; Done
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
