const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encodeUtf8(str) {
  const bytes = encoder.encode(String(str));
  const out = new Uint8Array(2 + bytes.length);
  out[0] = (bytes.length >> 8) & 0xff;
  out[1] = bytes.length & 0xff;
  out.set(bytes, 2);
  return out;
}

function encodeVarInt(num) {
  const bytes = [];
  let x = num;
  do {
    let digit = x % 128;
    x = Math.floor(x / 128);
    if (x > 0) digit |= 0x80;
    bytes.push(digit);
  } while (x > 0);
  return new Uint8Array(bytes);
}

function buildPacket(headerByte, ...parts) {
  let payloadLen = 0;
  for (const p of parts) payloadLen += p.length;
  const remLen = encodeVarInt(payloadLen);
  const out = new Uint8Array(1 + remLen.length + payloadLen);
  out[0] = headerByte;
  out.set(remLen, 1);
  let offset = 1 + remLen.length;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function concatBytes(a, b) {
  if (!a || a.length === 0) return b;
  if (!b || b.length === 0) return a;
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

/**
 * Minimal browser-native MQTT 3.1.1 over WebSocket (`wss://`) client (~170 lines, zero dependencies).
 * Used as an always-works TLS WebSocket cloud relay when direct WebRTC P2P is blocked by NAT/Brave/Firewall.
 */
export class MqttRelay {
  constructor(brokerUrl = 'wss://broker.emqx.io:8084/mqtt', { WebSocketImpl = null } = {}) {
    this.brokerUrl = brokerUrl;
    this.WebSocketImpl = WebSocketImpl || (typeof WebSocket !== 'undefined' ? WebSocket : null);
    this.ws = null;
    this.connected = false;
    this.closed = false;
    this._packetId = 1;
    this._buf = new Uint8Array(0);
    this._pingTimer = null;
    this._subs = new Map(); // topic -> callback(topic, jsonPayload)
    this._onOpenCbs = [];
    this._onErrorCbs = [];
  }

  connect({ clientId = `wl_${Math.random().toString(36).slice(2, 10)}` } = {}) {
    if (!this.WebSocketImpl) {
      return Promise.reject(new Error('WebSocket unavailable'));
    }
    this.closed = false;
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.close();
          reject(new Error('WSS relay timeout'));
        }
      }, 6500);

      try {
        const ws = new this.WebSocketImpl(this.brokerUrl, 'mqtt');
        ws.binaryType = 'arraybuffer';
        this.ws = ws;

        ws.onopen = () => {
          if (this.closed) {
            ws.close();
            return;
          }
          // MQTT 3.1.1 CONNECT: protocol "MQTT", level 4, cleanSession=0x02, keepAlive=45s
          const varHeader = new Uint8Array([0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, 0x04, 0x02, 0x00, 45]);
          const idBytes = encodeUtf8(clientId);
          ws.send(buildPacket(0x10, varHeader, idBytes));
        };

        ws.onmessage = async (event) => {
          let chunk;
          if (event.data instanceof ArrayBuffer) {
            chunk = new Uint8Array(event.data);
          } else if (typeof Blob !== 'undefined' && event.data instanceof Blob) {
            chunk = new Uint8Array(await event.data.arrayBuffer());
          } else if (ArrayBuffer.isView(event.data)) {
            chunk = new Uint8Array(event.data.buffer, event.data.byteOffset, event.data.byteLength);
          } else {
            return;
          }

          this._buf = concatBytes(this._buf, chunk);
          this._drainFrames({
            onConnAck: (rc) => {
              if (settled) return;
              clearTimeout(timer);
              settled = true;
              if (rc === 0) {
                this.connected = true;
                this._startPing();
                for (const cb of this._onOpenCbs) cb();
                resolve(true);
              } else {
                this.close();
                reject(new Error(`MQTT CONNACK rc=${rc}`));
              }
            },
          });
        };

        ws.onerror = () => {
          if (!settled) {
            clearTimeout(timer);
            settled = true;
            reject(new Error('WSS relay error'));
          }
          for (const cb of this._onErrorCbs) cb();
        };

        ws.onclose = () => {
          this.connected = false;
          this._stopPing();
          if (!settled) {
            clearTimeout(timer);
            settled = true;
            reject(new Error('WSS relay closed'));
          }
        };
      } catch (err) {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          reject(err);
        }
      }
    });
  }

  _drainFrames({ onConnAck = null } = {}) {
    while (this._buf.length >= 2) {
      let multiplier = 1;
      let value = 0;
      let idx = 1;
      let complete = false;

      while (idx < this._buf.length) {
        const byte = this._buf[idx++];
        value += (byte & 0x7f) * multiplier;
        if ((byte & 0x80) === 0) {
          complete = true;
          break;
        }
        multiplier *= 128;
        if (idx > 5) break;
      }
      if (!complete) break;

      const totalLen = idx + value;
      if (this._buf.length < totalLen) break;

      const header = this._buf[0];
      const pktType = (header >> 4) & 0x0f;
      const body = this._buf.subarray(idx, totalLen);
      this._buf = this._buf.subarray(totalLen);

      if (pktType === 2 && body.length >= 2) {
        onConnAck?.(body[1]);
      } else if (pktType === 3 && body.length >= 2) {
        // PUBLISH (QoS 0 assumed -> no packetId)
        const qos = (header >> 1) & 0x03;
        const topicLen = (body[0] << 8) | body[1];
        const topicStart = 2;
        const topicEnd = topicStart + topicLen;
        if (topicEnd <= body.length) {
          const topic = decoder.decode(body.subarray(topicStart, topicEnd));
          const payloadOffset = qos > 0 ? topicEnd + 2 : topicEnd;
          const payloadText = decoder.decode(body.subarray(payloadOffset));
          try {
            const parsed = JSON.parse(payloadText);
            for (const [subTopic, cb] of this._subs.entries()) {
              if (this._topicMatches(subTopic, topic)) {
                cb(topic, parsed);
              }
            }
          } catch {
            // ignore non-JSON payload
          }
        }
      }
    }
  }

  _topicMatches(filter, topic) {
    if (filter === topic) return true;
    const fParts = filter.split('/');
    const tParts = topic.split('/');
    for (let i = 0; i < fParts.length; i += 1) {
      if (fParts[i] === '#') return true;
      if (fParts[i] === '+') {
        if (i >= tParts.length) return false;
        continue;
      }
      if (fParts[i] !== tParts[i]) return false;
    }
    return fParts.length === tParts.length;
  }

  subscribe(topic, cb) {
    this._subs.set(topic, cb);
    if (!this.connected || !this.ws || this.ws.readyState !== 1) return;
    const pid = this._packetId++ & 0xffff || 1;
    const idBytes = new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]);
    const topicBytes = encodeUtf8(topic);
    const qos = new Uint8Array([0x00]);
    this.ws.send(buildPacket(0x82, idBytes, topicBytes, qos));
  }

  publish(topic, payloadObj) {
    if (!this.connected || !this.ws || this.ws.readyState !== 1) return false;
    const topicBytes = encodeUtf8(topic);
    const dataBytes = encoder.encode(JSON.stringify(payloadObj));
    this.ws.send(buildPacket(0x30, topicBytes, dataBytes));
    return true;
  }

  _startPing() {
    this._stopPing();
    this._pingTimer = setInterval(() => {
      if (this.connected && this.ws?.readyState === 1) {
        this.ws.send(new Uint8Array([0xc0, 0x00]));
      }
    }, 25000);
  }

  _stopPing() {
    if (this._pingTimer) {
      clearInterval(this._pingTimer);
      this._pingTimer = null;
    }
  }

  close() {
    this.closed = true;
    this.connected = false;
    this._stopPing();
    this._subs.clear();
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
  }
}
