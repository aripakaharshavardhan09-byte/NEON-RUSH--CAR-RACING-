/**
 * NEON RUSH ARENA 2.0 — Persistent Data Store
 * Uses built-in Node.js SQLite (`node:sqlite`, WAL mode) for zero-cost local & VPS
 * deployments, preserving existing guest `drivers` / `races` / `entries` tables.
 * See db/migrations/001_init_postgres.sql for the matching PostgreSQL schema.
 */
import { createHash, randomUUID } from 'node:crypto';
import { CAR_CATALOG, sanitizeCustomization, DEFAULT_CUSTOMIZATION } from '../shared/vehicles.js';
import { TRACK_CATALOG } from '../shared/tracks.js';
import { hashPassword, verifyPassword, generateToken, hashToken, SESSION_TTL_MS } from './auth.js';

let DatabaseSync = null;
try {
  ({ DatabaseSync } = await import('node:sqlite'));
} catch (err) {
  console.warn('[Store] node:sqlite unavailable in this runtime, using in-memory fallback:', err.message);
}

const dbPath = process.env.DB_PATH || 'arena.sqlite';
export let dbMode = 'memory';
export let db = null;

if (DatabaseSync) {
  try {
    db = new DatabaseSync(dbPath);
    dbMode = 'sqlite';
  } catch (err) {
    console.warn(`[Store] Could not open SQLite at "${dbPath}" (${err.message}); falling back to in-memory SQLite.`);
    try {
      db = new DatabaseSync(':memory:');
      dbMode = 'sqlite-memory';
    } catch (memErr) {
      console.warn('[Store] In-memory SQLite unavailable, using JS Map fallback:', memErr.message);
      db = null;
      dbMode = 'memory';
    }
  }
}

// Lightweight in-memory fallback store used ONLY if node:sqlite is missing on the host runtime
const mem = {
  drivers: new Map(),
  races: [],
  users: new Map(),
  sessions: new Map(),
  customizations: new Map(),
  settings: new Map(),
  friendships: new Map(),
  blocks: new Set(),
  reports: [],
  achievements: new Map(),
  tournaments: [],
  leaderboards: [],
  logs: []
};

if (db) db.exec(`
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

-- Legacy guest tables (preserved for backwards compatibility & migration)
CREATE TABLE IF NOT EXISTS drivers(
  id TEXT PRIMARY KEY,
  name TEXT,
  car TEXT,
  updated INTEGER
);
CREATE TABLE IF NOT EXISTS races(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  track TEXT,
  started INTEGER,
  ended INTEGER,
  results TEXT
);
CREATE TABLE IF NOT EXISTS entries(
  race INTEGER,
  driver TEXT,
  player TEXT,
  PRIMARY KEY(race, player)
);
CREATE INDEX IF NOT EXISTS by_driver ON entries(driver, race);

-- Arena 2.0 relational tables
CREATE TABLE IF NOT EXISTS users(
  id TEXT PRIMARY KEY,
  player_tag TEXT UNIQUE NOT NULL,
  username TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'player',
  avatar_color TEXT NOT NULL DEFAULT '#00f0ff',
  selected_car_id TEXT NOT NULL DEFAULT 'apex_supercar',
  privacy_profile TEXT NOT NULL DEFAULT 'public',
  allow_invites INTEGER NOT NULL DEFAULT 1,
  email_verified INTEGER NOT NULL DEFAULT 0,
  rating INTEGER NOT NULL DEFAULT 1000,
  xp INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  races_played INTEGER NOT NULL DEFAULT 0,
  best_lap_ms INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS auth_sessions(
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  user_agent TEXT
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON auth_sessions(user_id);

CREATE TABLE IF NOT EXISTS vehicle_customizations(
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  car_id TEXT NOT NULL,
  config_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(user_id, car_id)
);

CREATE TABLE IF NOT EXISTS user_settings(
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  settings_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS friendships(
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending',
  requested_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY(user_id, friend_id)
);

CREATE TABLE IF NOT EXISTS player_blocks(
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY(user_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS player_reports(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_id TEXT,
  target_username TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS achievements(
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  icon TEXT NOT NULL,
  xp_reward INTEGER NOT NULL DEFAULT 100
);

CREATE TABLE IF NOT EXISTS user_achievements(
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
  unlocked_at INTEGER NOT NULL,
  PRIMARY KEY(user_id, achievement_id)
);

CREATE TABLE IF NOT EXISTS tournaments(
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  track_id TEXT NOT NULL,
  max_players INTEGER NOT NULL DEFAULT 8,
  status TEXT NOT NULL DEFAULT 'open',
  created_by TEXT,
  starts_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS leaderboard_records(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  driver_name TEXT NOT NULL,
  track_id TEXT NOT NULL,
  car_id TEXT NOT NULL,
  finish_time_ms INTEGER NOT NULL,
  best_lap_ms INTEGER,
  mode TEXT NOT NULL DEFAULT 'MULTIPLAYER',
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_lb_track_time ON leaderboard_records(track_id, finish_time_ms ASC);

CREATE TABLE IF NOT EXISTS audit_logs(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT,
  action TEXT NOT NULL,
  meta TEXT,
  created_at INTEGER NOT NULL
);
`);

// Seed default achievements
const seedAchievements = [
  ['first_race', 'First Grid', 'Complete your first online or solo race.', '🏁', 100],
  ['first_win', 'Checkered Glory', 'Finish P1 in any race.', '👑', 250],
  ['podium_3', 'Podium Regular', 'Finish inside the top 3 in a race.', '🥉', 150],
  ['garage_tuner', 'Custom Built', 'Save a custom vehicle build in the Garage.', '🎨', 100],
  ['veteran_10', 'Seasoned Driver', 'Complete 10 races across any track.', '🔥', 400],
  ['social_star', 'Crew Chief', 'Add a friend to your gaming network.', '🤝', 120]
];
if (db) {
  const insertAch = db.prepare('INSERT OR IGNORE INTO achievements(id,title,description,icon,xp_reward) VALUES(?,?,?,?,?)');
  for (const a of seedAchievements) insertAch.run(...a);

  // Optional admin bootstrap via env vars (never hardcoded passwords)
  if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
    const existing = db.prepare('SELECT id FROM users WHERE email=?').get(process.env.ADMIN_EMAIL.toLowerCase());
    if (!existing) {
      const now = Date.now();
      db.prepare(`
        INSERT INTO users(id, player_tag, username, email, password_hash, role, avatar_color, created_at, updated_at)
        VALUES(?,?,?,?,?,'admin','#00f0ff',?,?)
      `).run(
        randomUUID(),
        'NR-ADMIN',
        process.env.ADMIN_USERNAME || 'Admin',
        process.env.ADMIN_EMAIL.toLowerCase(),
        hashPassword(process.env.ADMIN_PASSWORD),
        now,
        now
      );
    }
  }
}

const sessionHash = (p) => createHash('sha256').update(p.sessionId || p.id || 'anon').digest('hex');

export function logAudit(actor, action, meta = null) {
  if (!db) {
    mem.logs.unshift({ actor: actor || 'system', action, meta: meta ? JSON.stringify(meta) : null, created_at: Date.now() });
    if (mem.logs.length > 100) mem.logs.pop();
    return;
  }
  try {
    db.prepare('INSERT INTO audit_logs(actor, action, meta, created_at) VALUES(?,?,?,?)')
      .run(actor || 'system', action, meta ? JSON.stringify(meta) : null, Date.now());
  } catch (_) {}
}

// --- Legacy guest helpers (preserved) ---
export function saveDriver(p) {
  if (!db) {
    mem.drivers.set(sessionHash(p), { name: p.name, car: p.car, updated: Date.now() });
    return;
  }
  try {
    db.prepare('INSERT OR REPLACE INTO drivers VALUES(?,?,?,?)').run(sessionHash(p), p.name, JSON.stringify(p.car), Date.now());
  } catch (e) {
    console.error('saveDriver failed:', e.message);
  }
}

export function history(p) {
  if (!db) {
    const h = sessionHash(p);
    return mem.races.filter((r) => r.entries.some((e) => e.driver === h)).slice(0, 10)
      .map((r) => {
        const ent = r.entries.find((e) => e.driver === h);
        return { track: r.track, date: r.started, result: r.results.find((res) => res.playerId === ent?.player) };
      });
  }
  try {
    return db.prepare('SELECT track,started,results,player FROM races JOIN entries ON races.id=entries.race WHERE driver=? ORDER BY races.id DESC LIMIT 10')
      .all(sessionHash(p))
      .map((row) => ({
        track: row.track,
        date: row.started,
        result: JSON.parse(row.results).find((r) => r.playerId === row.player)
      }));
  } catch {
    return [];
  }
}

export function archive(room) {
  const ended = Date.now();
  if (!db) {
    const entries = [];
    for (const p of room.players.values()) if (!p.isBot) entries.push({ driver: sessionHash(p), player: p.id });
    mem.races.unshift({ id: mem.races.length + 1, track: room.trackId, started: room.raceStartTime || ended, ended, results: room.results, entries });
    if (mem.races.length > 50) mem.races.pop();
    return;
  }
  db.exec('BEGIN');
  try {
    const race = db.prepare('INSERT INTO races(track,started,ended,results) VALUES(?,?,?,?)')
      .run(room.trackId, room.raceStartTime || ended, ended, JSON.stringify(room.results)).lastInsertRowid;
    const insertEntry = db.prepare('INSERT INTO entries VALUES(?,?,?)');
    const insertLb = db.prepare('INSERT INTO leaderboard_records(user_id,driver_name,track_id,car_id,finish_time_ms,best_lap_ms,mode,created_at) VALUES(?,?,?,?,?,?,?,?)');
    const updateUser = db.prepare('UPDATE users SET races_played = races_played + 1, wins = wins + ?, xp = xp + ?, rating = MAX(100, rating + ?), best_lap_ms = CASE WHEN ? IS NOT NULL AND (best_lap_ms IS NULL OR ? < best_lap_ms) THEN ? ELSE best_lap_ms END, updated_at = ? WHERE id = ?');

    for (const p of room.players.values()) {
      if (p.isBot) continue;
      insertEntry.run(race, sessionHash(p), p.id);
      const res = room.results.find((r) => r.playerId === p.id);
      if (res && res.finished && res.finishTime > 0) {
        insertLb.run(
          p.userId || null,
          p.name,
          room.trackId,
          p.car?.id || 'apex_supercar',
          Math.round(res.finishTime),
          res.bestLapTime ? Math.round(res.bestLapTime) : null,
          room.mode || 'MULTIPLAYER',
          ended
        );
      }
      if (p.userId) {
        const won = res && res.finished && res.position === 1 ? 1 : 0;
        const podium = res && res.finished && res.position <= 3;
        const xpGain = won ? 150 : (podium ? 90 : (res?.finished ? 50 : 20));
        const ratingDelta = won ? 25 : (podium ? 10 : (res?.eliminated ? -12 : -4));
        const lapMs = res?.bestLapTime ? Math.round(res.bestLapTime) : null;
        updateUser.run(won, xpGain, ratingDelta, lapMs, lapMs, lapMs, ended, p.userId);
        unlockAchievement(p.userId, 'first_race');
        if (won) unlockAchievement(p.userId, 'first_win');
        if (podium) unlockAchievement(p.userId, 'podium_3');
        const stats = db.prepare('SELECT races_played FROM users WHERE id=?').get(p.userId);
        if (stats && stats.races_played >= 10) unlockAchievement(p.userId, 'veteran_10');
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    console.error('Archive failed', e);
  }
}

// --- User Accounts & Auth ---
export function publicUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    playerTag: row.player_tag,
    username: row.username,
    email: row.email,
    role: row.role,
    avatarColor: row.avatar_color,
    selectedCarId: row.selected_car_id,
    privacyProfile: row.privacy_profile,
    allowInvites: !!row.allow_invites,
    rating: row.rating,
    xp: row.xp,
    wins: row.wins,
    racesPlayed: row.races_played,
    bestLapMs: row.best_lap_ms,
    createdAt: row.created_at
  };
}

export function registerUser({ username, email, password, avatarColor }) {
  if (!db) return { error: 'Account storage requires Node 22.13+ SQLite or PostgreSQL DATABASE_URL.' };
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanName = String(username || '').trim();
  if (db.prepare('SELECT 1 FROM users WHERE email=? OR LOWER(username)=LOWER(?)').get(cleanEmail, cleanName)) {
    return { error: 'An account with that email or username already exists.' };
  }
  const id = randomUUID();
  const tag = 'NR-' + id.replace(/-/g, '').slice(0, 6).toUpperCase();
  const now = Date.now();
  const color = /^#[0-9a-f]{6}$/i.test(avatarColor || '') ? avatarColor : '#00f0ff';

  db.prepare(`
    INSERT INTO users(id, player_tag, username, email, password_hash, role, avatar_color, created_at, updated_at)
    VALUES(?,?,?,?,?,'player',?,?,?)
  `).run(id, tag, cleanName, cleanEmail, hashPassword(password), color, now, now);

  const token = createSession(id, 'registration');
  const row = db.prepare('SELECT * FROM users WHERE id=?').get(id);
  logAudit(cleanName, 'user.register', { id });
  return { user: publicUser(row), token };
}

export function loginUser({ email, password, userAgent }) {
  if (!db) return { error: 'Account storage requires Node 22.13+ SQLite or PostgreSQL DATABASE_URL.' };
  const cleanEmail = String(email || '').trim().toLowerCase();
  const row = db.prepare('SELECT * FROM users WHERE email=?').get(cleanEmail);
  if (!row || !verifyPassword(password, row.password_hash)) {
    return { error: 'Invalid email or password.' };
  }
  const token = createSession(row.id, userAgent || '');
  logAudit(row.username, 'user.login');
  return { user: publicUser(row), token };
}

export function createSession(userId, userAgent = '') {
  const token = generateToken(32);
  const now = Date.now();
  db.prepare('INSERT INTO auth_sessions(token_hash, user_id, created_at, expires_at, user_agent) VALUES(?,?,?,?,?)')
    .run(hashToken(token), userId, now, now + SESSION_TTL_MS, String(userAgent).slice(0, 200));
  return token;
}

export function getUserByToken(token) {
  if (!token || !db) return null;
  const now = Date.now();
  const row = db.prepare(`
    SELECT u.* FROM auth_sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ? AND s.expires_at > ?
  `).get(hashToken(token), now);
  return row ? publicUser(row) : null;
}

export function revokeSession(token) {
  if (!token || !db) return;
  db.prepare('DELETE FROM auth_sessions WHERE token_hash=?').run(hashToken(token));
}

export function deleteUserAccount(userId) {
  const row = db.prepare('SELECT username FROM users WHERE id=?').get(userId);
  db.prepare('DELETE FROM users WHERE id=?').run(userId);
  logAudit(row?.username || userId, 'user.delete');
}

export function updateUserProfile(userId, patch = {}) {
  const row = db.prepare('SELECT * FROM users WHERE id=?').get(userId);
  if (!row) return null;
  const avatarColor = /^#[0-9a-f]{6}$/i.test(patch.avatarColor || '') ? patch.avatarColor : row.avatar_color;
  const selectedCarId = CAR_CATALOG.some((c) => c.id === patch.selectedCarId) ? patch.selectedCarId : row.selected_car_id;
  const privacy = ['public', 'friends', 'private'].includes(patch.privacyProfile) ? patch.privacyProfile : row.privacy_profile;
  const allowInvites = patch.allowInvites === undefined ? row.allow_invites : (patch.allowInvites ? 1 : 0);

  db.prepare('UPDATE users SET avatar_color=?, selected_car_id=?, privacy_profile=?, allow_invites=?, updated_at=? WHERE id=?')
    .run(avatarColor, selectedCarId, privacy, allowInvites, Date.now(), userId);
  return publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(userId));
}

// --- Garage & Customization ---
export function getUserGarage(userId) {
  const rows = db.prepare('SELECT car_id, config_json, updated_at FROM vehicle_customizations WHERE user_id=?').all(userId);
  const configs = {};
  for (const r of rows) {
    try { configs[r.car_id] = JSON.parse(r.config_json); } catch {}
  }
  const user = db.prepare('SELECT selected_car_id FROM users WHERE id=?').get(userId);
  return {
    selectedCarId: user?.selected_car_id || CAR_CATALOG[0].id,
    vehicles: CAR_CATALOG.map((car) => ({
      ...car,
      customization: configs[car.id] || { ...DEFAULT_CUSTOMIZATION, color: car.color, secondaryColor: car.secondaryColor }
    }))
  };
}

export function saveVehicleCustomization(userId, carId, rawConfig) {
  const baseCar = CAR_CATALOG.find((c) => c.id === carId);
  if (!baseCar) return { error: 'Unknown vehicle ID' };
  const config = sanitizeCustomization(rawConfig, baseCar);
  const now = Date.now();
  db.prepare('INSERT OR REPLACE INTO vehicle_customizations(user_id, car_id, config_json, updated_at) VALUES(?,?,?,?)')
    .run(userId, carId, JSON.stringify(config), now);
  db.prepare('UPDATE users SET selected_car_id=?, updated_at=? WHERE id=?').run(carId, now, userId);
  unlockAchievement(userId, 'garage_tuner');
  return { carId, customization: config };
}

export function getUserVehicleConfig(userId, carId) {
  if (!userId || !carId || !db) return null;
  const row = db.prepare('SELECT config_json FROM vehicle_customizations WHERE user_id=? AND car_id=?').get(userId, carId);
  if (!row) return null;
  try { return JSON.parse(row.config_json); } catch { return null; }
}

// --- Settings ---
export function getUserSettings(userId) {
  const row = db.prepare('SELECT settings_json FROM user_settings WHERE user_id=?').get(userId);
  if (!row) {
    return { graphics: 'auto', audioMaster: 0.8, audioEngine: 0.85, audioSfx: 0.9, controlMode: 'touch', handedness: 'right', sensitivity: 1.0 };
  }
  try { return JSON.parse(row.settings_json); } catch { return {}; }
}

export function saveUserSettings(userId, settings) {
  const clean = {
    graphics: ['low', 'medium', 'high', 'ultra', 'auto'].includes(settings?.graphics) ? settings.graphics : 'auto',
    audioMaster: Math.max(0, Math.min(1, Number(settings?.audioMaster ?? 0.8))),
    audioEngine: Math.max(0, Math.min(1, Number(settings?.audioEngine ?? 0.85))),
    audioSfx: Math.max(0, Math.min(1, Number(settings?.audioSfx ?? 0.9))),
    controlMode: ['touch', 'tilt', 'keyboard', 'gamepad'].includes(settings?.controlMode) ? settings.controlMode : 'touch',
    handedness: settings?.handedness === 'left' ? 'left' : 'right',
    sensitivity: Math.max(0.4, Math.min(2.0, Number(settings?.sensitivity ?? 1.0)))
  };
  db.prepare('INSERT OR REPLACE INTO user_settings(user_id, settings_json, updated_at) VALUES(?,?,?)')
    .run(userId, JSON.stringify(clean), Date.now());
  return clean;
}

// --- Achievements ---
export function unlockAchievement(userId, achievementId) {
  try {
    const res = db.prepare('INSERT OR IGNORE INTO user_achievements(user_id, achievement_id, unlocked_at) VALUES(?,?,?)')
      .run(userId, achievementId, Date.now());
    if (res.changes > 0) {
      const ach = db.prepare('SELECT xp_reward FROM achievements WHERE id=?').get(achievementId);
      if (ach) db.prepare('UPDATE users SET xp = xp + ? WHERE id=?').run(ach.xp_reward, userId);
    }
  } catch (_) {}
}

export function getUserAchievements(userId) {
  return db.prepare(`
    SELECT a.id, a.title, a.description, a.icon, a.xp_reward, ua.unlocked_at
    FROM achievements a
    LEFT JOIN user_achievements ua ON ua.achievement_id = a.id AND ua.user_id = ?
    ORDER BY ua.unlocked_at DESC, a.xp_reward ASC
  `).all(userId);
}

// --- Leaderboards & History ---
export function getLeaderboard(trackId = 'ALL', limit = 25) {
  if (!db) return [];
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 25));
  if (trackId && trackId !== 'ALL') {
    return db.prepare(`
      SELECT driver_name, track_id, car_id, finish_time_ms, best_lap_ms, mode, created_at
      FROM leaderboard_records
      WHERE track_id = ?
      ORDER BY finish_time_ms ASC
      LIMIT ?
    `).all(trackId, safeLimit);
  }
  return db.prepare(`
    SELECT username AS driver_name, player_tag, rating, wins, races_played, best_lap_ms, avatar_color, selected_car_id
    FROM users
    WHERE privacy_profile != 'private'
    ORDER BY rating DESC, wins DESC
    LIMIT ?
  `).all(safeLimit);
}

export function getUserRaceHistory(userId, limit = 20) {
  const safeLimit = Math.max(1, Math.min(50, Number(limit) || 20));
  return db.prepare(`
    SELECT track_id, car_id, finish_time_ms, best_lap_ms, mode, created_at
    FROM leaderboard_records
    WHERE user_id = ?
    ORDER BY created_at DESC
    LIMIT ?
  `).all(userId, safeLimit);
}

// --- Social: Friends, Requests, Blocking, Reporting ---
export function sendFriendRequest(userId, targetUsername) {
  const target = db.prepare('SELECT id, username FROM users WHERE LOWER(username)=LOWER(?) OR player_tag=?').get(targetUsername, targetUsername);
  if (!target) return { error: 'Player not found.' };
  if (target.id === userId) return { error: 'You cannot add yourself.' };
  const blocked = db.prepare('SELECT 1 FROM player_blocks WHERE (user_id=? AND blocked_id=?) OR (user_id=? AND blocked_id=?)')
    .get(userId, target.id, target.id, userId);
  if (blocked) return { error: 'Cannot send request to this player.' };
  const [a, b] = userId < target.id ? [userId, target.id] : [target.id, userId];
  const existing = db.prepare('SELECT * FROM friendships WHERE user_id=? AND friend_id=?').get(a, b);
  if (existing) {
    if (existing.status === 'accepted') return { error: 'Already friends.' };
    if (existing.requested_by !== userId) {
      db.prepare('UPDATE friendships SET status=?, updated_at=? WHERE user_id=? AND friend_id=?').run('accepted', Date.now(), a, b);
      unlockAchievement(userId, 'social_star');
      unlockAchievement(target.id, 'social_star');
      return { status: 'accepted', friend: target.username };
    }
    return { error: 'Friend request already pending.' };
  }
  const now = Date.now();
  db.prepare('INSERT INTO friendships(user_id, friend_id, status, requested_by, created_at, updated_at) VALUES(?,?,?,?,?,?)')
    .run(a, b, 'pending', userId, now, now);
  return { status: 'pending', friend: target.username };
}

export function respondFriendRequest(userId, requesterId, accept) {
  const [a, b] = userId < requesterId ? [userId, requesterId] : [requesterId, userId];
  const existing = db.prepare('SELECT * FROM friendships WHERE user_id=? AND friend_id=? AND status=?').get(a, b, 'pending');
  if (!existing || existing.requested_by === userId) return { error: 'Request not found.' };
  if (accept) {
    db.prepare('UPDATE friendships SET status=?, updated_at=? WHERE user_id=? AND friend_id=?').run('accepted', Date.now(), a, b);
    unlockAchievement(userId, 'social_star');
    unlockAchievement(requesterId, 'social_star');
    return { status: 'accepted' };
  }
  db.prepare('DELETE FROM friendships WHERE user_id=? AND friend_id=?').run(a, b);
  return { status: 'declined' };
}

export function getFriends(userId) {
  return db.prepare(`
    SELECT u.id, u.username, u.player_tag, u.avatar_color, u.rating, u.wins, f.status, f.requested_by, f.updated_at
    FROM friendships f
    JOIN users u ON u.id = CASE WHEN f.user_id = ? THEN f.friend_id ELSE f.user_id END
    WHERE f.user_id = ? OR f.friend_id = ?
    ORDER BY f.status ASC, f.updated_at DESC
  `).all(userId, userId, userId);
}

export function blockPlayer(userId, targetUsername) {
  const target = db.prepare('SELECT id FROM users WHERE LOWER(username)=LOWER(?)').get(targetUsername);
  if (!target || target.id === userId) return { error: 'Invalid player.' };
  db.prepare('INSERT OR IGNORE INTO player_blocks(user_id, blocked_id, created_at) VALUES(?,?,?)').run(userId, target.id, Date.now());
  const [a, b] = userId < target.id ? [userId, target.id] : [target.id, userId];
  db.prepare('DELETE FROM friendships WHERE user_id=? AND friend_id=?').run(a, b);
  return { blocked: true };
}

export function submitReport({ reporterId, targetUsername, reason, details }) {
  db.prepare('INSERT INTO player_reports(reporter_id, target_username, reason, details, created_at) VALUES(?,?,?,?,?)')
    .run(reporterId || null, String(targetUsername || '').slice(0, 32), String(reason || 'Other').slice(0, 64), String(details || '').slice(0, 400), Date.now());
  logAudit(reporterId || 'guest', 'player.report', { targetUsername, reason });
  return { submitted: true };
}

// --- Tournaments ---
export function listTournaments() {
  if (!db) return mem.tournaments;
  return db.prepare('SELECT * FROM tournaments ORDER BY created_at DESC LIMIT 20').all();
}

export function createTournament({ title, trackId, maxPlayers = 8, createdBy, startsAt }) {
  const id = randomUUID();
  const safeTrack = TRACK_CATALOG.some((t) => t.id === trackId) ? trackId : 'GRAND_PRIX';
  db.prepare('INSERT INTO tournaments(id, title, track_id, max_players, status, created_by, starts_at, created_at) VALUES(?,?,?,?,?,?,?,?)')
    .run(id, String(title || 'Arena Cup').slice(0, 64), safeTrack, Math.max(2, Math.min(8, Number(maxPlayers) || 8)), 'open', createdBy || null, startsAt || Date.now(), Date.now());
  return db.prepare('SELECT * FROM tournaments WHERE id=?').get(id);
}

// --- Admin Overview & Export ---
export function getAdminStats(roomManager) {
  const userCount = db ? db.prepare('SELECT COUNT(*) AS c FROM users').get().c : mem.users.size;
  const raceCount = db ? db.prepare('SELECT COUNT(*) AS c FROM races').get().c : mem.races.length;
  const openReports = db ? db.prepare('SELECT * FROM player_reports WHERE status=? ORDER BY created_at DESC LIMIT 25').all('open') : [];
  const recentRaces = db ? db.prepare('SELECT id, track, started, ended FROM races ORDER BY id DESC LIMIT 15').all() : mem.races.slice(0, 15);
  const logs = db ? db.prepare('SELECT actor, action, meta, created_at FROM audit_logs ORDER BY id DESC LIMIT 30').all() : mem.logs.slice(0, 30);
  const rooms = Array.from(roomManager.rooms.values()).map((r) => ({
    code: r.code,
    state: r.state,
    trackId: r.trackId,
    mode: r.mode || 'MULTIPLAYER',
    players: r.players.size,
    expoMode: !!r.expoMode,
    createdAt: r.createdAt
  }));
  const onlinePlayers = rooms.reduce((sum, r) => sum + r.players, 0);

  return {
    users: userCount,
    totalRaces: raceCount,
    activeRooms: rooms.length,
    onlinePlayers,
    uptimeSec: Math.round(process.uptime()),
    memoryMb: Math.round(process.memoryUsage().rss / 1024 / 1024),
    rooms,
    openReports,
    recentRaces,
    logs,
    tournaments: listTournaments()
  };
}

export function resolveReport(reportId, status = 'resolved') {
  db.prepare('UPDATE player_reports SET status=? WHERE id=?').run(status, Number(reportId));
  return { ok: true };
}

export function exportUserData(userId) {
  return {
    profile: publicUser(db.prepare('SELECT * FROM users WHERE id=?').get(userId)),
    garage: getUserGarage(userId),
    settings: getUserSettings(userId),
    achievements: getUserAchievements(userId),
    history: getUserRaceHistory(userId, 50),
    friends: getFriends(userId)
  };
}
