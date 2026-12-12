import React from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';
import { Modal } from '../common/Modal.jsx';

/**
 * Player Elimination / Respawn Modal React Component.
 */
export function DeathModal() {
  const death = useUISlice('death');
  const actions = defaultUIStore.actions;

  return (
    <Modal id="death-screen" panelClassName="panel death-panel" titleId="death-title" open={death.dead}>
      <h1 id="death-title">💀 Eliminated</h1>
      <p className="subtitle" id="death-reason">
        {death.reason}
      </p>
      <div className="actions">
        <button
          id="respawn-button"
          className="primary-button"
          type="button"
          onClick={() => actions.onRespawn?.()}
        >
          Respawn on Island
        </button>
      </div>
    </Modal>
  );
}
