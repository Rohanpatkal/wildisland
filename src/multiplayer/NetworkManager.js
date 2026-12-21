import PeerPkg from 'peerjs';
import { MqttRelay } from './MqttRelay.js';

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
 * Multi-transport P2P + Cloud Relay multiplayer session manager:
 * - BroadcastChannel ('bc'): instant zero-latency sync between same-browser tabs
 * - LAN Relay ('lan'): zero-config HTTP/SSE relay on same Wi-Fi when running under Vite
 * - Cloud WSS Relay ('wss'): MQTT-over-WSS (`wss://broker.emqx.io:8084/mqtt`) — works across 4G/5G, Brave, Firewalls & Vercel
 * - WebRTC P2P ('rtc'): PeerJS direct channel alongside/fallback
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
    this.mqtt = null;
    this.mqttReady = false;
    this.status = 'offline'; // 'offline' | 'connecting' | 'connected' | 'error'
    this.statusText = 'Offline (Solo)';
    this.pingMs = null;

    // peerId -> { peerId, name, color, transport: 'bc' | 'lan' | 'wss' | 'rtc', conn?, queue?, isHost?, pingMs? }
    this.peers = new Map();
    this._joinTimer = null;
    this._helloRetryTimer = null;
    this._heartbeatTimer = null;
    this._lastSeen = new Map();
  }

  _handlePong(peerId, ts) {
    const sent = Number(ts);
    if (!Number.isFinite(sent) || sent <= 0) return;
    const rtt = Math.max(1, Math.min(9999, Math.round(performance.now() - sent)));
    const peer = this.peers.get(peerId);
    if (peer) peer.pingMs = rtt;
    const prevRounded = this.pingMs;
    this.pingMs = prevRounded == null ? rtt : Math.round(prevRounded * 0.65 + rtt * 0.35);
    if (prevRounded == null || Math.abs(this.pingMs - prevRounded) >= 3) {
      this.onStatusChange?.(this.getSummary());
    }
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
        pingMs: p.pingMs ?? null,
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
      pingMs: this.pingMs,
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

  _mqttTopic(roomCode) {
    return `wildland/v1/${roomCode}/msg`;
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
    this._tryOpenLanRelay(roomCode);
    this._openMqttRelay(roomCode);
    this._openHostPeerJs(roomCode);
    this._startHeartbeat();

    setTimeout(() => {
      if (this.mode === 'host' && this.status === 'connecting') {
        const hint = this.lanAvailable ? `📶 Wi-Fi Room Ready: ${roomCode}` : `Hosting Room ${roomCode} (connecting online...)`;
        this._setStatus('connected', hint);
      }
    }, 400);

    return roomCode;
  }

  _openHostPeerJs(roomCode) {
    try {
      const peer = new Peer(`${ROOM_PREFIX}${roomCode}`, {
        debug: 0,
        config: RTC_ICE_CONFIG,
      });
      this.peer = peer;

      peer.on('open', () => {
        if (this.mode !== 'host' || this.roomCode !== roomCode) return;
        if (!this.mqttReady) {
          this._setStatus('connected', `🌐 Online Room Ready: ${roomCode}`);
        }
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

      peer.on('error', () => {
        // Cloud WSS or local transports still operate cleanly
      });
    } catch {
      // ignore if PeerJS disabled
    }
  }

  async _openMqttRelay(roomCode) {
    if (typeof WebSocket === 'undefined') return false;
    const brokers = [
      'wss://broker.emqx.io:8084/mqtt',
      'wss://test.mosquitto.org:8081/mqtt',
    ];
    for (const url of brokers) {
      if (this.mode === 'solo' || this.roomCode !== roomCode) return false;
      try {
        const mqtt = new MqttRelay(url);
        this.mqtt = mqtt;
        await mqtt.connect({ clientId: `wl_${roomCode}_${this.localPeerId}` });
        if (this.mode === 'solo' || this.roomCode !== roomCode) {
          mqtt.close();
          return false;
        }

        this.mqttReady = true;
        mqtt.subscribe(this._mqttTopic(roomCode), (_topic, msg) => {
          this._handleRelayMessage(msg, 'wss');
        });

        if (this.mode === 'host') {
          this._setStatus('connected', `🌐 Online Room Ready: ${roomCode}`);
        }
        return true;
      } catch {
        this.mqttReady = false;
      }
    }
    return false;
  }

  _sendMqtt(packet) {
    if (!this.mqttReady || !this.mqtt) return false;
    return this.mqtt.publish(this._mqttTopic(this.roomCode), packet);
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

    // 2) After short local probe, connect Cloud WSS Relay (works past NAT/Brave/4G) + PeerJS in parallel
    this._joinTimer = setTimeout(() => {
      this._joinTimer = null;
      if (this.mode !== 'client' || this.status === 'connected') return;
      this._connectViaCloudAndPeerJs(cleanCode);
    }, 100);

    return true;
  }

  _connectViaCloudAndPeerJs(roomCode) {
    if (this.mode !== 'client' || this.status === 'connected') return;

    this._setStatus('connecting', `Connecting to Room ${roomCode} online...`);

    const helloPacket = {
      kind: 'hello',
      from: this.localPeerId,
      name: this.localName,
      color: this.localColor,
    };

    // Transport A: Cloud WSS Relay (fast, firewall & mobile friendly)
    this._openMqttRelay(roomCode).then((ok) => {
      if (!ok || this.mode !== 'client' || this.status === 'connected') return;
      this._setStatus('connecting', `Searching for Host in Room ${roomCode}...`);
      // Brief pause ensures SUBACK settles on broker before sending hello
      setTimeout(() => {
        if (this.mode === 'client' && this.status !== 'connected') {
          this._sendMqtt(helloPacket);
        }
      }, 150);
      this._helloRetryTimer = setInterval(() => {
        if (this.mode !== 'client' || this.status === 'connected') {
          clearInterval(this._helloRetryTimer);
          this._helloRetryTimer = null;
          return;
        }
        this._sendMqtt(helloPacket);
      }, 1100);
    });

    // Transport B: Direct WebRTC P2P via PeerJS
    this._connectViaPeerJs(roomCode);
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
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ room: this.roomCode, packet }),
    }).catch(() => {});
  }

  _connectViaPeerJs(roomCode) {
    if (this.mode !== 'client' || this.status === 'connected') return;
    try {
      const peer = new Peer(this.localPeerId, {
        debug: 0,
        config: RTC_ICE_CONFIG,
      });
      this.peer = peer;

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
            `Could not find Room ${roomCode}. Check Host is open & says "Online Room Ready".`
          );
        }
      }, 15000);

      peer.on('open', () => {
        if (this.mode !== 'client' || this.status === 'connected') {
          cleanupTimers();
          return;
        }
        const conn = peer.connect(`${ROOM_PREFIX}${roomCode}`, {
          reliable: true,
          serialization: 'json',
        });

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
            // ignore
          }
        };

        conn.on('open', () => {
          if (this.mode !== 'client' || this.status === 'connected') {
            cleanupTimers();
            conn.close();
            return;
          }
          sendHello();
          helloRetry = setInterval(sendHello, 1200);
        });

        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;
          if (msg.kind === 'welcome') {
            if (this.status === 'connected') {
              conn.close();
              return;
            }
            cleanupTimers();
            this._stopPendingUnusedTransports('rtc');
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
          } else if (msg.kind === 'ping' && msg.from) {
            this._lastSeen.set(msg.from, performance.now());
            this.sendToPeer(msg.from, { kind: 'pong', ts: msg.ts });
          } else if (msg.kind === 'pong' && msg.from) {
            this._lastSeen.set(msg.from, performance.now());
            this._handlePong(msg.from, msg.ts);
          } else if (this.peers.get(this.hostPeerId)?.transport === 'rtc') {
            this._lastSeen.set(msg.from || this.hostPeerId, performance.now());
            this.onPacket?.(msg);
          }
        });

        conn.on('close', () => {
          cleanupTimers();
          if (this.mode === 'client' && this.peers.get(this.hostPeerId)?.transport === 'rtc') {
            this._setStatus('error', 'Host closed the multiplayer room.');
            this.onPeerLeft?.(this.hostPeerId, 'Host disconnected');
          }
        });

        conn.on('error', () => {
          cleanupTimers();
        });
      });

      peer.on('error', () => {
        // Do not overwrite active WSS connecting status while WSS relay is handshaking
      });
    } catch {
      // Ignore if PeerJS unavailable
    }
  }

  _stopPendingUnusedTransports(keepTransport) {
    if (this._helloRetryTimer) {
      clearInterval(this._helloRetryTimer);
      this._helloRetryTimer = null;
    }
    if (keepTransport !== 'rtc' && this.peer) {
      try {
        this.peer.destroy();
      } catch {
        // ignore
      }
      this.peer = null;
    }
    if (keepTransport !== 'wss' && this.mqtt) {
      this.mqtt.close();
      this.mqtt = null;
      this.mqttReady = false;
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
        if (!this.peers.has(peerId)) {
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
        }
      } else if (msg.kind === 'ping' && msg.from) {
        this._lastSeen.set(msg.from, performance.now());
        this.sendToPeer(msg.from, { kind: 'pong', ts: msg.ts });
      } else if (msg.kind === 'pong' && msg.from) {
        this._lastSeen.set(msg.from, performance.now());
        this._handlePong(msg.from, msg.ts);
      } else if (msg.from) {
        this._lastSeen.set(msg.from, performance.now());
        this._relayFromHost(msg, { excludePeerId: msg.from });
        this.onPacket?.(msg);
      }
    });

    conn.on('close', () => {
      if (peerId && this.peers.get(peerId)?.transport === 'rtc') {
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
        this.sendToPeer(msg.from, { kind: 'pong', ts: msg.ts });
      } else if (msg.kind === 'pong' && msg.from) {
        this._lastSeen.set(msg.from, performance.now());
        this._handlePong(msg.from, msg.ts);
      } else if (msg.from) {
        const sender = this.peers.get(msg.from);
        if (sender && sender.transport !== transport) return;
        this._lastSeen.set(msg.from, performance.now());
        this._relayFromHost(msg, {
          excludePeerId: msg.from,
          excludeBc: transport === 'bc',
          excludeLan: transport === 'lan',
          excludeWss: transport === 'wss',
        });
        this.onPacket?.(msg);
      }
    } else if (this.mode === 'client') {
      if (msg.kind === 'welcome' && msg.from) {
        if (this.status === 'connected') return;
        this._stopPendingUnusedTransports(transport);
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
        this.sendToPeer(msg.from, { kind: 'pong', ts: msg.ts });
      } else if (msg.kind === 'pong' && msg.from) {
        this._lastSeen.set(msg.from, performance.now());
        this._handlePong(msg.from, msg.ts);
      } else if (this.peers.get(this.hostPeerId)?.transport === transport) {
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

  _relayFromHost(msg, { excludePeerId = null, excludeBc = false, excludeLan = false, excludeWss = false } = {}) {
    let sentBc = false;
    let sentLan = false;
    let sentWss = false;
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
      } else if (p.transport === 'wss' && !excludeWss && !sentWss) {
        sentWss = true;
        this._sendMqtt(msg);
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
        peer.queue.push(packet);
      }
    } else if (peer.transport === 'bc') {
      this._sendBc({ ...packet, to: targetPeerId });
    } else if (peer.transport === 'lan') {
      this._sendLan({ ...packet, to: targetPeerId });
    } else if (peer.transport === 'wss') {
      this._sendMqtt({ ...packet, to: targetPeerId });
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
      this.broadcast({ kind: 'ping', ts: performance.now() });
      const now = performance.now();
      for (const [peerId, p] of this.peers.entries()) {
        if (p.transport === 'bc' || p.transport === 'lan' || p.transport === 'wss') {
          const last = this._lastSeen.get(peerId) || now;
          if (now - last > 15000) {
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
    if (this._helloRetryTimer) {
      clearInterval(this._helloRetryTimer);
      this._helloRetryTimer = null;
    }
    this._stopHeartbeat();

    if (this.mode !== 'solo') {
      const bye = { kind: 'bye', from: this.localPeerId };
      this._sendBc(bye);
      if (this.lanAvailable) this._sendLan(bye);
      if (this.mqttReady) this._sendMqtt(bye);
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

    if (this.mqtt) {
      this.mqtt.close();
      this.mqtt = null;
    }
    this.mqttReady = false;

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
    this.pingMs = null;
    if (!silent) {
      this._setStatus('offline', 'Offline (Solo)');
    }
  }
}
