/**
 * NEON RUSH ARENA 2.0 — Room Manager
 * Manages isolated multiplayer rooms, private/password rooms, public matchmaking,
 * configurable race settings, deterministic slots (0..7), reconnect grace, and host migration.
 */
import { randomInt, randomBytes } from 'node:crypto';
import { CAR_CATALOG, sanitizeCustomization, DEFAULT_CUSTOMIZATION } from '../shared/vehicles.js';
import { isValidTrackId } from '../shared/tracks.js';
import { hashPassword, verifyPassword } from './auth.js';

export { CAR_CATALOG };

export function generateRoomCode() {
  const chars = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars.charAt(randomInt(chars.length));
  }
  return code;
}

export class RoomManager {
  constructor() {
    this.rooms = new Map();
    this.socketMap = new Map();
  }

  createRoom(hostSocketId, options = {}) {
    let roomCode = generateRoomCode();
    while (this.rooms.has(roomCode)) {
      roomCode = generateRoomCode();
    }

    const trackId = isValidTrackId(options.trackId) ? options.trackId : 'GRAND_PRIX';
    const totalLaps = Math.max(1, Math.min(5, Number(options.totalLaps) || 1));
    const maxPlayers = Math.max(2, Math.min(8, Number(options.maxPlayers) || 8));
    const passwordHash = typeof options.password === 'string' && options.password.trim().length > 0
      ? hashPassword(options.password.trim().slice(0, 32))
      : null;

    const room = {
      code: roomCode,
      hostId: hostSocketId,
      createdAt: Date.now(),
      state: 'LOBBY',
      mode: ['QUICK_RACE', 'MULTIPLAYER', 'PRIVATE_ROOM', 'TIME_TRIAL', 'AI_RACE', 'ELIMINATION', 'DRIFT', 'EXPO'].includes(options.mode) ? options.mode : 'MULTIPLAYER',
      totalLaps,
      maxPlayers,
      trackId,
      weather: options.weather === 'RAIN' ? 'RAIN' : 'CLEAR',
      timeOfDay: ['DAY', 'SUNSET', 'DUSK', 'NIGHT'].includes(options.timeOfDay) ? options.timeOfDay : null,
      guided: !!options.guided,
      collisions: options.collisions !== false,
      botDifficulty: ['EASY', 'NORMAL', 'PRO'].includes(options.botDifficulty) ? options.botDifficulty : 'NORMAL',
      isPrivate: !!options.isPrivate || !!passwordHash,
      passwordHash,
      spectatorToken: (!!options.isPrivate || !!passwordHash) ? randomBytes(12).toString('base64url') : null,
      spectators: new Set(),
      expoMode: !!options.expoMode,
      sponsorText: typeof options.sponsorText === 'string' ? options.sponsorText.replace(/[<>&"']/g, '').slice(0, 64) : '',
      players: new Map(),
      sessionMap: new Map(),
      disconnectedPlayers: new Map(),
      raceStartTime: 0,
      winner: null,
      results: [],
      top3Locked: false
    };

    this.rooms.set(roomCode, room);
    return room;
  }

  updateSettings(roomCode, patch = {}) {
    const room = this.getRoom(roomCode);
    if (!room || room.state !== 'LOBBY') return false;
    if (patch.trackId && isValidTrackId(patch.trackId)) room.trackId = patch.trackId;
    if (patch.totalLaps !== undefined) room.totalLaps = Math.max(1, Math.min(5, Number(patch.totalLaps) || 1));
    if (patch.maxPlayers !== undefined) room.maxPlayers = Math.max(2, Math.min(8, Number(patch.maxPlayers) || 8));
    if (patch.weather !== undefined) room.weather = patch.weather === 'RAIN' ? 'RAIN' : 'CLEAR';
    if (patch.timeOfDay !== undefined) room.timeOfDay = ['DAY', 'SUNSET', 'DUSK', 'NIGHT'].includes(patch.timeOfDay) ? patch.timeOfDay : null;
    if (patch.guided !== undefined) room.guided = !!patch.guided;
    if (patch.collisions !== undefined) room.collisions = !!patch.collisions;
    if (patch.expoMode !== undefined) room.expoMode = !!patch.expoMode;
    if (patch.botDifficulty && ['EASY', 'NORMAL', 'PRO'].includes(patch.botDifficulty)) room.botDifficulty = patch.botDifficulty;
    if (patch.mode && ['QUICK_RACE', 'MULTIPLAYER', 'PRIVATE_ROOM', 'TIME_TRIAL', 'AI_RACE', 'ELIMINATION', 'DRIFT', 'EXPO'].includes(patch.mode)) room.mode = patch.mode;
    if (typeof patch.sponsorText === 'string') room.sponsorText = patch.sponsorText.replace(/[<>&"']/g, '').slice(0, 64);
    return true;
  }

  selectTrack(roomCode, trackId) {
    const room = this.getRoom(roomCode);
    if (!room || room.state !== 'LOBBY' || !isValidTrackId(trackId)) return false;
    room.trackId = trackId;
    return true;
  }

  getRoom(roomCode) {
    if (!roomCode || typeof roomCode !== 'string') return null;
    return this.rooms.get(roomCode.toUpperCase().trim());
  }

  listPublicRooms() {
    return Array.from(this.rooms.values())
      .filter((r) => !r.isPrivate && !r.passwordHash && r.state === 'LOBBY' && r.players.size < r.maxPlayers)
      .map((r) => ({
        code: r.code,
        trackId: r.trackId,
        mode: r.mode,
        playerCount: r.players.size,
        maxPlayers: r.maxPlayers,
        totalLaps: r.totalLaps,
        weather: r.weather,
        guided: r.guided
      }));
  }

  getRoomByHostId(hostId) {
    for (const room of this.rooms.values()) {
      if (room.hostId === hostId) return room;
    }
    return null;
  }

  getPlayer(room, idOrSocketId) {
    if (!room) return null;
    if (room.players.has(idOrSocketId)) return room.players.get(idOrSocketId);
    for (const p of room.players.values()) {
      if (p.socketId === idOrSocketId || p.id === idOrSocketId || p.sessionId === idOrSocketId) return p;
    }
    return null;
  }

  getRoomByPlayerId(idOrSocketId) {
    const mapping = this.socketMap.get(idOrSocketId);
    if (mapping) return mapping.room;
    for (const room of this.rooms.values()) {
      if (room.players.has(idOrSocketId)) return room;
      for (const p of room.players.values()) {
        if (p.socketId === idOrSocketId || p.id === idOrSocketId || p.sessionId === idOrSocketId) return room;
      }
    }
    return null;
  }

  joinRoom(roomCode, socketId, playerName, preferredCarIndex = 0, clientSessionId = null, options = {}) {
    const room = this.getRoom(roomCode);
    if (!room) {
      return { error: 'Room not found. Please check code or scan host QR.' };
    }

    const effectiveSessionId = clientSessionId || socketId;

    // 1. Reconnect existing session without re-prompting password
    if (room.sessionMap.has(effectiveSessionId)) {
      const existingPlayerId = room.sessionMap.get(effectiveSessionId);
      const existingPlayer = room.players.get(existingPlayerId);
      if (existingPlayer) {
        if (existingPlayer.socketId !== socketId) this.socketMap.delete(existingPlayer.socketId);
        existingPlayer.socketId = socketId;
        existingPlayer.connected = true;
        if (options.userId && !existingPlayer.userId) existingPlayer.userId = options.userId;
        this.socketMap.set(socketId, { room, player: existingPlayer });
        return { success: true, room, player: existingPlayer, isReconnect: true };
      }
    }

    if (room.disconnectedPlayers.has(effectiveSessionId)) {
      const cached = room.disconnectedPlayers.get(effectiveSessionId);
      room.disconnectedPlayers.delete(effectiveSessionId);
      cached.socketId = socketId;
      cached.connected = true;
      room.players.set(cached.id, cached);
      room.sessionMap.set(effectiveSessionId, cached.id);
      this.socketMap.set(socketId, { room, player: cached });
      return { success: true, room, player: cached, isReconnect: true };
    }

    // 2. Verify optional room password for new joiners
    if (room.passwordHash) {
      const supplied = typeof options.password === 'string' ? options.password.trim() : '';
      if (!supplied || !verifyPassword(supplied, room.passwordHash)) {
        return { error: 'Incorrect room password.' };
      }
    }

    // 3. Reject new players during active race
    if (room.state !== 'LOBBY') {
      return { error: 'Race already in progress! Please wait for the current heat to finish.' };
    }

    // 4. Enforce room capacity (up to 8)
    const cap = Math.min(8, room.maxPlayers || 8);
    if (room.players.size >= cap) {
      return { error: `Room is full (maximum ${cap} racers supported).` };
    }

    // 5. Deterministic unique slot (0..7)
    const usedSlots = new Set(Array.from(room.players.values()).map((p) => p.slot));
    let assignedSlot = 0;
    for (let s = 0; s < 8; s++) {
      if (!usedSlots.has(s)) { assignedSlot = s; break; }
    }

    // 6. Vehicle assignment
    const usedCarIds = new Set(Array.from(room.players.values()).map((p) => p.car.id));
    let selectedCar = CAR_CATALOG[Math.max(0, Number(preferredCarIndex) || 0) % CAR_CATALOG.length];
    if (usedCarIds.has(selectedCar.id)) {
      const available = CAR_CATALOG.find((c) => !usedCarIds.has(c.id));
      selectedCar = available || CAR_CATALOG[assignedSlot % CAR_CATALOG.length];
    }

    const custom = sanitizeCustomization(options.customization || {}, selectedCar);
    const finalName = String(playerName || `Racer ${assignedSlot + 1}`).trim().slice(0, 14) || `Racer ${assignedSlot + 1}`;
    const playerId = `player_${assignedSlot + 1}_${socketId.slice(0, 5)}`;

    const player = {
      id: playerId,
      socketId,
      sessionId: effectiveSessionId,
      userId: options.userId || null,
      name: finalName,
      car: { ...selectedCar, color: custom.color, secondaryColor: custom.secondaryColor },
      customization: custom,
      slot: assignedSlot,
      ready: true,
      connected: true,
      joinedAt: Date.now(),
      lap: 1,
      checkpoint: 0,
      progress: 0,
      position: assignedSlot + 1,
      finished: false,
      eliminated: false,
      health: 100,
      finishTime: 0,
      bestLapTime: 0,
      lapStartTime: 0,
      driftScore: 0,
      inputs: { steer: 0, throttle: 0, brake: 0, nitro: false, drift: false, horn: false, reset: false },
      inputSequence: -1,
      lastInputAt: 0
    };

    room.players.set(player.id, player);
    room.sessionMap.set(effectiveSessionId, player.id);
    this.socketMap.set(socketId, { room, player });

    return { success: true, room, player, isReconnect: false };
  }

  updatePlayerInputs(idOrSocketId, inputs = {}) {
    const mapping = this.socketMap.get(idOrSocketId);
    const room = mapping ? mapping.room : this.getRoomByPlayerId(idOrSocketId);
    const player = mapping ? mapping.player : this.getPlayer(room, idOrSocketId);
    if (!room || !player) return null;

    if (mapping && player.socketId !== idOrSocketId) return null;
    const sequence = Number.isInteger(inputs.sequence) ? inputs.sequence : null;
    if (sequence !== null && sequence <= player.inputSequence) return { room, player, stale: true };
    if (sequence !== null) player.inputSequence = sequence;
    player.lastInputAt = Date.now();

    if (typeof inputs.steer === 'number' && Number.isFinite(inputs.steer)) {
      player.inputs.steer = Math.max(-1, Math.min(1, inputs.steer));
    }
    if (typeof inputs.throttle === 'number' && Number.isFinite(inputs.throttle)) {
      player.inputs.throttle = Math.max(0, Math.min(1, inputs.throttle));
    }
    if (typeof inputs.brake === 'number' && Number.isFinite(inputs.brake)) {
      player.inputs.brake = Math.max(0, Math.min(1, inputs.brake));
    }
    if (typeof inputs.nitro === 'boolean') player.inputs.nitro = inputs.nitro;
    if (typeof inputs.drift === 'boolean') player.inputs.drift = inputs.drift;
    if (typeof inputs.horn === 'boolean') player.inputs.horn = inputs.horn;
    if (typeof inputs.reset === 'boolean') player.inputs.reset = inputs.reset;

    return { room, player, stale: false, sequence: player.inputSequence };
  }

  isHost(roomCode, socketId) {
    const room = this.getRoom(roomCode);
    return !!room && room.hostId === socketId;
  }

  handleDisconnect(socketId) {
    if (this.socketMap.has(socketId)) this.socketMap.delete(socketId);

    for (const [code, room] of this.rooms.entries()) {
      if (room.hostId === socketId) {
        const successor = Array.from(room.players.values()).find((p) => p.connected && !p.isBot && p.socketId !== socketId);
        if (successor) {
          room.hostId = successor.socketId;
          return { type: 'host_migrated', roomCode: code, newHostId: successor.socketId, room };
        }
        this.rooms.delete(code);
        return { type: 'host_disconnected', roomCode: code, players: Array.from(room.players.keys()) };
      }

      const player = this.getPlayer(room, socketId);
      if (player) {
        player.connected = false;
        if (room.state === 'RACING' || room.state === 'COUNTDOWN') {
          player.inputs = { steer: 0, throttle: 0, brake: 0.5, nitro: false, drift: false, horn: false, reset: false };
          return { type: 'player_disconnected_grace', room, player };
        }
        room.disconnectedPlayers.set(player.sessionId || player.id, player);
        return { type: 'player_disconnected', room, player };
      }
    }

    return null;
  }

  addBot(roomCode) {
    const room = this.getRoom(roomCode);
    if (!room || room.players.size >= Math.min(8, room.maxPlayers || 8)) return null;

    const usedSlots = new Set(Array.from(room.players.values()).map((p) => p.slot));
    let assignedSlot = 0;
    for (let s = 0; s < 8; s++) {
      if (!usedSlots.has(s)) { assignedSlot = s; break; }
    }

    const usedCarIds = new Set(Array.from(room.players.values()).map((p) => p.car.id));
    const selectedCar = CAR_CATALOG.find((c) => !usedCarIds.has(c.id)) || CAR_CATALOG[assignedSlot % CAR_CATALOG.length];
    const botId = `bot_${Date.now()}_${assignedSlot + 1}`;
    const botPlayer = {
      id: botId,
      socketId: botId,
      sessionId: botId,
      name: `AI Racer ${assignedSlot + 1}`,
      car: { ...selectedCar },
      customization: { ...DEFAULT_CUSTOMIZATION, color: selectedCar.color, secondaryColor: selectedCar.secondaryColor },
      slot: assignedSlot,
      ready: true,
      connected: true,
      isBot: true,
      joinedAt: Date.now(),
      lap: 1,
      checkpoint: 0,
      progress: 0,
      position: assignedSlot + 1,
      finished: false,
      eliminated: false,
      health: 100,
      finishTime: 0,
      bestLapTime: 0,
      lapStartTime: 0,
      driftScore: 0,
      inputs: { steer: 0, throttle: 0, brake: 0, nitro: false, drift: false, horn: false, reset: false }
    };

    room.players.set(botId, botPlayer);
    return { room, player: botPlayer };
  }

  removeRoom(roomCode) {
    const code = String(roomCode || '').toUpperCase().trim();
    const room = this.rooms.get(code);
    if (room) {
      if (room.resetTimer) clearTimeout(room.resetTimer);
      if (room.countdownInterval) clearInterval(room.countdownInterval);
      for (const p of room.players.values()) this.socketMap.delete(p.socketId);
    }
    this.rooms.delete(code);
  }

  getPublicRoomData(room) {
    return {
      code: room.code,
      state: room.state,
      mode: room.mode,
      totalLaps: room.totalLaps,
      maxPlayers: room.maxPlayers,
      trackId: room.trackId || 'GRAND_PRIX',
      weather: room.weather,
      timeOfDay: room.timeOfDay,
      guided: room.guided,
      collisions: room.collisions,
      botDifficulty: room.botDifficulty,
      isPrivate: room.isPrivate,
      hasPassword: !!room.passwordHash,
      spectatorCount: room.spectators ? room.spectators.size : 0,
      expoMode: room.expoMode,
      sponsorText: room.sponsorText,
      playerCount: room.players.size,
      players: Array.from(room.players.values()).map((p) => ({
        id: p.id,
        name: p.name,
        car: p.car,
        customization: p.customization,
        slot: p.slot,
        ready: p.ready,
        connected: p.connected,
        isBot: !!p.isBot,
        lap: p.lap,
        checkpoint: p.checkpoint,
        progress: p.progress,
        position: p.position,
        finished: p.finished,
        eliminated: p.eliminated,
        health: p.health,
        finishTime: p.finishTime
      })),
      winner: room.winner ? { id: room.winner.id, name: room.winner.name, car: room.winner.car } : null,
      results: room.results,
      top3Locked: room.top3Locked
    };
  }
}
