import PeerPkg from 'peerjs';

const Peer = PeerPkg?.Peer || PeerPkg;

const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_PREFIX = 'wildland-room-';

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
 * Dual-transport P2P multiplayer session manager:
 * - WebRTC (PeerJS) for cross-device / online Room Code & invite links (static hosting ready)
 * - BroadcastChannel for instant same-browser multi-tab sync without external network dependency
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
    this.status = 'offline'; // 'offline' | 'connecting' | 'connected' | 'error'
    this.statusText = 'Offline (Solo)';

    // peerId -> { peerId, name, color, transport: 'bc' | 'rtc', conn?, isHost? }
    this.peers = new Map();
    this._joinTimer = null;
    this._heartbeatTimer = null;
    this._peerDeadTimer = null;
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
    this._setStatus('connecting', `Starting Room ${roomCode}...`);

    this._openBroadcastChannel(roomCode);
    this._startHeartbeat();

    // Try opening PeerJS for cross-device WebRTC; tab-sync remains live even if PeerJS server is offline
    try {
      const peer = new Peer(`${ROOM_PREFIX}${roomCode}`, { debug: 0 });
      this.peer = peer;

      peer.on('open', () => {
        if (this.mode !== 'host' || this.roomCode !== roomCode) return;
        this._setStatus('connected', `Hosting Online Room ${roomCode}`);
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
        const msg = err?.type === 'unavailable-id'
          ? `Room code ${roomCode} busy online — tab-sync active`
          : `Local Tab-Sync Ready (${roomCode})`;
        this._setStatus('connected', msg);
      });
    } catch {
      this._setStatus('connected', `Local Tab-Sync Ready (${roomCode})`);
    }

    // BroadcastChannel host is immediately ready for same-browser tabs
    setTimeout(() => {
      if (this.mode === 'host' && this.status === 'connecting') {
        this._setStatus('connected', `Hosting Room ${roomCode}`);
      }
    }, 180);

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
    this._startHeartbeat();

    // 1) Probe same-browser BroadcastChannel immediately
    this._sendBc({
      kind: 'hello',
      from: this.localPeerId,
      name: this.localName,
      color: this.localColor,
    });

    // 2) Dial PeerJS WebRTC host shortly after so same-browser tabs connect instantaneously via BroadcastChannel
    this._joinTimer = setTimeout(() => {
      this._joinTimer = null;
      if (this.mode !== 'client' || this.status === 'connected') return;
      this._connectViaPeerJs(cleanCode);
    }, 220);

    return true;
  }

  _connectViaPeerJs(roomCode) {
    if (this.mode !== 'client') return;
    try {
      const peer = new Peer(this.localPeerId, { debug: 0 });
      this.peer = peer;

      const failTimeout = setTimeout(() => {
        if (this.mode === 'client' && this.status !== 'connected') {
          this._setStatus('error', `Could not find Room ${roomCode}. Check code & Host.`);
        }
      }, 9500);

      peer.on('open', () => {
        if (this.mode !== 'client' || this.status === 'connected') {
          clearTimeout(failTimeout);
          return;
        }
        const conn = peer.connect(`${ROOM_PREFIX}${roomCode}`, { reliable: true });
        conn.on('open', () => {
          clearTimeout(failTimeout);
          if (this.mode !== 'client' || this.status === 'connected') {
            conn.close();
            return;
          }
          conn.send({
            kind: 'hello',
            from: this.localPeerId,
            name: this.localName,
            color: this.localColor,
          });
        });

        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;
          if (msg.kind === 'welcome') {
            this.hostPeerId = msg.from;
            this.peers.set(msg.from, {
              peerId: msg.from,
              name: msg.hostName || 'Host',
              color: msg.hostColor || '#38bdf8',
              transport: 'rtc',
              conn,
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
          clearTimeout(failTimeout);
          if (this.mode === 'client') {
            this._setStatus('error', 'Host closed the multiplayer room.');
            this.onPeerLeft?.(this.hostPeerId, 'Host disconnected');
          }
        });

        conn.on('error', () => {
          clearTimeout(failTimeout);
          if (this.mode === 'client' && this.status !== 'connected') {
            this._setStatus('error', `Could not connect to Room ${roomCode}.`);
          }
        });
      });

      peer.on('error', () => {
        clearTimeout(failTimeout);
        if (this.mode === 'client' && this.status !== 'connected') {
          this._setStatus('error', `Room ${roomCode} not found or signaling offline.`);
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
          isHost: false,
        });
        this._lastSeen.set(peerId, performance.now());
        this.onStatusChange?.(this.getSummary());
        this.onPeerJoined?.(this.peers.get(peerId));
      } else if (msg.from) {
        this._lastSeen.set(msg.from, performance.now());
        this._relayFromHost(msg);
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
      const msg = event.data;
      if (!msg || typeof msg !== 'object' || msg.from === this.localPeerId) return;
      if (msg.to && msg.to !== this.localPeerId) return;

      if (this.mode === 'host') {
        if (msg.kind === 'hello' && msg.from) {
          this.peers.set(msg.from, {
            peerId: msg.from,
            name: msg.name || 'Player',
            color: msg.color || PLAYER_COLORS[this.peers.size % PLAYER_COLORS.length],
            transport: 'bc',
            isHost: false,
          });
          this._lastSeen.set(msg.from, performance.now());
          this.onStatusChange?.(this.getSummary());
          this.onPeerJoined?.(this.peers.get(msg.from));
        } else if (msg.kind === 'bye' && msg.from) {
          this._handlePeerBye(msg.from);
        } else if (msg.kind === 'ping' && msg.from) {
          this._lastSeen.set(msg.from, performance.now());
        } else if (msg.from) {
          this._lastSeen.set(msg.from, performance.now());
          // Relay client messages to any RTC peers too!
          this._relayFromHost(msg, { excludePeerId: msg.from, excludeBc: true });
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
            transport: 'bc',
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
    };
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

  _relayFromHost(msg, { excludePeerId = null, excludeBc = false } = {}) {
    let sentBc = false;
    for (const p of this.peers.values()) {
      if (p.peerId === excludePeerId) continue;
      if (p.transport === 'rtc' && p.conn?.open) {
        p.conn.send(msg);
      } else if (p.transport === 'bc' && !excludeBc && !sentBc) {
        sentBc = true;
        this._sendBc(msg);
      }
    }
  }

  sendToPeer(targetPeerId, payload) {
    const peer = this.peers.get(targetPeerId);
    if (!peer) return;
    const packet = { ...payload, from: this.localPeerId };
    if (peer.transport === 'rtc' && peer.conn?.open) {
      peer.conn.send(packet);
    } else if (peer.transport === 'bc') {
      this._sendBc({ ...packet, to: targetPeerId });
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
        if (p.transport === 'bc') {
          const last = this._lastSeen.get(peerId) || now;
          if (now - last > 8000) {
            if (this.mode === 'client' && peerId === this.hostPeerId) {
              this._setStatus('error', 'Host connection timed out.');
              this.onPeerLeft?.(peerId, 'Host timed out');
            } else {
              this._handlePeerBye(peerId);
            }
          }
        }
      }
    }, 2000);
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
      this._sendBc({ kind: 'bye', from: this.localPeerId });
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
