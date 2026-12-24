import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import path from 'path';
import fs from 'fs';
import { execSync } from 'child_process';
import QRCode from 'qrcode';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

import { getLocalIpAddress, resolveHostAddress } from './networkUtils.js';
import { RoomManager, CAR_CATALOG } from './roomManager.js';
import { GameStateManager } from './gameState.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = process.env.PORT || 3000;

process.on('uncaughtException', (err) => {
  console.error('[Uncaught Exception]', err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('[Unhandled Rejection]', reason);
});
process.on('exit', (code) => {
  console.log(`[Process Exit] Node process exiting with code: ${code}`);
});
const origin = process.env.PUBLIC_ORIGIN ? new URL(process.env.PUBLIC_ORIGIN).origin : '';
if (origin && !origin.startsWith('https://')) throw Error('PUBLIC_ORIGIN requires HTTPS');
const playerUrl = ip => (origin || `http://${ip}:${PORT}`) + '/player';
import {saveDriver, history} from './store.js';

async function bootstrap() {
  const app = express();
  const server = http.createServer(app);
  const publicOrigin = process.env.PUBLIC_ORIGIN || '*';
  const io = new Server(server, {
    maxHttpBufferSize: 65536,
    allowRequest: (req, done) => done(null, !origin || !req.headers.origin || req.headers.origin === origin),
    cors: { origin: publicOrigin === '*' ? '*' : [publicOrigin] },
    pingInterval: 10000,
    pingTimeout: 5000
  });

  const roomManager = new RoomManager();
  const gameStateManager = new GameStateManager(io, roomManager);
  const lanIp = getLocalIpAddress();

  app.use(express.json());
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    next();
  });

  app.get('/healthz', (req, res) => {
    res.json({ status: 'ok', service: 'neon-rush-arena', uptime: Math.round(process.uptime()) });
  });

  app.get('/readyz', (req, res) => {
    res.json({ status: 'ready', rooms: roomManager.rooms.size, activeRaces: Array.from(roomManager.rooms.values()).filter((room) => room.state === 'RACING').length });
  });

  // API endpoint for server & network info
  app.get('/api/info', async (req, res) => {
    const hostIp = (req.hostname && req.hostname !== 'localhost' && req.hostname !== '127.0.0.1') ? req.hostname : lanIp;
    const defaultUrl = playerUrl(hostIp);
    let qrDataUrl = '';
    try {
      qrDataUrl = await QRCode.toDataURL(defaultUrl, {
        width: 320,
        margin: 1,
        color: { dark: '#00f0ff', light: '#050b14' }
      });
    } catch (e) {
      console.error('Error generating default QR:', e);
    }

    res.json({
      lanIp: hostIp,
      port: PORT,
      cars: CAR_CATALOG,
      defaultPlayerUrl: defaultUrl,
      qrDataUrl
    });
  });

  // Dynamic QR Code endpoint
  app.get('/api/qr', async (req, res) => {
    const text = req.query.text || playerUrl(lanIp);
    try {
      const qrDataUrl = await QRCode.toDataURL(text, {
        width: 320,
        margin: 1,
        color: { dark: '#00f0ff', light: '#050b14' }
      });
      res.json({ qrDataUrl });
    } catch (err) {
      res.status(500).json({ error: 'Failed to generate QR code' });
    }
  });

  // Socket.IO Multiplayer Handling
  io.on('connection', (socket) => {
    console.log(`[Socket Connected] ${socket.id}`);

    let windowStart=Date.now(), packets=0, joins=0;
    socket.use(([event, data, ack], next) => {
      if(Date.now()-windowStart>=1000){windowStart=Date.now(); packets=joins=0;}
      const reject=()=>{if(typeof ack==='function') ack({success:false,error:'Invalid or unauthorized request'});};
      if(++packets>1200 || !data || typeof data!=='object') return reject();
      if(event==='host:create_room' && roomManager.getRoomByHostId(socket.id)) return reject();
      if(event.startsWith('host:') && event!=='host:create_room' &&
         (typeof data.roomCode!=='string' || roomManager.rooms.get(data.roomCode)?.hostId!==socket.id)) return reject();
      if(data.trackId!==undefined && !['GRAND_PRIX','COASTAL','ALPHA_RACING'].includes(data.trackId)) return reject();
      if(event==='player:join_room' && (++joins>4 || typeof data.roomCode!=='string' ||
          typeof data.name!=='string' || /[<>&"']/.test(data.name) ||
          !Number.isInteger(data.carIndex??0) || (data.carIndex??0)<0 || (data.carIndex??0)>=CAR_CATALOG.length ||
          (data.sessionId!==undefined && (typeof data.sessionId!=='string'||data.sessionId.length>100)))) return reject();
      next();
    });

    const hostRoom = (roomCode) => roomManager.isHost(roomCode, socket.id)
      ? roomManager.getRoom(roomCode)
      : null;

    // HOST: Create a race room
    socket.on('host:create_room', async (options = {}, callback) => {
      const room = roomManager.createRoom(socket.id, options);
      socket.join(room.code);

      // Local Wi-Fi join URL using laptop's reachable IPv4 address and server port
      const hostIp = origin ? new URL(origin).hostname : resolveHostAddress(options.clientHostname);
      const joinUrl = playerUrl(hostIp) + "?room=" + room.code;
      let qrDataUrl = '';
      try {
        qrDataUrl = await QRCode.toDataURL(joinUrl, {
          width: 360,
          margin: 1,
          color: { dark: '#00f0ff', light: '#050b14' }
        });
      } catch (e) {
        console.error('QR code generation failed:', e);
      }

      console.log(`[Room Created] Code: ${room.code} by Host ${socket.id} (Join URL: ${joinUrl})`);

      if (typeof callback === 'function') {
        callback({
          success: true,
          roomCode: room.code,
          room: roomManager.getPublicRoomData(room),
          lanIp: hostIp,
          port: PORT,
          joinUrl,
          qrDataUrl
        });
      }
    });

    // HOST: Stream real-time race telemetry to player controllers (speed, rank, HP, status, track)
    socket.on('host:sync_race_state', ({ roomCode, players, trackId }) => {
      if (!hostRoom(roomCode)) return;
      socket.to(roomCode).volatile.emit('race:live_state', { players, trackId });
    });

    // HOST: Add simulated AI bot to official server roster
    socket.on('host:add_bot', ({ roomCode }, callback) => {
      if (!hostRoom(roomCode)) {
        if (typeof callback === 'function') callback({ success: false, error: 'Host authorization required.' });
        return;
      }
      const result = roomManager.addBot(roomCode);
      if (result) {
        io.to(result.room.hostId).emit('room:player_joined', {
          player: result.player,
          room: roomManager.getPublicRoomData(result.room)
        });
        io.to(result.room.code).emit('room:updated', roomManager.getPublicRoomData(result.room));
        if (typeof callback === 'function') callback({ success: true, player: result.player });
      } else {
        if (typeof callback === 'function') callback({ success: false, error: 'Could not add bot' });
      }
    });

    // HOST: Restart game with existing players
    socket.on('host:restart_game', ({ roomCode }, callback) => {
      if (!hostRoom(roomCode)) return callback?.({ success: false, error: 'Host authorization required.' });
      gameStateManager.restartGame(roomCode);
      if (typeof callback === 'function') callback({ success: true });
    });

    // HOST: New Game (back to lobby)
    socket.on('host:new_game', ({ roomCode }, callback) => {
      if (!hostRoom(roomCode)) return callback?.({ success: false, error: 'Host authorization required.' });
      gameStateManager.newGame(roomCode);
      if (typeof callback === 'function') callback({ success: true });
    });

    // HOST: Reset Room
    socket.on('host:reset_room', ({ roomCode }, callback) => {
      if (!hostRoom(roomCode)) return callback?.({ success: false, error: 'Host authorization required.' });
      gameStateManager.resetRoom(roomCode);
      if (typeof callback === 'function') callback({ success: true });
    });

    // PLAYER: Join a room (supports session ID for reliable reconnect)
    socket.on('player:join_room', ({ roomCode, name, carIndex=0, sessionId, paint, accent }, callback) => {
      const result = roomManager.joinRoom(roomCode, socket.id, name, carIndex, sessionId);

      if (result.error) {
        if (typeof callback === 'function') {
          callback({ success: false, error: result.error });
        }
        return;
      }

      const { room, player, isReconnect } = result;
      if (!isReconnect) {
        const valid = c => typeof c==='string' && /^#[0-9a-f]{6}$/i.test(c);
        player.car = {...player.car, color:valid(paint)?paint:player.car.color,
          secondaryColor:valid(accent)?accent:player.car.secondaryColor};
      }
      saveDriver(player);
      socket.emit('driver:history', history(player));
      const publicPlayer = roomManager.getPublicRoomData(room).players.find(p=>p.id===player.id);
      socket.join(room.code);

      console.log(`[Player ${isReconnect ? 'Reconnected' : 'Joined'}] ${player.name} (${player.car.name}) in room ${room.code} slot ${player.slot}`);

      // Notify host of new or reconnected player
      io.to(room.hostId).emit(isReconnect ? 'room:player_reconnected' : 'room:player_joined', {
        player: publicPlayer,
        room: roomManager.getPublicRoomData(room)
      });

      // Broadcast room update
      io.to(room.code).emit('room:updated', roomManager.getPublicRoomData(room));

      if (typeof callback === 'function') {
        callback({
          success: true,
          roomCode: room.code,
          player,
          room: roomManager.getPublicRoomData(room)
        });
      }
    });

    // PLAYER: Stream inputs (throttle, steer, brake, nitro, drift, horn, reset)
    socket.on('player:input', (inputs = {}) => {
      const updated = roomManager.updatePlayerInputs(socket.id, inputs);
      if (updated && !updated.stale && inputs.horn) {
        // Broadcast horn sound trigger to host
        io.to(updated.room.hostId).emit('car:horn', {
          playerId: socket.id,
          car: updated.player.car.name
        });
      }
    });

    // HOST: Start race countdown
    socket.on('host:start_countdown', ({ roomCode }, callback) => {
      if (!hostRoom(roomCode)) return callback?.({ success: false, error: 'Host authorization required.' });
      const started = gameStateManager.startCountdown(roomCode);
      if (typeof callback === 'function') {
        callback({ success: started });
      }
    });

    // HOST: Update race progress (from 3D physics engine)
    socket.on('host:update_progress', ({ roomCode, playerId, lap, checkpoint, progress, health }) => {
      if (!hostRoom(roomCode)) return;
      gameStateManager.updatePlayerProgress(roomCode, playerId, { lap, checkpoint, progress, health });
    });

    // HOST: Eliminate player due to critical damage
    socket.on('host:eliminate_player', ({ roomCode, playerId, reason }) => {
      if (!hostRoom(roomCode)) return;
      gameStateManager.eliminatePlayer(roomCode, playerId, reason);
    });

    // HOST: Reset race back to lobby
    socket.on('host:reset_to_lobby', ({ roomCode }) => {
      if (!hostRoom(roomCode)) return;
      gameStateManager.resetToLobby(roomCode);
    });

    // HOST: Toggle expo mode
    socket.on('host:toggle_expo', ({ roomCode, expoMode }) => {
      const room = hostRoom(roomCode);
      if (room) {
        room.expoMode = expoMode;
        io.to(roomCode).emit('room:updated', roomManager.getPublicRoomData(room));
      }
    });

    // HOST: Select circuit track (Grand Prix, Coastal, Alpha Racing)
    socket.on('host:select_track', ({ roomCode, trackId }, callback) => {
      if (!hostRoom(roomCode)) return callback?.({ success: false, error: 'Host authorization required.' });
      const ok = roomManager.selectTrack(roomCode, trackId);
      if (ok) {
        const room = roomManager.getRoom(roomCode);
        const pubData = roomManager.getPublicRoomData(room);
        io.to(roomCode).emit('room:updated', { room: pubData, ...pubData });
      }
      if (typeof callback === 'function') {
        callback({ success: ok });
      }
    });

    // Read-only spectator subscription. Spectators never enter socketMap and
    // therefore cannot submit player input or mutate room state.
    socket.on('spectator:join_room', ({ roomCode }, callback) => {
      const room = roomManager.getRoom(roomCode);
      if (!room) return callback?.({ success: false, error: 'Room not found.' });
      socket.join(room.code);
      socket.data.spectatorRoom = room.code;
      callback?.({ success: true, room: roomManager.getPublicRoomData(room) });
    });

    // Disconnect handling
    socket.on('disconnect', () => {
      console.log(`[Socket Disconnected] ${socket.id}`);
      const res = roomManager.handleDisconnect(socket.id);

      if (!res) return;

      if (res.type === 'host_disconnected') {
        console.log(`[Host Closed Room] Code: ${res.roomCode}`);
        for (const playerId of res.players) {
          io.to(playerId).emit('room:closed', { reason: 'Host has closed the session.' });
        }
      } else if (res.type === 'host_migrated') {
        console.log(`[Host Migrated] Code: ${res.roomCode} -> ${res.newHostId}`);
        io.to(res.room.code).emit('room:host_migrated', {
          hostId: res.newHostId,
          room: roomManager.getPublicRoomData(res.room)
        });
      } else if (res.type === 'player_disconnected') {
        console.log(`[Player Left] ${res.player.name} from room ${res.room.code}`);
        io.to(res.room.hostId).emit('room:player_left', {
          playerId: socket.id,
          name: res.player.name,
          room: roomManager.getPublicRoomData(res.room)
        });
        io.to(res.room.code).emit('room:updated', roomManager.getPublicRoomData(res.room));
      }
    });
  });

  // Client serving setup: static dist when built in production, or fallback to Vite dev middleware
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, '../dist');
  const hasDist = isProd && fs.existsSync(distPath) && fs.existsSync(path.join(distPath, 'index.html'));

  if (hasDist) {
    console.log(`[Static Serving] Serving optimized production build from ${distPath}`);
    app.use(express.static(distPath));
    app.get(['/', '/host'], (req, res) => res.sendFile(path.join(distPath, 'index.html')));
    app.get('/player', (req, res) => res.sendFile(path.join(distPath, 'player.html')));
  } else {
    // Development mode with Vite middleware
    console.log('[Dev Server] Launching Vite development middleware...');
    const vite = await createViteServer({
      root: path.resolve(__dirname, '../client'),
      server: {
        middlewareMode: true
      },
      appType: 'mpa'
    });

    app.use(vite.middlewares);

    app.use(async (req, res, next) => {
      const url = req.originalUrl.split('?')[0];
      let targetHtml = null;

      if (url === '/' || url === '/host' || url === '/index.html') {
        targetHtml = path.resolve(__dirname, '../client/index.html');
      } else if (url === '/player' || url === '/player.html') {
        targetHtml = path.resolve(__dirname, '../client/player.html');
      }

      if (targetHtml && fs.existsSync(targetHtml)) {
        try {
          let template = fs.readFileSync(targetHtml, 'utf-8');
          template = await vite.transformIndexHtml(req.originalUrl, template);
          return res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
        } catch (e) {
          vite.ssrFixStacktrace(e);
          return next(e);
        }
      }
      next();
    });
  }

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n❌ Port ${PORT} is already in use by another process.`);
      console.error(`Please close any existing server on port ${PORT} or run 'npm run clean'.`);
      process.exit(1);
    } else {
      console.error('Server error:', err);
      process.exit(1);
    }
  });

  // Safe one-time pre-listen port check to ensure port is free
  try {
    if (process.platform === 'win32') {
      execSync(`powershell -Command "Get-NetTCPConnection -LocalPort ${PORT} -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -ne ${process.pid} } | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"`, { stdio: 'ignore' });
    }
  } catch (_) {}

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n=================================================`);
    console.log(`  🏎️  NEON RUSH ARENA - TECH EXPO RACING SERVER`);
    console.log(`=================================================`);
    console.log(`  Host Screen:   http://localhost:${PORT}`);
    console.log(`  Join URL: ${playerUrl(lanIp)}`);
    console.log(`  Status: Ready for Expo Connections on port ${PORT}`);
    console.log(`=================================================\n`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server boot error:', err);
  process.exit(1);
});
