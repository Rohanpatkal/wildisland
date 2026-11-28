import PeerPkg from 'peerjs';

const Peer = PeerPkg?.Peer || PeerPkg;

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_PREFIX = 'wildland-room-';

const RTC_ICE_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ],
  iceCandidatePoolSize: 4,
};

function sanitizeCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
}

export function generateRoomCode(len = 6) {
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return out;
}

const PLAYER_COLORS = [
  '#38bdf8',
  '#f472b6',
  '#4ade80',
  '#fbbf24',
  '#a78bfa',
  '#fb7185',
  '#2dd4bf',
];

/**
 * Multi-transport P2P multiplayer session manager:
 * - WebRTC (PeerJS + multi-STUN + JSON + send-queue) for cross-device / internet Play
 * - Same-origin LAN HTTP/SSE relay (`/__wildland_mp`) when running under Vite Dev/Preview on local Wi-Fi
 * - BroadcastChannel for instant zero-latency sync between tabs on the same browser
 */
export class NetworkManager {
  constructor({
    onStatusChange,
    onPeerJoined,
    onPeerLeft,
    onWelcome,
    onPacket,
  } = {}) {
    this.onStatusChange = onStatusChange;
    this.onPeerJoined = onPeerJoined;
    this.onPeerLeft = onPeerLeft;
    this.onWelcome = onWelcome;
    this.onPacket = onPacket;

    this.mode = 'solo'; // 'solo' | 'host' | 'client'
    this.roomCode = '';
    this.localPeerId = `wl-${Math.random().toString(36).slice(2, 10)}`;
    this.localName = 'Farmer';
    this.localColor = PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)];
    this.hostPeerId = null;

    this.peer = null;
    this.bc = null;
    this.lanEs = null;
    this.lanAvailable = false;
    this.status = 'offline'; // 'offline' | 'connecting' | 'connected' | 'error'
    this.statusText = 'Offline (Solo)';

    // peerId -> { peerId, name, color, transport: 'bc' | 'lan' | 'rtc', conn?, queue?, isHost? }
    this.peers = new Map();
    this._joinTimer = null;
    this._heartbeatTimer = null;
    this._lastSeen = new Map();
  }

  _setStatus(status, statusText) {
    this.status = status;
    this.statusText = statusText;
    this.onStatusChange?.(this.getSummary());
  }

  getSummary() {
    const peerList = [];
    for (const p of this.peers.values()) {
      peerList.push({
        peerId: p.peerId,
        name: p.name || 'Survivor',
        color: p.color || '#38bdf8',
        isHost: Boolean(p.isHost),
        transport: p.transport,
      });
    }
    return {
      mode: this.mode,
      roomCode: this.roomCode,
      localPeerId: this.localPeerId,
      localName: this.localName,
      localColor: this.localColor,
      hostPeerId: this.hostPeerId,
      status: this.status,
      statusText: this.statusText,
      playerCount: this.mode === 'solo' ? 1 : 1 + this.peers.size,
      peers: peerList,
    };
  }

  setLocalProfile({ name }) {
    if (name !== undefined) {
      const clean = String(name).trim().slice(0, 18);
      if (clean) this.localName = clean;
    }
  }

  hostRoom({ code = '', name = '' } = {}) {
    this.disconnect({ silent: true });
    if (name) this.setLocalProfile({ name });

    const roomCode = sanitizeCode(code) || generateRoomCode(6);
    this.mode = 'host';
    this.roomCode = roomCode;
    this.hostPeerId = this.localPeerId;
    this._setStatus('connecting', `Registering Room ${roomCode} online...`);

    this._openBroadcastChannel(roomCode);
    this._tryOpenLanRelay(roomCode);
    this._startHeartbeat();

    // Open PeerJS WebRTC host for cross-device / internet play
    try {
      const peer = new Peer(`${ROOM_PREFIX}${roomCode}`, {
        debug: 0,
        config: RTC_ICE_CONFIG,
      });
      this.peer = peer;

      peer.on('open', () => {
        if (this.mode !== 'host' || this.roomCode !== roomCode) return;
        this._setStatus('connected', `🌐 Online Room Ready: ${roomCode}`);
      });

      peer.on('disconnected', () => {
        if (this.mode === 'host' && this.peer === peer && !peer.destroyed) {
          try {
            peer.reconnect();
          } catch {
            // ignore
          }
        }
      });

      peer.on('connection', (conn) => {
        if (this.mode !== 'host') {
          conn.close();
          return;
        }
        this._bindRtcHostConnection(conn);
      });

      peer.on('error', (err) => {
        if (this.mode !== 'host') return;
        const localHint = this.lanAvailable ? 'LAN/Wi-Fi + Tab Sync Ready' : 'Tab Sync Ready';
        if (err?.type === 'unavailable-id') {
          this._setStatus('connected', `⚠️ Code ${roomCode} busy online (${localHint})`);
        } else {
          this._setStatus('connected', `⚠️ ${localHint} (Online signal unavailable)`);
        }
      });
    } catch {
      this._setStatus('connected', `Local Room Ready (${roomCode})`);
    }

    // Immediate local readiness fallback if BroadcastChannel / LAN is used without external net
    setTimeout(() => {
      if (this.mode === 'host' && this.status === 'connecting') {
        const hint = this.lanAvailable ? `LAN Wi-Fi Ready: ${roomCode}` : `Hosting Room ${roomCode} (connecting online...)`;
        this._setStatus('connected', hint);
      }
    }, 350);

    return roomCode;
  }

  joinRoom({ code = '', name = '' } = {}) {
    const cleanCode = sanitizeCode(code);
    if (cleanCode.length < 3) {
      this._setStatus('error', 'Enter a valid Room Code (3-8 chars).');
      return false;
    }

    this.disconnect({ silent: true });
    if (name) this.setLocalProfile({ name });

    this.mode = 'client';
    this.roomCode = cleanCode;
    this.hostPeerId = null;
    this._setStatus('connecting', `Connecting to Room ${cleanCode}...`);

    this._openBroadcastChannel(cleanCode);
    this._tryOpenLanRelay(cleanCode).then((lanUp) => {
      if (lanUp && this.mode === 'client' && this.status !== 'connected') {
        this._sendLan({
          kind: 'hello',
          from: this.localPeerId,
          name: this.localName,
          color: this.localColor,
        });
      }
    });
    this._startHeartbeat();

    // 1) Probe same-browser BroadcastChannel immediately
    this._sendBc({
      kind: 'hello',
      from: this.localPeerId,
      name: this.localName,
      color: this.localColor,
    });

    // 2) Give BroadcastChannel + LAN relay ~320ms to answer cleanly before dialing PeerJS WebRTC
    this._joinTimer = setTimeout(() => {
      this._joinTimer = null;
      if (this.mode !== 'client' || this.status === 'connected') return;
      this._connectViaPeerJs(cleanCode);
    }, 320);

    return true;
  }

  async _tryOpenLanRelay(roomCode) {
    if (typeof EventSource === 'undefined' || typeof fetch !== 'function' || typeof window === 'undefined') {
      this.lanAvailable = false;
      return false;
    }
    try {
      const probe = await fetch('/__wildland_mp?ping=1', { cache: 'no-store' });
      const contentType = probe.headers?.get('content-type') || '';
      if (!probe.ok || !contentType.includes('application/json')) {
        this.lanAvailable = false;
        return false;
      }
      const data = await probe.json().catch(() => null);
      if (!data?.ok || this.roomCode !== roomCode) {
        this.lanAvailable = false;
        return false;
      }

      this.lanAvailable = true;
      const es = new EventSource(
        `/__wildland_mp?room=${encodeURIComponent(roomCode)}&peerId=${encodeURIComponent(this.localPeerId)}`
      );
      this.lanEs = es;
      es.onmessage = (event) => {
        if (!event.data) return;
        try {
          const msg = JSON.parse(event.data);
          this._handleRelayMessage(msg, 'lan');
        } catch {
          // ignore malformed event
        }
      };
      await new Promise((resolve) => {
        const done = () => resolve();
        es.onopen = done;
        es.onerror = done;
        setTimeout(done, 800);
      });
      return this.roomCode === roomCode && es.readyState === 1;
    } catch {
      this.lanAvailable = false;
      return false;
    }
  }

  _sendLan(packet) {
    if (!this.lanAvailable || typeof fetch !== 'function') return;
    fetch('/__wildland_mp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ room: this.roomCode, packet }),
    }).catch(() => { });
  }

  _connectViaPeerJs(roomCode) {
    if (this.mode !== 'client') return;
    try {
      const peer = new Peer(this.localPeerId, {
        debug: 0,
        config: RTC_ICE_CONFIG,
      });
      this.peer = peer;

      let iceChecked = false;
      let helloRetry = null;

      const cleanupTimers = () => {
        clearTimeout(failTimeout);
        if (helloRetry) {
          clearInterval(helloRetry);
          helloRetry = null;
        }
      };

      const failTimeout = setTimeout(() => {
        cleanupTimers();
        if (this.mode === 'client' && this.status !== 'connected') {
          this._setStatus(
            'error',
            iceChecked
              ? `Found Room ${roomCode}, but P2P was blocked (NAT/Firewall/Brave Shields). Try Wi-Fi LAN URL or disable Shields.`
              : `Could not reach Room ${roomCode}. Check Host is online & code matches.`
          );
        }
    }, 15000);

    peer.on('open', () => {
      if (this.mode !== 'client' || this.status === 'connected') {
        cleanupTimers();
        return;
      }
      this._setStatus('connecting', `Looking up Room ${roomCode} online...`);
      const conn = peer.connect(`${ROOM_PREFIX}${roomCode}`, {
        reliable: true,
        serialization: 'json',
      });

      // Monitor WebRTC ICE progress so user sees if Host was found vs NAT-blocked
      const pcWatch = setInterval(() => {
        if (this.status === 'connected' || this.mode !== 'client' || conn.open) {
          clearInterval(pcWatch);
          return;
        }
        const iceState = conn.peerConnection?.iceConnectionState;
        if (iceState === 'checking' || iceState === 'connected' || iceState === 'completed') {
          iceChecked = true;
          this._setStatus('connecting', `Found Room ${roomCode}! Establishing P2P link...`);
        } else if (iceState === 'failed') {
          clearInterval(pcWatch);
          cleanupTimers();
          this._setStatus(
            'error',
            `Found Room ${roomCode}, but direct P2P blocked by Firewall/NAT/Brave. Try same Wi-Fi LAN URL.`
          );
        }
      }, 300);

      const sendHello = () => {
        if (this.mode !== 'client' || this.status === 'connected' || !conn.open) return;
        try {
          conn.send({
            kind: 'hello',
            from: this.localPeerId,
            name: this.localName,
            color: this.localColor,
          });
        } catch {
          // ignore transient send error
        }
      };

      conn.on('open', () => {
        clearInterval(pcWatch);
        if (this.mode !== 'client' || this.status === 'connected') {
          cleanupTimers();
          conn.close();
          return;
        }
        this._setStatus('connecting', `Connected to Host! Loading island...`);
        sendHello();
        helloRetry = setInterval(sendHello, 1200);
      });

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;
        if (msg.kind === 'welcome') {
          clearInterval(pcWatch);
          cleanupTimers();
          this.hostPeerId = msg.from;
          this.peers.set(msg.from, {
            peerId: msg.from,
            name: msg.hostName || 'Host',
            color: msg.hostColor || '#38bdf8',
            transport: 'rtc',
            conn,
            queue: [],
            isHost: true,
          });
          this._lastSeen.set(msg.from, performance.now());
          this._setStatus('connected', `Connected to ${msg.hostName || 'Host'} (${roomCode})`);
          this.onWelcome?.(msg);
        } else {
          this._lastSeen.set(msg.from || this.hostPeerId, performance.now());
          this.onPacket?.(msg);
        }
      });

      conn.on('close', () => {
        clearInterval(pcWatch);
        cleanupTimers();
        if (this.mode === 'client') {
          this._setStatus('error', 'Host closed the multiplayer room.');
          this.onPeerLeft?.(this.hostPeerId, 'Host disconnected');
        }
      });

      conn.on('error', () => {
        clearInterval(pcWatch);
        cleanupTimers();
        if (this.mode === 'client' && this.status !== 'connected') {
          this._setStatus('error', `WebRTC blocked or failed for Room ${roomCode}.`);
        }
      });
    });

    peer.on('error', (err) => {
      cleanupTimers();
      if (this.mode === 'client' && this.status !== 'connected') {
        const reason =
          err?.type === 'peer-unavailable'
            ? `Room ${roomCode} not found — make sure Host sees "Online Room Ready".`
            : `Room ${roomCode} unreachable (${err?.type || 'network error'}).`;
        this._setStatus('error', reason);
      }
    });
  } catch {
    if (this.status !== 'connected') {
      this._setStatus('error', 'WebRTC connection unavailable.');
    }
  }
  }

_bindRtcHostConnection(conn) {
  let peerId = null;
  const queue = [];

  const flush = () => {
    if (!conn.open) return;
    while (queue.length > 0) {
      const pkt = queue.shift();
      try {
        conn.send(pkt);
      } catch {
        break;
      }
    }
  };

  conn.on('open', flush);

  conn.on('data', (msg) => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.kind === 'hello' && msg.from) {
      peerId = msg.from;
      this.peers.set(peerId, {
        peerId,
        name: msg.name || 'Player',
        color: msg.color || PLAYER_COLORS[this.peers.size % PLAYER_COLORS.length],
        transport: 'rtc',
        conn,
        queue,
        isHost: false,
      });
      this._lastSeen.set(peerId, performance.now());
      this.onStatusChange?.(this.getSummary());
      this.onPeerJoined?.(this.peers.get(peerId));
    } else if (msg.from) {
      this._lastSeen.set(msg.from, performance.now());
      this._relayFromHost(msg, { excludePeerId: msg.from });
      this.onPacket?.(msg);
    }
  });

  conn.on('close', () => {
    if (peerId && this.peers.has(peerId)) {
      const gone = this.peers.get(peerId);
      this.peers.delete(peerId);
      this._lastSeen.delete(peerId);
      this.onStatusChange?.(this.getSummary());
      this.onPeerLeft?.(peerId, `${gone.name} left`);
    }
  });
}

_openBroadcastChannel(roomCode) {
  if (typeof BroadcastChannel === 'undefined') return;
  this.bc = new BroadcastChannel(`wildland-mp-${roomCode}`);
  this.bc.onmessage = (event) => {
    this._handleRelayMessage(event.data, 'bc');
  };
}

_handleRelayMessage(msg, transport) {
  if (!msg || typeof msg !== 'object' || msg.from === this.localPeerId) return;
  if (msg.to && msg.to !== this.localPeerId) return;

  if (this.mode === 'host') {
    if (msg.kind === 'hello' && msg.from) {
      if (!this.peers.has(msg.from)) {
        this.peers.set(msg.from, {
          peerId: msg.from,
          name: msg.name || 'Player',
          color: msg.color || PLAYER_COLORS[this.peers.size % PLAYER_COLORS.length],
          transport,
          isHost: false,
        });
        this._lastSeen.set(msg.from, performance.now());
        this.onStatusChange?.(this.getSummary());
        this.onPeerJoined?.(this.peers.get(msg.from));
      }
    } else if (msg.kind === 'bye' && msg.from) {
      this._handlePeerBye(msg.from);
    } else if (msg.kind === 'ping' && msg.from) {
      this._lastSeen.set(msg.from, performance.now());
    } else if (msg.from) {
      this._lastSeen.set(msg.from, performance.now());
      this._relayFromHost(msg, {
        excludePeerId: msg.from,
        excludeBc: transport === 'bc',
        excludeLan: transport === 'lan',
      });
      this.onPacket?.(msg);
    }
  } else if (this.mode === 'client') {
    if (msg.kind === 'welcome' && msg.from) {
      if (this.status === 'connected' && this.hostPeerId === msg.from) return;
      this.hostPeerId = msg.from;
      this.peers.set(msg.from, {
        peerId: msg.from,
        name: msg.hostName || 'Host',
        color: msg.hostColor || '#38bdf8',
        transport,
        isHost: true,
      });
      this._lastSeen.set(msg.from, performance.now());
      this._setStatus('connected', `Connected to ${msg.hostName || 'Host'} (${this.roomCode})`);
      this.onWelcome?.(msg);
    } else if (msg.kind === 'bye' && msg.from === this.hostPeerId) {
      this._setStatus('error', 'Host closed the multiplayer room.');
      this.onPeerLeft?.(msg.from, 'Host disconnected');
    } else if (msg.kind === 'ping' && msg.from) {
      this._lastSeen.set(msg.from, performance.now());
    } else {
      if (msg.from) this._lastSeen.set(msg.from, performance.now());
      this.onPacket?.(msg);
    }
  }
}

_handlePeerBye(peerId) {
  const gone = this.peers.get(peerId);
  if (!gone) return;
  this.peers.delete(peerId);
  this._lastSeen.delete(peerId);
  this.onStatusChange?.(this.getSummary());
  this.onPeerLeft?.(peerId, `${gone.name} left`);
}

_sendBc(payload) {
  try {
    this.bc?.postMessage(payload);
  } catch {
    // Ignore closed channel
  }
}

_relayFromHost(msg, { excludePeerId = null, excludeBc = false, excludeLan = false } = {}) {
  let sentBc = false;
  let sentLan = false;
  for (const p of this.peers.values()) {
    if (p.peerId === excludePeerId) continue;
    if (p.transport === 'rtc') {
      if (p.conn?.open) {
        p.conn.send(msg);
      } else if (p.queue) {
        p.queue.push(msg);
      }
    } else if (p.transport === 'bc' && !excludeBc && !sentBc) {
      sentBc = true;
      this._sendBc(msg);
    } else if (p.transport === 'lan' && !excludeLan && !sentLan) {
      sentLan = true;
      this._sendLan(msg);
    }
  }
}

sendToPeer(targetPeerId, payload) {
  const peer = this.peers.get(targetPeerId);
  if (!peer) return;
  const packet = { ...payload, from: this.localPeerId };
  if (peer.transport === 'rtc') {
    if (peer.conn?.open) {
      peer.conn.send(packet);
    } else if (peer.queue) {
      // Queue critical packets like 'welcome' until DataChannel finishes opening!
      peer.queue.push(packet);
    }
  } else if (peer.transport === 'bc') {
    this._sendBc({ ...packet, to: targetPeerId });
  } else if (peer.transport === 'lan') {
    this._sendLan({ ...packet, to: targetPeerId });
  }
}

sendToHost(payload) {
  if (this.mode !== 'client' || !this.hostPeerId) return;
  this.sendToPeer(this.hostPeerId, payload);
}

broadcast(payload, { excludePeerId = null } = {}) {
  if (this.mode === 'solo') return;
  const packet = { ...payload, from: this.localPeerId };
  if (this.mode === 'client') {
    this.sendToHost(packet);
    return;
  }
  this._relayFromHost(packet, { excludePeerId });
}

_startHeartbeat() {
  this._stopHeartbeat();
  this._heartbeatTimer = setInterval(() => {
    if (this.mode === 'solo') return;
    this.broadcast({ kind: 'ping' });
    const now = performance.now();
    for (const [peerId, p] of this.peers.entries()) {
      if (p.transport === 'bc' || p.transport === 'lan') {
        const last = this._lastSeen.get(peerId) || now;
        if (now - last > 12000) {
          if (this.mode === 'client' && peerId === this.hostPeerId) {
            this._setStatus('error', 'Host connection timed out.');
            this.onPeerLeft?.(peerId, 'Host timed out');
          } else {
            this._handlePeerBye(peerId);
          }
        }
      }
    }
  }, 2500);
}

_stopHeartbeat() {
  if (this._heartbeatTimer) {
    clearInterval(this._heartbeatTimer);
    this._heartbeatTimer = null;
  }
}

disconnect({ silent = false } = {}) {
  if (this._joinTimer) {
    clearTimeout(this._joinTimer);
    this._joinTimer = null;
  }
  this._stopHeartbeat();

  if (this.mode !== 'solo') {
    const bye = { kind: 'bye', from: this.localPeerId };
    this._sendBc(bye);
    if (this.lanAvailable) this._sendLan(bye);
  }

  for (const p of this.peers.values()) {
    if (p.transport === 'rtc' && p.conn?.open) {
      try {
        p.conn.close();
      } catch {
        // ignore
      }
    }
  }
  this.peers.clear();
  this._lastSeen.clear();

  if (this.bc) {
    try {
      this.bc.close();
    } catch {
      // ignore
    }
    this.bc = null;
  }

  if (this.lanEs) {
    try {
      this.lanEs.close();
    } catch {
      // ignore
    }
    this.lanEs = null;
  }
  this.lanAvailable = false;

  if (this.peer) {
    try {
      this.peer.destroy();
    } catch {
      // ignore
    }
    this.peer = null;
  }

  this.mode = 'solo';
  this.roomCode = '';
  this.hostPeerId = null;
  if (!silent) {
    this._setStatus('offline', 'Offline (Solo)');
  }
}
}
