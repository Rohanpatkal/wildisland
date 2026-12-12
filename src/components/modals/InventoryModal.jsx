import React from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';
import { Modal } from '../common/Modal.jsx';
import { SlotButton } from '../common/SlotButton.jsx';

/**
 * Backpack + Hotbar Inventory Modal React Component.
 */
export function InventoryModal() {
  const inv = useUISlice('inventory');
  const actions = defaultUIStore.actions;

  const backpackCount = Math.max(0, inv.totalSize - inv.hotbarSize);

  return (
    <Modal
      id="inventory-menu"
      panelClassName="panel inventory-panel"
      titleId="inventory-title"
      open={inv.open}
    >
      <div className="inventory-header">
        <div>
          <h2 id="inventory-title">Inventory</h2>
          <p className="inventory-hint">
            Click one slot, then click another slot to move or swap items.
          </p>
        </div>
        <button
          id="inventory-close"
          className="hud-button"
          type="button"
          onClick={() => actions.onToggleInventory?.()}
        >
          Close (I / Esc)
        </button>
      </div>

      <div className="inventory-section-label">Backpack</div>
      <div className="inventory-grid" id="backpack-grid" role="grid" aria-label="Backpack slots">
        {Array.from({ length: backpackCount }, (_, offset) => {
          const i = inv.hotbarSize + offset;
          return (
            <SlotButton
              key={i}
              index={i}
              entry={inv.slots[i]}
              picked={i === inv.pickedSlotIndex}
              onClick={(idx) => actions.onModalSlotClick?.(idx)}
            />
          );
        })}
      </div>

      <div className="inventory-section-label">Hotbar</div>
      <div className="inventory-grid" id="inventory-hotbar-grid" role="grid" aria-label="Hotbar slots">
        {Array.from({ length: inv.hotbarSize }, (_, i) => (
          <SlotButton
            key={i}
            index={i}
            entry={inv.slots[i]}
            keyHint={String(i + 1)}
            selected={i === inv.selectedSlot}
            picked={i === inv.pickedSlotIndex}
            onClick={(idx) => actions.onModalSlotClick?.(idx)}
          />
        ))}
      </div>

      <div className="actions">
        <button
          id="use-item-button"
          className="primary-button"
          type="button"
          onClick={() => actions.onUseSelectedItem?.()}
        >
          Use Selected (F)
        </button>
      </div>
    </Modal>
  );
}
