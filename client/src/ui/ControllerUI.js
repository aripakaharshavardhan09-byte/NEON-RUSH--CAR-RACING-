import { MobileCarPreview } from './MobileCarPreview.js';
import { MobileAudio } from '../audio/MobileAudio.js';
import { CAR_CATALOG } from '../game/carCatalog.js';

/**
 * Mobile Wireless Gamepad Controller UI & Input Handler
 * Real-world racing layout: large steering buttons, ergonomic pedals,
 * tilt mode with calibration, health/damage tracking, elimination overlay,
 * and realistic haptic feedback.
 *
 * Performance & Stability Optimizations:
 * - Cancels pending transition timers so players are never kicked back to lobby.
 * - Memoizes HUD DOM text updates to eliminate 60 FPS layout thrashing.
 * - Only re-renders live leaderboard when drawer modal is visible.
 * - Decouples rendering from network packets for zero-freeze responsiveness.
 */
export class ControllerUI {
  constructor(socket) {
    this.socket = socket;

    // Audio & 3D Car Preview Engines
    this.audio = new MobileAudio();
    const previewCanvas = document.getElementById('phone-car-canvas');
    this.preview = new MobileCarPreview(previewCanvas);

    // Screens & Containers
    this.portraitBlocker = document.getElementById('portrait-blocker');
    this.carStageWrapper = document.getElementById('car-stage-wrapper');
    this.joinScreen = document.getElementById('join-screen');
    this.waitingScreen = document.getElementById('waiting-screen');
    this.countdownScreen = document.getElementById('countdown-screen');
    this.gamepadScreen = document.getElementById('gamepad-screen');
    this.eliminatedOverlay = document.getElementById('eliminated-overlay');

    // Join Screen Elements
    this.inputRoomCode = document.getElementById('input-room-code');
    this.inputDriverName = document.getElementById('input-driver-name');
    this.btnPrevCar = document.getElementById('btn-prev-car');
    this.btnNextCar = document.getElementById('btn-next-car');
    this.carNameText = document.getElementById('car-name-text');
    this.carStatText = document.getElementById('car-stat-text');
    this.btnJoinRace = document.getElementById('btn-join-race');
    this.joinErrorMsg = document.getElementById('join-error-msg');
    this.joinConnStatus = document.getElementById('join-conn-status');
    this.joinConnText = document.getElementById('join-conn-text');

    // Waiting Screen Elements
    this.waitingDriverTag = document.getElementById('waiting-driver-tag');
    this.waitingDriverCount = document.getElementById('waiting-driver-count');

    // Countdown Elements
    this.countdownNum = document.getElementById('countdown-num');
    this.countdownHint = document.getElementById('countdown-hint');

    // Gamepad Header Elements
    this.driverAvatarDot = document.getElementById('driver-avatar-dot');
    this.headerDriverName = document.getElementById('header-driver-name');
    this.headerCarName = document.getElementById('header-car-name');
    this.padPos = document.getElementById('pad-pos');
    this.padLap = document.getElementById('pad-lap');
    this.padHealth = document.getElementById('pad-health');
    this.btnModeTouch = document.getElementById('btn-mode-touch');
    this.btnModeTilt = document.getElementById('btn-mode-tilt');
    this.gyroBanner = document.getElementById('gyro-banner');
    this.btnCalibrateGyro = document.getElementById('btn-calibrate-gyro');
    this.tiltIndicatorLine = document.getElementById('tilt-indicator-line');

    // Tachometer & Utilities
    this.padSpeedReadout = document.getElementById('pad-speed-readout');
    this.btnHorn = document.getElementById('btn-horn');
    this.btnResetCar = document.getElementById('btn-reset-car');
    this.padOverlayMsg = document.getElementById('pad-overlay-msg');
    this.padToastText = document.getElementById('pad-toast-text');

    // Live Dashboard Drawer Elements
    this.btnToggleDashboard = document.getElementById('btn-toggle-dashboard');
    this.btnCloseDashboard = document.getElementById('btn-close-dashboard');
    this.liveDashboardModal = document.getElementById('live-dashboard-modal');
    this.dashDriverName = document.getElementById('dash-driver-name');
    this.dashPosition = document.getElementById('dash-position');
    this.dashSpeed = document.getElementById('dash-speed');
    this.dashHealth = document.getElementById('dash-health');
    this.dashLeaderboardList = document.getElementById('dash-leaderboard-list');

    // Left Steering Buttons
    this.btnSteerLeft = document.getElementById('btn-steer-left');
    this.btnSteerRight = document.getElementById('btn-steer-right');
    this.btnDrift = document.getElementById('btn-drift');

    // Right Pedals & Nitro
    this.btnNitro = document.getElementById('btn-nitro');
    this.padNitroFill = document.getElementById('pad-nitro-fill');
    this.btnBrake = document.getElementById('btn-brake');
    this.btnThrottle = document.getElementById('btn-throttle');

    this.selectedCarIndex = Number(localStorage.getItem('nr-model')) || 0;
    this.steeringMode = 'TOUCH';
    this.gyroCalibratedZero = 0;
    this.isEliminated = false;
    this.joinPaddockTimer = null;

    this.inputs = {
      steer: 0,
      throttle: 0,
      brake: 0,
      nitro: false,
      drift: false,
      horn: false,
      reset: false
    };

    // Health tracking & throttled haptics to eliminate lag/battery drain
    this.previousHealth = 100;
    this.lastHapticTimes = {
      steer: 0,
      throttle: 0,
      brake: 0,
      nitro: 0,
      collision: 0
    };

    // Memoized DOM caches to eliminate layout recalcs
    this._lastPosText = '';
    this._lastHpText = '';
    this._lastKmhText = '';
    this._lastNitroWidth = '';

    this.init();
  }

  init() {
    this.checkUrlParams();
    this.initCarSelector();
    this.bindSocketState();
    this.bindDashboardDrawer();
    this.bindContinuousSteering();
    this.bindPedals();
    this.bindTiltControls();
    this.bindOrientationWatcher();
    this.startInputTransmissionLoop();
  }

  clearPendingTimers() {
    if (this.joinPaddockTimer) {
      clearTimeout(this.joinPaddockTimer);
      this.joinPaddockTimer = null;
    }
  }

  bindDashboardDrawer() {
    if (this.btnToggleDashboard && this.liveDashboardModal) {
      this.btnToggleDashboard.addEventListener('click', () => {
        const willShow = this.liveDashboardModal.classList.contains('hidden');
        this.liveDashboardModal.classList.toggle('hidden');
        this.vibrate(20);
        if (willShow && this._lastPlayersData) {
          this.renderLeaderboardDOM(this._lastPlayersData);
        }
      });
    }
    if (this.btnCloseDashboard && this.liveDashboardModal) {
      this.btnCloseDashboard.addEventListener('click', () => {
        this.liveDashboardModal.classList.add('hidden');
        this.vibrate(15);
      });
    }
  }

  bindSocketState() {
    if (!this.socket) return;
    this.socket.onConnectionStateChange = (state, msg) => {
      if (this.joinConnStatus && this.joinConnText) {
        this.joinConnStatus.className = 'join-conn-badge ' + state.toLowerCase();
        if (state === 'CONNECTED') {
          this.joinConnText.textContent = 'RACE SERVER ONLINE';
          if (this.btnJoinRace && this.btnJoinRace.disabled && this.btnJoinRace.textContent !== 'CONNECTING...') {
            this.btnJoinRace.disabled = false;
          }
        } else if (state === 'CONNECTING') {
          this.joinConnText.textContent = msg || 'CONNECTING TO HOST...';
        } else if (state === 'JOINED') {
          this.joinConnText.textContent = 'JOINED RACING PADDOCK';
        } else if (state === 'DISCONNECTED') {
          this.joinConnText.textContent = msg || 'OFFLINE — RECONNECTING...';
        }
      }
    };

    [this.inputRoomCode, this.inputDriverName].forEach(input => {
      if (input) {
        input.addEventListener('input', () => {
          if (this.joinErrorMsg) this.joinErrorMsg.classList.add('hidden');
          if (this.btnJoinRace && this.btnJoinRace.textContent.includes('RETRY')) {
            this.btnJoinRace.textContent = 'JOIN RACE 🏎️';
          }
        });
      }
    });
  }

  checkUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const room = params.get('room');
    if (room) {
      this.inputRoomCode.value = room.toUpperCase();
    }

    const cachedName = localStorage.getItem('neon_racer_name');
    if (cachedName) {
      this.inputDriverName.value = cachedName;
    }
  }

  initCarSelector() {
    const paint=document.querySelector('#paint'), accent=document.querySelector('#accent');
    const key=()=> 'nr-paint-'+this.selectedCarIndex;
    const refresh=()=>this.preview.setCar(this.selectedCarIndex);
    paint.onchange=accent.onchange=()=>{
      localStorage.setItem(key(),JSON.stringify([paint.value,accent.value]));
      refresh();
    };
    document.querySelector('#factory').onclick=()=>{localStorage.removeItem(key());updateCar();};
    const updateCar = () => {
      const car = CAR_CATALOG[this.selectedCarIndex % CAR_CATALOG.length];
      this.carNameText.textContent = car.name.toUpperCase();
      this.carStatText.textContent = `⚡ SPEED ${car.speed} • ACCEL ${car.accel}`;
      localStorage.setItem('nr-model',this.selectedCarIndex);
      [paint.value,accent.value]=JSON.parse(localStorage.getItem(key())||'null')||[car.color,car.secondaryColor];
      refresh();
    };

    this.btnPrevCar.addEventListener('click', () => {
      this.audio.init();
      this.vibrate(15);
      this.selectedCarIndex = (this.selectedCarIndex - 1 + CAR_CATALOG.length) % CAR_CATALOG.length;
      updateCar();
    });

    this.btnNextCar.addEventListener('click', () => {
      this.audio.init();
      this.vibrate(15);
      this.selectedCarIndex = (this.selectedCarIndex + 1) % CAR_CATALOG.length;
      updateCar();
    });

    updateCar();

    this.btnJoinRace.addEventListener('click', () => this.handleJoin());
  }

  async handleJoin() {
    this.audio.init();
    const roomCode = this.inputRoomCode.value.trim().toUpperCase();
    const driverName = this.inputDriverName.value.trim() || 'Racer';

    if (!roomCode) {
      this.showJoinError('Please enter a valid 6-character room code.');
      return;
    }

    this.vibrate(30);
    this.audio.playJoinChime();
    this.btnJoinRace.textContent = 'CONNECTING...';
    this.btnJoinRace.disabled = true;

    // Trigger car forward drive-in animation
    this.preview.setState('JOINING');
    localStorage.setItem('neon_racer_name', driverName);

    const res = await this.socket.joinRoom(roomCode, driverName, this.selectedCarIndex);

    if (res && res.success) {
      const player = res.player;
      if (res.room && res.room.trackId) {
        this.setTrackId(res.room.trackId);
      }

      this.clearPendingTimers();

      // If room is already in racing mode or countdown, immediately activate gamepad layer!
      if (res.room && (res.room.state === 'RACING' || res.room.state === 'COUNTDOWN')) {
        this.activateGamepad();
        this.audio.playConnectedChime();
        this.vibrate([40, 30, 60]);
        this.headerDriverName.textContent = player.name;
        this.headerCarName.textContent = player.car ? player.car.name : 'RACER';
        if (player.car && player.car.color) {
          this.driverAvatarDot.style.backgroundColor = player.car.color;
          this.driverAvatarDot.style.color = player.car.color;
        }
      } else {
        this.joinPaddockTimer = setTimeout(() => {
          this.audio.playConnectedChime();
          this.vibrate([40, 30, 60]);

          this.joinScreen.classList.remove('active');
          this.waitingScreen.classList.add('active');

          const slotNum = String((player.slot || 0) + 1).padStart(2, '0');
          this.waitingDriverTag.textContent = `${player.name.toUpperCase()} #${slotNum}`;
          this.waitingDriverCount.textContent = `${(res.room && res.room.players ? res.room.players.length : 1)} / 8`;

          this.preview.setState('WAITING');

          this.headerDriverName.textContent = player.name;
          this.headerCarName.textContent = player.car ? player.car.name : 'RACER';
          if (player.car && player.car.color) {
            this.driverAvatarDot.style.backgroundColor = player.car.color;
            this.driverAvatarDot.style.color = player.car.color;
          }
          this.joinPaddockTimer = null;
        }, 800);
      }
    } else {
      this.preview.setState('IDLE');
      this.btnJoinRace.textContent = 'RETRY JOIN 🔄';
      this.btnJoinRace.disabled = false;
      this.showJoinError(res.error || 'Connection failed.');
    }
  }

  showJoinError(msg) {
    this.joinErrorMsg.textContent = msg;
    this.joinErrorMsg.classList.remove('hidden');
  }

  activateGamepad() {
    this.clearPendingTimers();
    if (this.joinScreen) this.joinScreen.classList.remove('active');
    if (this.waitingScreen) this.waitingScreen.classList.remove('active');

    // Attach 3D car stage behind gamepad in full-screen fixed mode
    if (this.carStageWrapper) {
      if (this.carStageWrapper.parentElement !== document.body) {
        document.body.prepend(this.carStageWrapper);
      }
      this.carStageWrapper.classList.remove('hidden');
      this.carStageWrapper.classList.remove('docked-gamepad');
      this.carStageWrapper.classList.add('racing-bg');
    }

    if (this.preview) {
      this.preview.setState('RACING');
      this.preview.resize();
    }

    if (this.gamepadScreen) {
      this.gamepadScreen.classList.add('active');
    }

    this.checkOrientation();
  }

  onCountdownTick(count) {
    this.audio.init();
    this.clearPendingTimers();

    this.activateGamepad();
    this.countdownScreen.classList.add('active');

    this.audio.playCountdownRev(count);
    this.vibrate(count === 3 ? 40 : (count === 2 ? 55 : 75));
    this.preview.setState('COUNTDOWN', count);

    this.countdownNum.textContent = count;
    this.countdownNum.className = 'countdown-digit';
    void this.countdownNum.offsetWidth;

    if (count === 3) this.countdownHint.textContent = 'REV YOUR ENGINE';
    else if (count === 2) this.countdownHint.textContent = 'HOLD YOUR LINE';
    else if (count === 1) this.countdownHint.textContent = 'PREPARE FOR LAUNCH';
  }

  onRaceGo() {
    this.audio.init();
    this.clearPendingTimers();
    this.audio.playLaunchBlast();
    this.audio.startEngine();
    this.vibrate([80, 40, 160]);

    this.countdownNum.textContent = 'GO!';
    this.countdownNum.className = 'countdown-digit go';
    this.countdownHint.textContent = 'FLOOR THE GAS!';

    this.activateGamepad();
    this.preview.setState('LAUNCH');
    this.showToast('🚀 RACE ACTIVE - FLOOR IT!');

    setTimeout(() => {
      this.countdownScreen.classList.remove('active');
      if (this.preview) {
        this.preview.setState('RACING');
        this.preview.resize();
      }
    }, 550);
  }

  bindContinuousSteering() {
    let leftActive = false;
    let rightActive = false;

    const updateSteer = () => {
      if (this.steeringMode !== 'TOUCH') return;
      if (leftActive && !rightActive) this.inputs.steer = -1.0;
      else if (rightActive && !leftActive) this.inputs.steer = 1.0;
      else this.inputs.steer = 0;
    };

    // Pointer events with pointer capture for ◀ STEER
    const onLeftDown = (e) => {
      e.preventDefault();
      if (leftActive) return;
      leftActive = true;
      this.btnSteerLeft.classList.add('pressed');
      if (this.btnSteerLeft.setPointerCapture && e.pointerId !== undefined) {
        try { this.btnSteerLeft.setPointerCapture(e.pointerId); } catch (_) {}
      }
      this.hapticSteer();
      updateSteer();
    };

    const onLeftUp = (e) => {
      e.preventDefault();
      if (!leftActive) return;
      leftActive = false;
      this.btnSteerLeft.classList.remove('pressed');
      if (this.btnSteerLeft.releasePointerCapture && e.pointerId !== undefined) {
        try { this.btnSteerLeft.releasePointerCapture(e.pointerId); } catch (_) {}
      }
      updateSteer();
    };

    this.btnSteerLeft.addEventListener('pointerdown', onLeftDown, { passive: false });
    this.btnSteerLeft.addEventListener('pointerup', onLeftUp, { passive: false });
    this.btnSteerLeft.addEventListener('pointercancel', onLeftUp, { passive: false });
    this.btnSteerLeft.addEventListener('contextmenu', (e) => e.preventDefault());

    // Pointer events with pointer capture for ▶ STEER
    const onRightDown = (e) => {
      e.preventDefault();
      if (rightActive) return;
      rightActive = true;
      this.btnSteerRight.classList.add('pressed');
      if (this.btnSteerRight.setPointerCapture && e.pointerId !== undefined) {
        try { this.btnSteerRight.setPointerCapture(e.pointerId); } catch (_) {}
      }
      this.hapticSteer();
      updateSteer();
    };

    const onRightUp = (e) => {
      e.preventDefault();
      if (!rightActive) return;
      rightActive = false;
      this.btnSteerRight.classList.remove('pressed');
      if (this.btnSteerRight.releasePointerCapture && e.pointerId !== undefined) {
        try { this.btnSteerRight.releasePointerCapture(e.pointerId); } catch (_) {}
      }
      updateSteer();
    };

    this.btnSteerRight.addEventListener('pointerdown', onRightDown, { passive: false });
    this.btnSteerRight.addEventListener('pointerup', onRightUp, { passive: false });
    this.btnSteerRight.addEventListener('pointercancel', onRightUp, { passive: false });
    this.btnSteerRight.addEventListener('contextmenu', (e) => e.preventDefault());

    // DRIFT button
    this.bindContinuousButton(this.btnDrift, (pressed) => {
      this.inputs.drift = pressed;
      if (pressed) {
        this.vibrate([18, 18, 18]);
        if (this.audio) this.audio.playDriftSound();
      }
    });
  }

  bindPedals() {
    // Accelerate / Gas
    this.bindContinuousButton(this.btnThrottle, (pressed) => {
      this.inputs.throttle = pressed ? 1.0 : 0;
      if (pressed) {
        this.hapticAccelerate();
      }
    });

    // Brake / Reverse
    this.bindContinuousButton(this.btnBrake, (pressed) => {
      this.inputs.brake = pressed ? 1.0 : 0;
      if (pressed) {
        this.hapticBrake();
        if (this.audio) this.audio.playBrakeSound();
      }
    });

    // Nitro
    this.bindContinuousButton(this.btnNitro, (pressed) => {
      this.inputs.nitro = pressed;
      if (pressed) {
        this.hapticNitro();
        if (this.audio) this.audio.playNitroSound();
      }
    });

    // Horn
    if (this.btnHorn) {
      this.btnHorn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.inputs.horn = true;
        this.btnHorn.classList.add('pressed');
        this.haptic([25, 20, 25], 250, 'horn');
        if (this.audio) this.audio.playHornSound();
        this.showToast('📢 HORN!');
        setTimeout(() => {
          this.inputs.horn = false;
          this.btnHorn.classList.remove('pressed');
        }, 320);
      });
    }

    // Reset Car (with debounce)
    if (this.btnResetCar) {
      this.btnResetCar.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.inputs.reset = true;
        this.btnResetCar.classList.add('pressed');
        this.haptic(45, 400, 'reset');
        this.showToast('CAR RESET 🔄');
        setTimeout(() => {
          this.inputs.reset = false;
          this.btnResetCar.classList.remove('pressed');
        }, 220);
      });
    }
  }

  bindContinuousButton(btn, callback) {
    if (!btn) return;

    let isDown = false;

    const onDown = (e) => {
      e.preventDefault();
      if (isDown) return;
      isDown = true;
      btn.classList.add('pressed');
      if (btn.setPointerCapture && e.pointerId !== undefined) {
        try { btn.setPointerCapture(e.pointerId); } catch (_) {}
      }
      callback(true);
    };

    const onUp = (e) => {
      e.preventDefault();
      if (!isDown) return;
      isDown = false;
      btn.classList.remove('pressed');
      if (btn.releasePointerCapture && e.pointerId !== undefined) {
        try { btn.releasePointerCapture(e.pointerId); } catch (_) {}
      }
      callback(false);
    };

    btn.addEventListener('pointerdown', onDown, { passive: false });
    btn.addEventListener('pointerup', onUp, { passive: false });
    btn.addEventListener('pointercancel', onUp, { passive: false });
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  bindTiltControls() {
    this.btnModeTouch.addEventListener('click', () => {
      this.setMode('TOUCH');
    });

    this.btnModeTilt.addEventListener('click', () => {
      this.enableGyroMode();
    });

    this.btnCalibrateGyro.addEventListener('click', () => {
      this.vibrate(35);
      this.gyroCalibratedZero = this.currentRawGamma || 0;
      this.showToast('CENTER CALIBRATED ✓');
    });

    this.currentRawGamma = 0;
    window.addEventListener('deviceorientation', (e) => {
      if (this.steeringMode !== 'TILT') return;

      const isLandscape = window.innerWidth > window.innerHeight;
      const rawTilt = isLandscape ? (e.beta || 0) : (e.gamma || 0);
      this.currentRawGamma = rawTilt;

      const relative = rawTilt - this.gyroCalibratedZero;
      const maxAngle = 22.0;
      const steerVal = Math.max(-1.0, Math.min(1.0, relative / maxAngle));
      this.inputs.steer = steerVal;

      if (this.tiltIndicatorLine) {
        const pct = (steerVal + 1.0) * 50;
        this.tiltIndicatorLine.style.left = `${pct}%`;
      }
    });
  }

  setMode(mode) {
    this.steeringMode = mode;
    this.vibrate(18);

    if (mode === 'TOUCH') {
      this.btnModeTouch.classList.add('active');
      this.btnModeTilt.classList.remove('active');
      this.gyroBanner.classList.add('hidden');
      this.btnSteerLeft.style.display = 'flex';
      this.btnSteerRight.style.display = 'flex';
      this.inputs.steer = 0;
    } else {
      this.btnModeTouch.classList.remove('active');
      this.btnModeTilt.classList.add('active');
      this.gyroBanner.classList.remove('hidden');
      this.btnSteerLeft.style.display = 'none';
      this.btnSteerRight.style.display = 'none';
      this.gyroCalibratedZero = this.currentRawGamma || 0;
      this.showToast('TILT STEERING ACTIVE');
    }
  }

  enableGyroMode() {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      DeviceOrientationEvent.requestPermission()
        .then(res => {
          if (res === 'granted') this.setMode('TILT');
          else alert('Motion permission denied. Using TOUCH.');
        })
        .catch(() => this.setMode('TILT'));
    } else {
      this.setMode('TILT');
    }
  }

  bindOrientationWatcher() {
    window.addEventListener('resize', () => this.checkOrientation());
    window.addEventListener('orientationchange', () => this.checkOrientation());
  }

  checkOrientation() {
    if (!this.gamepadScreen.classList.contains('active')) return;
    const isPortrait = window.innerHeight > window.innerWidth;
    if (isPortrait) {
      this.portraitBlocker.classList.add('forced');
    } else {
      this.portraitBlocker.classList.remove('forced');
    }
  }

  startInputTransmissionLoop() {
    // 35Hz input rate: balanced for responsive control and minimal wireless jitter
    setInterval(() => {
      if (this.gamepadScreen.classList.contains('active') && !this.isEliminated) {
        this.socket.sendInputs(this.inputs);
        if (this.preview) {
          this.preview.setLiveSteer(this.inputs.steer);
          this.preview.setLiveThrottle(this.inputs.throttle);
          this.preview.setLiveNitro(this.inputs.nitro);
          this.preview.setLiveBrake(this.inputs.brake);
        }
      }
    }, 1000 / 35);
  }

  vibrate(pattern) {
    if ('vibrate' in navigator) {
      try {
        navigator.vibrate(pattern);
      } catch (e) {}
    }
  }

  // Throttled haptic helpers ensuring 60FPS fluid touch response without battery drain
  haptic(pattern, cooldown = 100, key = 'generic') {
    if (!('vibrate' in navigator)) return;
    const now = performance.now();
    if (this.lastHapticTimes[key] && (now - this.lastHapticTimes[key] < cooldown)) {
      return;
    }
    this.lastHapticTimes[key] = now;
    try {
      navigator.vibrate(pattern);
    } catch (e) {}
  }

  hapticSteer() {
    this.haptic(12, 85, 'steer');
  }

  hapticAccelerate() {
    this.haptic(18, 140, 'throttle');
  }

  hapticBrake() {
    this.haptic(28, 160, 'brake');
  }

  hapticNitro() {
    this.haptic([35, 20, 50], 280, 'nitro');
  }

  hapticCollision() {
    this.haptic([65, 30, 90], 300, 'collision');
  }

  showToast(msg) {
    this.padToastText.textContent = msg;
    this.padOverlayMsg.classList.remove('hidden');
    clearTimeout(this.toastTimeout);
    this.toastTimeout = setTimeout(() => {
      this.padOverlayMsg.classList.add('hidden');
    }, 2000);
  }

  updateLiveStats(rank, lap, totalLaps, health = 100, speed = 0, nitro = 1.0) {
    if (!this.gamepadScreen.classList.contains('active')) {
      this.activateGamepad();
    }

    // Memoize rank
    const medals = ['1st 🥇', '2nd 🥈', '3rd 🥉'];
    const rankText = medals[rank - 1] || `P${rank}`;
    if (this._lastPosText !== rankText) {
      this._lastPosText = rankText;
      this.padPos.textContent = rankText;
      if (this.dashPosition) this.dashPosition.textContent = rankText;
    }

    // Memoize HP
    const hp = Math.max(0, Math.min(100, Math.round(health)));
    if (this._lastHpText !== hp) {
      this._lastHpText = hp;
      this.padHealth.textContent = `${hp}%`;
      this.padHealth.style.color = hp <= 30 ? '#ef4444' : '#22c55e';
      if (this.dashHealth) {
        this.dashHealth.textContent = `${hp}%`;
        this.dashHealth.className = 'val ' + (hp <= 30 ? 'red' : 'green');
      }
    }

    // Memoize Speed
    const kmh = Math.floor(Math.abs(speed) * 3.6);
    if (this._lastKmhText !== kmh) {
      this._lastKmhText = kmh;
      this.padSpeedReadout.textContent = kmh;
      if (this.dashSpeed) this.dashSpeed.textContent = `${kmh} KM/H`;
    }

    // Memoize Nitro fill
    const nPct = Math.round(nitro * 100);
    const nPctStr = `${nPct}%`;
    if (this._lastNitroWidth !== nPctStr) {
      this._lastNitroWidth = nPctStr;
      this.padNitroFill.style.width = nPctStr;
    }

    // Collision detection: trigger crunchy sound and haptic when health drops significantly
    if (typeof health === 'number' && health < this.previousHealth - 1.5) {
      const severity = this.previousHealth - health;
      this.hapticCollision();
      if (this.audio) this.audio.playCollisionSound(severity);
    }
    this.previousHealth = health;

    // Smooth engine audio modulation
    if (this.audio && this.gamepadScreen.classList.contains('active') && !this.isEliminated) {
      this.audio.updateEngine(kmh, this.inputs.throttle, this.inputs.brake, this.inputs.nitro);
    }

    if (this.preview) {
      this.preview.setLiveSpeed(speed);
      this.preview.setLiveHealth(health);
    }

    if (this.dashDriverName && this.socket.player) {
      this.dashDriverName.textContent = this.socket.player.name.toUpperCase();
    }
  }

  updateLiveStandings(players) {
    this._lastPlayersData = players;
    // CRITICAL PERFORMANCE GUARD: Only build DOM if the modal is actually open!
    if (!this.liveDashboardModal || this.liveDashboardModal.classList.contains('hidden')) {
      return;
    }
    this.renderLeaderboardDOM(players);
  }

  renderLeaderboardDOM(players) {
    if (!this.dashLeaderboardList || !Array.isArray(players)) return;
    this.dashLeaderboardList.innerHTML = '';

    const sorted = [...players].sort((a, b) => {
      if (a.eliminated && !b.eliminated) return 1;
      if (!a.eliminated && b.eliminated) return -1;
      return (b.progress || 0) - (a.progress || 0);
    });

    sorted.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'dash-row';
      const isMe = this.socket.player && this.socket.player.id === p.id;
      if (isMe) row.classList.add('me');

      const medals = ['🥇', '🥈', '🥉'];
      const posStr = p.eliminated ? '🔴' : (idx < 3 ? medals[idx] : `P${idx + 1}`);
      const color = p.car ? p.car.color : '#00f0ff';
      const statusStr = p.eliminated ? 'OUT' : (p.finished ? 'FINISHED' : 'RUNNING');

      row.innerHTML = `
        <div class="dash-row-left">
          <span class="dash-pos">${posStr}</span>
          <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:${color};"></span>
          <span class="dash-name">${p.name} ${isMe ? '(YOU)' : ''}</span>
        </div>
        <div class="dash-row-right" style="color: ${p.eliminated ? '#ef4444' : '#94a3b8'}; font-weight:800; font-size:10px;">
          ${statusStr}
        </div>
      `;

      this.dashLeaderboardList.appendChild(row);
    });
  }

  handleElimination(reason) {
    this.isEliminated = true;
    this.inputs = { steer: 0, throttle: 0, brake: 1, nitro: false, drift: false, horn: false, reset: false };
    if (this.audio) {
      this.audio.playEliminatedSound();
      this.audio.stopEngine();
    }
    if (this.preview) {
      this.preview.setLiveEliminated(true);
      this.preview.setLiveSpeed(0);
    }
    this.vibrate([120, 60, 160]);
    this.eliminatedOverlay.classList.remove('hidden');
  }

  handleFinish(isWinner = false) {
    if (this.audio) {
      if (isWinner) {
        this.audio.playWinSound();
      } else {
        this.audio.playFinishSound();
      }
      this.audio.stopEngine();
    }
    this.vibrate([120, 60, 120, 60, 200]);
    this.showToast(isWinner ? '🏆 1ST PLACE WINNER!' : '🏁 RACE FINISHED!');
  }

  updateDriverCount(count) {
    if (this.waitingDriverCount) {
      this.waitingDriverCount.textContent = `${count} / 8`;
    }
  }

  handleLiveTelemetry(players) {
    if (!Array.isArray(players)) return;
    const myId = this.socket.player ? this.socket.player.id : null;
    const me = players.find(p => p.id === myId || (this.socket.player && p.slot === this.socket.player.slot));
    if (this.preview) {
      this.preview.updateLiveTelemetry(me, players);
    }
  }

  setTrackId(trackId) {
    if (trackId && this.preview) {
      this.preview.setTrackId(trackId);
    }
  }

  resetToPaddock() {
    this.clearPendingTimers();
    this.isEliminated = false;
    this.previousHealth = 100;
    if (this.audio) {
      this.audio.stopEngine();
    }
    this.inputs = {
      steer: 0,
      throttle: 0,
      brake: 0,
      nitro: false,
      drift: false,
      horn: false,
      reset: false
    };

    if (this.eliminatedOverlay) this.eliminatedOverlay.classList.add('hidden');
    if (this.carStageWrapper) {
      this.carStageWrapper.classList.remove('racing-bg');
      this.carStageWrapper.classList.remove('docked-gamepad');
      if (this.carStageWrapper.parentElement !== document.body) {
        document.body.prepend(this.carStageWrapper);
      }
    }
    if (this.gamepadScreen) this.gamepadScreen.classList.remove('active');
    if (this.countdownScreen) this.countdownScreen.classList.remove('active');

    if (this.socket && this.socket.player) {
      if (this.waitingScreen) this.waitingScreen.classList.add('active');
      if (this.joinScreen) this.joinScreen.classList.remove('active');
    } else {
      if (this.waitingScreen) this.waitingScreen.classList.remove('active');
      if (this.joinScreen) {
        this.joinScreen.classList.add('active');
        if (this.btnJoinRace) {
          this.btnJoinRace.textContent = 'JOIN RACE 🏎️';
          this.btnJoinRace.disabled = false;
        }
      }
    }
    if (this.preview) {
      this.preview.resetToPaddock();
    }
    this.showToast('RACE RESET');
  }
}
