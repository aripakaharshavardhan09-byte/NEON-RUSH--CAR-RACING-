import { io } from 'socket.io-client';

/**
 * Socket.IO Network Client for Mobile Phone Wireless Controller
 * Supports persistent session IDs, seamless background reconnects,
 * robust in-race packet handling, and stable lifecycle state preservation.
 */
export class PlayerSocket {
  constructor() {
    this.sessionId = this.getOrCreateSessionId();
    this.player = null;
    this.roomCode = null;
    this.connectionState = 'CONNECTING';
    this.inputSequence = 0;

    this.socket = io({
      transports: ['websocket', 'polling'],
      timeout: 10000,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 800,
      reconnectionDelayMax: 3000
    });

    // Callbacks
    this.onConnectionStateChange = null;
    this.onJoined = null;
    this.onError = null;
    this.onCountdownTick = null;
    this.onRaceGo = null;
    this.onFinished = null;
    this.onEliminated = null;
    this.onRoomUpdated = null;
    this.onRoomClosed = null;
    this.onLiveState = null;
    this.onServerSnapshot = null;
    this.onRoomReset = null;

    this.bindEvents();
  }

  getOrCreateSessionId() {
    try {
      let id = localStorage.getItem('neon_player_session_id');
      if (!id) {
        id = Array.from(crypto.getRandomValues(new Uint8Array(24)),x=>x.toString(16).padStart(2,'0')).join('');
        localStorage.setItem('neon_player_session_id', id);
      }
      return id;
    } catch (e) {
      return 'sess_' + Date.now() + '_' + Math.random().toString(36).substring(2, 11);
    }
  }

  setConnectionState(state, message = '') {
    this.connectionState = state;
    if (this.onConnectionStateChange) {
      this.onConnectionStateChange(state, message);
    }
    this.updateConnDot(state);
  }

  updateConnDot(state) {
    const connDot = document.getElementById('conn-dot');
    if (!connDot) return;
    connDot.className = 'conn-dot';
    if (state === 'JOINED' || state === 'CONNECTED') {
      connDot.classList.add('online');
      connDot.title = 'Connected & Synced';
    } else if (state === 'CONNECTING') {
      connDot.classList.add('connecting');
      connDot.title = 'Connecting...';
    } else {
      connDot.classList.add('offline');
      connDot.title = 'Disconnected (Reconnecting...)';
    }
  }

  bindEvents() {
    this.socket.on('connect', () => {
      console.log('[PlayerSocket] Connected with socket ID:', this.socket.id);
      if (this.player && this.roomCode) {
        // Auto-rejoin if previously in a room with session ID
        this.setConnectionState('CONNECTING', 'Reconnecting to race...');
        this.socket.emit('player:join_room', {
          roomCode: this.roomCode,
          name: this.player.name,
          carIndex: this.player.carIndex ?? 0,
          paint: document.getElementById('paint').value, accent: document.getElementById('accent').value, sessionId: this.sessionId
        }, (res) => {
          if (res && res.success) {
            const savedCarIndex = this.player.carIndex;
            this.player = res.player;
            this.player.carIndex = savedCarIndex;
            this.setConnectionState('JOINED', 'Reconnected');
          } else {
            this.setConnectionState('CONNECTED', 'Ready');
          }
        });
      } else {
        this.setConnectionState('CONNECTED', 'Server Connected');
      }
    });

    this.socket.on('disconnect', (reason) => {
      console.log('[PlayerSocket] Disconnected:', reason);
      // Keep existing player state intact and display subtle reconnecting indicator
      this.setConnectionState('DISCONNECTED', 'Connection lost. Reconnecting...');
    });

    this.socket.on('connect_error', (err) => {
      console.warn('[PlayerSocket] Connection error:', err.message);
      this.setConnectionState('DISCONNECTED', 'Server unreachable. Retrying...');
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

    this.socket.on('player:eliminated', (data) => {
      if (this.onEliminated) this.onEliminated(data);
    });

    this.socket.on('race:finished', (data) => {
      if (this.onFinished) this.onFinished(data);
    });

    this.socket.on('race:complete', (data) => {
      if (this.onFinished) this.onFinished(data);
    });

    this.socket.on('room:updated', (roomData) => {
      if (this.onRoomUpdated) this.onRoomUpdated(roomData);
    });

    this.socket.on('room:closed', (data) => {
      if (this.onRoomClosed) this.onRoomClosed(data);
    });

    this.socket.on('race:live_state', (data) => {
      if (this.onLiveState) this.onLiveState(data);
    });

    this.socket.on('race:server_snapshot', (data) => {
      if (this.onServerSnapshot) this.onServerSnapshot(data);
    });

    // Room reset: keep player object and room code so they stay in paddock
    this.socket.on('room:reset', (data) => {
      this.setConnectionState('CONNECTED', 'Race reset by host');
      if (this.onRoomReset) this.onRoomReset(data);
    });

    // New Game / Reset Lobby: maintain room and player, reset active driving
    this.socket.on('race:reset_lobby', (data) => {
      if (this.onRoomReset) this.onRoomReset(data);
    });

    this.socket.on('race:restarted', (data) => {
      if (this.onRoomReset) this.onRoomReset(data);
    });
  }

  joinRoom(roomCode, name, carIndex = 0) {
    return new Promise((resolve) => {
      this.setConnectionState('CONNECTING', 'Joining paddock...');
      let resolved = false;

      // 8 second safety timeout
      const timer = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          this.setConnectionState('DISCONNECTED', 'Timeout');
          resolve({ success: false, error: 'Connection timed out. Check network & retry.' });
        }
      }, 8000);

      const sendJoin = () => {
        this.socket.emit('player:join_room', {
          roomCode,
          name,
          carIndex,
          paint: document.getElementById('paint').value, accent: document.getElementById('accent').value, sessionId: this.sessionId
        }, (res) => {
          if (resolved) return;
          resolved = true;
          clearTimeout(timer);

          if (res && res.success) {
            this.player = res.player;
            this.player.carIndex = carIndex;
            this.roomCode = res.roomCode;
            this.setConnectionState('JOINED', 'Ready in Paddock');
            if (this.onJoined) this.onJoined(res);
            resolve(res);
          } else {
            const err = (res && res.error) || 'Failed to connect to room';
            this.setConnectionState('CONNECTED', 'Join failed');
            if (this.onError) this.onError(err);
            resolve({ success: false, error: err });
          }
        });
      };

      if (this.socket.connected) {
        sendJoin();
      } else {
        const onConnect = () => {
          cleanup();
          sendJoin();
        };
        const onErr = () => {};
        const cleanup = () => {
          this.socket.off('connect', onConnect);
          this.socket.off('connect_error', onErr);
        };

        this.socket.once('connect', onConnect);
        this.socket.once('connect_error', onErr);
      }
    });
  }

  sendInputs(inputs) {
    if (!this.player || !this.socket.connected) return;
    this.socket.volatile.emit('player:input', {
      ...inputs,
      sequence: this.inputSequence++
    });
  }
}
