// ============================================================
// VOXEL BARRACK DEFENSE - Online Co-op WebSocket Client
// ============================================================
window.Game = window.Game || {};

(function (G) {
  'use strict';

  class NetManager {
    constructor(game) {
      this.game = game;
      this.ws = null;
      this.connected = false;
      this.inRoom = false;
      this.clientId = null;
      this.hostId = null;
      this.roomId = null;
      this.roomName = '';
      this.serverUrl = '';
      this.rooms = [];
      this.peers = new Map(); // id -> { id, name, x, z, yaw, targetX, targetZ, targetYaw, mesh, labelEl, heldId, walkPhase }
      this.stateSendTimer = 0;
      this.snapshotSendTimer = 0;
    }

    isOnline() {
      return this.connected && this.inRoom;
    }

    isHost() {
      return !this.isOnline() || this.clientId === this.hostId;
    }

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
        this.clearAllPeers();
        if (wasInRoom && this.game.ui) {
          this.game.ui.pushNotice('オンラインサーバーから切断されました（ソロへ移行）', 'warn');
          this.game.ui.renderNetStatus();
        }
      };
    }

    disconnect() {
      if (this.ws) {
        try {
          this.ws.close();
        } catch {}
        this.ws = null;
      }
      this.connected = false;
      this.inRoom = false;
      this.roomId = null;
      this.roomName = '';
      this.hostId = null;
      this.clearAllPeers();
    }

    send(obj) {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify(obj));
      }
    }

    joinRoom(roomId, callsign) {
      if (!this.connected) return;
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
        const mesh = G.Voxels.createPlayerMesh(true); // Blue co-op ally uniform like the video!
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
      if (!this.isOnline()) return;

      // 1) Send own player state at ~20Hz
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

      // 3) Interpolate peer meshes and project 3D overhead nameplates
      const cam = this.game.world.camera;
      const w = window.innerWidth;
      const h = window.innerHeight;
      const tmpV = new THREE.Vector3();

      for (const peer of this.peers.values()) {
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
