import React, { useRef } from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';
import { Modal } from '../common/Modal.jsx';

/**
 * Minecraft-Style Select World, World Creation, and JSON Export/Import Modal.
 */
export function WorldsModal() {
  const save = useUISlice('save');
  const touch = useUISlice('touch');
  const fileInputRef = useRef(null);
  const actions = defaultUIStore.actions;

  const hasSel = Boolean(save.selectedWorldId);

  const handlePlay = () => {
    if (touch.enabled) actions.onRequestFullscreen?.();
    if (save.selectedWorldId) actions.onPlayWorld?.(save.selectedWorldId);
  };

  const handleCreate = () => {
    if (touch.enabled) actions.onRequestFullscreen?.();
    const name = save.worldNameInput?.trim() || 'WildLand Farm';
    actions.onCreateWorld?.(name);
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      actions.onImportSaveFile?.(text);
    } finally {
      e.target.value = '';
    }
  };

  return (
    <Modal
      id="save-menu"
      panelClassName="panel save-panel mc-worlds-panel"
      titleId="save-modal-title"
      open={save.open}
    >
      <div className="inventory-header">
        <div>
          <h2 id="save-modal-title">🌍 Select World</h2>
          <p className="inventory-hint">
            Every world auto-saves continuously like Minecraft, or export/import portable <code>.json</code> world files.
          </p>
        </div>
        <div className="controls-header-actions">
          <button
            id="save-back"
            className="secondary-button menu-opt-btn"
            type="button"
            hidden={!save.hasActiveWorld}
            onClick={() => actions.onBackToMenuFromSave?.()}
          >
            ← Menu
          </button>
          <button
            id="save-close"
            className="hud-button"
            type="button"
            hidden={!save.hasActiveWorld}
            onClick={() => actions.onToggleSave?.()}
          >
            Back to Game
          </button>
        </div>
      </div>

      <div className="save-file-bar">
        <input
          id="world-name-input"
          className="save-label-input"
          type="text"
          maxLength={36}
          value={save.worldNameInput}
          placeholder="World name (for Create or Rename)"
          aria-label="World name"
          onChange={(e) => actions.onSetWorldNameInput?.(e.target.value)}
        />
        <button id="world-create-btn" className="primary-button menu-opt-btn" type="button" onClick={handleCreate}>
          + Create New World
        </button>
        <button
          id="save-import-btn"
          className="secondary-button menu-opt-btn"
          type="button"
          onClick={() => fileInputRef.current?.click()}
        >
          📂 Import World (.json)
        </button>
        <button
          id="worlds-mp-btn"
          className="secondary-button menu-opt-btn mp-accent-btn"
          type="button"
          onClick={() => actions.onToggleMultiplayer?.()}
        >
          🌐 Join / Host Multiplayer
        </button>
        <input
          ref={fileInputRef}
          id="save-file-input"
          type="file"
          accept=".json,application/json"
          hidden
          onChange={handleFileChange}
        />
      </div>

      <div id="save-slots-grid" className="mc-worlds-list" role="listbox" aria-label="Saved Worlds">
        {save.worlds.length === 0 ? (
          <div className="mc-worlds-empty">
            No saved worlds yet! Enter a world name above and click &quot;+ Create New World&quot;, or import a .json save file.
          </div>
        ) : (
          save.worlds.map((w) => {
            const s = w.summary || {};
            const dateStr = w.savedAt ? new Date(w.savedAt).toLocaleString() : 'Just created';
            const selected = w.id === save.selectedWorldId;
            return (
              <button
                key={w.id}
                type="button"
                role="option"
                className={`mc-world-row${selected ? ' is-selected' : ''}`}
                aria-selected={selected}
                onClick={() => actions.onSelectWorld?.(w.id, w.name)}
                onDoubleClick={() => {
                  actions.onSelectWorld?.(w.id, w.name);
                  actions.onPlayWorld?.(w.id);
                }}
              >
                <div className="mc-world-icon">🌾</div>
                <div className="mc-world-info">
                  <div className="mc-world-title-row">
                    <span className="mc-world-name">{w.name}</span>
                    {w.id === save.activeWorldId ? <span className="mc-active-pill">PLAYING</span> : null}
                  </div>
                  <div className="mc-world-sub">
                    Day {s.day || 1} ({s.clockStr || '08:00'}) · 🪙 {s.coins ?? 150} · 🌱 {s.plotsTotal ?? 0} plots · 💀{' '}
                    {s.kills ?? 0}
                  </div>
                  <div className="mc-world-date">Last Saved: {dateStr}</div>
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="mc-worlds-footer">
        <button
          id="world-play-btn"
          className="primary-button mc-play-btn"
          type="button"
          disabled={!hasSel}
          onClick={handlePlay}
        >
          ▶ Play Selected World
        </button>
        <button
          id="world-rename-btn"
          className="secondary-button menu-opt-btn"
          type="button"
          disabled={!hasSel}
          onClick={() => {
            if (save.selectedWorldId) actions.onRenameWorld?.(save.selectedWorldId, save.worldNameInput?.trim() || '');
          }}
        >
          ✏️ Rename
        </button>
        <button
          id="world-export-btn"
          className="secondary-button menu-opt-btn"
          type="button"
          disabled={!hasSel}
          onClick={() => {
            if (save.selectedWorldId) actions.onExportSaveFile?.(save.selectedWorldId);
          }}
        >
          ⬇️ Export (.json)
        </button>
        <button
          id="world-delete-btn"
          className="secondary-button menu-opt-btn mc-del-btn"
          type="button"
          disabled={!hasSel}
          onClick={() => {
            if (save.selectedWorldId) actions.onDeleteWorld?.(save.selectedWorldId);
          }}
        >
          🗑️ Delete
        </button>
      </div>
    </Modal>
  );
}
