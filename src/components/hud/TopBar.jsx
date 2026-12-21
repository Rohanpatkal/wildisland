import React from 'react';
import { defaultUIStore, useUISlice } from '../../ui/UIStore.js';

function formatWaveLabel(wave) {
  const total = Math.max(0, Math.ceil(wave?.remainingSeconds ?? 300));
  const mm = String(Math.floor(total / 60)).padStart(2, '0');
  const ss = String(total % 60).padStart(2, '0');
  if (wave?.phase === 'active') {
    return `🧟 WAVE ${wave.waveNumber} · ${mm}:${ss} (${wave.aliveCount})`;
  }
  return `☀️ Calm · ${mm}:${ss}`;
}

function getPirateText(status) {
  if (!status || status.state === 'Idle' || status.state === 'Cooldown') return null;
  const f = status.faction;
  const alertActive = ['Warning', 'Invasion', 'Looting', 'Combat'].includes(status.state);
  let text = `🏴‍☠️ ${f?.name || 'Pirates'} · ${status.alivePirates} Left`;
  if (status.state === 'Detection' || status.state === 'Warning') {
    text = `🔭 ${f?.name || 'Pirates'} (${f?.flagLabel || ''}) · ${status.phaseTimer}s`;
  } else if (status.state === 'Approaching' || status.state === 'Landing') {
    text = `⛵ ${f?.name || 'Pirates'} Landing`;
  } else if (status.state === 'Escape') {
    text = '💨 Pirates Retreating';
  } else if (status.state === 'Defeat') {
    text = '🏆 Raid Defeated!';
  }
  return { text, alertActive };
}

/**
 * Top gameplay status bar: collapsible resources drawer, wave/pirate alerts,
 * multiplayer status/chat, coins, compass, and quick navigation pills.
 */
export function TopBar() {
  const topHud = useUISlice('topHud');
  const mp = useUISlice('mp');
  const inv = useUISlice('inventory');
  const pause = useUISlice('pause');
  const shop = useUISlice('shop');
  const save = useUISlice('save');
  const actions = defaultUIStore.actions;

  if (!save.hasActiveWorld) return null;

  const summary = mp.summary || {};
  const isLive = summary.mode === 'host' || (summary.mode === 'client' && summary.status === 'connected');
  const pirate = getPirateText(topHud.pirateRaid);

  return (
    <header className="hud" aria-label="Game status">
      <div className="hud-group hud-left">
        <div className="hud-pill hud-env-pill" id="top-env-pill">
          <span className="env-weather-icon" aria-hidden="true">
            {topHud.weatherIcon}
          </span>
          <strong id="top-weather-text">{topHud.weatherText}</strong>
          <span className="env-sep" aria-hidden="true">
            |
          </span>
          <span className="env-time-chip">
            <span aria-hidden="true">🕒</span>
            <strong id="top-clock-text">{topHud.clockStr}</strong>
          </span>
          <span className="env-sep env-date-sep" aria-hidden="true">
            |
          </span>
          <span className="env-date-chip">
            <span aria-hidden="true">📅</span>
            <strong id="top-date-text">{topHud.dateStr}</strong>
          </span>
        </div>

        <button
          id="resources-toggle"
          className={`hud-button hud-icon-pill${topHud.statsVisible ? ' is-active' : ''}`}
          type="button"
          title="Show / Hide Resources & Kills (U)"
          aria-expanded={topHud.statsVisible}
          aria-controls="hud-stats-drawer"
          onClick={() => actions.onToggleStatsDrawer?.()}
        >
          📊 U
        </button>

        <div className="hud-stats-drawer" id="hud-stats-drawer" hidden={!topHud.statsVisible}>
          <div className="hud-pill" id="kills-display" aria-live="polite">
            🧟 <strong id="kills-value">{topHud.kills}</strong>
          </div>
          <div className="hud-pill" id="resources-display" aria-live="polite">
            🪵 <strong id="wood-value">{topHud.resources.wood}</strong> · 🪨{' '}
            <strong id="stone-value">{topHud.resources.stone}</strong> · ✨{' '}
            <strong id="gold-value">{topHud.resources.gold}</strong> · 🌾{' '}
            <strong id="crop-value">{topHud.resources.crop}</strong>
          </div>
        </div>

        <div
          className={`hud-pill wave-pill${topHud.wave?.phase === 'active' ? ' is-wave' : ''}`}
          id="wave-display"
          aria-live="polite"
        >
          <span id="wave-text">{formatWaveLabel(topHud.wave)}</span>
        </div>

        {pirate ? (
          <div
            className={`hud-pill pirate-pill${pirate.alertActive ? ' is-alert' : ''}`}
            id="pirate-raid-display"
            aria-live="polite"
          >
            <span id="pirate-raid-text">{pirate.text}</span>
          </div>
        ) : null}

        <button
          id="mp-hud-pill"
          className={`hud-button hud-mp-pill${isLive && !mp.friendlyFire ? ' is-live' : ''}${isLive && mp.friendlyFire ? ' is-pvp' : ''}`}
          type="button"
          title="Multiplayer Co-op / PvP Room"
          aria-controls="multiplayer-menu"
          onClick={() => actions.onToggleMultiplayer?.()}
        >
          {isLive
            ? `${mp.friendlyFire ? '⚔️' : '🟢'} ${summary.playerCount}P · ${summary.roomCode}${summary.pingMs != null ? ` · ${summary.pingMs}ms` : ''}`
            : '🌐 Solo'}
        </button>

        {isLive ? (
          <button
            id="chat-toggle"
            className="hud-button hud-icon-pill"
            type="button"
            title="Multiplayer Chat (M)"
            aria-expanded={mp.chatOpen}
            aria-controls="mp-chat-drawer"
            onClick={() => actions.onToggleChatDrawer?.()}
          >
            💬
          </button>
        ) : null}

        {topHud.freeLook ? (
          <div className="hud-pill hud-accent" id="freelook-badge" aria-live="polite">
            Free Look (Alt)
          </div>
        ) : null}

        {topHud.fps ? (
          <div className="hud-pill hud-fps-pill" id="fps-badge">
            {topHud.fps}
          </div>
        ) : null}
      </div>

      <div className="hud-center">
        <div className="hud-pill coins-center-pill" id="coins-display" aria-live="polite">
          🪙 <strong id="coins-value">{topHud.coins}</strong>
          <button
            id="coins-add-btn"
            className="coins-plus-btn"
            type="button"
            title="Open Store & Market"
            aria-label="Open Store"
            onClick={() => actions.onOpenQuickStore?.()}
          >
            +
          </button>
        </div>
      </div>

      <div className="hud-group hud-right">
        <div className="hud-pill compass-dir" id="compass-bar" aria-hidden="true">
          🧭 <span id="compass-text">{topHud.compassText}</span>
        </div>
        <button
          id="farm-hub-toggle"
          className="hud-button hud-farm-pill"
          type="button"
          title="Farming Manager & Catalog (O)"
          aria-expanded={shop.open}
          aria-controls="shop-menu"
          onClick={() => actions.onToggleFarmHub?.()}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 20V7M12 7c0-3 3-4.5 5-4.5M12 11c-2.8 0-4.5-1.5-4.5-3.8" stroke="#a3e635" strokeWidth="2.2" strokeLinecap="round" />
            <circle cx="17" cy="4.5" r="2" fill="#facc15" />
          </svg>
          <span className="hud-btn-text">Farm</span>
        </button>
        <button
          id="bag-toggle"
          className="hud-button"
          type="button"
          title="Inventory (E)"
          aria-expanded={inv.open}
          aria-controls="inventory-menu"
          onClick={() => actions.onToggleInventory?.()}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M8 7V5a4 4 0 0 1 8 0v2" stroke="#cbd5e1" strokeWidth="2" strokeLinecap="round" />
            <rect x="4" y="7" width="16" height="13" rx="3" fill="#475569" stroke="#cbd5e1" strokeWidth="1.8" />
            <path d="M4 12h16" stroke="#facc15" strokeWidth="1.8" />
          </svg>
          <span className="hud-btn-text">Bag</span>
        </button>
        <button
          id="menu-toggle"
          className="hud-button"
          type="button"
          title="Menu (Esc)"
          aria-expanded={pause.open}
          aria-controls="pause-menu"
          onClick={() => actions.onTogglePause?.()}
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M4 6h16M4 12h16M4 18h16" stroke="#f8fafc" strokeWidth="2.3" strokeLinecap="round" />
          </svg>
          <span className="hud-btn-text">Menu</span>
        </button>
      </div>
    </header>
  );
}
