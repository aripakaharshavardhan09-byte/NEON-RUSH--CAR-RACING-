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
process.on('SIGINT', () => {
  console.log('[Signal] Received SIGINT');
});
process.on('SIGTERM', () => {
  console.log('[Signal] Received SIGTERM');
});

async function bootstrap() {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: '*' },
    pingInterval: 10000,
    pingTimeout: 5000
  });

  const roomManager = new RoomManager();
  const gameStateManager = new GameStateManager(io, roomManager);
  const lanIp = getLocalIpAddress();

  app.use(express.json());

  // API endpoint for server & network info
  app.get('/api/info', async (req, res) => {
    const hostIp = (req.hostname && req.hostname !== 'localhost' && req.hostname !== '127.0.0.1') ? req.hostname : lanIp;
    const defaultUrl = `http://${hostIp}:${PORT}/player`;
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
    const text = req.query.text || `http://${lanIp}:${PORT}/player`;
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

    // HOST: Create a race room
    socket.on('host:create_room', async (options = {}, callback) => {
      const room = roomManager.createRoom(socket.id, options);
      socket.join(room.code);

      // Local Wi-Fi join URL using laptop's reachable IPv4 address and server port
      const hostIp = resolveHostAddress(options.clientHostname);
      const joinUrl = `http://${hostIp}:${PORT}/player?room=${room.code}`;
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

      console.log(`[Room Created] Code: ${room.code} by Host ${socket.id} (LAN Join URL: ${joinUrl})`);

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
      socket.to(roomCode).emit('race:live_state', { players, trackId });
    });

    // HOST: Add simulated AI bot to official server roster
    socket.on('host:add_bot', ({ roomCode }, callback) => {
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
      gameStateManager.restartGame(roomCode);
      if (typeof callback === 'function') callback({ success: true });
    });

    // HOST: New Game (back to lobby)
    socket.on('host:new_game', ({ roomCode }, callback) => {
      gameStateManager.newGame(roomCode);
      if (typeof callback === 'function') callback({ success: true });
    });

    // HOST: Reset Room
    socket.on('host:reset_room', ({ roomCode }, callback) => {
      gameStateManager.resetRoom(roomCode);
      if (typeof callback === 'function') callback({ success: true });
    });

    // PLAYER: Join a room (supports session ID for reliable reconnect)
    socket.on('player:join_room', ({ roomCode, name, carIndex, sessionId }, callback) => {
      const result = roomManager.joinRoom(roomCode, socket.id, name, carIndex, sessionId);

      if (result.error) {
        if (typeof callback === 'function') {
          callback({ success: false, error: result.error });
        }
        return;
      }

      const { room, player, isReconnect } = result;
      socket.join(room.code);

      console.log(`[Player ${isReconnect ? 'Reconnected' : 'Joined'}] ${player.name} (${player.car.name}) in room ${room.code} slot ${player.slot}`);

      // Notify host of new or reconnected player
      io.to(room.hostId).emit(isReconnect ? 'room:player_reconnected' : 'room:player_joined', {
        player,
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
    socket.on('player:input', (inputs) => {
      const updated = roomManager.updatePlayerInputs(socket.id, inputs);
      if (updated && inputs.horn) {
        // Broadcast horn sound trigger to host
        io.to(updated.room.hostId).emit('car:horn', {
          playerId: socket.id,
          car: updated.player.car.name
        });
      }
    });

    // HOST: Start race countdown
    socket.on('host:start_countdown', ({ roomCode }, callback) => {
      const started = gameStateManager.startCountdown(roomCode);
      if (typeof callback === 'function') {
        callback({ success: started });
      }
    });

    // HOST: Update race progress (from 3D physics engine)
    socket.on('host:update_progress', ({ roomCode, playerId, lap, checkpoint, progress, health }) => {
      gameStateManager.updatePlayerProgress(roomCode, playerId, { lap, checkpoint, progress, health });
    });

    // HOST: Eliminate player due to critical damage
    socket.on('host:eliminate_player', ({ roomCode, playerId, reason }) => {
      gameStateManager.eliminatePlayer(roomCode, playerId, reason);
    });

    // HOST: Reset race back to lobby
    socket.on('host:reset_to_lobby', ({ roomCode }) => {
      gameStateManager.resetToLobby(roomCode);
    });

    // HOST: Toggle expo mode
    socket.on('host:toggle_expo', ({ roomCode, expoMode }) => {
      const room = roomManager.getRoom(roomCode);
      if (room) {
        room.expoMode = expoMode;
        io.to(roomCode).emit('room:updated', roomManager.getPublicRoomData(room));
      }
    });

    // HOST: Select circuit track (Grand Prix, Coastal, Alpha Racing)
    socket.on('host:select_track', ({ roomCode, trackId }, callback) => {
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
    console.log(`  LAN Join URL:  http://${lanIp}:${PORT}/player`);
    console.log(`  Status: Ready for Expo Connections on port ${PORT}`);
    console.log(`=================================================\n`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server boot error:', err);
  process.exit(1);
});
