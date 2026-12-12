import React from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';
import { Modal } from '../common/Modal.jsx';

const SILO_SPECS = [
  { id: 'crop', icon: '🌾', label: 'Wheat Exports' },
  { id: 'wood', icon: '🪵', label: 'Wood Logs' },
  { id: 'stone', icon: '🪨', label: 'Stone' },
  { id: 'gold', icon: '✨', label: 'Gold Ore' },
];

/**
 * Farm Grain Silo & Export Storage Modal React Component.
 */
export function StorageModal() {
  const storage = useUISlice('storage');
  const actions = defaultUIStore.actions;

  return (
    <Modal
      id="storage-menu"
      panelClassName="panel shop-panel admin-panel"
      titleId="storage-title"
      open={storage.open}
    >
      <div className="inventory-header">
        <div>
          <h2 id="storage-title">🏛️ Farm Grain Silo &amp; Export Storage</h2>
          <p className="inventory-hint">
            Store Wheat &amp; resources safely here, wait for a Market Surge, then haul by Tractor Trolley to Store!
          </p>
        </div>
        <div className="hud-pill" id="storage-cap-pill">
          {storage.totalStored} / {storage.capacity}
        </div>
      </div>

      <div className="fs-sell-strip" id="storage-market-strip">
        {SILO_SPECS.map((s) => (
          <div key={s.id} className="sell-btn">
            {s.icon} 🪙 {storage.sellPrices[s.id] ?? 0} ({storage.trendLabels[s.id] ?? '—'})
          </div>
        ))}
      </div>

      <div className="admin-grid" id="storage-grid">
        {SILO_SPECS.map((s) => {
          const storedCount = storage.counts[s.id] ?? 0;
          const bagCount = storage.bagCounts[s.id] ?? 0;
          return (
            <div key={s.id} className="fs-sell-card">
              <h4>
                {s.icon} {s.label}
              </h4>
              <div className="fs-spec-row">
                <span>In Silo Storage:</span>
                <strong>{storedCount}</strong>
              </div>
              <div className="fs-spec-row">
                <span>In Your Bag:</span>
                <strong>{bagCount}</strong>
              </div>
              <div className="fs-spec-row">
                <span>Market Price:</span>
                <strong>
                  🪙 {storage.sellPrices[s.id] ?? 0} {storage.trendLabels[s.id] ?? '—'}
                </strong>
              </div>
              <div className="menu-tools-row">
                <button
                  type="button"
                  className="shop-buy-btn"
                  disabled={bagCount <= 0 || storage.remainingCapacity <= 0}
                  onClick={() => actions.onDepositStorage?.(s.id)}
                >
                  📥 Store ({bagCount})
                </button>
                <button
                  type="button"
                  className="shop-buy-btn"
                  disabled={storedCount <= 0}
                  onClick={() => actions.onWithdrawStorage?.(s.id)}
                >
                  📤 Take ({storedCount})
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
          📥 Deposit All Exports
        </button>
        <button
          id="storage-withdraw-all"
          className="secondary-button"
          type="button"
          onClick={() => actions.onWithdrawStorage?.('crop')}
        >
          📤 Withdraw Wheat to Bag
        </button>
        <button
          id="storage-close"
          className="secondary-button"
          type="button"
          onClick={() => actions.onToggleStorage?.()}
        >
          Close (G / Esc)
        </button>
      </div>
    </Modal>
  );
}
