import http from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import type { PlayerColor } from '../src/types/chess';
import type { ClientMessage, OnlineRoomSnapshot, ServerMessage } from '../src/types/online';
import { RoomManager, type ActionResult } from './roomManager';

interface ClientMeta {
  roomCode: string | null;
  color: PlayerColor | null;
  seatToken: string | null;
  isAlive: boolean;
}

const PORT = Number.parseInt(process.env.PORT ?? '8787', 10) || 8787;
const HOST = process.env.HOST ?? '0.0.0.0';

const roomManager = new RoomManager();
const roomSockets = new Map<string, Set<WebSocket>>();
const clientMeta = new WeakMap<WebSocket, ClientMeta>();

function send(ws: WebSocket, msg: ServerMessage): void {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function attachSocketToRoom(ws: WebSocket, roomCode: string): void {
  let set = roomSockets.get(roomCode);
  if (!set) {
    set = new Set<WebSocket>();
    roomSockets.set(roomCode, set);
  }
  set.add(ws);
}

function detachSocketFromRoom(ws: WebSocket): void {
  const meta = clientMeta.get(ws);
  if (!meta?.roomCode || !meta.color) return;

  const { roomCode, color } = meta;
  const set = roomSockets.get(roomCode);
  if (set) {
    set.delete(ws);
    if (set.size === 0) {
      roomSockets.delete(roomCode);
    }
  }

  meta.roomCode = null;
  meta.color = null;
  meta.seatToken = null;

  const updatedState = roomManager.disconnectClient(roomCode, color);
  if (updatedState) {
    broadcastRoomState(roomCode, updatedState);
  }
}

function broadcastRoomState(roomCode: string, state: OnlineRoomSnapshot, excludeWs?: WebSocket): void {
  const set = roomSockets.get(roomCode);
  if (!set) return;
  for (const sock of set) {
    if (sock !== excludeWs) {
      send(sock, { type: 'room_state', state });
    }
  }
}

function handleActionResult(ws: WebSocket, roomCode: string, result: ActionResult): void {
  if (!result.ok) {
    send(ws, { type: 'error', code: result.error.code, message: result.error.message });
    if (result.stateChanged && result.state) {
      broadcastRoomState(roomCode, result.state);
    }
    return;
  }

  if (result.swappedColors && result.seatTokens) {
    const set = roomSockets.get(roomCode);
    if (set) {
      for (const sock of set) {
        const sockMeta = clientMeta.get(sock);
        if (!sockMeta?.seatToken) continue;
        const newColor: PlayerColor | null =
          sockMeta.seatToken === result.seatTokens.w
            ? 'w'
            : sockMeta.seatToken === result.seatTokens.b
              ? 'b'
              : null;

        if (newColor) {
          sockMeta.color = newColor;
          send(sock, {
            type: 'room_joined',
            roomCode,
            seatToken: sockMeta.seatToken,
            yourColor: newColor,
            state: result.state,
          });
        }
      }
    }
    return;
  }

  broadcastRoomState(roomCode, result.state);
}

const httpServer = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, rooms: roomManager.getRoomCount() }));
    return;
  }

  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Chess WebSocket Server is running.\n');
});

const wss = new WebSocketServer({ server: httpServer });

wss.on('connection', (ws) => {
  clientMeta.set(ws, {
    roomCode: null,
    color: null,
    seatToken: null,
    isAlive: true,
  });

  ws.on('pong', () => {
    const meta = clientMeta.get(ws);
    if (meta) meta.isAlive = true;
  });

  ws.on('message', (raw) => {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw.toString()) as ClientMessage;
    } catch {
      send(ws, { type: 'error', code: 'BAD_JSON', message: 'Некорректное сообщение' });
      return;
    }

    const meta = clientMeta.get(ws);
    if (!meta) return;

    if (msg.type === 'ping') {
      send(ws, { type: 'pong' });
      return;
    }

    if (msg.type === 'create_room') {
      detachSocketFromRoom(ws);
      const created = roomManager.createRoom({
        colorChoice: msg.colorChoice,
        timeControlId: msg.timeControlId,
        allowHints: msg.allowHints,
      });

      meta.roomCode = created.roomCode;
      meta.color = created.yourColor;
      meta.seatToken = created.seatToken;
      attachSocketToRoom(ws, created.roomCode);

      send(ws, {
        type: 'room_joined',
        roomCode: created.roomCode,
        seatToken: created.seatToken,
        yourColor: created.yourColor,
        state: created.state,
      });
      return;
    }

    if (msg.type === 'join_room') {
      detachSocketFromRoom(ws);
      const joined = roomManager.joinRoom(msg.roomCode, msg.seatToken);
      if (!joined.ok) {
        send(ws, { type: 'error', code: joined.error.code, message: joined.error.message });
        return;
      }

      meta.roomCode = joined.roomCode;
      meta.color = joined.yourColor;
      meta.seatToken = joined.seatToken;
      attachSocketToRoom(ws, joined.roomCode);

      send(ws, {
        type: 'room_joined',
        roomCode: joined.roomCode,
        seatToken: joined.seatToken,
        yourColor: joined.yourColor,
        state: joined.state,
      });
      broadcastRoomState(joined.roomCode, joined.state, ws);
      return;
    }

    if (!meta.roomCode || !meta.color) {
      send(ws, { type: 'error', code: 'NOT_IN_ROOM', message: 'Сначала войдите в комнату' });
      return;
    }

    const roomCode = meta.roomCode;
    const color = meta.color;

    switch (msg.type) {
      case 'make_move':
        handleActionResult(
          ws,
          roomCode,
          roomManager.makeMove(roomCode, color, {
            from: msg.from,
            to: msg.to,
            promotion: msg.promotion,
          })
        );
        break;
      case 'request_undo':
        handleActionResult(ws, roomCode, roomManager.requestUndo(roomCode, color));
        break;
      case 'respond_undo':
        handleActionResult(ws, roomCode, roomManager.respondUndo(roomCode, color, msg.accept));
        break;
      case 'offer_draw':
        handleActionResult(ws, roomCode, roomManager.offerDraw(roomCode, color));
        break;
      case 'respond_draw':
        handleActionResult(ws, roomCode, roomManager.respondDraw(roomCode, color, msg.accept));
        break;
      case 'resign':
        handleActionResult(ws, roomCode, roomManager.resign(roomCode, color));
        break;
      case 'request_rematch':
        handleActionResult(ws, roomCode, roomManager.requestRematch(roomCode, color));
        break;
      case 'respond_rematch':
        handleActionResult(ws, roomCode, roomManager.respondRematch(roomCode, color, msg.accept));
        break;
    }
  });

  ws.on('close', () => {
    detachSocketFromRoom(ws);
  });

  ws.on('error', () => {
    detachSocketFromRoom(ws);
  });
});

// Check server-side chess clock timeouts every 500ms
const timeoutTimer = setInterval(() => {
  const expired = roomManager.checkTimeouts(Date.now());
  for (const item of expired) {
    broadcastRoomState(item.roomCode, item.state);
  }
}, 500);

// Heartbeat broken WebSocket connections every 25s
const heartbeatTimer = setInterval(() => {
  for (const ws of wss.clients) {
    const meta = clientMeta.get(ws);
    if (!meta) continue;
    if (!meta.isAlive) {
      ws.terminate();
      continue;
    }
    meta.isAlive = false;
    ws.ping();
  }
}, 25_000);

// Clean up abandoned rooms every 5 minutes
const cleanupTimer = setInterval(() => {
  roomManager.cleanupStaleRooms(Date.now());
}, 5 * 60 * 1000);

function shutdown(): void {
  clearInterval(timeoutTimer);
  clearInterval(heartbeatTimer);
  clearInterval(cleanupTimer);
  wss.close();
  httpServer.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

httpServer.listen(PORT, HOST, () => {
  console.log(`Chess WebSocket server listening on http://${HOST}:${PORT}`);
});
