import React, { useCallback, useEffect, useRef, useState } from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';
import { ItemIcon } from '../common/ItemIcon.jsx';
import { Modal } from '../common/Modal.jsx';
import { SlotButton } from '../common/SlotButton.jsx';

const DRAG_THRESHOLD_PX = 6;

function findSlotIndexAtPoint(clientX, clientY) {
  if (typeof document === 'undefined') return null;
  const el = document.elementFromPoint(clientX, clientY);
  const slotBtn = el?.closest?.('[data-slot-index]');
  if (!slotBtn) return null;
  const idx = Number(slotBtn.getAttribute('data-slot-index'));
  return Number.isInteger(idx) && idx >= 0 ? idx : null;
}

/**
 * Backpack + Hotbar Inventory Modal React Component with pointer drag-and-drop & click-to-move.
 */
export function InventoryModal() {
  const inv = useUISlice('inventory');
  const actions = defaultUIStore.actions;
  const [drag, setDrag] = useState(null);
  const dragRef = useRef(null);
  const suppressClickRef = useRef(false);

  const backpackCount = Math.max(0, inv.totalSize - inv.hotbarSize);

  const updateDrag = useCallback((next) => {
    dragRef.current = next;
    setDrag(next);
  }, []);

  useEffect(() => {
    if (!inv.open && dragRef.current) {
      updateDrag(null);
    }
  }, [inv.open, updateDrag]);

  useEffect(() => {
    if (!drag) return undefined;

    const handlePointerMove = (e) => {
      const cur = dragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      const dist = Math.hypot(e.clientX - cur.startX, e.clientY - cur.startY);
      const active = cur.active || dist >= DRAG_THRESHOLD_PX;
      if (!active) return;
      const hoverIndex = findSlotIndexAtPoint(e.clientX, e.clientY);
      updateDrag({
        ...cur,
        active: true,
        x: e.clientX,
        y: e.clientY,
        hoverIndex,
      });
    };

    const handlePointerUp = (e) => {
      const cur = dragRef.current;
      if (!cur || e.pointerId !== cur.pointerId) return;
      if (cur.active) {
        suppressClickRef.current = true;
        setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
        const dropIndex = findSlotIndexAtPoint(e.clientX, e.clientY);
        if (dropIndex !== null && dropIndex !== cur.fromIndex) {
          actions.onMoveInventorySlot?.(cur.fromIndex, dropIndex);
        }
      }
      updateDrag(null);
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
    window.addEventListener('pointercancel', handlePointerUp);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      window.removeEventListener('pointercancel', handlePointerUp);
    };
  }, [Boolean(drag), actions, updateDrag]);

  const handleSlotPointerDown = useCallback(
    (index, e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const entry = inv.slots[index];
      if (!entry) return;
      updateDrag({
        pointerId: e.pointerId ?? 1,
        fromIndex: index,
        entry,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        active: false,
        hoverIndex: index,
      });
    },
    [inv.slots, updateDrag]
  );

  const handleSlotClick = useCallback(
    (idx) => {
      if (suppressClickRef.current) return;
      actions.onModalSlotClick?.(idx);
    },
    [actions]
  );

  const draggedEntry = drag?.active ? drag.entry : null;
  const selectedEntry = inv.slots[inv.selectedSlot];

  return (
    <Modal
      id="inventory-menu"
      panelClassName="panel inventory-panel"
      titleId="inventory-title"
      open={inv.open}
    >
      <div className="inventory-header">
        <div>
          <h2 id="inventory-title">🎒 Inventory</h2>
          <p className="inventory-hint">
            Drag items between Backpack &amp; Hotbar (or tap two slots) to move, stack, or swap.
          </p>
        </div>
        <div className="inventory-header-actions">
          <button
            id="use-item-header-btn"
            className="primary-button inv-mini-use-btn"
            type="button"
            disabled={!selectedEntry}
            onClick={() => actions.onUseSelectedItem?.()}
          >
            {selectedEntry ? `Use ${selectedEntry.meta?.name || 'Item'}` : 'Select Item'}
          </button>
          <button
            id="inventory-close"
            className="hud-button"
            type="button"
            onClick={() => actions.onToggleInventory?.()}
          >
            ✕ Close
          </button>
        </div>
      </div>

      <div className="inv-scroll-body">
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
                dragSource={Boolean(drag?.active && drag.fromIndex === i)}
                dragTarget={Boolean(drag?.active && drag.hoverIndex === i && drag.fromIndex !== i)}
                onPointerDown={handleSlotPointerDown}
                onClick={handleSlotClick}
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
              dragSource={Boolean(drag?.active && drag.fromIndex === i)}
              dragTarget={Boolean(drag?.active && drag.hoverIndex === i && drag.fromIndex !== i)}
              onPointerDown={handleSlotPointerDown}
              onClick={handleSlotClick}
            />
          ))}
        </div>
      </div>

      <div className="actions inv-bottom-actions">
        <button
          id="use-item-button"
          className="primary-button"
          type="button"
          onClick={() => actions.onUseSelectedItem?.()}
        >
          Use Selected (V)
        </button>
      </div>

      {draggedEntry ? (
        <div
          id="inventory-drag-ghost"
          className="inv-drag-ghost"
          style={{ left: `${drag.x}px`, top: `${drag.y}px` }}
          aria-hidden="true"
        >
          <span className="slot-icon">
            <ItemIcon itemId={draggedEntry.id || draggedEntry.meta?.id} icon={draggedEntry.meta?.icon || '📦'} />
          </span>
          {draggedEntry.count > 1 ? <span className="slot-count">{draggedEntry.count}</span> : null}
        </div>
      ) : null}
    </Modal>
  );
}
