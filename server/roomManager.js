/**
 * Predefined car profiles with distinct aesthetics and performance stats
 */
export const CAR_CATALOG = [
  { id: 'apex_supercar', type: 'SUPERCAR', name: 'Apex Supercar GT', color: '#dc2626', secondaryColor: '#450a0a', speed: 98, accel: 92, handling: 95 },
  { id: 'solar_hypercar', type: 'HYPERCAR', name: 'Solar Hypercar Prototype', color: '#eab308', secondaryColor: '#422006', speed: 97, accel: 93, handling: 94 },
  { id: 'formula_pro', type: 'FORMULA', name: 'Apex Formula Pro', color: '#00f0ff', secondaryColor: '#003366', speed: 99, accel: 98, handling: 98 },
  { id: 'speedster_gt', type: 'COUPE', name: 'GT Sports Coupe', color: '#0f172a', secondaryColor: '#00f0ff', speed: 95, accel: 93, handling: 94 },
  { id: 'titan_muscle', type: 'MUSCLE', name: 'V8 Muscle GT', color: '#1d4ed8', secondaryColor: '#172554', speed: 94, accel: 97, handling: 87 },
  { id: 'falcon_sedan', type: 'SEDAN', name: 'Performance Sedan V6', color: '#f8fafc', secondaryColor: '#1e293b', speed: 92, accel: 96, handling: 91 },
  { id: 'thar_suv', type: 'SUV', name: 'Thar 4x4 Off-Road Beast', color: '#1c1917', secondaryColor: '#dc2626', speed: 93, accel: 95, handling: 90 },
  { id: 'hot_hatch', type: 'HATCH', name: 'Turbo Drift Hot Hatch', color: '#059669', secondaryColor: '#064e3b', speed: 91, accel: 96, handling: 96 }
];

/**
 * Generates an easy-to-read 6-character uppercase room code.
 * Excludes easily confusable characters (0, O, 1, I, L).
 */
import {randomInt} from 'node:crypto';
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
    this.rooms = new Map(); // roomCode -> room object
    this.socketMap = new Map(); // socketId -> { room, player }
  }

  createRoom(hostSocketId, options = {}) {
    let roomCode = generateRoomCode();
    while (this.rooms.has(roomCode)) {
      roomCode = generateRoomCode();
    }

    const room = {
      code: roomCode,
      hostId: hostSocketId,
      createdAt: Date.now(),
      state: 'LOBBY', // LOBBY, COUNTDOWN, RACING, FINISHED, RESULTS, COMPLETE
      totalLaps: 1, // Strictly ONE single round from START to FINISH!
      trackId: options.trackId || 'GRAND_PRIX', // 'GRAND_PRIX', 'COASTAL', 'ALPHA_RACING'
      expoMode: options.expoMode || false,
      players: new Map(), // playerId -> player info
      sessionMap: new Map(), // sessionId -> playerId
      disconnectedPlayers: new Map(), // sessionId/oldPlayerId -> cached player data for reconnect
      raceStartTime: 0,
      winner: null,
      results: [],
      top3Locked: false
    };

    this.rooms.set(roomCode, room);
    return room;
  }

  selectTrack(roomCode, trackId) {
    const room = this.getRoom(roomCode);
    if (!room || room.state !== 'LOBBY') return false;
    room.trackId = trackId;
    return true;
  }

  getRoom(roomCode) {
    if (!roomCode) return null;
    return this.rooms.get(roomCode.toUpperCase().trim());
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

  joinRoom(roomCode, socketId, playerName, preferredCarIndex = 0, clientSessionId = null) {
    const room = this.getRoom(roomCode);
    if (!room) {
      return { error: 'Room not found. Please check code or scan host QR.' };
    }

    const effectiveSessionId = clientSessionId || socketId;

    // 1. Check if this is a RECONNECTION from an existing phone session
    if (room.sessionMap.has(effectiveSessionId)) {
      const existingPlayerId = room.sessionMap.get(effectiveSessionId);
      const existingPlayer = room.players.get(existingPlayerId);

      if (existingPlayer) {
        if(existingPlayer.socketId!==socketId) this.socketMap.delete(existingPlayer.socketId);
        existingPlayer.socketId = socketId;
        existingPlayer.connected = true;
        this.socketMap.set(socketId, { room, player: existingPlayer });
        return { success: true, room, player: existingPlayer, isReconnect: true };
      }
    }

    // Also check disconnected cache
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

    // 2. Reject new players if race already in progress and not an existing session
    if (room.state !== 'LOBBY') {
      return { error: 'Race already in progress! Please wait for the current heat to finish.' };
    }

    // 3. Max 8 players strictly enforced
    if (room.players.size >= 8) {
      return { error: 'Room is full (maximum 8 racers supported).' };
    }

    // 4. Deterministic Unique Slot Assignment (0..7)
    const usedSlots = new Set(Array.from(room.players.values()).map(p => p.slot));
    let assignedSlot = 0;
    for (let s = 0; s < 8; s++) {
      if (!usedSlots.has(s)) {
        assignedSlot = s;
        break;
      }
    }

    // 5. Unique Car Assignment
    const usedCarIds = new Set(Array.from(room.players.values()).map(p => p.car.id));
    let selectedCar = CAR_CATALOG[preferredCarIndex % CAR_CATALOG.length];
    if (usedCarIds.has(selectedCar.id)) {
      // Find first unused car profile
      const available = CAR_CATALOG.find(c => !usedCarIds.has(c.id));
      if (available) {
        selectedCar = available;
      } else {
        selectedCar = CAR_CATALOG[assignedSlot % CAR_CATALOG.length];
      }
    }

    // Sanitize driver name
    const finalName = (playerName || `Racer ${assignedSlot + 1}`).trim().substring(0, 14);

    // Stable player ID tied to socket or session
    const playerId = `player_${assignedSlot + 1}_${socketId.substring(0, 5)}`;

    const player = {
      id: playerId,
      socketId: socketId,
      sessionId: effectiveSessionId,
      name: finalName,
      car: selectedCar,
      slot: assignedSlot,
      ready: true,
      connected: true,
      joinedAt: Date.now(),
      // Race state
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
      // Inputs
      inputs: {
        steer: 0,
        throttle: 0,
        brake: 0,
        nitro: false,
        drift: false,
        horn: false,
        reset: false
      },
      inputSequence: -1,
      lastInputAt: 0
    };

    room.players.set(player.id, player);
    room.sessionMap.set(effectiveSessionId, player.id);
    this.socketMap.set(socketId, { room, player });

    return { success: true, room, player, isReconnect: false };
  }

  updatePlayerInputs(idOrSocketId, inputs = {}) {
    let mapping = this.socketMap.get(idOrSocketId);
    let room = mapping ? mapping.room : this.getRoomByPlayerId(idOrSocketId);
    let player = mapping ? mapping.player : this.getPlayer(room, idOrSocketId);

    if (!room || !player) return null;

    // Inputs are accepted only from the socket currently bound to this player.
    // Sequence numbers make delayed/replayed packets harmless.
    if (mapping && player.socketId !== idOrSocketId) return null;
    const sequence = Number.isInteger(inputs.sequence) ? inputs.sequence : null;
    if (sequence !== null && sequence <= player.inputSequence) return { room, player, stale: true };
    if (sequence !== null) player.inputSequence = sequence;
    player.lastInputAt = Date.now();
    // Sanitize inputs
    if (typeof inputs.steer === 'number') {
      player.inputs.steer = Math.max(-1, Math.min(1, inputs.steer));
    }
    if (typeof inputs.throttle === 'number') {
      player.inputs.throttle = Math.max(0, Math.min(1, inputs.throttle));
    }
    if (typeof inputs.brake === 'number') {
      player.inputs.brake = Math.max(0, Math.min(1, inputs.brake));
    }
    if (typeof inputs.nitro === 'boolean') {
      player.inputs.nitro = inputs.nitro;
    }
    if (typeof inputs.drift === 'boolean') {
      player.inputs.drift = inputs.drift;
    }
    if (typeof inputs.horn === 'boolean') {
      player.inputs.horn = inputs.horn;
    }
    if (typeof inputs.reset === 'boolean') {
      player.inputs.reset = inputs.reset;
    }

    return { room, player, stale: false, sequence: player.inputSequence };
  }

  isHost(roomCode, socketId) {
    const room = this.getRoom(roomCode);
    return !!room && room.hostId === socketId;
  }

  handleDisconnect(socketId) {
    const mapping = this.socketMap.get(socketId);
    if (mapping) {
      this.socketMap.delete(socketId);
    }

    // Check if host disconnected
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

      // Check if player disconnected
      const player = this.getPlayer(room, socketId);
      if (player) {
        player.connected = false;

        // In active race, keep car in room.players so slot and position are preserved
        if (room.state === 'RACING' || room.state === 'COUNTDOWN') {
          player.inputs = { steer: 0, throttle: 0, brake: 0.5, nitro: false, drift: false, horn: false, reset: false };
          return { type: 'player_disconnected_grace', room, player };
        }

        // In lobby, keep in room.sessionMap so quick phone reconnects seamlessly resume
        room.disconnectedPlayers.set(player.sessionId || player.id, player);
        return { type: 'player_disconnected', room, player };
      }
    }

    return null;
  }

  addBot(roomCode) {
    const room = this.getRoom(roomCode);
    if (!room || room.players.size >= 8) return null;

    const usedSlots = new Set(Array.from(room.players.values()).map(p => p.slot));
    let assignedSlot = 0;
    for (let s = 0; s < 8; s++) {
      if (!usedSlots.has(s)) {
        assignedSlot = s;
        break;
      }
    }

    const usedCarIds = new Set(Array.from(room.players.values()).map(p => p.car.id));
    let selectedCar = CAR_CATALOG.find(c => !usedCarIds.has(c.id)) || CAR_CATALOG[assignedSlot % CAR_CATALOG.length];

    const botId = `bot_${Date.now()}_${assignedSlot + 1}`;
    const botPlayer = {
      id: botId,
      socketId: botId,
      sessionId: botId,
      name: `AI Racer ${assignedSlot + 1}`,
      car: selectedCar,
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
      inputs: {
        steer: 0,
        throttle: 0,
        brake: 0,
        nitro: false,
        drift: false,
        horn: false,
        reset: false
      }
    };

    room.players.set(botId, botPlayer);
    return { room, player: botPlayer };
  }

  removeRoom(roomCode) {
    this.rooms.delete(roomCode.toUpperCase().trim());
  }

  getPublicRoomData(room) {
    return {
      code: room.code,
      state: room.state,
      totalLaps: room.totalLaps,
      trackId: room.trackId || 'GRAND_PRIX',
      expoMode: room.expoMode,
      playerCount: room.players.size,
      players: Array.from(room.players.values()).map(p => ({
        id: p.id,

        name: p.name,
        car: p.car,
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
      winner: room.winner && {id:room.winner.id,name:room.winner.name,car:room.winner.car},
      results: room.results,
      top3Locked: room.top3Locked
    };
  }
}

