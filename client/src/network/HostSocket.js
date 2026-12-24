import { io } from 'socket.io-client';

/**
 * Socket.IO Network Client for Host Screen
 */
export class HostSocket {
  constructor() {
    this.socket = io({
      reconnectionAttempts: 10,
      reconnectionDelay: 1000
    });

    this.roomCode = null;
    this.roomData = null;

    // Event callbacks
    this.onRoomCreated = null;
    this.onPlayerJoined = null;
    this.onPlayerLeft = null;
    this.onInputs = null;
    this.onCountdownTick = null;
    this.onRaceGo = null;
    this.onRaceFinished = null;
    this.onPlayerEliminated = null;
    this.onTop3Locked = null;
    this.onHorn = null;
    this.onResetLobby = null;
    this.onRoomUpdated = null;

    this.bindEvents();
  }

  bindEvents() {
    this.socket.on('connect', () => {
      console.log('[HostSocket] Connected:', this.socket.id);
    });

    this.socket.on('room:updated', (data) => {
      const room = (data && data.room) ? data.room : data;
      this.roomData = room;
      if (this.onRoomUpdated) this.onRoomUpdated(room);
    });

    this.socket.on('room:player_joined', (data) => {
      this.roomData = data.room;
      if (this.onPlayerJoined) this.onPlayerJoined(data.player, data.room);
    });

    this.socket.on('room:player_reconnected', (data) => {
      this.roomData = data.room;
      if (this.onPlayerReconnected) this.onPlayerReconnected(data.player, data.room);
    });

    this.socket.on('room:player_left', (data) => {
      this.roomData = data.room;
      if (this.onPlayerLeft) this.onPlayerLeft(data.playerId, data.name, data.room);
    });

    this.socket.on('race:inputs', (data) => {
      if (this.onInputs) this.onInputs(data.inputs);
    });

    this.socket.on('race:countdown_start', (data) => {
      if (this.onCountdownTick) this.onCountdownTick(data.count);
    });

    this.socket.on('race:countdown_tick', (data) => {
      if (this.onCountdownTick) this.onCountdownTick(data.count);
    });

    this.socket.on('race:go', (data) => {
      if (this.onRaceGo) this.onRaceGo(data);
    });

    this.socket.on('race:player_eliminated', (data) => {
      if (this.onPlayerEliminated) this.onPlayerEliminated(data);
    });

    this.socket.on('race:top3_locked', (data) => {
      if (this.onTop3Locked) this.onTop3Locked(data);
    });

    this.socket.on('race:finished', (data) => {
      if (this.onRaceFinished) this.onRaceFinished(data);
    });

    this.socket.on('race:complete', (data) => {
      if (this.onRaceFinished) this.onRaceFinished(data);
    });

    this.socket.on('race:reset_lobby', (data) => {
      this.roomData = data.room;
      if (this.onResetLobby) this.onResetLobby(data.room);
    });

    this.socket.on('room:qr_updated', (data) => {
      if (this.onQrUpdated) this.onQrUpdated(data);
    });

    this.socket.on('race:restarted', (data) => {
      this.roomData = data.room;
      if (this.onRaceRestarted) this.onRaceRestarted(data.room);
    });

    this.socket.on('room:reset', (data) => {
      this.roomData = data.room;
      if (this.onRoomReset) this.onRoomReset(data.room);
    });

    this.socket.on('car:horn', (data) => {
      if (this.onHorn) this.onHorn(data);
    });
  }

  createRoom(options = {}) {
    return new Promise((resolve) => {
      let resolved = false;
      const timeout = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          console.warn('[HostSocket] createRoom timed out');
          resolve(null);
        }
      }, 8000);

      const attemptEmit = () => {
        this.socket.emit('host:create_room', options, (res) => {
          if (resolved) return;
          resolved = true;
          clearTimeout(timeout);
          if (res && res.success) {
            this.roomCode = res.roomCode;
            this.roomData = res.room;
            if (this.onRoomCreated) this.onRoomCreated(res);
            resolve(res);
          } else {
            resolve(null);
          }
        });
      };

      if (this.socket.connected) {
        attemptEmit();
      } else {
        this.socket.once('connect', attemptEmit);
      }
    });
  }

  addBot() {
    if (!this.roomCode) return Promise.resolve(null);
    return new Promise((resolve) => {
      this.socket.emit('host:add_bot', { roomCode: this.roomCode }, (res) => {
        resolve(res);
      });
    });
  }

  restartGame() {
    if (!this.roomCode) return;
    this.socket.emit('host:restart_game', { roomCode: this.roomCode });
  }

  newGame() {
    if (!this.roomCode) return;
    this.socket.emit('host:new_game', { roomCode: this.roomCode });
  }

  resetRoom() {
    if (!this.roomCode) return;
    this.socket.emit('host:reset_room', { roomCode: this.roomCode });
  }

  syncRaceState(players, trackId) {
    if (!this.roomCode) return;
    this.socket.volatile.emit('host:sync_race_state', { roomCode: this.roomCode, players, trackId });
  }

  startCountdown() {
    if (!this.roomCode) return;
    this.socket.emit('host:start_countdown', { roomCode: this.roomCode });
  }

  updateProgress(playerId, lap, checkpoint, progress, health = 100) {
    if (!this.roomCode) return;
    this.socket.emit('host:update_progress', {
      roomCode: this.roomCode,
      playerId,
      lap,
      checkpoint,
      progress,
      health
    });
  }

  eliminatePlayer(playerId, reason) {
    if (!this.roomCode) return;
    this.socket.emit('host:eliminate_player', {
      roomCode: this.roomCode,
      playerId,
      reason
    });
  }

  resetToLobby() {
    if (!this.roomCode) return;
    this.socket.emit('host:reset_to_lobby', { roomCode: this.roomCode });
  }

  toggleExpo(expoMode) {
    if (!this.roomCode) return;
    this.socket.emit('host:toggle_expo', { roomCode: this.roomCode, expoMode });
  }

  selectTrack(trackId) {
    if (!this.roomCode) return;
    this.socket.emit('host:select_track', { roomCode: this.roomCode, trackId });
  }
}
