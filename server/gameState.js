/**
 * NEON RUSH ARENA 2.0 — Server-Authoritative GameState Manager
 * Drives fixed-step physics, AI bots, collisions, checkpoints, live rankings,
 * Expo Mode auto-loop, damage elimination, and compact 15 Hz state snapshots.
 */
import { archive } from './store.js';
import { getTrackGeometry } from '../shared/tracks.js';
import {
  initializeAuthoritativePlayer,
  stepAuthoritativePlayer,
  computeBotInputs,
  resolveAuthoritativeCollisions,
  updateRoomRankings
} from './authoritativeRace.js';

export class GameStateManager {
  constructor(io, roomManager) {
    this.io = io;
    this.roomManager = roomManager;
    this.tickInterval = null;
    this.snapshotTick = 0;
    this.lastTickMs = 0;
    this.startTickLoop();
  }

  startTickLoop() {
    this.tickInterval = setInterval(() => {
      const start = process.hrtime.bigint();
      this.tick();
      const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
      this.lastTickMs = Math.round(elapsedMs * 100) / 100;
    }, 1000 / 30);
    if (typeof this.tickInterval.unref === 'function') this.tickInterval.unref();
  }

  stop() {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  tick() {
    this.snapshotTick++;
    const now = Date.now();

    for (const room of this.roomManager.rooms.values()) {
      if (room.state !== 'RACING' && room.state !== 'COUNTDOWN' && room.state !== 'COMPLETE') continue;

      const playerInputs = {};
      const allPlayers = Array.from(room.players.values());
      const geom = getTrackGeometry(room.trackId);

      for (const player of allPlayers) {
        if (player.eliminated || player.finished || room.state !== 'RACING') {
          playerInputs[player.id] = { steer: 0, throttle: 0, brake: 1, nitro: false, drift: false, horn: false, reset: false };
        } else if (player.isBot) {
          playerInputs[player.id] = computeBotInputs(player, geom, allPlayers, room.botDifficulty);
        } else if (now - (player.lastInputAt || 0) > 450) {
          playerInputs[player.id] = { steer: 0, throttle: 0, brake: 1, nitro: false, drift: false, horn: false, reset: false };
        } else {
          playerInputs[player.id] = player.inputs;
        }
      }

      if (room.state === 'RACING') {
        const dt = 1 / 30;
        const onDamage = (damagedPlayer, dmg, reason) => {
          if (damagedPlayer.health <= 0 && !damagedPlayer.eliminated) {
            this.eliminatePlayer(room.code, damagedPlayer.id, reason);
          }
        };
        const onLapFinish = (finishedPlayer) => {
          this.finalizePlayerFinish(room, finishedPlayer);
        };

        for (const player of allPlayers) {
          if (!player.authoritative) initializeAuthoritativePlayer(player, room.trackId);
          stepAuthoritativePlayer(player, playerInputs[player.id], dt, {
            trackId: room.trackId,
            guided: room.guided,
            weather: room.weather,
            totalLaps: room.totalLaps,
            collisions: room.collisions,
            onDamage,
            onLapFinish
          });
        }

        if (!room.guided && room.collisions !== false) {
          resolveAuthoritativeCollisions(allPlayers, { collisions: true, onDamage });
        }

        updateRoomRankings(room);
      }

      this.io.to(room.hostId).volatile.emit('race:inputs', {
        roomCode: room.code,
        inputs: playerInputs
      });

      if (this.snapshotTick % 2 === 0) {
        this.io.to(room.code).volatile.emit('race:server_snapshot', {
          roomCode: room.code,
          trackId: room.trackId,
          weather: room.weather,
          timeOfDay: room.timeOfDay,
          totalLaps: room.totalLaps,
          serverTime: now,
          raceElapsedMs: room.state === 'RACING' && room.raceStartTime ? now - room.raceStartTime : 0,
          state: room.state,
          players: allPlayers.map((player) => {
            const a = player.authoritative;
            return {
              id: player.id,
              slot: player.slot,
              name: player.name,
              isBot: !!player.isBot,
              carId: player.car?.id || 'apex_supercar',
              carType: player.car?.type || 'COUPE',
              color: player.car?.color || '#00f0ff',
              secondaryColor: player.car?.secondaryColor || '#003366',
              connected: player.connected,
              lap: player.lap,
              checkpoint: player.checkpoint,
              progress: Math.round((player.progress || 0) * 1000) / 1000,
              position: player.position,
              health: Math.round(player.health ?? 100),
              finished: player.finished,
              eliminated: player.eliminated,
              x: Math.round((a?.x || 0) * 100) / 100,
              y: Math.round((a?.y || 0.35) * 100) / 100,
              z: Math.round((a?.z || 0) * 100) / 100,
              heading: Math.round((a?.heading || 0) * 1000) / 1000,
              speed: Math.round((a?.speed || 0) * 100) / 100,
              steer: Math.round((a?.steer || 0) * 100) / 100,
              brake: Math.round((a?.brake || 0) * 100) / 100,
              gear: a?.gear ?? 1,
              rpm: a?.rpm ?? 950,
              nitro: Math.round((a?.nitroFuel ?? 1) * 100),
              boosting: !!a?.isBoosting,
              drifting: !!a?.isDrifting,
              wrongWay: !!a?.wrongWay,
              driftScore: Math.round(a?.driftScore || 0),
              bestLapTime: player.bestLapTime || 0,
              ackSeq: player.inputSequence ?? -1
            };
          })
        });
      }
    }
  }

  startCountdown(roomCode) {
    const room = this.roomManager.getRoom(roomCode);
    if (!room) return false;
    if (room.resetTimer) {
      clearTimeout(room.resetTimer);
      room.resetTimer = null;
    }
    if (room.countdownInterval) {
      clearInterval(room.countdownInterval);
      room.countdownInterval = null;
    }
    if (room.state !== 'LOBBY') return false;

    room.state = 'COUNTDOWN';
    this.io.to(room.code).emit('race:countdown_start', { count: 3, trackId: room.trackId });

    let count = 3;
    room.countdownInterval = setInterval(() => {
      count--;
      if (count > 0) {
        this.io.to(room.code).emit('race:countdown_tick', { count });
      } else {
        clearInterval(room.countdownInterval);
        room.countdownInterval = null;
        this.startRace(roomCode);
      }
    }, 1000);

    return true;
  }

  startRace(roomCode) {
    const room = this.roomManager.getRoom(roomCode);
    if (!room) return;
    if (room.resetTimer) {
      clearTimeout(room.resetTimer);
      room.resetTimer = null;
    }

    room.state = 'RACING';
    room.raceStartTime = Date.now();
    room.results = [];
    room.winner = null;
    room.top3Locked = false;

    for (const player of room.players.values()) {
      player.lap = 1;
      player.checkpoint = 0;
      player.progress = 0;
      player.finished = false;
      player.eliminated = false;
      player.health = 100;
      player.finishTime = 0;
      player.lapStartTime = room.raceStartTime;
      player.bestLapTime = 0;
      player.isWinner = false;
      player.finishPosition = null;
      player.driftScore = 0;
      initializeAuthoritativePlayer(player, room.trackId);
    }

    this.io.to(room.code).emit('race:go', {
      startTime: room.raceStartTime,
      totalLaps: room.totalLaps,
      trackId: room.trackId
    });
  }

  finalizePlayerFinish(room, player) {
    if (!room || room.state !== 'RACING' || player.finished || player.eliminated) return;
    player.finished = true;
    player.finishTime = Date.now() - room.raceStartTime;

    const finishOrder = room.results.filter((r) => r.finished).length + 1;
    const isWinner = finishOrder <= 3;
    player.isWinner = isWinner;
    player.finishPosition = finishOrder;
    player.position = finishOrder;

    room.results.push({
      position: finishOrder,
      playerId: player.id,
      name: player.name,
      car: player.car,
      finishTime: player.finishTime,
      bestLapTime: player.bestLapTime || Math.round(player.finishTime / Math.max(1, room.totalLaps)),
      driftScore: Math.round(player.authoritative?.driftScore || 0),
      isWinner,
      status: isWinner ? `WINNER #${finishOrder}` : 'FINISHED',
      finished: true
    });

    if (!room.winner) room.winner = player;

    this.io.to(room.code).emit('race:player_finish', {
      playerId: player.id,
      name: player.name,
      position: finishOrder,
      isWinner,
      finishTime: player.finishTime
    });

    const winnersCount = room.results.filter((r) => r.isWinner).length;
    const allActiveDone = Array.from(room.players.values()).every((p) => p.finished || p.eliminated);
    if (winnersCount >= 3 || allActiveDone) {
      room.top3Locked = true;
      this.endRace(room.code);
    }
  }

  eliminatePlayer(roomCode, playerId, reason = 'CRITICAL DAMAGE') {
    const room = this.roomManager.getRoom(roomCode);
    if (!room || room.state !== 'RACING') return;

    const player = this.roomManager.getPlayer(room, playerId);
    if (!player || player.eliminated || player.finished) return;

    player.eliminated = true;
    player.health = 0;
    player.finished = true;
    if (player.authoritative) player.authoritative.speed = 0;

    this.io.to(room.code).emit('race:player_eliminated', {
      playerId: player.id,
      name: player.name,
      reason
    });

    const socket = this.io.sockets.sockets.get(player.socketId);
    if (socket) socket.emit('player:eliminated', { reason });

    const winnersCount = room.results.filter((r) => r.isWinner).length;
    const allActiveDone = Array.from(room.players.values()).every((p) => p.finished || p.eliminated);
    if (winnersCount >= 3 || allActiveDone) {
      this.endRace(roomCode);
    }
  }

  endRace(roomCode) {
    const room = this.roomManager.getRoom(roomCode);
    if (!room || room.state === 'COMPLETE') return;
    room.state = 'COMPLETE';

    const unfinished = Array.from(room.players.values())
      .filter((p) => !room.results.some((r) => r.playerId === p.id))
      .sort((a, b) => (b.progress || 0) - (a.progress || 0));

    for (const player of unfinished) {
      room.results.push({
        position: room.results.length + 1,
        playerId: player.id,
        name: player.name,
        car: player.car,
        finishTime: null,
        bestLapTime: player.bestLapTime || 0,
        driftScore: Math.round(player.authoritative?.driftScore || 0),
        isWinner: false,
        status: player.eliminated ? 'ELIMINATED' : 'DID NOT FINISH',
        finished: false
      });
    }

    const endData = {
      results: room.results,
      winner: room.winner ? { id: room.winner.id, name: room.winner.name, car: room.winner.car } : null,
      top3Locked: true,
      expoMode: room.expoMode,
      trackId: room.trackId
    };
    archive(room);
    this.io.to(room.code).emit('race:complete', endData);
    this.io.to(room.code).emit('race:finished', endData);

    if (room.resetTimer) {
      clearTimeout(room.resetTimer);
      room.resetTimer = null;
    }

    // Expo Mode: auto-return to lobby after 15 seconds for continuous sequential heats
    if (room.expoMode) {
      room.resetTimer = setTimeout(() => {
        if (this.roomManager.getRoom(roomCode) && room.state === 'COMPLETE') {
          this.newGame(roomCode);
        }
      }, 15_000);
      if (typeof room.resetTimer.unref === 'function') room.resetTimer.unref();
    }
  }

  resetToLobby(roomCode) {
    const room = this.roomManager.getRoom(roomCode);
    if (!room) return;
    if (room.resetTimer) { clearTimeout(room.resetTimer); room.resetTimer = null; }
    if (room.state === 'RACING' || room.state === 'COUNTDOWN') return;
    this.newGame(roomCode);
  }

  restartGame(roomCode) {
    const room = this.roomManager.getRoom(roomCode);
    if (!room) return;
    this.resetPlayerStates(room);
    this.io.to(room.code).emit('race:restarted', {
      room: this.roomManager.getPublicRoomData(room)
    });
    setTimeout(() => this.startCountdown(roomCode), 500);
  }

  newGame(roomCode) {
    const room = this.roomManager.getRoom(roomCode);
    if (!room) return;
    this.resetPlayerStates(room);
    this.io.to(room.code).emit('race:reset_lobby', {
      room: this.roomManager.getPublicRoomData(room)
    });
  }

  resetPlayerStates(room) {
    if (room.resetTimer) { clearTimeout(room.resetTimer); room.resetTimer = null; }
    if (room.countdownInterval) { clearInterval(room.countdownInterval); room.countdownInterval = null; }
    room.state = 'LOBBY';
    room.winner = null;
    room.results = [];
    room.top3Locked = false;
    room.raceStartTime = 0;

    for (const player of room.players.values()) {
      player.lap = 1;
      player.checkpoint = 0;
      player.progress = 0;
      player.finished = false;
      player.eliminated = false;
      player.health = 100;
      player.finishTime = 0;
      player.bestLapTime = 0;
      player.isWinner = false;
      player.finishPosition = null;
      player.driftScore = 0;
      player.inputs = { steer: 0, throttle: 0, brake: 0, nitro: false, drift: false, horn: false, reset: false };
      initializeAuthoritativePlayer(player, room.trackId);
    }
  }

  resetRoom(roomCode) {
    const room = this.roomManager.getRoom(roomCode);
    if (!room) return;
    if (room.resetTimer) { clearTimeout(room.resetTimer); room.resetTimer = null; }
    if (room.countdownInterval) { clearInterval(room.countdownInterval); room.countdownInterval = null; }

    room.state = 'LOBBY';
    room.winner = null;
    room.results = [];
    room.top3Locked = false;
    room.raceStartTime = 0;
    room.players.clear();
    room.sessionMap.clear();
    room.disconnectedPlayers.clear();

    this.io.to(room.code).emit('room:reset', {
      room: this.roomManager.getPublicRoomData(room)
    });
  }
}
