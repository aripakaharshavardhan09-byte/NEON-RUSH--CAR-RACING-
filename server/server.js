import express from 'express';
import http from 'http';
import { Server } from 'socket.io';
import path from 'path';
import fs from 'fs';
import { execSync } from 'child_process';
import QRCode from 'qrcode';
import { fileURLToPath } from 'url';

import { getLocalIpAddress, resolveHostAddress } from './networkUtils.js';
import { RoomManager, CAR_CATALOG } from './roomManager.js';
import { GameStateManager } from './gameState.js';
import { TRACK_CATALOG, isValidTrackId } from '../shared/tracks.js';
import { RACE_MODES } from '../shared/vehicles.js';
import { extractBearerToken, isValidEmail, sanitizeUsername, createRateLimiter } from './auth.js';
import {
  dbMode,
  saveDriver,
  history,
  registerUser,
  loginUser,
  getUserByToken,
  revokeSession,
  deleteUserAccount,
  updateUserProfile,
  getUserGarage,
  saveVehicleCustomization,
  getUserVehicleConfig,
  getUserSettings,
  saveUserSettings,
  getUserAchievements,
  getLeaderboard,
  getUserRaceHistory,
  sendFriendRequest,
  respondFriendRequest,
  getFriends,
  blockPlayer,
  submitReport,
  listTournaments,
  createTournament,
  getAdminStats,
  resolveReport,
  exportUserData,
  logAudit
} from './store.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = process.env.PORT || 3000;
const MAX_ACTIVE_ROOMS = Math.max(1, Number(process.env.MAX_ACTIVE_ROOMS || 8));
const MAX_SPECTATORS_PER_ROOM = Math.max(1, Number(process.env.MAX_SPECTATORS_PER_ROOM || 25));

process.on('uncaughtException', (err) => {
  console.error('[Uncaught Exception]', err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[Unhandled Rejection]', reason);
});

function parseSafeOrigin(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const cleaned = raw.trim();
  if (!cleaned) return '';
  try {
    const candidate = cleaned.startsWith('http://') || cleaned.startsWith('https://')
      ? cleaned
      : `https://${cleaned}`;
    const u = new URL(candidate);
    if (u.protocol !== 'https:') {
      console.warn(`[Config] Ignoring non-HTTPS PUBLIC_ORIGIN: ${cleaned}`);
      return '';
    }
    return u.origin;
  } catch {
    console.warn(`[Config] Ignoring invalid PUBLIC_ORIGIN: ${cleaned}`);
    return '';
  }
}

const origin = parseSafeOrigin(process.env.PUBLIC_ORIGIN || process.env.RENDER_EXTERNAL_URL || '');
const playerUrl = (ip) => (origin || `http://${ip}:${PORT}`) + '/player';
const spectatorBaseUrl = (ip) => (origin || `http://${ip}:${PORT}`) + '/spectator';

function setSessionCookie(res, token) {
  const secure = !!origin ? '; Secure' : '';
  res.setHeader('Set-Cookie', `nr_session=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${14 * 86400}${secure}`);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'nr_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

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

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    next();
  });

  const authLimiter = createRateLimiter({ windowMs: 60_000, max: 30 });
  const apiLimiter = createRateLimiter({ windowMs: 60_000, max: 180 });

  const resolveUser = (req) => {
    const token = extractBearerToken(req);
    return token ? getUserByToken(token) : null;
  };
  const requireAuth = (req, res, next) => {
    const user = resolveUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });
    req.user = user;
    req.token = extractBearerToken(req);
    next();
  };
  const requireAdmin = (req, res, next) => {
    const user = resolveUser(req);
    if (!user) return res.status(401).json({ error: 'Authentication required.' });
    if (user.role !== 'admin') return res.status(403).json({ error: 'Administrator permission required.' });
    req.user = user;
    next();
  };

  // --- Health & Catalog Endpoints ---
  app.get('/healthz', (req, res) => {
    res.json({ status: 'ok', service: 'neon-rush-arena-2', uptime: Math.round(process.uptime()) });
  });

  app.get('/readyz', (req, res) => {
    res.json({
      status: 'ready',
      dbMode,
      rooms: roomManager.rooms.size,
      activeRaces: Array.from(roomManager.rooms.values()).filter((r) => r.state === 'RACING').length,
      lastTickMs: gameStateManager.lastTickMs
    });
  });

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
      tracks: TRACK_CATALOG,
      modes: RACE_MODES,
      defaultPlayerUrl: defaultUrl,
      spectatorUrl: spectatorBaseUrl(hostIp),
      qrDataUrl
    });
  });

  app.get('/api/tracks', (req, res) => res.json({ tracks: TRACK_CATALOG }));
  app.get('/api/vehicles', (req, res) => res.json({ vehicles: CAR_CATALOG }));
  app.get('/api/modes', (req, res) => res.json({ modes: RACE_MODES }));
  app.get('/api/rooms/public', apiLimiter, (req, res) => res.json({ rooms: roomManager.listPublicRooms() }));

  app.get('/api/qr', async (req, res) => {
    const text = String(req.query.text || playerUrl(lanIp)).slice(0, 260);
    try {
      const qrDataUrl = await QRCode.toDataURL(text, {
        width: 320,
        margin: 1,
        color: { dark: '#00f0ff', light: '#050b14' }
      });
      res.json({ qrDataUrl });
    } catch {
      res.status(500).json({ error: 'Failed to generate QR code' });
    }
  });

  // --- Authentication API ---
  app.post('/api/auth/register', authLimiter, (req, res) => {
    const username = sanitizeUsername(req.body?.username);
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (username.length < 2) return res.status(400).json({ error: 'Username must be at least 2 characters.' });
    if (!isValidEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters.' });

    const out = registerUser({ username, email, password, avatarColor: req.body?.avatarColor });
    if (out.error) return res.status(409).json(out);
    setSessionCookie(res, out.token);
    res.status(201).json(out);
  });

  app.post('/api/auth/login', authLimiter, (req, res) => {
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!email || !password) return res.status(400).json({ error: 'Email and password are required.' });
    const out = loginUser({ email, password, userAgent: req.headers['user-agent'] });
    if (out.error) return res.status(401).json(out);
    setSessionCookie(res, out.token);
    res.json(out);
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) revokeSession(token);
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', apiLimiter, (req, res) => {
    const user = resolveUser(req);
    if (!user) return res.status(401).json({ error: 'Not signed in.' });
    res.json({ user, achievements: getUserAchievements(user.id), settings: getUserSettings(user.id) });
  });

  app.get('/api/auth/me/export', requireAuth, (req, res) => {
    res.json(exportUserData(req.user.id));
  });

  app.delete('/api/auth/account', requireAuth, (req, res) => {
    deleteUserAccount(req.user.id);
    clearSessionCookie(res);
    res.json({ deleted: true });
  });

  // --- Profile, Settings, Garage & History ---
  app.patch('/api/profile', requireAuth, (req, res) => {
    const updated = updateUserProfile(req.user.id, req.body || {});
    res.json({ user: updated });
  });

  app.get('/api/settings', requireAuth, (req, res) => res.json({ settings: getUserSettings(req.user.id) }));
  app.put('/api/settings', requireAuth, (req, res) => res.json({ settings: saveUserSettings(req.user.id, req.body || {}) }));

  app.get('/api/garage', requireAuth, (req, res) => res.json(getUserGarage(req.user.id)));
  app.put('/api/garage/:carId', requireAuth, (req, res) => {
    const out = saveVehicleCustomization(req.user.id, req.params.carId, req.body || {});
    if (out.error) return res.status(400).json(out);
    res.json(out);
  });

  app.get('/api/history', requireAuth, (req, res) => {
    res.json({ history: getUserRaceHistory(req.user.id, req.query.limit) });
  });

  app.get('/api/achievements', requireAuth, (req, res) => {
    res.json({ achievements: getUserAchievements(req.user.id) });
  });

  // --- Leaderboards & Tournaments ---
  app.get('/api/leaderboards', apiLimiter, (req, res) => {
    const trackId = String(req.query.trackId || 'ALL');
    res.json({ trackId, entries: getLeaderboard(trackId, req.query.limit) });
  });

  app.get('/api/tournaments', apiLimiter, (req, res) => res.json({ tournaments: listTournaments() }));
  app.post('/api/tournaments', requireAdmin, (req, res) => {
    const t = createTournament({
      title: req.body?.title,
      trackId: req.body?.trackId,
      maxPlayers: req.body?.maxPlayers,
      createdBy: req.user.username,
      startsAt: req.body?.startsAt
    });
    logAudit(req.user.username, 'tournament.create', { id: t.id, title: t.title });
    res.status(201).json({ tournament: t });
  });

  // --- Social Network (Friends, Blocks, Reports) ---
  app.get('/api/friends', requireAuth, (req, res) => res.json({ friends: getFriends(req.user.id) }));
  app.post('/api/friends/request', requireAuth, authLimiter, (req, res) => {
    const out = sendFriendRequest(req.user.id, String(req.body?.target || '').trim());
    if (out.error) return res.status(400).json(out);
    res.json(out);
  });
  app.post('/api/friends/respond', requireAuth, (req, res) => {
    const out = respondFriendRequest(req.user.id, String(req.body?.requesterId || ''), !!req.body?.accept);
    if (out.error) return res.status(400).json(out);
    res.json(out);
  });
  app.post('/api/friends/block', requireAuth, (req, res) => {
    const out = blockPlayer(req.user.id, String(req.body?.target || '').trim());
    if (out.error) return res.status(400).json(out);
    res.json(out);
  });
  app.post('/api/reports', apiLimiter, authLimiter, (req, res) => {
    const user = resolveUser(req);
    const out = submitReport({
      reporterId: user?.id || null,
      targetUsername: req.body?.targetUsername,
      reason: req.body?.reason,
      details: req.body?.details
    });
    res.status(201).json(out);
  });

  // --- Protected Administrator Dashboard API ---
  app.get('/api/admin/overview', requireAdmin, (req, res) => {
    const stats = getAdminStats(roomManager);
    stats.lastTickMs = gameStateManager.lastTickMs;
    res.json(stats);
  });
  app.post('/api/admin/rooms/:code/close', requireAdmin, (req, res) => {
    const code = String(req.params.code || '').toUpperCase().trim();
    const room = roomManager.getRoom(code);
    if (!room) return res.status(404).json({ error: 'Room not found.' });
    io.to(room.code).emit('room:closed', { reason: 'Room closed by administrator.' });
    roomManager.removeRoom(code);
    logAudit(req.user.username, 'admin.close_room', { code });
    res.json({ closed: true, code });
  });
  app.post('/api/admin/reports/:id/resolve', requireAdmin, (req, res) => {
    const status = req.body?.status === 'dismissed' ? 'dismissed' : 'resolved';
    resolveReport(req.params.id, status);
    logAudit(req.user.username, 'admin.resolve_report', { id: req.params.id, status });
    res.json({ ok: true });
  });

  // --- Socket.IO Real-Time Multiplayer ---
  io.on('connection', (socket) => {
    let windowStart = Date.now(), packets = 0, joins = 0;

    socket.use(([event, data, ack], next) => {
      if (Date.now() - windowStart >= 1000) { windowStart = Date.now(); packets = joins = 0; }
      const reject = () => { if (typeof ack === 'function') ack({ success: false, error: 'Invalid or unauthorized request' }); };
      if (++packets > 1200 || !data || typeof data !== 'object') return reject();
      if (event === 'host:create_room' && roomManager.getRoomByHostId(socket.id)) return reject();
      if (data.trackId !== undefined && !isValidTrackId(data.trackId)) return reject();
      if (event === 'player:join_room' && (
        ++joins > 6 ||
        typeof data.roomCode !== 'string' ||
        typeof data.name !== 'string' ||
        /[<>&"']/.test(data.name) ||
        !Number.isInteger(data.carIndex ?? 0) ||
        (data.carIndex ?? 0) < 0 ||
        (data.carIndex ?? 0) >= CAR_CATALOG.length ||
        (data.sessionId !== undefined && (typeof data.sessionId !== 'string' || data.sessionId.length > 100))
      )) return reject();
      next();
    });

    const hostRoom = (roomCode) => (roomManager.isHost(roomCode, socket.id) ? roomManager.getRoom(roomCode) : null);

    // Clock sync & ping measurement
    socket.on('net:ping', (payload = {}, callback) => {
      if (typeof callback === 'function') {
        callback({ clientTime: Number(payload.clientTime) || 0, serverTime: Date.now() });
      }
    });

    // HOST: Create a room (enforces free-tier active room capacity limit)
    socket.on('host:create_room', async (options = {}, callback) => {
      if (roomManager.rooms.size >= MAX_ACTIVE_ROOMS) {
        return callback?.({
          success: false,
          error: `Free server capacity reached (${MAX_ACTIVE_ROOMS} active room(s)). Please join an open room or wait for the current race to finish.`
        });
      }
      const room = roomManager.createRoom(socket.id, options);
      socket.join(room.code);

      const hostIp = origin ? new URL(origin).hostname : resolveHostAddress(options.clientHostname);
      const joinUrl = playerUrl(hostIp) + '?room=' + room.code;
      const specUrl = spectatorBaseUrl(hostIp) + '?room=' + room.code + (room.spectatorToken ? '&token=' + room.spectatorToken : '');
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

      if (typeof callback === 'function') {
        callback({
          success: true,
          roomCode: room.code,
          room: roomManager.getPublicRoomData(room),
          lanIp: hostIp,
          port: PORT,
          joinUrl,
          spectatorUrl: specUrl,
          spectatorToken: room.spectatorToken,
          qrDataUrl
        });
      }
    });

    // Legacy telemetry broadcast kept for existing host display compatibility
    socket.on('host:sync_race_state', ({ roomCode, players, trackId }) => {
      if (!hostRoom(roomCode)) return;
      socket.to(roomCode).volatile.emit('race:live_state', { players, trackId });
    });

    socket.on('host:add_bot', ({ roomCode }, callback) => {
      if (!hostRoom(roomCode)) return callback?.({ success: false, error: 'Host authorization required.' });
      const result = roomManager.addBot(roomCode);
      if (result) {
        io.to(result.room.hostId).emit('room:player_joined', {
          player: result.player,
          room: roomManager.getPublicRoomData(result.room)
        });
        io.to(result.room.code).emit('room:updated', roomManager.getPublicRoomData(result.room));
        callback?.({ success: true, player: result.player });
      } else {
        callback?.({ success: false, error: 'Could not add bot' });
      }
    });

    socket.on('host:update_settings', ({ roomCode, settings }, callback) => {
      const room = hostRoom(roomCode);
      if (!room) return callback?.({ success: false, error: 'Host authorization required.' });
      const ok = roomManager.updateSettings(roomCode, settings || {});
      if (ok) {
        const pub = roomManager.getPublicRoomData(room);
        io.to(room.code).emit('room:updated', pub);
      }
      callback?.({ success: ok, room: roomManager.getPublicRoomData(room) });
    });

    socket.on('host:restart_game', ({ roomCode }, callback) => {
      if (!hostRoom(roomCode)) return callback?.({ success: false, error: 'Host authorization required.' });
      gameStateManager.restartGame(roomCode);
      callback?.({ success: true });
    });

    socket.on('host:new_game', ({ roomCode }, callback) => {
      if (!hostRoom(roomCode)) return callback?.({ success: false, error: 'Host authorization required.' });
      gameStateManager.newGame(roomCode);
      callback?.({ success: true });
    });

    socket.on('host:reset_room', ({ roomCode }, callback) => {
      if (!hostRoom(roomCode)) return callback?.({ success: false, error: 'Host authorization required.' });
      gameStateManager.resetRoom(roomCode);
      callback?.({ success: true });
    });

    // PLAYER: Join room (guest or authenticated user with saved garage customization)
    socket.on('player:join_room', (payload = {}, callback) => {
      const { roomCode, name, carIndex = 0, sessionId, paint, accent, password, authToken, customization } = payload;
      const user = authToken ? getUserByToken(authToken) : null;
      const selectedCar = CAR_CATALOG[Math.max(0, Number(carIndex) || 0) % CAR_CATALOG.length];
      const savedConfig = user ? getUserVehicleConfig(user.id, selectedCar.id) : null;
      const mergedCustom = {
        ...(savedConfig || {}),
        ...(customization && typeof customization === 'object' ? customization : {}),
        ...(paint ? { color: paint } : {}),
        ...(accent ? { secondaryColor: accent } : {})
      };

      const result = roomManager.joinRoom(roomCode, socket.id, name, carIndex, sessionId, {
        password,
        userId: user?.id || null,
        customization: mergedCustom
      });

      if (result.error) return callback?.({ success: false, error: result.error });

      const { room, player, isReconnect } = result;
      saveDriver(player);
      socket.emit('driver:history', history(player));
      const publicRoom = roomManager.getPublicRoomData(room);
      const publicPlayer = publicRoom.players.find((p) => p.id === player.id);
      socket.join(room.code);

      io.to(room.hostId).emit(isReconnect ? 'room:player_reconnected' : 'room:player_joined', {
        player: publicPlayer,
        room: publicRoom
      });
      io.to(room.code).emit('room:updated', publicRoom);

      callback?.({
        success: true,
        roomCode: room.code,
        player,
        room: publicRoom
      });
    });

    socket.on('player:input', (inputs = {}) => {
      const updated = roomManager.updatePlayerInputs(socket.id, inputs);
      if (updated && !updated.stale && inputs.horn) {
        io.to(updated.room.hostId).emit('car:horn', {
          playerId: socket.id,
          car: updated.player.car.name
        });
      }
    });

    socket.on('host:start_countdown', ({ roomCode }, callback) => {
      if (!hostRoom(roomCode)) return callback?.({ success: false, error: 'Host authorization required.' });
      const started = gameStateManager.startCountdown(roomCode);
      callback?.({ success: started });
    });

    // Legacy host progress & elimination reports are ignored — the server simulation owns results & damage.
    socket.on('host:update_progress', ({ roomCode }) => {
      if (!hostRoom(roomCode)) return;
    });
    socket.on('host:eliminate_player', ({ roomCode }) => {
      if (!hostRoom(roomCode)) return;
    });

    socket.on('host:reset_to_lobby', ({ roomCode }) => {
      if (!hostRoom(roomCode)) return;
      gameStateManager.resetToLobby(roomCode);
    });

    socket.on('host:toggle_expo', ({ roomCode, expoMode }) => {
      const room = hostRoom(roomCode);
      if (room) {
        room.expoMode = !!expoMode;
        io.to(room.code).emit('room:updated', roomManager.getPublicRoomData(room));
      }
    });

    socket.on('host:select_track', ({ roomCode, trackId }, callback) => {
      if (!hostRoom(roomCode)) return callback?.({ success: false, error: 'Host authorization required.' });
      const ok = roomManager.selectTrack(roomCode, trackId);
      if (ok) {
        const room = roomManager.getRoom(roomCode);
        const pubData = roomManager.getPublicRoomData(room);
        io.to(room.code).emit('room:updated', { room: pubData, ...pubData });
      }
      callback?.({ success: ok });
    });

    // Read-only spectator subscription (never receives input authority)
    socket.on('spectator:join_room', ({ roomCode, token } = {}, callback) => {
      if (typeof roomCode !== 'string' || roomCode.length > 12) {
        return callback?.({ success: false, error: 'Invalid room code.' });
      }
      const room = roomManager.getRoom(roomCode);
      if (!room) return callback?.({ success: false, error: 'Room not found.' });
      if (room.spectatorToken && token !== room.spectatorToken) {
        return callback?.({ success: false, error: 'Valid spectator token required for private rooms.' });
      }
      if (room.spectators && room.spectators.size >= MAX_SPECTATORS_PER_ROOM && !room.spectators.has(socket.id)) {
        return callback?.({ success: false, error: `Spectator cap reached (${MAX_SPECTATORS_PER_ROOM}) on this free server.` });
      }
      room.spectators?.add(socket.id);
      socket.join(room.code);
      socket.data.spectatorRoom = room.code;
      callback?.({ success: true, room: roomManager.getPublicRoomData(room) });
    });

    socket.on('disconnect', () => {
      if (socket.data.spectatorRoom) {
        const sr = roomManager.getRoom(socket.data.spectatorRoom);
        if (sr?.spectators) sr.spectators.delete(socket.id);
      }
      const res = roomManager.handleDisconnect(socket.id);
      if (!res) return;

      if (res.type === 'host_disconnected') {
        for (const playerId of res.players) {
          io.to(playerId).emit('room:closed', { reason: 'Host has closed the session.' });
        }
        io.to(res.roomCode).emit('room:closed', { reason: 'Host has closed the session.' });
      } else if (res.type === 'host_migrated') {
        io.to(res.room.code).emit('room:host_migrated', {
          hostId: res.newHostId,
          room: roomManager.getPublicRoomData(res.room)
        });
      } else if (res.type === 'player_disconnected') {
        io.to(res.room.hostId).emit('room:player_left', {
          playerId: socket.id,
          name: res.player.name,
          room: roomManager.getPublicRoomData(res.room)
        });
        io.to(res.room.code).emit('room:updated', roomManager.getPublicRoomData(res.room));
      }
    });
  });

  // --- Multi-page Client Serving ---
  const pages = {
    '/': 'index.html',
    '/host': 'index.html',
    '/index.html': 'index.html',
    '/player': 'player.html',
    '/player.html': 'player.html',
    '/race': 'race.html',
    '/race.html': 'race.html',
    '/spectator': 'spectator.html',
    '/spectator.html': 'spectator.html',
    '/garage': 'garage.html',
    '/garage.html': 'garage.html',
    '/admin': 'admin.html',
    '/admin.html': 'admin.html'
  };

  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(__dirname, '../dist');
  const hasDist = fs.existsSync(distPath) && fs.existsSync(path.join(distPath, 'index.html'));

  if (hasDist) {
    console.log(`[Static Serving] Serving production build from ${distPath} (dbMode=${dbMode})`);
    app.use(express.static(distPath));
    for (const [route, file] of Object.entries(pages)) {
      const target = path.join(distPath, file);
      if (fs.existsSync(target)) {
        app.get(route, (req, res) => res.sendFile(target));
      }
    }
  } else if (isProd) {
    console.error(`[Static Serving] Production build missing at ${distPath}. Run "npm run build".`);
    app.get('/', (req, res) => {
      res.status(503).send('<!doctype html><html><body style="font-family:sans-serif;background:#040914;color:#f1f5f9;padding:40px"><h1>NEON RUSH ARENA 2.0</h1><p>Production build (<code>dist/</code>) was not found. Configure build command: <code>npm ci --include=dev &amp;&amp; npm run build</code>.</p></body></html>');
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: path.resolve(__dirname, '../client'),
      server: { middlewareMode: true },
      appType: 'mpa'
    });
    app.use(vite.middlewares);

    app.use(async (req, res, next) => {
      const url = req.originalUrl.split('?')[0];
      const file = pages[url];
      if (!file) return next();
      const targetHtml = path.resolve(__dirname, '../client', file);
      if (!fs.existsSync(targetHtml)) return next();
      try {
        let template = fs.readFileSync(targetHtml, 'utf-8');
        template = await vite.transformIndexHtml(req.originalUrl, template);
        return res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        vite.ssrFixStacktrace(e);
        return next(e);
      }
    });
  }

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\nPort ${PORT} is already in use.`);
      process.exit(1);
    }
    console.error('Server error:', err);
    process.exit(1);
  });

  try {
    if (process.platform === 'win32') {
      execSync(`powershell -Command "Get-NetTCPConnection -LocalPort ${PORT} -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -ne ${process.pid} } | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }"`, { stdio: 'ignore' });
    }
  } catch (_) {}

  const gracefulShutdown = (signal) => {
    console.log(`\n[Shutdown] Received ${signal}, closing server safely...`);
    gameStateManager.stop();
    io.emit('room:closed', { reason: 'Server restarting for maintenance.' });
    io.close(() => {
      server.close(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 4000).unref();
  };
  process.once('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.once('SIGINT', () => gracefulShutdown('SIGINT'));

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`\n=================================================`);
    console.log(`  NEON RUSH ARENA 2.0 — ONLINE RACING SERVER`);
    console.log(`=================================================`);
    console.log(`  Host Arena:    http://localhost:${PORT}`);
    console.log(`  Join URL:      ${playerUrl(lanIp)}`);
    console.log(`  3D Racer:      http://localhost:${PORT}/race`);
    console.log(`  Spectator:     http://localhost:${PORT}/spectator`);
    console.log(`  3D Garage:     http://localhost:${PORT}/garage`);
    console.log(`  Admin Panel:   http://localhost:${PORT}/admin`);
    console.log(`=================================================\n`);
  });
}

bootstrap().catch((err) => {
  console.error('Fatal server boot error:', err);
  process.exit(1);
});
