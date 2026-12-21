import React from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';
import { Modal } from '../common/Modal.jsx';

const CONTROL_SECTIONS = [
  {
    title: '🏃 Movement & Camera',
    aria: 'Movement and Camera controls',
    items: [
      ['Move / Run', 'W A S D / Arrows'],
      ['Sprint / Creep Gear', 'Shift'],
      ['Jump / Handbrake', 'Space'],
      ['Orbit Camera', 'Mouse'],
      ['360° Free Look', 'Hold Alt'],
      ['Zoom / Emote Cheer', 'Scroll / C'],
    ],
  },
  {
    title: '⚔️ Combat & Survival',
    aria: 'Combat and Survival controls',
    items: [
      ['Select Hotbar Slot', '1–9'],
      ['Fire / Chop / Mine', 'Left Click / J'],
      ['Aim (ADS) / Reclaim', 'Right Click / K'],
      ['Reload Weapon', 'R'],
      ['Auto / Single Fire', 'B'],
      ['Use Meds / Boost', 'V'],
      ['Throw Selected Item', 'Q'],
    ],
  },
  {
    title: '🚜 Farming & Vehicles',
    aria: 'Tractor and Vehicle controls',
    items: [
      ['Drive Vehicle', 'F'],
      ['Quit / Exit Vehicle', 'Q'],
      ['Hitch / Unhitch Tool', 'T'],
      ['Start / Stop Tool', 'N'],
      ['Refill Seeds / Water / Fuel', 'R'],
      ['Sell Trolley at Store', 'G'],
      ['Hide Vehicle Help', 'H'],
    ],
  },
  {
    title: '🏪 Economy & Menus',
    aria: 'Store, Silo and Menu controls',
    items: [
      ['Store / Silo / Sand Pump', 'G'],
      ['Farming Hub Manager', 'O'],
      ['Inventory Backpack', 'E / Tab'],
      ['Toggle Resources Drawer', 'U'],
      ['Admin Tuning Panel', 'F9 / `'],
      ['Quick Save / Pause', 'F5 / Esc'],
    ],
  },
];

/**
 * Keyboard & Mouse Controls Reference Modal React Component.
 */
export function ControlsModal() {
  const controls = useUISlice('controls');
  const actions = defaultUIStore.actions;

  return (
    <Modal
      id="controls-menu"
      panelClassName="panel controls-panel"
      titleId="controls-modal-title"
      open={controls.open}
    >
      <div className="inventory-header">
        <div>
          <h2 id="controls-modal-title">🎮 Controls &amp; Keybinds</h2>
          <p className="inventory-hint">
            All keyboard &amp; mouse actions for survival, combat, vehicles, and farming.
          </p>
        </div>
        <div className="controls-header-actions">
          <button
            id="controls-back"
            className="secondary-button menu-opt-btn modal-close-btn"
            type="button"
            onClick={() => actions.onBackToMenuFromControls?.()}
          >
            ← Menu
          </button>
          <button
            id="controls-close"
            className="hud-button modal-close-btn"
            type="button"
            onClick={() => actions.onToggleControls?.()}
          >
            ✕ Close
          </button>
        </div>
      </div>

      <div className="controls-grid">
        {CONTROL_SECTIONS.map((sec) => (
          <section key={sec.title} className="controls-card" aria-label={sec.aria}>
            <h3>{sec.title}</h3>
            <ul className="controls-list">
              {sec.items.map(([label, keyLabel]) => (
                <li key={label}>
                  <span>{label}</span>
                  <kbd>{keyLabel}</kbd>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}
