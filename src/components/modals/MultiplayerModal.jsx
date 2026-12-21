import React, { useRef, useState } from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';
import { Modal } from '../common/Modal.jsx';

/**
 * Multiplayer Co-op / PvP Room Host & Join Modal React Component.
 */
export function MultiplayerModal() {
  const mp = useUISlice('mp');
  const [hostPvpChecked, setHostPvpChecked] = useState(false);
  const nameRef = useRef(null);
  const actions = defaultUIStore.actions;

  const summary = mp.summary || {};
  const isLive = summary.mode === 'host' || (summary.mode === 'client' && summary.status === 'connected');

  const getPlayerName = () => nameRef.current?.value ?? summary.localName ?? 'Farmer';

  return (
    <Modal
      id="multiplayer-menu"
      panelClassName="panel mp-panel"
      titleId="mp-modal-title"
      open={mp.open}
    >
      <div className="inventory-header">
        <div>
          <h2 id="mp-modal-title">🌐 Multiplayer Island</h2>
          <p className="inventory-hint">
            Play Co-op farming &amp; zombie survival or toggle PvP Friendly Fire. Works via Room Code, Invite Link, or same-browser tabs!
          </p>
        </div>
        <div className="controls-header-actions">
          <button
            id="mp-back"
            className="secondary-button menu-opt-btn modal-close-btn"
            type="button"
            hidden={!mp.hasActiveWorld}
            onClick={() => actions.onBackToMenuFromMultiplayer?.()}
          >
            ← Back
          </button>
          <button
            id="mp-close"
            className="hud-button modal-close-btn"
            type="button"
            hidden={!mp.hasActiveWorld}
            onClick={() => actions.onToggleMultiplayer?.()}
          >
            ✕ Close
          </button>
        </div>
      </div>

      <div className="mp-top-bar">
        <label className="mp-name-field">
          <span>Survivor Name</span>
          <input
            ref={nameRef}
            id="mp-name-input"
            className="save-label-input"
            type="text"
            maxLength={18}
            defaultValue={summary.localName || 'Farmer'}
            placeholder="Your nickname"
            onChange={(e) => actions.onSetPlayerName?.(e.target.value)}
          />
        </label>
        <div
          className={`hud-pill mp-status-pill${summary.status === 'error' ? ' is-error' : ''}${summary.status === 'connecting' ? ' is-connecting' : ''}${summary.status === 'connected' ? ' is-ok' : ''}`}
          id="mp-status-pill"
        >
          {summary.statusText || 'Offline (Solo)'}
        </div>
      </div>

      <div id="mp-lobby-section" className="mp-grid" hidden={isLive}>
        <section className="mp-card">
          <h3>🏠 Host Your Island</h3>
          <p className="mp-card-desc">
            Share your island world, farm plots, fences, and vehicles with friends while everyone keeps their own bag &amp; HP.
          </p>
          <label className="toggle-row" style={{ marginBottom: 10 }}>
            <input
              type="checkbox"
              id="mp-pvp-host-toggle"
              checked={hostPvpChecked}
              onChange={(e) => setHostPvpChecked(e.target.checked)}
            />
            <span>⚔️ Enable PvP (Friendly Fire)</span>
          </label>
          <button
            id="mp-host-btn"
            className="primary-button"
            type="button"
            onClick={() => actions.onHostRoom?.({ name: getPlayerName(), friendlyFire: hostPvpChecked })}
          >
            🚀 Create Room &amp; Host
          </button>
        </section>

        <section className="mp-card">
          <h3>🔗 Join Friend&apos;s Room</h3>
          <p className="mp-card-desc">
            Enter the 6-character Room Code from your friend (or open their Invite Link).
          </p>
          <div className="mp-join-row">
            <input
              id="mp-code-input"
              className="save-label-input mp-code-input"
              type="text"
              maxLength={8}
              value={mp.joinCode}
              placeholder="ROOM CODE"
              aria-label="Room Code"
              onChange={(e) => actions.onSetJoinCode?.(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  actions.onJoinRoom?.({ code: mp.joinCode, name: getPlayerName() });
                }
              }}
            />
            <button
              id="mp-join-btn"
              className="primary-button menu-opt-btn"
              type="button"
              onClick={() => actions.onJoinRoom?.({ code: mp.joinCode, name: getPlayerName() })}
            >
              Join
            </button>
          </div>
        </section>
      </div>

      <div id="mp-active-section" className="mp-active-section" hidden={!isLive}>
        <div className="mp-room-banner">
          <div>
            <div className="mp-room-label">ROOM CODE</div>
            <div className="mp-room-code" id="mp-room-code-text">
              {summary.roomCode || '------'}
            </div>
          </div>
          <div className="mp-room-actions">
            <button
              id="mp-copy-code-btn"
              className="secondary-button menu-opt-btn"
              type="button"
              onClick={() => actions.onCopyRoomCode?.()}
            >
              📋 Copy Code
            </button>
            <button
              id="mp-copy-link-btn"
              className="primary-button menu-opt-btn"
              type="button"
              onClick={() => actions.onCopyRoomLink?.()}
            >
              🔗 Copy Invite Link
            </button>
          </div>
        </div>

        <div className="mp-mode-bar" id="mp-host-mode-bar">
          <label className="toggle-row">
            <input
              type="checkbox"
              id="mp-pvp-live-toggle"
              checked={mp.friendlyFire}
              disabled={summary.mode !== 'host'}
              onChange={(e) => actions.onSetFriendlyFire?.(e.target.checked)}
            />
            <span>⚔️ PvP / Friendly Fire (Players can damage each other)</span>
          </label>
          <span className="hud-pill" id="mp-mode-pill">
            {mp.friendlyFire ? '⚔️ PvP Mode' : '🤝 Co-op Mode'}
          </span>
        </div>

        <div className="mp-players-wrap">
          <h3>
            👥 Connected Players (<span id="mp-players-count">{summary.playerCount || 1}</span>)
          </h3>
          <div id="mp-players-list" className="mp-players-list">
            <div className="mp-player-row">
              <div className="mp-player-left">
                <span className="mp-color-dot" style={{ background: summary.localColor || '#38bdf8' }} />
                <span>{summary.localName || 'You'}</span>
              </div>
              <span className="mp-player-role">{summary.mode === 'host' ? '👑 Host (You)' : 'You'}</span>
            </div>
            {(summary.peers || []).map((p, idx) => {
              const badge = p.isHost
                ? '👑 Host'
                : p.transport === 'wss'
                  ? '☁️ Cloud'
                  : p.transport === 'rtc'
                    ? '🌐 Online'
                    : p.transport === 'lan'
                      ? '📶 Wi-Fi'
                      : '⚡ Tab';
              const pingTag = p.pingMs != null ? ` · ${p.pingMs}ms` : '';
              return (
                <div key={p.id || idx} className="mp-player-row">
                  <div className="mp-player-left">
                    <span className="mp-color-dot" style={{ background: p.color || '#a3e635' }} />
                    <span>{p.name}</span>
                  </div>
                  <span className="mp-player-role">
                    {badge}
                    {pingTag}
                  </span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="actions">
          <button
            id="mp-leave-btn"
            className="secondary-button mc-del-btn"
            type="button"
            onClick={() => actions.onLeaveRoom?.()}
          >
            🔌 Disconnect / Leave Room
          </button>
        </div>
      </div>
    </Modal>
  );
}
