import React from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';
import { ItemIcon } from '../common/ItemIcon.jsx';
import { Modal } from '../common/Modal.jsx';

const SILO_SPECS = [
  { id: 'crop', icon: '🌾', label: 'Wheat' },
  { id: 'wood', icon: '🪵', label: 'Wood' },
  { id: 'stone', icon: '🪨', label: 'Stone' },
  { id: 'gold', icon: '✨', label: 'Gold' },
];

/**
 * Simplified Farm Grain Silo Storage Modal React Component.
 */
export function StorageModal() {
  const storage = useUISlice('storage');
  const actions = defaultUIStore.actions;

  return (
    <Modal
      id="storage-menu"
      panelClassName="panel silo-simple-panel"
      titleId="storage-title"
      open={storage.open}
    >
      <div className="inventory-header">
        <div>
          <h2 id="storage-title">🏛️ Grain Silo</h2>
          <p className="inventory-hint">Store or take harvested resources.</p>
        </div>
        <div className="hud-pill" id="storage-cap-pill">
          {storage.totalStored} / {storage.capacity}
        </div>
      </div>

      <div className="silo-simple-list" id="storage-grid">
        {SILO_SPECS.map((s) => {
          const storedCount = storage.counts[s.id] ?? 0;
          const bagCount = storage.bagCounts[s.id] ?? 0;
          return (
            <div key={s.id} className="silo-simple-row">
              <div className="silo-item-info">
                <span className="silo-item-name">
                  <ItemIcon itemId={s.id} icon={s.icon} size="1.25em" /> {s.label}
                </span>
                <span className="silo-item-counts">
                  Silo <strong>{storedCount}</strong> · Bag <strong>{bagCount}</strong>
                </span>
              </div>
              <div className="silo-item-actions">
                <button
                  type="button"
                  className="shop-buy-btn"
                  disabled={bagCount <= 0 || storage.remainingCapacity <= 0}
                  onClick={() => actions.onDepositStorage?.(s.id)}
                >
                  Store
                </button>
                <button
                  type="button"
                  className="shop-buy-btn"
                  disabled={storedCount <= 0}
                  onClick={() => actions.onWithdrawStorage?.(s.id)}
                >
                  Take
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div className="actions">
        <button
          id="storage-deposit-all"
          className="primary-button"
          type="button"
          onClick={() => actions.onDepositStorage?.('all')}
        >
          📥 Store All
        </button>
        <button
          id="storage-pickup-silo"
          className="secondary-button"
          type="button"
          onClick={() => actions.onPickupSilo?.()}
        >
          📦 Move Silo
        </button>
        <button
          id="storage-close"
          className="secondary-button"
          type="button"
          onClick={() => actions.onToggleStorage?.()}
        >
          Close
        </button>
      </div>
    </Modal>
  );
}
