import React, { useRef } from 'react';
import { DIFFICULTY_OPTIONS, getDifficultySpec } from '../../config/difficulty.js';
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
    actions.onCreateWorld?.(name, save.worldDifficulty || 'normal');
  };

  const selectedDiff = getDifficultySpec(save.worldDifficulty || 'normal');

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
      <div className="mc-worlds-header">
        <h2 id="save-modal-title">🌍 Select World</h2>
        <div className="mc-worlds-header-actions">
          {save.hasActiveWorld ? (
            <>
              <button
                id="save-back"
                className="secondary-button mc-mini-btn"
                type="button"
                onClick={() => actions.onBackToMenuFromSave?.()}
              >
                ← Menu
              </button>
              <button
                id="save-close"
                className="secondary-button mc-mini-btn"
                type="button"
                onClick={() => actions.onToggleSave?.()}
              >
                Resume
              </button>
            </>
          ) : null}
        </div>
      </div>

      <div className="save-file-bar">
        <input
          id="world-name-input"
          className="save-label-input"
          type="text"
          maxLength={36}
          value={save.worldNameInput}
          placeholder="New world name..."
          aria-label="World name"
          onChange={(e) => actions.onSetWorldNameInput?.(e.target.value)}
        />
        <button id="world-create-btn" className="primary-button mc-bar-btn" type="button" onClick={handleCreate}>
          + New World
        </button>
        <button
          id="worlds-mp-btn"
          className="secondary-button mc-bar-btn mp-accent-btn"
          type="button"
          onClick={() => actions.onToggleMultiplayer?.()}
        >
          🌐 Online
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

      <div className="mc-difficulty-bar" role="radiogroup" aria-label="Game Difficulty Level">
        <div className="mc-difficulty-pills">
          <span className="mc-difficulty-label">Game Level:</span>
          {DIFFICULTY_OPTIONS.map((opt) => {
            const active = selectedDiff.id === opt.id;
            return (
              <button
                key={opt.id}
                id={`world-diff-${opt.id}`}
                type="button"
                role="radio"
                aria-checked={active}
                className={`mc-diff-btn is-${opt.id}${active ? ' is-active' : ''}`}
                onClick={() => actions.onSetWorldDifficulty?.(opt.id)}
              >
                {opt.icon} {opt.label}
              </button>
            );
          })}
        </div>
        <div className="mc-difficulty-desc" id="world-diff-desc">
          {selectedDiff.summary}
        </div>
      </div>

      <div id="save-slots-grid" className="mc-worlds-list" role="listbox" aria-label="Saved Worlds">
        {save.worlds.length === 0 ? (
          <div className="mc-worlds-empty">No worlds yet — enter a name above and tap + New World.</div>
        ) : (
          save.worlds.map((w) => {
            const s = w.summary || {};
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
                    <span className={`mc-diff-badge is-${getDifficultySpec(s.difficulty).id}`}>
                      {getDifficultySpec(s.difficulty).icon} {getDifficultySpec(s.difficulty).label}
                    </span>
                    {w.id === save.activeWorldId ? <span className="mc-active-pill">PLAYING</span> : null}
                  </div>
                  <div className="mc-world-sub">
                    Day {s.day || 1} · 🪙 {s.coins ?? 100} · {s.plotsTotal ?? 0} plots
                  </div>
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
          ▶ Play World
        </button>
        <div className="mc-worlds-tools">
          <button
            id="world-rename-btn"
            className="secondary-button mc-mini-btn"
            type="button"
            disabled={!hasSel}
            onClick={() => {
              if (save.selectedWorldId) actions.onRenameWorld?.(save.selectedWorldId, save.worldNameInput?.trim() || '');
            }}
          >
            ✏️ Rename
          </button>
          <button
            id="save-import-btn"
            className="secondary-button mc-mini-btn"
            type="button"
            onClick={() => fileInputRef.current?.click()}
          >
            📂 Import
          </button>
          <button
            id="world-export-btn"
            className="secondary-button mc-mini-btn"
            type="button"
            disabled={!hasSel}
            onClick={() => {
              if (save.selectedWorldId) actions.onExportSaveFile?.(save.selectedWorldId);
            }}
          >
            ⬇️ Export
          </button>
          <button
            id="world-delete-btn"
            className="secondary-button mc-mini-btn mc-del-btn"
            type="button"
            disabled={!hasSel}
            onClick={() => {
              if (save.selectedWorldId) actions.onDeleteWorld?.(save.selectedWorldId);
            }}
          >
            🗑️ Delete
          </button>
        </div>
      </div>
    </Modal>
  );
}
