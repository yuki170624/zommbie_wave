// ============================================================
// VOXEL BARRACK DEFENSE - Online Co-op Network Manager
// Supports:
//  1) Serverless Room-Code Co-op via WebRTC P2P (PeerJS) - Host gets random code, friends enter code to join!
//  2) Optional Dedicated WebSocket Server (server/server.js)
// ============================================================
window.Game = window.Game || {};

(function (G) {
  'use strict';

  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const PEER_PREFIX = 'vbd26-';
  const MAX_PLAYERS = 8;

  const PEER_CONFIG = {
    debug: 0,
    config: {
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
        { urls: 'stun:stun3.l.google.com:19302' },
      ],
    },
  };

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
    // Convert full-width alphanumeric to half-width, remove spaces/hyphens/labels, uppercase
    const half = String(raw).replace(/[Ａ-Ｚａ-ｚ０-９]/g, (ch) =>
      String.fromCharCode(ch.charCodeAt(0) - 0xfee0)
    );
    const cleaned = half.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
    // If user accidentally pasted e.g. "CODEK7M4P2", prefer trailing 6 chars when > 6
    return cleaned.length > 6 ? cleaned.slice(-6) : cleaned;
  }

  class NetManager {
    constructor(game) {
      this.game = game;
      this.mode = null; // null | 'p2p' | 'bc' | 'ws'
      this.ws = null;
      this.peer = null; // PeerJS instance
      this.bc = null; // BroadcastChannel for instant same-browser multi-tab co-op!
      this.bcGuests = new Map(); // host only: clientId -> { id, name, state, lastSeen }
      this.hostConns = new Map(); // host only: clientId -> { conn, id, name, state }
      this.guestConn = null; // guest only: DataConnection to host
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
      this.peers = new Map(); // id -> { id, name, x, z, yaw, targetX, targetZ, targetYaw, mesh, labelEl, heldId, walkPhase }
      this.stateSendTimer = 0;
      this.snapshotSendTimer = 0;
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

    // ============================================================
    // 1) Serverless Room-Code Co-op (WebRTC P2P via PeerJS)
    // ============================================================
    createRoomByCode(callsign, onStatus, onError, attempt, useSave) {
      const tries = attempt || 0;
      this.disconnect();

      if (typeof window.Peer !== 'function') {
        if (onError) onError('オンライン通信ライブラリ(PeerJS)の読み込みに失敗しました');
        return;
      }

      const safeName = (callsign || '兵士').trim().slice(0, 14) || '兵士';
      const code = generateRoomCode(6);
      const peerId = PEER_PREFIX + code;

      if (onStatus) onStatus('部屋コードを発行中...');

      let settled = false;
      const peer = new window.Peer(peerId, PEER_CONFIG);
      this.peer = peer;

      const openTimeout = setTimeout(() => {
        if (!settled) {
          settled = true;
          this.disconnect();
          if (onError) {
            onError('部屋の作成がタイムアウトしました。ネット接続を確認してください');
          }
        }
      }, 12000);

      peer.on('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(openTimeout);

        this.mode = 'p2p';
        this.connected = true;
        this.inRoom = true;
        this.roomId = code;
        this.roomCode = code;
        this.roomName = code;
        this.clientId = 'host';
        this.hostId = 'host';
        this.clearAllPeers();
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
      });

      peer.on('connection', (conn) => {
        this.handleHostIncomingConn(conn);
      });

      peer.on('error', (err) => {
        clearTimeout(openTimeout);
        if (!settled) {
          settled = true;
          if (err && err.type === 'unavailable-id' && tries < 3) {
            this.createRoomByCode(callsign, onStatus, onError, tries + 1, useSave);
            return;
          }
          this.disconnect();
          if (onError) {
            onError('部屋の作成に失敗しました（ネットワーク接続を確認してください）');
          }
        } else if (this.game.ui) {
          this.game.ui.pushNotice('通信エラーが発生しました', 'warn');
        }
      });

      peer.on('disconnected', () => {
        // Attempt gentle reconnect to signaling server so new friends can still join
        if (this.peer && !this.peer.destroyed) {
          try {
            this.peer.reconnect();
          } catch {}
        }
      });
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
            z: +p.z.toFixed(2),
            yaw: +p.yaw.toFixed(2),
            hp: Math.ceil(p.hp),
            maxHp: Math.ceil(p.maxHp || 100),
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
      for (const [cid, entry] of this.hostConns.entries()) {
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
          if (this.hostConns.size + this.bcGuests.size + 1 >= MAX_PLAYERS) {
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

    handleHostIncomingConn(conn) {
      if (!conn) return;
      let guestId = null;

      conn.on('open', () => {
        try {
          conn.send({ type: 'host_ready' });
        } catch {}
      });

      conn.on('data', (msg) => {
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'hello') {
          // Ignore duplicate hello retries once guest is already registered!
          if (guestId) return;
          if (this.hostConns.size + this.bcGuests.size + 1 >= MAX_PLAYERS) {
            try {
              conn.send({ type: 'error', message: '部屋が満員です（最大8人）' });
              setTimeout(() => conn.close(), 200);
            } catch {}
            return;
          }

          guestId = 'g' + this.nextGuestSeq++;
          const gName = String(msg.name || '兵士').trim().slice(0, 14) || '兵士';
          this.hostConns.set(guestId, { conn, id: guestId, name: gName, state: null });

          const existingPeers = this.buildHostPeersList(guestId);

          // Send welcome/joined + initial world structures & chest sync to new guest
          try {
            conn.send({
              type: 'joined',
              roomId: this.roomCode,
              roomName: this.roomCode,
              roomCode: this.roomCode,
              clientId: guestId,
              hostId: 'host',
              peers: existingPeers,
              initState: this.game.buildInitSyncData ? this.game.buildInitSyncData() : null,
            });
            conn.send({
              type: 'world_snapshot',
              data: this.game.buildWorldSnapshot(),
            });
          } catch {}

          // Spawn ally on host screen & notify other guests
          this.upsertPeer(guestId, gName, null);
          this.broadcastToGuests({ type: 'peer_joined', id: guestId, name: gName }, guestId);
          if (this.game.ui) {
            this.game.ui.pushNotice(`${gName} が部屋に参加した！`, 'good');
            this.game.ui.renderNetStatus();
          }
          return;
        }

        if (!guestId) return;

        if (msg.type === 'player_state') {
          const entry = this.hostConns.get(guestId);
          if (entry) entry.state = msg.state;
          const gName = entry ? entry.name : '味方';
          this.upsertPeer(guestId, gName, msg.state);
          this.broadcastToGuests(
            { type: 'peer_state', id: guestId, name: gName, state: msg.state },
            guestId
          );
          return;
        }

        if (msg.type === 'action') {
          this.game.handleRemoteAction(guestId, msg.action, msg.payload);
          this.broadcastToGuests(
            { type: 'action', from: guestId, action: msg.action, payload: msg.payload },
            guestId
          );
        }
      });

      const onDrop = () => {
        if (!guestId) return;
        const entry = this.hostConns.get(guestId);
        if (!entry) return;
        this.hostConns.delete(guestId);
        this.removePeer(guestId);
        this.broadcastToGuests({ type: 'peer_left', id: guestId, name: entry.name });
        if (this.game.ui) {
          this.game.ui.pushNotice(`${entry.name} が離脱した`, 'warn');
          this.game.ui.renderNetStatus();
        }
      };

      conn.on('close', onDrop);
      conn.on('error', onDrop);
    }

    broadcastToGuests(obj, excludeId) {
      for (const [cid, entry] of this.hostConns.entries()) {
        if (excludeId && cid === excludeId) continue;
        if (entry.conn && entry.conn.open) {
          try {
            entry.conn.send(obj);
          } catch {}
        }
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

      // Step 1) Instant same-browser BroadcastChannel probe (0.05s join even if host tab is in background!)
      if (typeof BroadcastChannel === 'function') {
        const tempId = 't' + Math.random().toString(36).slice(2, 10);
        const bc = new BroadcastChannel('vbd26-room-' + code);
        let bcSettled = false;

        const fallbackTimer = setTimeout(() => {
          if (bcSettled) return;
          bcSettled = true;
          try { bc.close(); } catch {}
          this.joinRoomViaPeerJS(code, safeName, onStatus, onError);
        }, 380);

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

      this.joinRoomViaPeerJS(code, safeName, onStatus, onError);
    }

    joinRoomViaPeerJS(code, safeName, onStatus, onError) {
      if (typeof window.Peer !== 'function') {
        if (onError) onError('オンライン通信ライブラリ(PeerJS)の読み込みに失敗しました');
        return;
      }

      if (onStatus) onStatus(`部屋「${code}」へ接続中...`);

      let settled = false;
      const peer = new window.Peer(undefined, PEER_CONFIG);
      this.peer = peer;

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
            onError(`部屋「${code}」に接続できませんでした。コードやホストの状態を確認してください`);
          }
        }
      }, 18000);

      peer.on('open', () => {
        if (settled) return;
        if (onStatus) onStatus(`ホスト「${code}」へデータ接続中...`);
        const conn = peer.connect(PEER_PREFIX + code, { reliable: true });
        this.guestConn = conn;

        const sendHello = () => {
          if (settled || !conn || !conn.open) return;
          try {
            conn.send({ type: 'hello', name: safeName });
          } catch {}
        };

        conn.on('open', () => {
          if (settled) return;
          if (onStatus) onStatus(`部屋「${code}」へ入室処理中...`);
          sendHello();
          if (this.helloRetryTimer) clearInterval(this.helloRetryTimer);
          this.helloRetryTimer = setInterval(sendHello, 700);
        });

        conn.on('data', (msg) => {
          if (!msg || typeof msg !== 'object') return;
          if (msg.type === 'host_ready') {
            sendHello();
            return;
          }
          if (msg.type === 'error') {
            if (!settled) {
              settled = true;
              clearTimers();
              this.disconnect();
              if (onError) onError(msg.message || '部屋に参加できませんでした');
            }
            return;
          }
          if (msg.type === 'joined') {
            settled = true;
            clearTimers();
            this.mode = 'p2p';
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

          // Standard gameplay sync messages from host
          this.handleMessage(msg, null, onError);
        });

        conn.on('close', () => {
          if (!settled) {
            settled = true;
            clearTimers();
            this.disconnect();
            if (onError) onError(`部屋「${code}」が見つからないか、閉じられています`);
            return;
          }
          const wasInRoom = this.inRoom;
          this.disconnect();
          if (wasInRoom && this.game.ui) {
            this.game.ui.pushNotice('ホストとの接続が切れました（ソロへ移行）', 'warn');
            this.game.ui.renderNetStatus();
          }
        });

        conn.on('error', () => {
          if (!settled) {
            settled = true;
            clearTimers();
            this.disconnect();
            if (onError) onError(`部屋「${code}」への接続に失敗しました`);
          }
        });
      });

      peer.on('error', (err) => {
        if (!settled) {
          settled = true;
          clearTimers();
          this.disconnect();
          if (err && err.type === 'peer-unavailable') {
            if (onError) onError(`部屋コード「${code}」が見つかりません。コードを確認してください`);
          } else if (onError) {
            onError('オンライン接続に失敗しました（ネット環境を確認してください）');
          }
        }
      });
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
      } catch (err) {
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
      if (this.guestConn) {
        try {
          this.guestConn.close();
        } catch {}
        this.guestConn = null;
      }
      for (const entry of this.hostConns.values()) {
        try {
          entry.conn.close();
        } catch {}
      }
      this.hostConns.clear();
      if (this.peer) {
        try {
          this.peer.destroy();
        } catch {}
        this.peer = null;
      }
      this.mode = null;
      this.connected = false;
      this.inRoom = false;
      this.roomId = null;
      this.roomName = '';
      this.roomCode = '';
      this.hostId = null;
      this.clearAllPeers();
    }

    send(obj) {
      if (this.mode === 'ws') {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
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
          }
        } catch {}
        return;
      }

      if (this.mode === 'p2p') {
        if (this.isHost()) {
          if (obj.type === 'player_state') {
            this.broadcastToGuests({
              type: 'peer_state',
              id: 'host',
              name: this.game.playerName,
              state: obj.state,
            });
          } else if (obj.type === 'action') {
            this.broadcastToGuests({
              type: 'action',
              from: 'host',
              action: obj.action,
              payload: obj.payload,
            });
          } else {
            this.broadcastToGuests(obj);
          }
        } else if (this.guestConn && this.guestConn.open) {
          try {
            this.guestConn.send(obj);
          } catch {}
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
      this.send({ type: 'action', action, payload });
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
          this.game.applyWorldSnapshot(msg.data);
        }
        return;
      }

      if (msg.type === 'action') {
        this.game.handleRemoteAction(msg.from, msg.action, msg.payload);
      }
    }

    upsertPeer(id, name, state) {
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
          z: state ? state.z : 6,
          yaw: state ? state.yaw : 0,
          targetX: state ? state.x : 0,
          targetZ: state ? state.z : 6,
          targetYaw: state ? state.yaw : 0,
          hp: state && state.hp !== undefined ? state.hp : 100,
          maxHp: state && state.maxHp !== undefined ? state.maxHp : 100,
          infected: !!(state && state.infected),
          infectedTimer: state ? state.infectedTimer || 0 : 0,
          respawning: !!(state && state.respawning),
          respawnLeft: state ? state.respawnLeft || 0 : 0,
          heldId: null,
          walkPhase: 0,
          mesh,
          labelEl,
        };
        this.peers.set(id, peer);
      }
      if (state) {
        peer.targetX = state.x;
        peer.targetZ = state.z;
        peer.targetYaw = state.yaw;
        if (state.hp !== undefined) peer.hp = state.hp;
        if (state.maxHp !== undefined) peer.maxHp = state.maxHp;
        peer.infected = !!state.infected;
        peer.infectedTimer = state.infectedTimer || 0;
        peer.respawning = !!state.respawning;
        peer.respawnLeft = state.respawnLeft || 0;
        peer.mesh.visible = !peer.respawning;
        G.Voxels.setPlayerInfectedVisual(peer.mesh, peer.infected);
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
          peer.labelEl.classList.toggle('infected', peer.infected);
          if (peer.respawning) {
            peer.labelEl.textContent = `${peer.name}（復活待ち ${peer.respawnLeft}s）`;
          } else if (peer.infected) {
            peer.labelEl.textContent = `☣ 感染中 ${peer.name} (${peer.infectedTimer}s)`;
          } else {
            peer.labelEl.textContent = peer.name;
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

      // 1) Send own player state at ~20Hz
      if (online) {
        this.stateSendTimer -= dt;
        if (this.stateSendTimer <= 0) {
          this.stateSendTimer = 0.05;
          const p = this.game.player;
          const sel = this.game.inv.getSelectedItem();
          this.send({
            type: 'player_state',
            state: {
              x: +p.x.toFixed(2),
              z: +p.z.toFixed(2),
              yaw: +p.yaw.toFixed(2),
              hp: Math.ceil(p.hp),
              maxHp: Math.ceil(p.maxHp || 100),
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
          });
        }

        // 2) Host sends authoritative world snapshot at ~12Hz
        if (this.isHost()) {
          this.snapshotSendTimer -= dt;
          if (this.snapshotSendTimer <= 0) {
            this.snapshotSendTimer = 0.085;
            this.send({
              type: 'world_snapshot',
              data: this.game.buildWorldSnapshot(),
            });
          }
        }
      }

      // 3) Interpolate peer meshes and project 3D overhead nameplates
      const cam = this.game.world.camera;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const tmpV = new THREE.Vector3();

      for (const peer of this.peers.values()) {
        if (peer.respawning) {
          peer.mesh.visible = false;
          if (peer.labelEl) peer.labelEl.style.display = 'none';
          continue;
        }
        peer.mesh.visible = true;
        const dx = peer.targetX - peer.x;
        const dz = peer.targetZ - peer.z;
        const moved = Math.hypot(dx, dz);
        peer.x += dx * Math.min(1, dt * 14);
        peer.z += dz * Math.min(1, dt * 14);
        peer.yaw = peer.targetYaw;
        peer.mesh.position.set(peer.x, 0, peer.z);
        peer.mesh.rotation.y = peer.yaw;

        if (moved > 0.04) {
          peer.walkPhase += dt * 12;
          const sw = Math.sin(peer.walkPhase) * 0.45;
          peer.mesh.userData.legL.rotation.x = sw;
          peer.mesh.userData.legR.rotation.x = -sw;
        } else {
          peer.mesh.userData.legL.rotation.x = 0;
          peer.mesh.userData.legR.rotation.x = 0;
        }

        // Project overhead nameplate
        tmpV.set(peer.x, 2.35, peer.z).project(cam);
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
