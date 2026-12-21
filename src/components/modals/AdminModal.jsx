import React from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';
import { Modal } from '../common/Modal.jsx';

/**
 * Game Tuning & Admin Panel Modal React Component.
 */
export function AdminModal() {
  const admin = useUISlice('admin');
  const actions = defaultUIStore.actions;
  const t = admin.tuning || {};

  const handleField = (field, rawVal) => {
    const val = Number(rawVal);
    const next = { ...t, [field]: val };
    if (next.zombieMaxDelayMin < next.zombieMinDelayMin) {
      next.zombieMaxDelayMin = next.zombieMinDelayMin;
    }
    defaultUIStore.updateSlice('admin', { tuning: next });
    actions.onAdminChange?.(next);
  };

  return (
    <Modal id="admin-menu" panelClassName="panel admin-panel" titleId="admin-title" open={admin.open}>
      <div className="inventory-header">
        <div>
          <h2 id="admin-title">⚙️ Game Tuning &amp; Admin Panel</h2>
          <p className="inventory-hint">
            Adjust crop growth speed, vehicle speeds, and zombie wave intervals live. For all 20 JSON configs, run{' '}
            <code>npm run admin</code>.
          </p>
        </div>
        <button id="admin-close" className="hud-button modal-close-btn" type="button" onClick={() => actions.onToggleAdmin?.()}>
          ✕ Close
        </button>
      </div>

      <div className="admin-grid">
        <label className="admin-control">
          <div className="admin-label-row">
            <span>🌾 Wheat Growth Time</span>
            <strong id="admin-wheat-val">{t.wheatGrowthSeconds ?? 240} s</strong>
          </div>
          <input
            id="admin-wheat-input"
            type="range"
            min="30"
            max="600"
            step="15"
            value={t.wheatGrowthSeconds ?? 240}
            onChange={(e) => handleField('wheatGrowthSeconds', e.target.value)}
          />
        </label>

        <label className="admin-control">
          <div className="admin-label-row">
            <span>🌲 Tree Growth Time</span>
            <strong id="admin-tree-val">{t.treeGrowthSeconds ?? 300} s</strong>
          </div>
          <input
            id="admin-tree-input"
            type="range"
            min="30"
            max="600"
            step="15"
            value={t.treeGrowthSeconds ?? 300}
            onChange={(e) => handleField('treeGrowthSeconds', e.target.value)}
          />
        </label>

        <label className="admin-control">
          <div className="admin-label-row">
            <span>🚜 Tractor Speed</span>
            <strong id="admin-tractor-val">{Number(t.tractorSpeed ?? 4.6).toFixed(1)} m/s</strong>
          </div>
          <input
            id="admin-tractor-input"
            type="range"
            min="1.5"
            max="12"
            step="0.2"
            value={t.tractorSpeed ?? 4.6}
            onChange={(e) => handleField('tractorSpeed', e.target.value)}
          />
        </label>

        <label className="admin-control">
          <div className="admin-label-row">
            <span>🚙 Buggy Speed</span>
            <strong id="admin-buggy-val">{t.buggySpeed ?? 20} m/s</strong>
          </div>
          <input
            id="admin-buggy-input"
            type="range"
            min="6"
            max="35"
            step="1"
            value={t.buggySpeed ?? 20}
            onChange={(e) => handleField('buggySpeed', e.target.value)}
          />
        </label>

        <label className="admin-control">
          <div className="admin-label-row">
            <span>🛡️ Tank Speed</span>
            <strong id="admin-tank-val">{t.tankSpeed ?? 13} m/s</strong>
          </div>
          <input
            id="admin-tank-input"
            type="range"
            min="4"
            max="25"
            step="1"
            value={t.tankSpeed ?? 13}
            onChange={(e) => handleField('tankSpeed', e.target.value)}
          />
        </label>

        <label className="admin-control">
          <div className="admin-label-row">
            <span>⏳ Zombie Wave Min Delay</span>
            <strong id="admin-zmin-val">{t.zombieMinDelayMin ?? 5} min</strong>
          </div>
          <input
            id="admin-zmin-input"
            type="range"
            min="1"
            max="20"
            step="1"
            value={t.zombieMinDelayMin ?? 5}
            onChange={(e) => handleField('zombieMinDelayMin', e.target.value)}
          />
        </label>

        <label className="admin-control">
          <div className="admin-label-row">
            <span>⏳ Zombie Wave Max Delay</span>
            <strong id="admin-zmax-val">{t.zombieMaxDelayMin ?? 15} min</strong>
          </div>
          <input
            id="admin-zmax-input"
            type="range"
            min="1"
            max="30"
            step="1"
            value={t.zombieMaxDelayMin ?? 15}
            onChange={(e) => handleField('zombieMaxDelayMin', e.target.value)}
          />
        </label>

        <label className="admin-control">
          <div className="admin-label-row">
            <span>🧟 Zombie Wave Duration</span>
            <strong id="admin-zwave-val">{t.zombieWaveSeconds ?? 120} s</strong>
          </div>
          <input
            id="admin-zwave-input"
            type="range"
            min="30"
            max="300"
            step="15"
            value={t.zombieWaveSeconds ?? 120}
            onChange={(e) => handleField('zombieWaveSeconds', e.target.value)}
          />
        </label>
      </div>

      <div className="admin-actions-row">
        <button id="admin-trigger-wave" className="primary-button" type="button" onClick={() => actions.onTriggerWave?.()}>
          🧟 Start Zombie Wave Now
        </button>
        <button id="admin-trigger-pirate" className="primary-button" type="button" onClick={() => actions.onTriggerPirateRaid?.()}>
          🏴‍☠️ Start Pirate Raid Now
        </button>
        <button id="admin-end-wave" className="secondary-button" type="button" onClick={() => actions.onEndWave?.()}>
          ☀️ End Current Wave
        </button>
        <button id="admin-give-coins" className="secondary-button" type="button" onClick={() => actions.onGiveCoins?.()}>
          🪙 +500 Coins
        </button>
        <button id="admin-reset-tuning" className="secondary-button" type="button" onClick={() => actions.onResetTuning?.()}>
          ↺ Reset Defaults
        </button>
      </div>
    </Modal>
  );
}
