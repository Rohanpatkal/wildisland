import React from 'react';
import { defaultUIStore } from '../../ui/UIStore.js';

/**
 * Mobile Portrait Landscape-Orientation Guide Overlay React Component.
 */
export function RotatePrompt() {
  const actions = defaultUIStore.actions;

  return (
    <div
      id="portrait-rotate-prompt"
      className="rotate-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rotate-title"
    >
      <div className="panel rotate-panel">
        <div className="rotate-phone-anim" aria-hidden="true">
          📱
        </div>
        <h2 id="rotate-title">Play in Landscape Mode</h2>
        <p className="subtitle">
          WildLand is best played horizontally on mobile for PUBG-style dual-thumb shooting &amp; tractor driving.
        </p>
        <div className="actions">
          <button
            id="portrait-landscape-btn"
            className="primary-button"
            type="button"
            onClick={() => actions.onRequestFullscreen?.()}
          >
            ↻ Switch to Horizontal Fullscreen
          </button>
          <button
            id="portrait-dismiss-btn"
            className="secondary-button"
            type="button"
            onClick={() => document.body.classList.add('allow-portrait')}
          >
            Continue in Portrait
          </button>
        </div>
      </div>
    </div>
  );
}
