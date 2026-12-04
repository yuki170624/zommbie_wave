// ============================================================
// VOXEL BARRACK DEFENSE - Online Co-op WebSocket Server
// Supports rooms (アルファ / ブラボー / チャーリー), max 8 players per room,
// host-authoritative wave/zombie/house sync + static file hosting.
// Usage: cd server && npm install && npm start
// ============================================================
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

const PORT = parseInt(process.env.PORT || '8787', 10);
const CLIENT_ROOT = path.resolve(__dirname, '..');
const MAX_PLAYERS_PER_ROOM = 8;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// Predefined rooms matching the video's room list
const ROOM_DEFS = [
  { id: 'alpha', name: 'アルファ' },
  { id: 'bravo', name: 'ブラボー' },
  { id: 'charlie', name: 'チャーリー' },
];

const rooms = new Map();
for (const r of ROOM_DEFS) {
  rooms.set(r.id, {
    id: r.id,
    name: r.name,
    hostId: null,
    clients: new Map(), // clientId -> { ws, id, name, state }
  });
}

let nextClientId = 1;

function send(ws, obj) {
  if (ws && ws.readyState === 1) {
    ws.send(JSON.stringify(obj));
  }
}

function getRoomListPayload() {
  return Array.from(rooms.values()).map((r) => ({
    id: r.id,
    name: r.name,
    count: r.clients.size,
    max: MAX_PLAYERS_PER_ROOM,
  }));
}

function broadcastRoomList(wss) {
  const payload = { type: 'room_list', rooms: getRoomListPayload() };
  wss.clients.forEach((ws) => {
    if (ws.readyState === 1 && !ws._roomId) {
      send(ws, payload);
    }
  });
}

function broadcastRoom(room, obj, excludeId, skipIfCongested) {
  const payload = JSON.stringify(obj);
  for (const [cid, client] of room.clients.entries()) {
    if (excludeId && cid === excludeId) continue;
    const ws = client.ws;
    if (ws && ws.readyState === 1) {
      if (skipIfCongested && ws.bufferedAmount > 16384) continue;
      ws.send(payload);
    }
  }
}

function assignHostIfNeeded(room) {
  if (room.hostId && room.clients.has(room.hostId)) return;
  const first = room.clients.keys().next();
  room.hostId = first.done ? null : first.value;
  if (room.hostId) {
    broadcastRoom(room, { type: 'host_changed', hostId: room.hostId });
  }
}

// HTTP server (serves client files too so a single Render/Fly/VPS service can host everything)
const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: getRoomListPayload() }));
    return;
  }

  let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
  // Prevent directory traversal or serving server/ directly
  const fullPath = path.resolve(CLIENT_ROOT, rel);
  if (!fullPath.startsWith(CLIENT_ROOT) || rel.startsWith('server/')) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  fs.readFile(fullPath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    });
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, perMessageDeflate: false });

wss.on('connection', (ws, req) => {
  // Disable TCP Nagle algorithm so small real-time game packets send immediately!
  if (req && req.socket && typeof req.socket.setNoDelay === 'function') {
    req.socket.setNoDelay(true);
  }
  const clientId = 'p' + nextClientId++;
  ws._clientId = clientId;
  ws._roomId = null;

  send(ws, {
    type: 'welcome',
    clientId,
    rooms: getRoomListPayload(),
  });

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (msg.type === 'list_rooms') {
      send(ws, { type: 'room_list', rooms: getRoomListPayload() });
      return;
    }

    if (msg.type === 'join_room') {
      const room = rooms.get(msg.roomId);
      if (!room) {
        send(ws, { type: 'error', message: '指定された部屋が見つかりません' });
        return;
      }
      if (room.clients.size >= MAX_PLAYERS_PER_ROOM) {
        send(ws, { type: 'error', message: '部屋が満員です' });
        return;
      }

      // Leave previous room if any
      if (ws._roomId) leaveCurrentRoom(ws);

      const safeName = String(msg.name || '兵士').trim().slice(0, 14) || '兵士';
      ws._roomId = room.id;
      room.clients.set(clientId, {
        ws,
        id: clientId,
        name: safeName,
        state: null,
      });

      if (!room.hostId) {
        room.hostId = clientId;
      }

      const peers = [];
      for (const [cid, c] of room.clients.entries()) {
        if (cid !== clientId) {
          peers.push({ id: cid, name: c.name, state: c.state });
        }
      }

      send(ws, {
        type: 'joined',
        roomId: room.id,
        roomName: room.name,
        clientId,
        hostId: room.hostId,
        peers,
      });

      broadcastRoom(
        room,
        { type: 'peer_joined', id: clientId, name: safeName },
        clientId
      );
      broadcastRoomList(wss);
      return;
    }

    // In-room messages
    const room = ws._roomId ? rooms.get(ws._roomId) : null;
    if (!room) return;

    if (msg.type === 'player_state') {
      const entry = room.clients.get(clientId);
      if (entry) entry.state = msg.state;
      broadcastRoom(
        room,
        { type: 'peer_state', id: clientId, name: entry ? entry.name : '兵士', state: msg.state },
        clientId,
        true
      );
      return;
    }

    if (msg.type === 'world_snapshot') {
      // Only current host broadcasts authoritative world snapshot
      if (room.hostId !== clientId) return;
      broadcastRoom(room, { type: 'world_snapshot', data: msg.data }, clientId, true);
      return;
    }

    // Relayed gameplay events (shoot tracers, damage_zombie, place_structure, house_upgrade, house_repair, chest_sync, harvest_hit, pickup_drop)
    if (msg.type === 'action') {
      broadcastRoom(
        room,
        { type: 'action', from: clientId, action: msg.action, payload: msg.payload },
        clientId
      );
      return;
    }

    if (msg.type === 'action_batch' && Array.isArray(msg.items)) {
      broadcastRoom(
        room,
        { type: 'action_batch', from: clientId, items: msg.items },
        clientId
      );
    }
  });

  function leaveCurrentRoom(socket) {
    if (!socket._roomId) return;
    const room = rooms.get(socket._roomId);
    socket._roomId = null;
    if (!room) return;
    const entry = room.clients.get(socket._clientId);
    room.clients.delete(socket._clientId);
    broadcastRoom(room, {
      type: 'peer_left',
      id: socket._clientId,
      name: entry ? entry.name : '兵士',
    });
    assignHostIfNeeded(room);
    broadcastRoomList(wss);
  }

  ws.on('close', () => {
    leaveCurrentRoom(ws);
  });
});

server.listen(PORT, () => {
  console.log(`[Voxel Barrack Defense] Online Server running on http://localhost:${PORT} (WebSocket ws://localhost:${PORT})`);
});
