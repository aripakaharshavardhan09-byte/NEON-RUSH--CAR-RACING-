/**
 * Host UI Manager
 * Handles screen transitions, lobby roster updates, QR display,
 * countdown overlays, edge-only HUD, single-side live leaderboard,
 * slide-in event notifications, damage gauges, and top 3 winner podium.
 */
export class HostUI {
  constructor() {
    // Screens
    this.lobbyScreen = document.getElementById('lobby-screen');
    this.raceHud = document.getElementById('race-hud');
    this.resultsScreen = document.getElementById('results-screen');

    // Lobby elements
    this.qrImage = document.getElementById('qr-image');
    this.qrLoading = document.getElementById('qr-loading');
    this.roomCodeDisplay = document.getElementById('room-code-display');
    this.directUrlText = document.getElementById('direct-url-text');
    this.wifiIpText = document.getElementById('wifi-ip-text');
    this.playerCount = document.getElementById('player-count');
    this.playerList = document.getElementById('player-list');
    this.btnStartRace = document.getElementById('btn-start-race');
    this.checkExpoMode = document.getElementById('check-expo-mode');

    // Race Edge HUD elements
    this.countdownBanner = document.getElementById('countdown-banner');
    this.countdownDigit = document.getElementById('countdown-number');
    this.countdownSub = document.getElementById('countdown-subtext');
    this.sideNotification = document.getElementById('side-notification');
    this.notifBadge = document.getElementById('notif-badge');
    this.notifText = document.getElementById('notif-text');

    this.hudCurrentLap = document.getElementById('hud-current-lap');
    this.hudTotalLaps = document.getElementById('hud-total-laps');
    this.hudTimer = document.getElementById('hud-timer');
    this.hudPositionNum = document.getElementById('hud-position-num');
    this.hudTotalRacers = document.getElementById('hud-total-racers');
    this.leaderboardEntries = document.getElementById('leaderboard-entries');

    this.hudSpeedNum = document.getElementById('hud-speed-num');
    this.hudGear = document.getElementById('hud-gear');
    this.hudRpmNum = document.getElementById('hud-rpm-num');
    this.hudRpmFill = document.getElementById('hud-rpm-fill');
    this.hudTrackName = document.getElementById('hud-track-name');
    this.hudHealthBar = document.getElementById('hud-health-bar');
    this.hudHealthPct = document.getElementById('hud-health-pct');
    this.hudNitroBar = document.getElementById('hud-nitro-bar');
    this.hudNitroPct = document.getElementById('hud-nitro-pct');

    this.btnCamMode = document.getElementById('btn-cam-mode');
    this.camFocusIndicator = document.getElementById('cam-focus-indicator');

    // Results screen elements
    this.expoCountdown = document.getElementById('expo-countdown');
    this.resultsTableBody = document.getElementById('results-table-body');
    this.btnRestartGame = document.getElementById('btn-restart-game');
    this.btnNewGame = document.getElementById('btn-new-game');
    this.btnResetRoom = document.getElementById('btn-reset-room');
    this.btnResetGameLobby = document.getElementById('btn-reset-game-lobby');
    this.btnResetGameTop = document.getElementById('btn-reset-game-top');
    this.btnResetGameHud = document.getElementById('btn-reset-game-hud');

    // Public URL elements
    this.inputPublicUrl = document.getElementById('input-public-url');
    this.btnUpdatePublicUrl = document.getElementById('btn-update-public-url');

    this.raceStartTime = 0;
    this.timerInterval = null;
    this.expoTimerInterval = null;
    this.notifTimeout = null;

    this.selectedCarId = null;
    this.racerCards = new Map(); // carId -> DOM element
    this.onPlayerSelected = null;
    this.onCameraToggle = null;
    this.onTrackSelected = null;
    this.onRestartGame = null;
    this.onNewGame = null;
    this.onResetRoom = null;
    this.onUpdatePublicUrl = null;
    this.activeTrackId = 'GRAND_PRIX';

    this.bindTrackSelector();
    this.bindActionButtons();

    if (this.btnCamMode) {
      this.btnCamMode.addEventListener('click', () => {
        if (this.onCameraToggle) this.onCameraToggle();
      });
    }
  }

  bindActionButtons() {
    const handleReset = () => {
      if (this.expoTimerInterval) clearInterval(this.expoTimerInterval);
      if (this.onResetRoom) this.onResetRoom();
    };

    if (this.btnRestartGame) {
      this.btnRestartGame.addEventListener('click', () => {
        if (this.expoTimerInterval) clearInterval(this.expoTimerInterval);
        if (this.onRestartGame) this.onRestartGame();
      });
    }

    if (this.btnNewGame) {
      this.btnNewGame.addEventListener('click', () => {
        if (this.expoTimerInterval) clearInterval(this.expoTimerInterval);
        if (this.onNewGame) this.onNewGame();
      });
    }

    if (this.btnResetRoom) {
      this.btnResetRoom.addEventListener('click', handleReset);
    }

    if (this.btnResetGameLobby) {
      this.btnResetGameLobby.addEventListener('click', handleReset);
    }

    if (this.btnResetGameTop) {
      this.btnResetGameTop.addEventListener('click', handleReset);
    }
    if (this.btnResetGameHud) {
      this.btnResetGameHud.addEventListener('click', handleReset);
    }

    if (this.btnUpdatePublicUrl && this.inputPublicUrl) {
      this.btnUpdatePublicUrl.addEventListener('click', () => {
        const val = this.inputPublicUrl.value.trim();
        if (val && this.onUpdatePublicUrl) {
          this.onUpdatePublicUrl(val);
        }
      });
    }
  }

  bindTrackSelector() {
    const cards = document.querySelectorAll('.track-card');
    cards.forEach(card => {
      card.addEventListener('click', () => {
        const trackId = card.getAttribute('data-track');
        if (trackId && trackId !== this.activeTrackId) {
          this.setActiveTrack(trackId);
          if (this.onTrackSelected) this.onTrackSelected(trackId);
        }
      });
    });
  }

  setActiveTrack(trackId) {
    this.activeTrackId = trackId;
    const cards = document.querySelectorAll('.track-card');
    cards.forEach(c => {
      if (c.getAttribute('data-track') === trackId) {
        c.classList.add('active');
      } else {
        c.classList.remove('active');
      }
    });

    if (this.hudTrackName) {
      const names = {
        'GRAND_PRIX': 'PROFESSIONAL GRAND PRIX',
        'COASTAL': 'COASTAL OCEAN CIRCUIT',
        'ALPHA_RACING': 'FUTURISTIC CITY CIRCUIT',
        'MOUNTAIN': 'MOUNTAIN RACING CIRCUIT',
        'DESERT': 'DESERT SPEED CIRCUIT',
        'NIGHT_CHAMP': 'NIGHT CHAMPIONSHIP'
      };
      this.hudTrackName.textContent = names[trackId] || 'CHAMPIONSHIP CIRCUIT';
    }
  }

  showScreen(screenId) {
    if (screenId !== 'results' && this.expoTimerInterval) {
      clearInterval(this.expoTimerInterval);
      this.expoTimerInterval = null;
    }

    [this.lobbyScreen, this.raceHud, this.resultsScreen].forEach(s => {
      s.classList.remove('active');
    });

    if (screenId === 'lobby') {
      this.lobbyScreen.classList.add('active');
    } else if (screenId === 'race') {
      this.raceHud.classList.add('active');
    } else if (screenId === 'results') {
      this.resultsScreen.classList.add('active');
    }
  }

  setRoomInfo(info) {
    this.roomCodeDisplay.textContent = info.roomCode;
    this.directUrlText.textContent = info.joinUrl;
    this.directUrlText.title='Click to copy invitation';
    this.directUrlText.style.cursor='pointer';
    this.directUrlText.onclick=async()=>{
      try {await navigator.clipboard.writeText(info.joinUrl); this.showNotification('GRID','Invite copied');}
      catch {window.prompt('Copy invitation',info.joinUrl);}
    };
    const online=info.joinUrl.startsWith('https:');
    this.wifiIpText.textContent = (online?'ONLINE':'LAN') + '  /  ' + info.roomCode;
    document.querySelector('.wifi-note').textContent=online?'Join on mobile data or Wi-Fi':'Connect to the host Wi-Fi';

    if (info.qrDataUrl) {
      this.qrImage.src = info.qrDataUrl;
      this.qrLoading.style.display = 'none';
      this.qrImage.style.display = 'block';
    }
  }

  updatePlayerRoster(players) {
    const pArray = Array.isArray(players) ? players : Array.from(players.values());
    this.playerCount.textContent = pArray.length;
    this.btnStartRace.disabled = pArray.length === 0;

    if (pArray.length === 0) {
      this.playerList.innerHTML = `
        <div class="empty-roster-msg">
          <span class="pulsing-icon">📱</span>
          <p>Waiting for drivers to scan QR code or enter Room Code...</p>
          <small>Need at least 1 racer or click "+ ADD BOT" to test immediately!</small>
        </div>
      `;
      return;
    }

    this.playerList.innerHTML = '';
    pArray.forEach((p) => {
      const card = document.createElement('div');
      card.className = 'player-card';
      const carColor = p.car ? p.car.color : '#00f0ff';
      const carName = p.car ? p.car.name : 'Speedster';
      const botBadge = p.isBot ? '<span class="bot-badge">AI BOT</span>' : '';

      card.innerHTML = `
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="display:inline-block; width:12px; height:12px; border-radius:50%; background:${carColor}; box-shadow:0 0 6px ${carColor};"></span>
          <span class="player-name-text">${p.name || 'Driver'}</span>
          ${botBadge}
        </div>
        <div class="player-car-text" style="color: ${carColor};">${carName}</div>
        <div class="player-ready-tag">READY ✓</div>
      `;
      this.playerList.appendChild(card);
    });
  }

  showCountdown(count) {
    this.countdownBanner.classList.remove('hidden');

    if (count > 0) {
      this.countdownDigit.textContent = count;
      this.countdownSub.textContent = count === 3 ? 'REV YOUR ENGINES!' : (count === 2 ? 'HOLD YOUR LINE!' : 'GET READY!');
      this.countdownDigit.style.animation = 'none';
      void this.countdownDigit.offsetWidth;
      this.countdownDigit.style.animation = 'countdownPop 0.85s ease-out';
    } else {
      this.countdownDigit.textContent = 'GO!';
      this.countdownSub.textContent = 'FLOOR THE GAS!';
      this.countdownDigit.style.color = '#22c55e';
      this.countdownDigit.style.textShadow = '0 0 50px #22c55e, 0 0 100px #22c55e';

      setTimeout(() => {
        this.countdownBanner.classList.add('hidden');
        this.countdownDigit.style.color = '#fff';
      }, 1000);
    }
  }

  startRaceTimer() {
    this.raceStartTime = Date.now();
    if (this.timerInterval) clearInterval(this.timerInterval);

    this.timerInterval = setInterval(() => {
      const elapsed = Date.now() - this.raceStartTime;
      const mins = Math.floor(elapsed / 60000);
      const secs = Math.floor((elapsed % 60000) / 1000);
      const ms = Math.floor((elapsed % 1000) / 100);
      this.hudTimer.textContent = `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}.${ms}`;
    }, 100);
  }

  stopRaceTimer() {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  clearLeaderboard() {
    if (this.leaderboardEntries) {
      this.leaderboardEntries.innerHTML = '';
    }
    this.racerCards.clear();
    this.selectedCarId = null;
  }

  updateLeaderboard(rankedCars) {
    if (!this.leaderboardEntries) return;

    this.hudTotalRacers.textContent = rankedCars.length;
    const currentCarIds = new Set(rankedCars.map(c => c.id));

    // Remove cards for cars that disconnected
    for (const [carId, card] of this.racerCards.entries()) {
      if (!currentCarIds.has(carId)) {
        if (card.parentNode) card.parentNode.removeChild(card);
        this.racerCards.delete(carId);
      }
    }

    rankedCars.forEach((c, idx) => {
      const isEliminated = !!c.physics.eliminated;
      const isFinished = !!c.physics.finished;
      const isStopped = !isEliminated && !isFinished && Math.abs(c.physics.speed || 0) < 0.35;
      const kmh = Math.floor(Math.abs(c.physics.speed || 0) * 3.6);
      const hp = Math.max(0, Math.min(100, Math.round(c.physics.health ?? 100)));
      const color = c.config.car ? c.config.car.color : (c.config.color || '#00f0ff');
      const medals = ['🥇', '🥈', '🥉'];
      const posLabel = isEliminated ? 'OUT' : (idx < 3 ? medals[idx] : `P${idx + 1}`);
      const isFocused = (this.selectedCarId === c.id);

      let statusLabel = `${kmh} KM/H`;
      let statusClass = 'status-run';
      if (isEliminated) {
        statusLabel = 'OUT';
        statusClass = 'status-out';
      } else if (isFinished) {
        statusLabel = 'FIN';
        statusClass = 'status-fin';
      } else if (isStopped) {
        statusLabel = 'STOP';
        statusClass = 'status-stop';
      }

      let card = this.racerCards.get(c.id);
      if (!card) {
        // Clean compact racer row (zero video feeds, zero duplicate render passes)
        card = document.createElement('div');
        card.className = `racer-row ${isFocused ? 'focused-player' : ''} ${isEliminated ? 'eliminated' : ''}`;
        card.setAttribute('data-car-id', c.id);

        card.innerHTML = `
          <div class="racer-left">
            <span class="racer-rank" id="pos-${c.id}">${posLabel}</span>
            <span class="racer-color-dot" style="background:${color}; box-shadow:0 0 6px ${color};"></span>
            <span class="racer-name" id="name-${c.id}" title="${c.config.name}">${c.config.name}</span>
          </div>
          <div class="racer-right">
            <span class="racer-status ${statusClass}" id="status-${c.id}">${statusLabel}</span>
            <div class="racer-hp-wrap" title="Integrity: ${hp}%">
              <div class="racer-hp-fill" id="hp-fill-${c.id}" style="width:${hp}%;"></div>
            </div>
            <button type="button" class="btn-racer-chase ${isFocused ? 'active' : ''}" id="chase-badge-${c.id}">
              ${isFocused ? '★ CHASE' : 'CHASE'}
            </button>
          </div>
        `;

        card.addEventListener('click', (e) => {
          if (this.onPlayerSelected) {
            this.onPlayerSelected(c.id, c.config.name, idx + 1);
          }
        });

        this.racerCards.set(c.id, card);
        this.leaderboardEntries.appendChild(card);
      } else {
        // Fast in-place DOM telemetry update
        const posEl = card.querySelector(`#pos-${c.id}`);
        const statusEl = card.querySelector(`#status-${c.id}`);
        const hpFillEl = card.querySelector(`#hp-fill-${c.id}`);
        const chaseBadge = card.querySelector(`#chase-badge-${c.id}`);

        if (posEl) posEl.textContent = posLabel;
        if (statusEl) {
          statusEl.textContent = statusLabel;
          statusEl.className = `racer-status ${statusClass}`;
        }
        if (hpFillEl) {
          hpFillEl.style.width = `${hp}%`;
          if (hp <= 30) hpFillEl.style.background = '#ef4444';
          else if (hp <= 60) hpFillEl.style.background = '#facc15';
          else hpFillEl.style.background = '#22c55e';
        }
        if (chaseBadge) {
          chaseBadge.textContent = isFocused ? '★ CHASE' : 'CHASE';
          if (isFocused) chaseBadge.classList.add('active');
          else chaseBadge.classList.remove('active');
        }

        if (isFocused) {
          card.classList.add('focused-player');
        } else {
          card.classList.remove('focused-player');
        }

        if (isEliminated) {
          card.classList.add('eliminated');
        } else {
          card.classList.remove('eliminated');
        }

        // Re-order row in DOM according to current race rank
        this.leaderboardEntries.appendChild(card);
      }
    });
  }

  setCameraFocus(carId, label, rank) {
    this.selectedCarId = carId;
    const chaseTargetText = document.getElementById('chase-target-text');

    if (carId) {
      const posStr = rank ? ` (P${rank})` : '';
      if (chaseTargetText) {
        chaseTargetText.textContent = `Following: ${label}${posStr}`;
      }
      if (this.btnCamMode) {
        this.btnCamMode.textContent = `🎥 CHASE ${rank ? 'P' + rank : 'FOCUS'}`;
      }
    } else {
      if (chaseTargetText) {
        chaseTargetText.textContent = 'Broadcast Pack View (All Cars)';
      }
      if (this.btnCamMode) {
        this.btnCamMode.textContent = '🎥 ALL PACK';
      }
    }

    // Update active highlight on all cards
    for (const [id, card] of this.racerCards.entries()) {
      const isFocused = (this.selectedCarId === id);
      const chaseBadge = card.querySelector(`#chase-badge-${id}`);
      if (isFocused) {
        card.classList.add('focused-player');
        if (chaseBadge) {
          chaseBadge.textContent = '★ CHASE';
          chaseBadge.classList.add('active');
        }
      } else {
        card.classList.remove('focused-player');
        if (chaseBadge) {
          chaseBadge.textContent = 'CHASE';
          chaseBadge.classList.remove('active');
        }
      }
    }
  }

  updateGauges(speedUnits, nitroFuel, health = 100, throttle = 1.0) {
    const kmh = Math.floor(Math.abs(speedUnits) * 3.6);
    this.hudSpeedNum.textContent = kmh;

    // 6-Speed Transmission Simulation
    let gear = 1;
    let gearRatio = 0;
    if (kmh < 40) {
      gear = 1; gearRatio = kmh / 40;
    } else if (kmh < 80) {
      gear = 2; gearRatio = (kmh - 40) / 40;
    } else if (kmh < 125) {
      gear = 3; gearRatio = (kmh - 80) / 45;
    } else if (kmh < 165) {
      gear = 4; gearRatio = (kmh - 125) / 40;
    } else if (kmh < 195) {
      gear = 5; gearRatio = (kmh - 165) / 30;
    } else {
      gear = 6; gearRatio = Math.min(1.0, (kmh - 195) / 35);
    }
    this.hudGear.textContent = speedUnits < -0.8 ? 'R' : gear;

    // Simulated RPM: 1000 idle to 8800 redline
    const calculatedRpm = Math.round(1000 + (gearRatio * 6800) + (throttle > 0.3 ? 400 : 0));
    const rpm = Math.min(9000, Math.max(900, calculatedRpm));

    if (this.hudRpmNum) this.hudRpmNum.textContent = rpm;
    if (this.hudRpmFill) {
      const fillPct = (rpm / 9000) * 100;
      this.hudRpmFill.style.width = `${fillPct}%`;
      if (rpm >= 7600) {
        this.hudRpmFill.style.backgroundColor = '#ef4444'; // Redline danger warning
      } else if (rpm >= 5800) {
        this.hudRpmFill.style.backgroundColor = '#facc15';
      } else {
        this.hudRpmFill.style.backgroundColor = '#0284c7';
      }
    }

    // Health
    const hp = Math.max(0, Math.min(100, Math.round(health)));
    this.hudHealthBar.style.width = `${hp}%`;
    this.hudHealthPct.textContent = `${hp}%`;

    // Nitro
    const pct = Math.round(nitroFuel * 100);
    this.hudNitroBar.style.width = `${pct}%`;
    this.hudNitroPct.textContent = `${pct}%`;
  }

  showNotification(badge, title, type = 'normal') {
    if (!this.sideNotification) return;

    this.notifBadge.textContent = badge;
    this.notifText.textContent = title;

    this.sideNotification.className = `bottom-notif ${type}`;
    this.sideNotification.classList.remove('hidden');

    clearTimeout(this.notifTimeout);
    this.notifTimeout = setTimeout(() => {
      this.sideNotification.classList.add('hidden');
    }, 2800);
  }

  showResults(results, expoMode = true) {
    this.stopRaceTimer();
    this.showScreen('results');

    // Filter Top 3 ONLY
    const top3 = results.slice(0, 3);
    const p1 = top3[0] || { name: '--', car: { name: '--' }, finishTime: null };
    const p2 = top3[1] || { name: '--', car: { name: '--' }, finishTime: null };
    const p3 = top3[2] || { name: '--', car: { name: '--' }, finishTime: null };

    document.getElementById('podium-1-driver').textContent = p1.name;
    document.getElementById('podium-1-car').textContent = p1.car ? p1.car.name : '';
    document.getElementById('podium-1-time').textContent = p1.finishTime ? this.formatTime(p1.finishTime) : 'WINNER';

    document.getElementById('podium-2-driver').textContent = p2.name;
    document.getElementById('podium-2-car').textContent = p2.car ? p2.car.name : '';
    document.getElementById('podium-2-time').textContent = p2.finishTime ? this.formatTime(p2.finishTime) : '--';

    document.getElementById('podium-3-driver').textContent = p3.name;
    document.getElementById('podium-3-car').textContent = p3.car ? p3.car.name : '';
    document.getElementById('podium-3-time').textContent = p3.finishTime ? this.formatTime(p3.finishTime) : '--';

    // Full Standings Table
    this.resultsTableBody.innerHTML = '';
    results.forEach((r, idx) => {
      const row = document.createElement('div');
      row.className = 'table-row';
      if (r.status === 'ELIMINATED') row.classList.add('eliminated');

      const medals = ['🥇', '🥈', '🥉'];
      const posStr = idx < 3 ? medals[idx] : `${idx + 1}`;
      const timeStr = r.finishTime ? this.formatTime(r.finishTime) : (r.status === 'ELIMINATED' ? 'CRASHED' : 'DNF');
      const bestLapStr = r.bestLapTime ? this.formatTime(r.bestLapTime) : '--';

      row.innerHTML = `
        <span>${posStr}</span>
        <span><b>${r.name}</b></span>
        <span style="color: ${r.car ? r.car.color : '#00f0ff'};">${r.car ? r.car.name : ''}</span>
        <span style="font-weight: 800; color: ${r.status === 'ELIMINATED' ? '#ef4444' : (idx < 3 ? '#facc15' : '#94a3b8')}">${r.status || 'FINISHED'}</span>
        <span>${bestLapStr}</span>
        <span>${timeStr}</span>
      `;
      this.resultsTableBody.appendChild(row);
    });

    if (this.expoTimerInterval) clearInterval(this.expoTimerInterval);
    if (expoMode) {
      let secondsLeft = 15;
      this.expoCountdown.textContent = `Auto-returning to Paddock in ${secondsLeft}s...`;
      this.expoTimerInterval = setInterval(() => {
        secondsLeft--;
        if (secondsLeft > 0) {
          this.expoCountdown.textContent = `Auto-returning to Paddock in ${secondsLeft}s...`;
        } else {
          clearInterval(this.expoTimerInterval);
        }
      }, 1000);
    } else {
      this.expoCountdown.textContent = 'Auto-loop disabled';
    }
  }

  formatTime(ms) {
    if (!ms) return '--';
    const totalSecs = ms / 1000;
    const mins = Math.floor(totalSecs / 60);
    const secs = (totalSecs % 60).toFixed(2);
    return `${mins}:${secs.padStart(5, '0')}`;
  }
}
