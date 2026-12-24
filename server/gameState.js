/**
 * GameState handles race lifecycle, countdowns, checkpoint progression,
 * rankings, damage/elimination, and strict top 3 winner lock.
 */
import {archive} from './store.js';
import {initializeAuthoritativePlayer, stepAuthoritativePlayer} from './authoritativeRace.js';
export class GameStateManager {
  constructor(io, roomManager) {
    this.io = io;
    this.roomManager = roomManager;
    this.tickInterval = null;
    this.snapshotTick = 0;
    this.startTickLoop();
  }

  startTickLoop() {
    // 30Hz network update loop for active rooms
    this.tickInterval = setInterval(() => {
      this.tick();
    }, 1000 / 30);
  }

  tick() {
    this.snapshotTick++;
    for (const room of this.roomManager.rooms.values()) {
      if (room.state === 'RACING' || room.state === 'COUNTDOWN' || room.state === 'COMPLETE') {
        // Broadcast player inputs to Host socket
        const playerInputs = {};
        for (const [id, player] of room.players.entries()) {
          // If eliminated, finished, or race complete, lock inputs completely
          if ((!player.isBot && Date.now()-(player.lastInputAt||0)>450) || player.eliminated || player.finished || room.state === 'COMPLETE') {
            playerInputs[id] = { steer: 0, throttle: 0, brake: 1, nitro: false, drift: false, horn: false, reset: false };
          } else {
            playerInputs[id] = player.inputs;
          }
        }

        if (room.state === 'RACING') {
          for (const [id, player] of room.players.entries()) {
            const inputs = playerInputs[id];
            stepAuthoritativePlayer(player, inputs, 1 / 30);
            if (player.authoritative) {
              const lapDistance = 440;
              const completedLaps = Math.floor(player.authoritative.lapDistance / lapDistance);
              player.progress = (player.authoritative.lapDistance % lapDistance) / lapDistance;
              player.checkpoint = Math.floor(player.progress * 8);
              player.lap = completedLaps + 1;
              if (player.lap > room.totalLaps && !player.finished) {
                this.updatePlayerProgress(room.code, player.id, {
                  lap: player.lap,
                  checkpoint: player.checkpoint,
                  progress: 1,
                  health: player.health
                });
              }
            }
          }
        }

        this.io.to(room.hostId).volatile.emit('race:inputs', {
          roomCode: room.code,
          inputs: playerInputs
        });

        // Compact read-only snapshot for independent clients and spectators.
        // The host remains compatible with the legacy expo renderer, while new
        // clients can render every vehicle from the same room state.
        if (this.snapshotTick % 2 === 0) {
          this.io.to(room.code).emit('race:server_snapshot', {
            roomCode: room.code,
            serverTime: Date.now(),
            state: room.state,
            players: Array.from(room.players.values()).map((player) => ({
              id: player.id,
              slot: player.slot,
              name: player.name,
              connected: player.connected,
              lap: player.lap,
              checkpoint: player.checkpoint,
              progress: player.progress,
              position: player.position,
              health: player.health,
              finished: player.finished,
              eliminated: player.eliminated,
              x: player.authoritative?.x || 0,
              y: 0,
              z: player.authoritative?.z || 0,
              heading: player.authoritative?.heading || 0,
              speed: player.authoritative?.speed || 0
            }))
          });
        }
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
    if (room.state !== 'LOBBY') return false;

    room.state = 'COUNTDOWN';
    this.io.to(roomCode).emit('race:countdown_start', { count: 3 });

    let count = 3;
    const interval = setInterval(() => {
      count--;
      if (count > 0) {
        this.io.to(roomCode).emit('race:countdown_tick', { count });
      } else {
        clearInterval(interval);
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

    // Reset player race stats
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
      initializeAuthoritativePlayer(player);
    }

    this.io.to(roomCode).emit('race:go', {
      startTime: room.raceStartTime,
      totalLaps: room.totalLaps
    });
  }

  updatePlayerProgress(roomCode, playerId, data) {
    const room = this.roomManager.getRoom(roomCode);
    if (!room || room.state !== 'RACING') return;

    const player = this.roomManager.getPlayer(room, playerId);
    if (!player || player.eliminated || player.finished) return;

    player.lap = data.lap || player.lap;
    player.checkpoint = data.checkpoint || player.checkpoint;
    player.progress = data.progress || player.progress;
    if (typeof data.health === 'number') {
      player.health = data.health;
    }

    // Check if player completed the required laps
    if (player.lap > room.totalLaps && !player.finished) {
      player.finished = true;
      player.finishTime = Date.now() - room.raceStartTime;

      const finishOrder = room.results.filter(r => r.finished).length + 1;
      const isWinner = finishOrder <= 3;
      player.isWinner = isWinner;
      player.finishPosition = finishOrder;

      room.results.push({
        position: finishOrder,
        playerId: player.id,
        name: player.name,
        car: player.car,
        finishTime: player.finishTime,
        bestLapTime: player.bestLapTime || player.finishTime / room.totalLaps,
        isWinner: isWinner,
        status: isWinner ? `WINNER #${finishOrder}` : 'FINISHED',
        finished: true
      });

      if (!room.winner) {
        room.winner = player;
      }

      this.io.to(roomCode).emit('race:player_finish', {
        playerId: player.id,
        name: player.name,
        position: finishOrder,
        isWinner: isWinner,
        finishTime: player.finishTime
      });

      // SECTION 20 & 21: WHEN THE THIRD PLAYER FINISHES -> RACE COMPLETE!
      // Immediately stop active race. No 4th winner. No extra track running.
      const winnersCount = room.results.filter(r => r.isWinner).length;
      const allActiveDone = Array.from(room.players.values()).every(p => p.finished || p.eliminated);

      if (winnersCount >= 3 || allActiveDone) {
        room.top3Locked = true;
        this.endRace(roomCode);
      }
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

    this.io.to(roomCode).emit('race:player_eliminated', {
      playerId: player.id,
      name: player.name,
      reason
    });

    // Notify specific phone controller to lock controls and show red OUT screen
    const socket = this.io.sockets.sockets.get(player.socketId);
    if (socket) {
      socket.emit('player:eliminated', { reason });
    }

    // Check if all remaining players are done or 3 winners crossed
    const winnersCount = room.results.filter(r => r.isWinner).length;
    const allActiveDone = Array.from(room.players.values()).every(p => p.finished || p.eliminated);
    if (winnersCount >= 3 || allActiveDone) {
      this.endRace(roomCode);
    }
  }

  endRace(roomCode) {
    const room = this.roomManager.getRoom(roomCode);
    if (!room || room.state === 'COMPLETE') return;

    // Transition state to COMPLETE: all driving controls disabled
    room.state = 'COMPLETE';

    // Collect unfinished or eliminated racers
    for (const player of room.players.values()) {
      const alreadyIn = room.results.some(r => r.playerId === player.id);
      if (!alreadyIn) {
        room.results.push({
          position: room.results.length + 1,
          playerId: player.id,
          name: player.name,
          car: player.car,
          finishTime: null,
          bestLapTime: player.bestLapTime || 0,
          isWinner: false,
          status: player.eliminated ? 'ELIMINATED' : 'DID NOT FINISH',
          finished: false
        });
      }
    }

    // Broadcast race completion
    const endData = {
      results: room.results,
      winner: room.winner ? { id: room.winner.id, name: room.winner.name, car: room.winner.car } : null,
      top3Locked: true,
      expoMode: room.expoMode
    };
    archive(room);
    this.io.to(roomCode).emit('race:complete', endData);
    this.io.to(roomCode).emit('race:finished', endData);

    // Intentional race transitions only: never auto-navigate or kick players while race is active
    if (room.resetTimer) {
      clearTimeout(room.resetTimer);
      room.resetTimer = null;
    }
  }

  resetToLobby(roomCode) {
    const room = this.roomManager.getRoom(roomCode);
    if (!room) return;
    if (room.resetTimer) {
      clearTimeout(room.resetTimer);
      room.resetTimer = null;
    }
    // Never reset to lobby if race is active!
    if (room.state === 'RACING' || room.state === 'COUNTDOWN') {
      return;
    }
    this.newGame(roomCode);
  }

  restartGame(roomCode) {
    const room = this.roomManager.getRoom(roomCode);
    if (!room) return;
    if (room.resetTimer) {
      clearTimeout(room.resetTimer);
      room.resetTimer = null;
    }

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
      player.isWinner = false;
      player.finishPosition = null;
      player.inputs = {
        steer: 0,
        throttle: 0,
        brake: 0,
        nitro: false,
        drift: false,
        horn: false,
        reset: false
      };
    }

    this.io.to(roomCode).emit('race:restarted', {
      room: this.roomManager.getPublicRoomData(room)
    });

    // Automatically trigger fresh countdown
    setTimeout(() => {
      this.startCountdown(roomCode);
    }, 500);
  }

  newGame(roomCode) {
    const room = this.roomManager.getRoom(roomCode);
    if (!room) return;
    if (room.resetTimer) {
      clearTimeout(room.resetTimer);
      room.resetTimer = null;
    }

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
      player.isWinner = false;
      player.finishPosition = null;
      player.inputs = {
        steer: 0,
        throttle: 0,
        brake: 0,
        nitro: false,
        drift: false,
        horn: false,
        reset: false
      };
    }

    this.io.to(roomCode).emit('race:reset_lobby', {
      room: this.roomManager.getPublicRoomData(room)
    });
  }

  resetRoom(roomCode) {
    const room = this.roomManager.getRoom(roomCode);
    if (!room) return;

    room.state = 'LOBBY';
    room.winner = null;
    room.results = [];
    room.top3Locked = false;
    room.raceStartTime = 0;
    room.players.clear();
    room.sessionMap.clear();
    room.disconnectedPlayers.clear();

    this.io.to(roomCode).emit('room:reset', {
      room: this.roomManager.getPublicRoomData(room)
    });
  }
}
