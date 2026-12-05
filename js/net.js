// ============================================================
// VOXEL BARRACK DEFENSE - Online Co-op Network Manager
// Supports:
//  1) Instant Same-Browser Multi-Tab Co-op via BroadcastChannel
//  2) Firewall-Proof Internet Room-Code Co-op via WSS Relay (MQTT over WebSocket, TCP/TLS)
//     - Zero WebRTC/NAT/UDP blocking! Works across any Wi-Fi, PC, browser, or mobile!
//  3) Optional Dedicated WebSocket Server (server/server.js)
// ============================================================
window.Game = window.Game || {};

(function (G) {
  'use strict';

  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const MAX_PLAYERS = 8;
  const WSS_BROKERS = [
    'wss://broker.emqx.io:8084/mqtt',
    'wss://broker.hivemq.com:8884/mqtt',
  ];

  const textEnc = new TextEncoder();
  const textDec = new TextDecoder();

  function generateRoomCode(len) {
    let out = '';
    const n = len || 6;
    for (let i = 0; i < n; i++) {
      out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    return out;
  }

  function normalizeRoomCode(raw) {
    if (!raw) return '';
    const half = String(raw).replace(/[Ａ-Ｚａ-ｚ０-９]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
    );
    const cleaned = half.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    return cleaned.length > 6 ? cleaned.slice(-6) : cleaned;
  }

  // ============================================================
  // Lightweight Zero-Dependency MQTT v3.1.1 over WebSocket (WSS) Client
  // Passes through strict school/office NATs & firewalls via TCP/TLS!
  // ============================================================
  class TinyMqttWss {
    constructor(url, opts) {
      this.url = url;
      this.onConnect = opts.onConnect || (() => {});
      this.onMessage = opts.onMessage || (() => {});
      this.onClose = opts.onClose || (() => {});
      this.onError = opts.onError || (() => {});

      this.ws = null;
      this.connected = false;
      this.closed = false;
      this.packetId = 1;
      this.pingTimer = null;
      this.rxBuf = new Uint8Array(0);
      this.clientId = 'vbd26_' + Math.random().toString(36).slice(2, 12);

      this.open();
    }

    static encodeRemLen(len) {
      const out = [];
      let n = len;
      do {
        let digit = n % 128;
        n = Math.floor(n / 128);
        if (n > 0) digit |= 0x80;
        out.push(digit);
      } while (n > 0);
      return out;
    }

    static encodeUtf8Field(str) {
      const bytes = textEnc.encode(str);
      const out = new Uint8Array(2 + bytes.length);
      out[0] = (bytes.length >> 8) & 0xff;
      out[1] = bytes.length & 0xff;
      out.set(bytes, 2);
      return out;
    }

    static buildPacket(headerByte, chunks) {
      let bodyLen = 0;
      for (let i = 0; i < chunks.length; i++) bodyLen += chunks[i].length;
      const rem = TinyMqttWss.encodeRemLen(bodyLen);
      const buf = new Uint8Array(1 + rem.length + bodyLen);
      buf[0] = headerByte;
      for (let i = 0; i < rem.length; i++) buf[1 + i] = rem[i];
      let off = 1 + rem.length;
      for (let i = 0; i < chunks.length; i++) {
        buf.set(chunks[i], off);
        off += chunks[i].length;
      }
      return buf;
    }

    open() {
      try {
        this.ws = new WebSocket(this.url, ['mqtt']);
        this.ws.binaryType = 'arraybuffer';
      } catch (err) {
        this.onError(err);
        return;
      }

      this.ws.onopen = () => {
        if (this.closed) return;
        // MQTT v3.1.1 CONNECT (Clean Session, KeepAlive 40s)
        const vh = new Uint8Array([
          0x00, 0x04, 0x4d, 0x51, 0x54, 0x54, // "MQTT"
          0x04, // Level 4 (3.1.1)
          0x02, // Clean session
          0x00, 0x28, // KeepAlive 40s
        ]);
        const cid = TinyMqttWss.encodeUtf8Field(this.clientId);
        const pkt = TinyMqttWss.buildPacket(0x10, [vh, cid]);
        try {
          this.ws.send(pkt);
        } catch (err) {
          this.onError(err);
        }
      };

      this.ws.onmessage = (ev) => {
        if (this.closed) return;
        const incoming = new Uint8Array(ev.data);
        if (this.rxBuf.length === 0) {
          this.rxBuf = incoming;
        } else {
          const merged = new Uint8Array(this.rxBuf.length + incoming.length);
          merged.set(this.rxBuf, 0);
          merged.set(incoming, this.rxBuf.length);
          this.rxBuf = merged;
        }
        this.parseBuffer();
      };

      this.ws.onerror = (err) => {
        if (!this.closed) this.onError(err);
      };

      this.ws.onclose = () => {
        this.stopPing();
        const wasConnected = this.connected;
        this.connected = false;
        if (!this.closed) {
          this.closed = true;
          this.onClose(wasConnected);
        }
      };
    }

    parseBuffer() {
      let offset = 0;
      const buf = this.rxBuf;
      const totalLen = buf.length;
      while (totalLen - offset >= 2) {
        let mult = 1;
        let remLen = 0;
        let idx = offset + 1;
        let incomplete = false;
        while (true) {
          if (idx >= totalLen) {
            incomplete = true;
            break;
          }
          const digit = buf[idx++];
          remLen += (digit & 0x7f) * mult;
          if ((digit & 0x80) === 0) break;
          mult *= 128;
          if (mult > 128 * 128 * 128) {
            this.rxBuf = new Uint8Array(0);
            return;
          }
        }
        if (incomplete || totalLen < idx + remLen) break;

        const firstByte = buf[offset];
        const pktType = (firstByte >> 4) & 0x0f;
        const bodyStart = idx;
        const bodyEnd = idx + remLen;
        offset = bodyEnd;

        if (pktType === 2) {
          // CONNACK
          if (remLen >= 2 && buf[bodyStart + 1] === 0) {
            this.connected = true;
            this.startPing();
            this.onConnect();
          } else {
            this.onError(new Error('MQTT CONNACK rejected'));
            this.close();
            return;
          }
        } else if (pktType === 3) {
          // PUBLISH
          const qos = (firstByte >> 1) & 0x03;
          if (remLen >= 2) {
            const topicLen = (buf[bodyStart] << 8) | buf[bodyStart + 1];
            let pOff = bodyStart + 2 + topicLen;
            const topic = textDec.decode(buf.subarray(bodyStart + 2, pOff));
            if (qos > 0) pOff += 2;
            const payloadStr = textDec.decode(buf.subarray(pOff, bodyEnd));
            this.onMessage(topic, payloadStr);
          }
        }
      }
      if (offset === totalLen) {
        this.rxBuf = new Uint8Array(0);
      } else if (offset > 0) {
        this.rxBuf = buf.slice(offset);
      }
    }

    startPing() {
      this.stopPing();
      this.pingTimer = setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          try {
            this.ws.send(new Uint8Array([0xc0, 0x00])); // PINGREQ
          } catch {}
        }
      }, 18000);
    }

    stopPing() {
      if (this.pingTimer) {
        clearInterval(this.pingTimer);
        this.pingTimer = null;
      }
    }

    subscribe(topic) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      const pid = this.packetId++ & 0xffff;
      if (this.packetId > 65000) this.packetId = 1;
      const pidBuf = new Uint8Array([(pid >> 8) & 0xff, pid & 0xff]);
      const topicField = TinyMqttWss.encodeUtf8Field(topic);
      const qosBuf = new Uint8Array([0x00]);
      const pkt = TinyMqttWss.buildPacket(0x82, [pidBuf, topicField, qosBuf]);
      try {
        this.ws.send(pkt);
      } catch {}
    }

    publish(topic, payloadObj, skipIfCongested) {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
      // Backpressure guard: drop non-critical snapshots if TCP send buffer is backing up!
      if (skipIfCongested && this.ws.bufferedAmount > 12288) return false;
      const topicField = TinyMqttWss.encodeUtf8Field(topic);
      const payloadBytes = textEnc.encode(
        typeof payloadObj === 'string' ? payloadObj : JSON.stringify(payloadObj)
      );
      const pkt = TinyMqttWss.buildPacket(0x30, [topicField, payloadBytes]);
      try {
        this.ws.send(pkt);
        return true;
      } catch {
        return false;
      }
    }

    close() {
      if (this.closed) return;
      this.closed = true;
      this.stopPing();
      this.connected = false;
      if (this.ws) {
        try {
          if (this.ws.readyState === WebSocket.OPEN) {
            this.ws.send(new Uint8Array([0xe0, 0x00])); // DISCONNECT
          }
          this.ws.close();
        } catch {}
        this.ws = null;
      }
    }
  }

  class NetManager {
    constructor(game) {
      this.game = game;
      this.mode = null; // null | 'wss' | 'bc' | 'ws'
      this.ws = null;
      this.mqtt = null; // TinyMqttWss instance for firewall-proof room-code co-op
      this.bc = null; // BroadcastChannel for instant same-browser multi-tab co-op
      this.wssGuests = new Map(); // host only: clientId -> { id, name, state, lastSeen, tempId }
      this.bcGuests = new Map(); // host only: clientId -> { id, name, state, lastSeen }
      this.seenTempIds = new Set(); // prevent duplicate joins from hello retries
      this.helloRetryTimer = null;
      this.nextGuestSeq = 1;

      this.connected = false;
      this.inRoom = false;
      this.clientId = null;
      this.hostId = null;
      this.roomId = null;
      this.roomName = '';
      this.roomCode = '';
      this.serverUrl = '';
      this.rooms = [];
      this.peers = new Map();
      this.stateSendTimer = 0;
      this.snapshotSendTimer = 0;
      this.guestSweepTimer = 0;
      this.actionQueue = [];
      this.actionFlushTimer = 0;
      this._tmpV = new THREE.Vector3();
      this._lastSentStateKey = '';
      this._idleStateTimer = 0;
      window.addEventListener('beforeunload', () => this.disconnect());
    }

    isOnline() {
      return this.connected && this.inRoom;
    }

    isHost() {
      return !this.isOnline() || this.clientId === this.hostId;
    }

    getRoomCode() {
      return this.roomCode || '';
    }

    topicToHost(code) {
      return `vbd26/room/${code}/to_host`;
    }

    topicToGuests(code) {
      return `vbd26/room/${code}/to_guests`;
    }

    // ============================================================
    // 1) Room-Code Co-op (Firewall-Proof WSS Relay + BroadcastChannel)
    // ============================================================
    createRoomByCode(callsign, onStatus, onError, brokerIdx, useSave) {
      const bIdx = brokerIdx || 0;
      this.disconnect();

      const safeName = (callsign || '兵士').trim().slice(0, 14) || '兵士';
      const code = generateRoomCode(6);
      const brokerUrl = WSS_BROKERS[bIdx] || WSS_BROKERS[0];

      if (onStatus) onStatus('部屋コードを発行中...');

      let settled = false;
      const openTimeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.disconnect();
          if (bIdx + 1 < WSS_BROKERS.length) {
            this.createRoomByCode(callsign, onStatus, onError, bIdx + 1, useSave);
          } else if (onError) {
            onError('部屋の作成がタイムアウトしました。ネット接続を確認してください');
          }
        }
      }, 9000);

      this.mqtt = new TinyMqttWss(brokerUrl, {
        onConnect: () => {
          if (settled) return;
          settled = true;
          clearTimeout(openTimeout);

          this.mode = 'wss';
          this.connected = true;
          this.inRoom = true;
          this.roomId = code;
          this.roomCode = code;
          this.roomName = code;
          this.clientId = 'host';
          this.hostId = 'host';
          this.wssGuests.clear();
          this.seenTempIds.clear();
          this.clearAllPeers();

          this.mqtt.subscribe(this.topicToHost(code));
          this.startLocalChannelHost(code);

          if (useSave && this.game.getSaveMeta && this.game.getSaveMeta()) {
            this.game.loadSavedGame(safeName, true);
          } else {
            this.game.startGame(safeName, true);
          }
          if (this.game.ui) {
            this.game.ui.pushNotice(`部屋を作成しました！コード: ${code}`, 'good');
            this.game.ui.pushNotice('右上の部屋コードをクリックでコピーして友達に伝えてください', 'info');
            this.game.ui.renderNetStatus();
          }
        },
        onMessage: (topic, payloadStr) => {
          if (topic !== this.topicToHost(code)) return;
          let msg;
          try {
            msg = JSON.parse(payloadStr);
          } catch {
            return;
          }
          this.handleHostWssMessage(msg);
        },
        onError: () => {
          if (!settled) {
            settled = true;
            clearTimeout(openTimeout);
            this.disconnect();
            if (bIdx + 1 < WSS_BROKERS.length) {
              this.createRoomByCode(callsign, onStatus, onError, bIdx + 1, useSave);
            } else if (onError) {
              onError('オンラインサーバーに接続できませんでした（ネット環境を確認してください）');
            }
          }
        },
        onClose: (wasConnected) => {
          if (wasConnected && this.inRoom && this.game.ui) {
            this.game.ui.pushNotice('オンライン接続が切断されました（ソロへ移行）', 'warn');
            this.connected = false;
            this.inRoom = false;
            this.clearAllPeers();
            this.game.ui.renderNetStatus();
          }
        },
      });
    }

    handleHostWssMessage(msg) {
      if (!msg || typeof msg !== 'object') return;
      const code = this.roomCode;
      if (!code || !this.mqtt) return;

      if (msg.type === 'hello') {
        const tempId = msg.tempId || '';
        // If duplicate retry hello from already-admitted guest, resend joined safely
        if (tempId && this.seenTempIds.has(tempId)) {
          for (const entry of this.wssGuests.values()) {
            if (entry.tempId === tempId) {
              this.mqtt.publish(this.topicToGuests(code), {
                type: 'joined',
                tempId,
                roomId: code,
                roomName: code,
                roomCode: code,
                clientId: entry.id,
                hostId: 'host',
                peers: this.buildHostPeersList(entry.id),
                initState: this.game.buildInitSyncData ? this.game.buildInitSyncData() : null,
              });
              return;
            }
          }
          return;
        }

        if (this.wssGuests.size + this.bcGuests.size + 1 >= MAX_PLAYERS) {
          this.mqtt.publish(this.topicToGuests(code), {
            type: 'error',
            tempId,
            message: '部屋が満員です（最大8人）',
          });
          return;
        }

        const guestId = 'g' + this.nextGuestSeq++;
        const gName = String(msg.name || '兵士').trim().slice(0, 14) || '兵士';
        if (tempId) this.seenTempIds.add(tempId);
        this.wssGuests.set(guestId, {
          id: guestId,
          name: gName,
          tempId,
          state: null,
          lastSeen: performance.now(),
        });

        const existingPeers = this.buildHostPeersList(guestId);
        this.mqtt.publish(this.topicToGuests(code), {
          type: 'joined',
          tempId,
          roomId: code,
          roomName: code,
          roomCode: code,
          clientId: guestId,
          hostId: 'host',
          peers: existingPeers,
          initState: this.game.buildInitSyncData ? this.game.buildInitSyncData() : null,
        });
        this.mqtt.publish(this.topicToGuests(code), {
          type: 'world_snapshot',
          targetId: guestId,
          data: this.game.buildWorldSnapshot(),
        });

        this.upsertPeer(guestId, gName, null);
        this.broadcastToGuests({ type: 'peer_joined', id: guestId, name: gName }, guestId);
        if (this.game.ui) {
          this.game.ui.pushNotice(`${gName} が部屋に参加した！`, 'good');
          this.game.ui.renderNetStatus();
        }
        return;
      }

      const cid = msg.clientId;
      if (!cid) return;
      const entry = this.wssGuests.get(cid);
      if (!entry) return;
      entry.lastSeen = performance.now();

      if (msg.type === 'player_state') {
        entry.state = msg.state;
        this.upsertPeer(cid, entry.name, msg.state);
        this.broadcastToGuests(
          { type: 'peer_state', id: cid, name: entry.name, state: msg.state },
          cid
        );
        return;
      }

      if (msg.type === 'action') {
        this.game.handleRemoteAction(cid, msg.action, msg.payload);
        this.broadcastToGuests(
          { type: 'action', from: cid, action: msg.action, payload: msg.payload },
          cid
        );
        return;
      }

      if (msg.type === 'action_batch' && Array.isArray(msg.items)) {
        for (let i = 0; i < msg.items.length; i++) {
          const it = msg.items[i];
          if (it) this.game.handleRemoteAction(cid, it.a, it.p);
        }
        this.broadcastToGuests(
          { type: 'action_batch', from: cid, items: msg.items },
          cid
        );
        return;
      }

      if (msg.type === 'leave') {
        this.wssGuests.delete(cid);
        this.removePeer(cid);
        this.broadcastToGuests({ type: 'peer_left', id: cid, name: entry.name });
        if (this.game.ui) {
          this.game.ui.pushNotice(`${entry.name} が離脱した`, 'warn');
          this.game.ui.renderNetStatus();
        }
      }
    }

    buildHostPeersList(excludeId) {
      const p = this.game.player;
      const sel = this.game.inv.getSelectedItem();
      const existingPeers = [
        {
          id: 'host',
          name: this.game.playerName,
          state: {
            x: +p.x.toFixed(2),
            y: +(p.y || 0).toFixed(2),
            z: +p.z.toFixed(2),
            yaw: +p.yaw.toFixed(2),
            hp: Math.ceil(p.hp),
            maxHp: Math.ceil(p.maxHp || 100),
            downed: !!p.downed,
            downedLeft: Math.ceil(p.downedTimer || 0),
            infected: !!p.infected,
            infectedTimer: Math.ceil(p.infectedTimer || 0),
            respawning: (p.deadRespawnTimer || 0) > 0,
            respawnLeft: Math.ceil(p.deadRespawnTimer || 0),
            heldId: sel ? sel.id : null,
            atts: sel && sel.attachments ? sel.attachments : null,
            hasHelmet: !!this.game.inv.equip.head,
            hasHelmetLight: this.game.inv.hasHelmetLight(),
            hasVest: !!this.game.inv.equip.body,
          },
        },
      ];
      for (const [cid, entry] of this.wssGuests.entries()) {
        if (cid !== excludeId) {
          existingPeers.push({ id: cid, name: entry.name, state: entry.state });
        }
      }
      for (const [cid, entry] of this.bcGuests.entries()) {
        if (cid !== excludeId) {
          existingPeers.push({ id: cid, name: entry.name, state: entry.state });
        }
      }
      return existingPeers;
    }

    startLocalChannelHost(code) {
      if (typeof BroadcastChannel !== 'function') return;
      if (this.bc) {
        try { this.bc.close(); } catch {}
      }
      this.bcGuests.clear();
      const bc = new BroadcastChannel('vbd26-room-' + code);
      this.bc = bc;
      bc.onmessage = (ev) => {
        const msg = ev.data;
        if (!msg || typeof msg !== 'object') return;
        if (msg.type === 'bc_hello') {
          if (this.wssGuests.size + this.bcGuests.size + 1 >= MAX_PLAYERS) {
            bc.postMessage({ type: 'bc_error', tempId: msg.tempId, message: '部屋が満員です（最大8人）' });
            return;
          }
          const guestId = 'g' + this.nextGuestSeq++;
          const gName = String(msg.name || '兵士').trim().slice(0, 14) || '兵士';
          this.bcGuests.set(guestId, { id: guestId, name: gName, state: null, lastSeen: performance.now() });

          const existingPeers = this.buildHostPeersList(guestId);
          bc.postMessage({
            type: 'bc_joined',
            tempId: msg.tempId,
            roomId: this.roomCode,
            roomName: this.roomCode,
            roomCode: this.roomCode,
            clientId: guestId,
            hostId: 'host',
            peers: existingPeers,
            initState: this.game.buildInitSyncData ? this.game.buildInitSyncData() : null,
          });
          bc.postMessage({
            type: 'bc_from_host',
            targetId: guestId,
            msg: { type: 'world_snapshot', data: this.game.buildWorldSnapshot() },
          });

          this.upsertPeer(guestId, gName, null);
          this.broadcastToGuests({ type: 'peer_joined', id: guestId, name: gName }, guestId);
          if (this.game.ui) {
            this.game.ui.pushNotice(`${gName} が部屋に参加した！`, 'good');
            this.game.ui.renderNetStatus();
          }
          return;
        }
        if (msg.type === 'bc_player_state' && msg.clientId) {
          const entry = this.bcGuests.get(msg.clientId);
          if (!entry) return;
          entry.state = msg.state;
          entry.lastSeen = performance.now();
          this.upsertPeer(msg.clientId, entry.name, msg.state);
          this.broadcastToGuests(
            { type: 'peer_state', id: msg.clientId, name: entry.name, state: msg.state },
            msg.clientId
          );
          return;
        }
        if (msg.type === 'bc_action' && msg.clientId) {
          const entry = this.bcGuests.get(msg.clientId);
          if (entry) entry.lastSeen = performance.now();
          this.game.handleRemoteAction(msg.clientId, msg.action, msg.payload);
          this.broadcastToGuests(
            { type: 'action', from: msg.clientId, action: msg.action, payload: msg.payload },
            msg.clientId
          );
          return;
        }
        if (msg.type === 'bc_action_batch' && msg.clientId && Array.isArray(msg.items)) {
          const entry = this.bcGuests.get(msg.clientId);
          if (entry) entry.lastSeen = performance.now();
          for (let i = 0; i < msg.items.length; i++) {
            const it = msg.items[i];
            if (it) this.game.handleRemoteAction(msg.clientId, it.a, it.p);
          }
          this.broadcastToGuests(
            { type: 'action_batch', from: msg.clientId, items: msg.items },
            msg.clientId
          );
          return;
        }
        if (msg.type === 'bc_leave' && msg.clientId) {
          const entry = this.bcGuests.get(msg.clientId);
          if (!entry) return;
          this.bcGuests.delete(msg.clientId);
          this.removePeer(msg.clientId);
          this.broadcastToGuests({ type: 'peer_left', id: msg.clientId, name: entry.name });
          if (this.game.ui) {
            this.game.ui.pushNotice(`${entry.name} が離脱した`, 'warn');
            this.game.ui.renderNetStatus();
          }
        }
      };
    }

    broadcastToGuests(obj, excludeId, skipIfCongested) {
      if (this.mqtt && this.mqtt.connected && this.isHost() && this.roomCode) {
        const packet = Object.assign({}, obj);
        if (excludeId) packet.excludeId = excludeId;
        this.mqtt.publish(this.topicToGuests(this.roomCode), packet, !!skipIfCongested);
      }
      if (this.bc && this.isHost()) {
        try {
          this.bc.postMessage({ type: 'bc_from_host', excludeId: excludeId || null, msg: obj });
        } catch {}
      }
    }

    joinRoomByCode(rawCode, callsign, onStatus, onError) {
      const code = normalizeRoomCode(rawCode);
      if (code.length < 4) {
        if (onError) onError('部屋コード（英数字6文字）を入力してください');
        return;
      }

      this.disconnect();

      const safeName = (callsign || '兵士').trim().slice(0, 14) || '兵士';
      if (onStatus) onStatus(`部屋「${code}」を探しています...`);

      const forceWss = typeof location !== 'undefined' && location.search.indexOf('force_wss=1') !== -1;

      // Step 1) Instant same-browser BroadcastChannel probe (skipped if ?force_wss=1)
      if (!forceWss && typeof BroadcastChannel === 'function') {
        const tempId = 't' + Math.random().toString(36).slice(2, 10);
        const bc = new BroadcastChannel('vbd26-room-' + code);
        let bcSettled = false;

        const fallbackTimer = setTimeout(() => {
          if (bcSettled) return;
          bcSettled = true;
          try { bc.close(); } catch {}
          this.joinRoomViaWss(code, safeName, onStatus, onError, 0);
        }, 320);

        bc.onmessage = (ev) => {
          const msg = ev.data;
          if (!msg || typeof msg !== 'object') return;
          if (!bcSettled && msg.type === 'bc_error' && msg.tempId === tempId) {
            bcSettled = true;
            clearTimeout(fallbackTimer);
            try { bc.close(); } catch {}
            if (onError) onError(msg.message || '部屋に参加できませんでした');
            return;
          }
          if (!bcSettled && msg.type === 'bc_joined' && msg.tempId === tempId) {
            bcSettled = true;
            clearTimeout(fallbackTimer);
            this.bc = bc;
            this.mode = 'bc';
            this.connected = true;
            this.inRoom = true;
            this.roomId = msg.roomId || code;
            this.roomCode = msg.roomCode || code;
            this.roomName = msg.roomName || code;
            this.clientId = msg.clientId;
            this.hostId = msg.hostId || 'host';
            this.clearAllPeers();

            this.game.startGame(safeName, true);
            if (msg.initState && this.game.applyInitSyncData) {
              this.game.applyInitSyncData(msg.initState);
            }
            (msg.peers || []).forEach((pr) => {
              this.upsertPeer(pr.id, pr.name, pr.state);
            });
            if (this.game.ui) {
              this.game.ui.pushNotice(`部屋「${this.roomCode}」に合流しました！`, 'good');
              this.game.ui.renderNetStatus();
            }
            return;
          }
          if (this.mode === 'bc' && msg.type === 'bc_from_host') {
            if (msg.excludeId && msg.excludeId === this.clientId) return;
            if (msg.targetId && msg.targetId !== this.clientId) return;
            if (msg.msg) this.handleMessage(msg.msg, null, onError);
          }
          if (this.mode === 'bc' && msg.type === 'bc_host_closed') {
            const wasInRoom = this.inRoom;
            this.disconnect();
            if (wasInRoom && this.game.ui) {
              this.game.ui.pushNotice('ホストが部屋を閉じました（ソロへ移行）', 'warn');
              this.game.ui.renderNetStatus();
            }
          }
        };

        try {
          bc.postMessage({ type: 'bc_hello', tempId, name: safeName });
          return;
        } catch {
          clearTimeout(fallbackTimer);
          try { bc.close(); } catch {}
        }
      }

      this.joinRoomViaWss(code, safeName, onStatus, onError, 0);
    }

    joinRoomViaWss(code, safeName, onStatus, onError, brokerIdx) {
      const bIdx = brokerIdx || 0;
      const brokerUrl = WSS_BROKERS[bIdx] || WSS_BROKERS[0];
      const tempId = 't' + Math.random().toString(36).slice(2, 10);

      if (onStatus) onStatus(`部屋「${code}」へ接続中...`);

      let settled = false;
      const clearTimers = () => {
        clearTimeout(joinTimeout);
        if (this.helloRetryTimer) {
          clearInterval(this.helloRetryTimer);
          this.helloRetryTimer = null;
        }
      };

      const joinTimeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          clearTimers();
          this.disconnect();
          if (onError) {
            onError(`部屋コード「${code}」のホストが見つかりません。コードやホストの状態を確認してください`);
          }
        }
      }, 10000);

      const mqtt = new TinyMqttWss(brokerUrl, {
        onConnect: () => {
          if (settled) return;
          if (onStatus) onStatus(`部屋「${code}」へ入室リクエスト送信中...`);
          mqtt.subscribe(this.topicToGuests(code));
          const sendHello = () => {
            if (settled || !mqtt.connected) return;
            mqtt.publish(this.topicToHost(code), { type: 'hello', tempId, name: safeName });
          };
          // Slight delay after SUBSCRIBE so broker registers subscription before host replies
          setTimeout(sendHello, 160);
          if (this.helloRetryTimer) clearInterval(this.helloRetryTimer);
          this.helloRetryTimer = setInterval(sendHello, 850);
        },
        onMessage: (topic, payloadStr) => {
          if (topic !== this.topicToGuests(code)) return;
          let msg;
          try {
            msg = JSON.parse(payloadStr);
          } catch {
            return;
          }
          if (!msg || typeof msg !== 'object') return;

          if (!settled && msg.type === 'error' && msg.tempId === tempId) {
            settled = true;
            clearTimers();
            this.disconnect();
            if (onError) onError(msg.message || '部屋に参加できませんでした');
            return;
          }

          if (!settled && msg.type === 'joined' && msg.tempId === tempId) {
            settled = true;
            clearTimers();
            this.mode = 'wss';
            this.connected = true;
            this.inRoom = true;
            this.roomId = msg.roomId || code;
            this.roomCode = msg.roomCode || code;
            this.roomName = msg.roomName || code;
            this.clientId = msg.clientId;
            this.hostId = msg.hostId || 'host';
            this.clearAllPeers();

            this.game.startGame(safeName, true);
            if (msg.initState && this.game.applyInitSyncData) {
              this.game.applyInitSyncData(msg.initState);
            }
            (msg.peers || []).forEach((pr) => {
              this.upsertPeer(pr.id, pr.name, pr.state);
            });
            if (this.game.ui) {
              this.game.ui.pushNotice(`部屋「${this.roomCode}」に合流しました！`, 'good');
              this.game.ui.renderNetStatus();
            }
            return;
          }

          if (!this.inRoom || this.mode !== 'wss') return;
          if (msg.excludeId && msg.excludeId === this.clientId) return;
          if (msg.targetId && msg.targetId !== this.clientId) return;
          if (msg.type === 'joined') return; // Ignore other guests' joined packets

          if (msg.type === 'host_closed') {
            const wasInRoom = this.inRoom;
            this.disconnect();
            if (wasInRoom && this.game.ui) {
              this.game.ui.pushNotice('ホストが部屋を閉じました（ソロへ移行）', 'warn');
              this.game.ui.renderNetStatus();
            }
            return;
          }

          this.handleMessage(msg, null, onError);
        },
        onError: () => {
          if (!settled) {
            settled = true;
            clearTimers();
            this.disconnect();
            if (bIdx + 1 < WSS_BROKERS.length) {
              this.joinRoomViaWss(code, safeName, onStatus, onError, bIdx + 1);
            } else if (onError) {
              onError('オンラインサーバーに接続できませんでした（ネット環境を確認してください）');
            }
          }
        },
        onClose: (wasConnected) => {
          if (wasConnected && this.inRoom && this.game.ui) {
            this.disconnect();
            this.game.ui.pushNotice('ホストとの接続が切れました（ソロへ移行）', 'warn');
            this.game.ui.renderNetStatus();
          }
        },
      });
      this.mqtt = mqtt;
    }

    // ============================================================
    // 2) Optional Dedicated WebSocket Server Mode
    // ============================================================
    connect(url, onConnected, onError) {
      this.disconnect();
      let cleanUrl = (url || '').trim();
      if (!cleanUrl) {
        if (onError) onError('サーバーURLを入力してください');
        return;
      }
      if (!cleanUrl.startsWith('ws://') && !cleanUrl.startsWith('wss://')) {
        cleanUrl = (location.protocol === 'https:' ? 'wss://' : 'ws://') + cleanUrl;
      }
      this.serverUrl = cleanUrl;

      try {
        this.ws = new WebSocket(cleanUrl);
      } catch {
        if (onError) onError('無効なWebSocket URLです');
        return;
      }

      let opened = false;
      this.ws.onopen = () => {
        opened = true;
        this.mode = 'ws';
        this.connected = true;
      };

      this.ws.onmessage = (ev) => {
        let msg;
        try {
          msg = JSON.parse(ev.data);
        } catch {
          return;
        }
        this.handleMessage(msg, onConnected, onError);
      };

      this.ws.onerror = () => {
        if (!opened && onError) {
          onError('サーバーに接続できませんでした（URLや起動状態を確認してください）');
        }
      };

      this.ws.onclose = () => {
        const wasInRoom = this.inRoom;
        this.connected = false;
        this.inRoom = false;
        this.mode = null;
        this.clearAllPeers();
        if (wasInRoom && this.game.ui) {
          this.game.ui.pushNotice('オンラインサーバーから切断されました（ソロへ移行）', 'warn');
          this.game.ui.renderNetStatus();
        }
      };
    }

    disconnect() {
      if (this.helloRetryTimer) {
        clearInterval(this.helloRetryTimer);
        this.helloRetryTimer = null;
      }
      if (this.mqtt) {
        try {
          if (this.mqtt.connected && this.roomCode) {
            if (this.isHost() && this.inRoom) {
              this.mqtt.publish(this.topicToGuests(this.roomCode), { type: 'host_closed' });
            } else if (this.clientId && this.inRoom) {
              this.mqtt.publish(this.topicToHost(this.roomCode), {
                type: 'leave',
                clientId: this.clientId,
              });
            }
          }
          this.mqtt.close();
        } catch {}
        this.mqtt = null;
      }
      this.wssGuests.clear();
      this.seenTempIds.clear();

      if (this.bc) {
        try {
          if (this.mode === 'bc' && this.clientId) {
            this.bc.postMessage({ type: 'bc_leave', clientId: this.clientId });
          } else if (this.isHost() && this.inRoom) {
            this.bc.postMessage({ type: 'bc_host_closed' });
          }
          this.bc.close();
        } catch {}
        this.bc = null;
      }
      this.bcGuests.clear();

      if (this.ws) {
        try {
          this.ws.close();
        } catch {}
        this.ws = null;
      }

      this.mode = null;
      this.connected = false;
      this.inRoom = false;
      this.roomId = null;
      this.roomName = '';
      this.roomCode = '';
      this.hostId = null;
      this.actionQueue = [];
      this._lastSentStateKey = '';
      this.clearAllPeers();
    }

    send(obj, skipIfCongested) {
      if (this.mode === 'ws') {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          if (skipIfCongested && this.ws.bufferedAmount > 12288) return;
          this.ws.send(JSON.stringify(obj));
        }
        return;
      }

      if (this.mode === 'bc' && this.bc) {
        try {
          if (obj.type === 'player_state') {
            this.bc.postMessage({ type: 'bc_player_state', clientId: this.clientId, state: obj.state });
          } else if (obj.type === 'action') {
            this.bc.postMessage({
              type: 'bc_action',
              clientId: this.clientId,
              action: obj.action,
              payload: obj.payload,
            });
          } else if (obj.type === 'action_batch') {
            this.bc.postMessage({
              type: 'bc_action_batch',
              clientId: this.clientId,
              items: obj.items,
            });
          }
        } catch {}
        return;
      }

      if (this.mode === 'wss' && this.mqtt && this.mqtt.connected && this.roomCode) {
        if (this.isHost()) {
          if (obj.type === 'player_state') {
            this.broadcastToGuests({
              type: 'peer_state',
              id: 'host',
              name: this.game.playerName,
              state: obj.state,
            }, null, !!skipIfCongested);
          } else if (obj.type === 'action') {
            this.broadcastToGuests({
              type: 'action',
              from: 'host',
              action: obj.action,
              payload: obj.payload,
            }, null, !!skipIfCongested);
          } else if (obj.type === 'action_batch') {
            this.broadcastToGuests({
              type: 'action_batch',
              from: 'host',
              items: obj.items,
            }, null, !!skipIfCongested);
          } else {
            this.broadcastToGuests(obj, null, !!skipIfCongested);
          }
        } else {
          const out = Object.assign({ clientId: this.clientId }, obj);
          this.mqtt.publish(this.topicToHost(this.roomCode), out, !!skipIfCongested);
        }
      }
    }

    joinRoom(roomId, callsign) {
      if (!this.connected || this.mode !== 'ws') return;
      this.send({
        type: 'join_room',
        roomId,
        name: (callsign || '兵士').trim() || '兵士',
      });
    }

    sendAction(action, payload) {
      if (!this.isOnline()) return;
      // Batch high-frequency combat actions (tracers & zombie hits) to prevent MQTT/WS flooding!
      if (action === 'tracer' || action === 'damage_zombie') {
        if (action === 'damage_zombie' && payload && payload.id) {
          // Coalesce multiple hits on the same zombie (e.g. shotgun pellets!) into one message
          for (let i = this.actionQueue.length - 1; i >= 0; i--) {
            const q = this.actionQueue[i];
            if (q.a === 'damage_zombie' && q.p && q.p.id === payload.id) {
              q.p.amount += payload.amount;
              q.p.kx = +((q.p.kx || 0) + (payload.kx || 0)).toFixed(2);
              q.p.kz = +((q.p.kz || 0) + (payload.kz || 0)).toFixed(2);
              return;
            }
          }
        }
        // Round tracer coordinates to 1 decimal place to shrink payload
        const compactPayload =
          action === 'tracer' && payload
            ? {
                fx: +payload.fx.toFixed(1),
                fz: +payload.fz.toFixed(1),
                tx: +payload.tx.toFixed(1),
                tz: +payload.tz.toFixed(1),
                weaponId: payload.weaponId,
              }
            : payload;
        this.actionQueue.push({ a: action, p: compactPayload });
        return;
      }
      this.send({ type: 'action', action, payload });
    }

    flushActionQueue() {
      if (this.actionQueue.length === 0) return;
      if (!this.isOnline()) {
        this.actionQueue.length = 0;
        return;
      }
      if (this.actionQueue.length === 1) {
        const only = this.actionQueue[0];
        this.actionQueue.length = 0;
        this.send({ type: 'action', action: only.a, payload: only.p }, only.a === 'tracer');
        return;
      }
      const items = this.actionQueue.slice(0, 24);
      this.actionQueue.length = 0;
      this.send({ type: 'action_batch', items });
    }

    handleMessage(msg, onConnected, onError) {
      if (msg.type === 'welcome') {
        this.clientId = msg.clientId;
        this.rooms = msg.rooms || [];
        if (onConnected) onConnected(this.rooms);
        if (this.game.ui) this.game.ui.renderRoomList(this.rooms);
        return;
      }

      if (msg.type === 'room_list') {
        this.rooms = msg.rooms || [];
        if (this.game.ui) this.game.ui.renderRoomList(this.rooms);
        return;
      }

      if (msg.type === 'error') {
        if (onError) onError(msg.message);
        if (this.game.ui) this.game.ui.pushNotice(msg.message, 'warn');
        return;
      }

      if (msg.type === 'joined') {
        this.inRoom = true;
        this.roomId = msg.roomId;
        this.roomName = msg.roomName;
        this.roomCode = msg.roomCode || msg.roomId;
        this.hostId = msg.hostId;
        this.clearAllPeers();
        const callsign = document.getElementById('callsign-input')
          ? document.getElementById('callsign-input').value
          : '兵士';
        this.game.startGame(callsign, true);
        (msg.peers || []).forEach((p) => {
          this.upsertPeer(p.id, p.name, p.state);
        });
        this.game.ui.pushNotice(
          `部屋「${this.roomName}」に参戦した（${this.isHost() ? 'ホスト' : 'ゲスト'}）`,
          'good'
        );
        this.game.ui.renderNetStatus();
        return;
      }

      if (msg.type === 'host_changed') {
        this.hostId = msg.hostId;
        if (this.game.ui) {
          if (this.isHost()) {
            this.game.ui.pushNotice('あなたが部屋のホストを引き継ぎました', 'info');
          }
          this.game.ui.renderNetStatus();
        }
        return;
      }

      if (msg.type === 'peer_joined') {
        this.upsertPeer(msg.id, msg.name, null);
        if (this.game.ui) {
          this.game.ui.pushNotice(`${msg.name} が参戦した`, 'good');
          this.game.ui.renderNetStatus();
        }
        return;
      }

      if (msg.type === 'peer_left') {
        this.removePeer(msg.id);
        if (this.game.ui) {
          this.game.ui.pushNotice(`${msg.name} が離脱した`, 'warn');
          this.game.ui.renderNetStatus();
        }
        return;
      }

      if (msg.type === 'peer_state') {
        this.upsertPeer(msg.id, msg.name, msg.state);
        return;
      }

      if (msg.type === 'world_snapshot') {
        if (!this.isHost()) {
          // Queue latest snapshot so stale queued snapshots in the same frame are skipped!
          this.game.queueWorldSnapshot(msg.data);
        }
        return;
      }

      if (msg.type === 'action') {
        this.game.handleRemoteAction(msg.from, msg.action, msg.payload);
        return;
      }

      if (msg.type === 'action_batch' && Array.isArray(msg.items)) {
        for (let i = 0; i < msg.items.length; i++) {
          const it = msg.items[i];
          if (it) this.game.handleRemoteAction(msg.from, it.a, it.p);
        }
      }
    }

    upsertPeer(id, name, state) {
      const now = performance.now();
      let peer = this.peers.get(id);
      if (!peer) {
        const mesh = G.Voxels.createPlayerMesh(true); // Blue co-op ally uniform
        this.game.world.scene.add(mesh);

        const labelEl = document.createElement('div');
        labelEl.className = 'peer-name-tag';
        labelEl.textContent = name || '味方';
        const hud = document.getElementById('hud');
        if (hud) hud.appendChild(labelEl);

        peer = {
          id,
          name: name || '味方',
          x: state ? state.x : 0,
          y: state ? state.y || 0 : 0,
          z: state ? state.z : 6,
          yaw: state ? state.yaw : 0,
          targetX: state ? state.x : 0,
          targetY: state ? state.y || 0 : 0,
          targetZ: state ? state.z : 6,
          targetYaw: state ? state.yaw : 0,
          vx: 0,
          vz: 0,
          lastUpdateTime: now,
          hp: state && state.hp !== undefined ? state.hp : 100,
          maxHp: state && state.maxHp !== undefined ? state.maxHp : 100,
          downed: !!(state && state.downed),
          downedLeft: state ? state.downedLeft || 0 : 0,
          infected: !!(state && state.infected),
          infectedTimer: state ? state.infectedTimer || 0 : 0,
          respawning: !!(state && state.respawning),
          respawnLeft: state ? state.respawnLeft || 0 : 0,
          heldId: null,
          walkPhase: 0,
          _lastInfectedVisual: false,
          _lastLabelText: name || '味方',
          _lastLabelInfected: false,
          mesh,
          labelEl,
        };
        this.peers.set(id, peer);
      }
      if (state) {
        const dtSec = Math.max(0.02, Math.min(0.4, (now - peer.lastUpdateTime) / 1000));
        if (peer.lastUpdateTime > 0 && Math.hypot(state.x - peer.targetX, state.z - peer.targetZ) < 6) {
          const rawVx = (state.x - peer.targetX) / dtSec;
          const rawVz = (state.z - peer.targetZ) / dtSec;
          peer.vx = peer.vx * 0.35 + rawVx * 0.65;
          peer.vz = peer.vz * 0.35 + rawVz * 0.65;
        } else {
          peer.vx = 0;
          peer.vz = 0;
        }
        peer.lastUpdateTime = now;
        peer.targetX = state.x;
        peer.targetY = state.y || 0;
        peer.targetZ = state.z;
        peer.targetYaw = state.yaw;
        if (state.hp !== undefined) peer.hp = state.hp;
        if (state.maxHp !== undefined) peer.maxHp = state.maxHp;
        peer.downed = !!state.downed;
        peer.downedLeft = state.downedLeft || 0;
        peer.infected = !!state.infected;
        peer.infectedTimer = state.infectedTimer || 0;
        peer.respawning = !!state.respawning;
        peer.respawnLeft = state.respawnLeft || 0;
        peer.mesh.visible = !peer.respawning;

        // Only traverse 3D mesh materials when infection state actually changes!
        if (peer._lastInfectedVisual !== peer.infected) {
          peer._lastInfectedVisual = peer.infected;
          G.Voxels.setPlayerInfectedVisual(peer.mesh, peer.infected);
        }

        peer.mesh.userData.vestMesh.visible = !!state.hasVest;
        peer.mesh.userData.helmetGroup.visible = !!state.hasHelmet;
        peer.mesh.userData.cap.visible = !state.hasHelmet;
        peer.mesh.userData.brim.visible = !state.hasHelmet;
        peer.mesh.userData.headlamp.visible = !!state.hasHelmetLight;
        if (peer.heldId !== state.heldId) {
          peer.heldId = state.heldId;
          G.Voxels.updatePlayerHeldMesh(
            peer.mesh,
            state.heldId ? { id: state.heldId, attachments: state.atts || {} } : null
          );
        }
        if (peer.labelEl) {
          if (peer._lastLabelInfected !== peer.infected) {
            peer._lastLabelInfected = peer.infected;
            peer.labelEl.classList.toggle('infected', peer.infected);
          }
          const nextText = peer.respawning
            ? `${peer.name}（復活待ち ${peer.respawnLeft}s）`
            : peer.downed
              ? `✚ ダウン中 ${peer.name} (${peer.downedLeft}s) [E]蘇生`
              : peer.infected
                ? `☣ 感染中 ${peer.name} (${peer.infectedTimer}s)`
                : peer.name;
          if (peer._lastLabelText !== nextText) {
            peer._lastLabelText = nextText;
            peer.labelEl.textContent = nextText;
          }
        }
      }
    }

    removePeer(id) {
      const peer = this.peers.get(id);
      if (!peer) return;
      this.game.world.scene.remove(peer.mesh);
      if (peer.labelEl && peer.labelEl.parentNode) {
        peer.labelEl.parentNode.removeChild(peer.labelEl);
      }
      this.peers.delete(id);
    }

    clearAllPeers() {
      for (const id of Array.from(this.peers.keys())) {
        this.removePeer(id);
      }
    }

    update(dt) {
      const online = this.isOnline();
      if (!online && this.peers.size === 0) return;

      // 0) Flush batched high-frequency combat actions every 32ms
      if (online) {
        this.actionFlushTimer -= dt;
        if (this.actionFlushTimer <= 0) {
          this.actionFlushTimer = 0.032;
          this.flushActionQueue();
        }

        // 1) Send own player state (~18Hz for WSS, ~30Hz for BC/WS), skipping unchanged idle frames
        this.stateSendTimer -= dt;
        this._idleStateTimer -= dt;
        if (this.stateSendTimer <= 0) {
          this.stateSendTimer = this.mode === 'wss' ? 0.055 : 0.033;
          const p = this.game.player;
          const sel = this.game.inv.getSelectedItem();
          const st = {
            x: +p.x.toFixed(2),
            y: +(p.y || 0).toFixed(2),
            z: +p.z.toFixed(2),
            yaw: +p.yaw.toFixed(2),
            hp: Math.ceil(p.hp),
            maxHp: Math.ceil(p.maxHp || 100),
            downed: !!p.downed,
            downedLeft: Math.ceil(p.downedTimer || 0),
            infected: !!p.infected,
            infectedTimer: Math.ceil(p.infectedTimer || 0),
            respawning: (p.deadRespawnTimer || 0) > 0,
            respawnLeft: Math.ceil(p.deadRespawnTimer || 0),
            heldId: sel ? sel.id : null,
            atts: sel && sel.attachments ? sel.attachments : null,
            hasHelmet: !!this.game.inv.equip.head,
            hasHelmetLight: this.game.inv.hasHelmetLight(),
            hasVest: !!this.game.inv.equip.body,
          };
          const stateKey = `${st.x}|${st.y}|${st.z}|${st.yaw}|${st.hp}|${st.downed ? 1 : 0}|${st.infected ? 1 : 0}|${st.respawning ? 1 : 0}|${st.heldId || ''}|${st.hasHelmet ? 1 : 0}|${st.hasHelmetLight ? 1 : 0}|${st.hasVest ? 1 : 0}`;
          if (stateKey !== this._lastSentStateKey || this._idleStateTimer <= 0) {
            this._lastSentStateKey = stateKey;
            this._idleStateTimer = 1.0; // Heartbeat every 1s even when standing still
            this.send({ type: 'player_state', state: st }, true);
          }
        }

        // 2) Host sends compact authoritative world snapshot (~18Hz WSS, ~30Hz BC/WS) & sweeps timed-out guests
        if (this.isHost()) {
          this.snapshotSendTimer -= dt;
          if (this.snapshotSendTimer <= 0) {
            this.snapshotSendTimer = this.mode === 'wss' ? 0.055 : 0.033;
            this.send(
              {
                type: 'world_snapshot',
                data: this.game.buildWorldSnapshot(),
              },
              true
            );
          }

          this.guestSweepTimer -= dt;
          if (this.guestSweepTimer <= 0) {
            this.guestSweepTimer = 3.0;
            const now = performance.now();
            for (const [cid, entry] of this.wssGuests.entries()) {
              if (now - entry.lastSeen > 15000) {
                this.wssGuests.delete(cid);
                this.removePeer(cid);
                this.broadcastToGuests({ type: 'peer_left', id: cid, name: entry.name });
                if (this.game.ui) {
                  this.game.ui.pushNotice(`${entry.name} の接続が切れました`, 'warn');
                  this.game.ui.renderNetStatus();
                }
              }
            }
          }
        }
      }

      // 3) Smooth dead-reckoning + exponential interpolation + shortest-angle yaw lerp for peers
      const cam = this.game.world.camera;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const tmpV = this._tmpV;
      const now = performance.now();
      const lerpAlpha = 1 - Math.exp(-18 * dt);
      const yawAlpha = 1 - Math.exp(-20 * dt);

      for (const peer of this.peers.values()) {
        if (peer.respawning) {
          peer.mesh.visible = false;
          if (peer.labelEl) peer.labelEl.style.display = 'none';
          continue;
        }
        peer.mesh.visible = true;

        // Predict forward slightly using observed velocity (capped at 120ms to avoid overshoot)
        const sinceSec = Math.min(0.12, Math.max(0, (now - (peer.lastUpdateTime || now)) / 1000));
        const predX = peer.targetX + (peer.vx || 0) * sinceSec;
        const predZ = peer.targetZ + (peer.vz || 0) * sinceSec;

        const prevX = peer.x;
        const prevZ = peer.z;
        const snapDist = Math.hypot(predX - peer.x, predZ - peer.z);
        if (snapDist > 6.5) {
          peer.x = predX;
          peer.z = predZ;
        } else {
          peer.x += (predX - peer.x) * lerpAlpha;
          peer.z += (predZ - peer.z) * lerpAlpha;
        }

        // Shortest-angle yaw interpolation
        let dyaw = peer.targetYaw - peer.yaw;
        while (dyaw > Math.PI) dyaw -= Math.PI * 2;
        while (dyaw < -Math.PI) dyaw += Math.PI * 2;
        peer.yaw += dyaw * yawAlpha;

        peer.y = (peer.y || 0) + ((peer.targetY || 0) - (peer.y || 0)) * lerpAlpha;
        peer.mesh.position.set(peer.x, peer.downed ? (peer.y || 0) - 0.45 : (peer.y || 0), peer.z);
        peer.mesh.rotation.y = peer.yaw;
        peer.mesh.rotation.x = peer.downed ? 1.15 : 0;

        const frameSpeed = Math.hypot(peer.x - prevX, peer.z - prevZ) / Math.max(0.001, dt);
        if (frameSpeed > 0.35) {
          peer.walkPhase += dt * Math.min(16, frameSpeed * 2.1);
          const sw = Math.sin(peer.walkPhase) * 0.45;
          peer.mesh.userData.legL.rotation.x = sw;
          peer.mesh.userData.legR.rotation.x = -sw;
        } else {
          peer.mesh.userData.legL.rotation.x *= 0.8;
          peer.mesh.userData.legR.rotation.x *= 0.8;
        }

        // Project overhead nameplate
        tmpV.set(peer.x, (peer.y || 0) + 2.35, peer.z).project(cam);
        if (tmpV.z < 1) {
          peer.labelEl.style.display = 'block';
          peer.labelEl.style.left = (tmpV.x * 0.5 + 0.5) * w + 'px';
          peer.labelEl.style.top = (-tmpV.y * 0.5 + 0.5) * h + 'px';
        } else {
          peer.labelEl.style.display = 'none';
        }
      }
    }
  }

  G.NetManager = NetManager;
})(window.Game);
