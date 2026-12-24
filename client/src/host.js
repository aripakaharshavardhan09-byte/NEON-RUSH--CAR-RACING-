import { GameEngine } from './game/GameEngine.js';
import { HostUI } from './ui/HostUI.js';
import { HostSocket } from './network/HostSocket.js';
import { Minimap } from './ui/Minimap.js';
import { CAR_CATALOG } from './game/carCatalog.js';

async function initHost() {
  const canvas = document.getElementById('game-canvas');
  const minimapCanvas = document.getElementById('minimap-canvas');

  // Initialize Core Systems
  const game = new GameEngine(canvas);
  const ui = new HostUI();
  const socket = new HostSocket();
  const minimap = new Minimap(minimapCanvas, game.track);

  document.querySelector('#guide').onchange=e=>{game.physics.guided=e.target.checked;};
  let roomState = 'LOBBY';
  let botCounter = 1;
  const previousRanks = new Map(); // carId -> previousRank

  // 1. Create Room via Socket.IO (with fast fallback to API info)
  const effectiveOrigin = window.location.origin;
  let roomRes = await socket.createRoom({
    expoMode: ui.checkExpoMode.checked,
    totalLaps: 1, // Single-round Indian GP circuit!
    clientHostname: window.location.hostname,
    clientOrigin: effectiveOrigin
  });

  if (!roomRes) {
    // Immediate fallback to server /api/info
    try {
      const resp = await fetch('/api/info');
      if (resp.ok) {
        const info = await resp.json();
        ui.setRoomInfo({
          roomCode: socket.roomCode || 'HEAT',
          joinUrl: info.defaultPlayerUrl,
          lanIp: info.lanIp,
          port: info.port,
          qrDataUrl: info.qrDataUrl
        });
      }
    } catch (e) {
      console.warn('Fallback info fetch error:', e);
    }
  } else if (roomRes.success) {
    ui.setRoomInfo(roomRes);
    const specLink = document.getElementById('link-spectator');
    if (specLink && roomRes.roomCode) specLink.href = `/spectator?room=${roomRes.roomCode}`;
    if (roomRes.trackId) {
      ui.setActiveTrack(roomRes.trackId);
      game.changeTrack(roomRes.trackId);
      minimap.setTrack(game.track);
    }
  }

  // Room starts with exactly ZERO players; drivers enter only through QR/phone join flow
  // (or host can click "+ ADD BOT" for explicit testing)
  ui.updatePlayerRoster([]);

  // 2. Audio & Fullscreen User Gestures
  const btnAudio = document.getElementById('btn-audio-toggle');
  btnAudio.addEventListener('click', () => {
    game.audio.init();
    const unmuted = game.audio.toggleMute();
    btnAudio.textContent = unmuted ? '🔊' : '🔇';
  });

  const btnFullscreen = document.getElementById('btn-fullscreen');
  btnFullscreen.addEventListener('click', () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  });

  const btnCamToggle = document.getElementById('btn-cam-toggle');
  if (btnCamToggle) {
    btnCamToggle.addEventListener('click', () => {
      if (ui.onCameraToggle) ui.onCameraToggle();
    });
  }

  // 3. Expo Mode Toggle
  ui.checkExpoMode.addEventListener('change', (e) => {
    socket.toggleExpo(e.target.checked);
  });

  // 4. Add Bot Racer for Testing & Demos (Fully integrated on server & client)
  const btnAddBot = document.getElementById('btn-add-bot');
  btnAddBot.addEventListener('click', async () => {
    game.audio.init();
    if (game.cars.size >= 8) {
      ui.showNotification('LIMIT', 'MAX 8 RACERS REACHED');
      return;
    }

    const res = await socket.addBot();
    if (res && res.success && res.player) {
      game.addCar(res.player);
      ui.updatePlayerRoster(Array.from(game.cars.values()).map(c => c.config));
      ui.showNotification('ROSTER', `${res.player.name} JOINED THE PADDOCK 🤖`);
    } else {
      // Fallback local bot if socket is offline
      const botCar = CAR_CATALOG[(game.cars.size) % CAR_CATALOG.length];
      const botPlayer = {
        id: `bot_${Date.now()}_${botCounter}`,
        name: `AI Racer ${botCounter}`,
        car: botCar,
        slot: game.cars.size,
        ready: true,
        isBot: true
      };
      botCounter++;
      game.addCar(botPlayer);
      ui.updatePlayerRoster(Array.from(game.cars.values()).map(c => c.config));
      ui.showNotification('ROSTER', `${botPlayer.name} JOINED THE PADDOCK`);
    }
  });

  // 5. Start Race Countdown Button
  ui.btnStartRace.addEventListener('click', () => {
    game.audio.init();
    socket.startCountdown();
  });

  // End Game & Paddock Navigation Actions
  ui.onRestartGame = () => {
    game.audio.init();
    socket.restartGame();
  };

  ui.onNewGame = () => {
    socket.newGame();
  };

  ui.onResetRoom = () => {
    socket.resetRoom();
    roomState = 'LOBBY';
    for (const carId of Array.from(game.cars.keys())) {
      game.removeCar(carId);
    }
    game.resetAllPositions();
    ui.stopRaceTimer();
    ui.showScreen('lobby');
    ui.updatePlayerRoster([]);
    ui.clearLeaderboard();
    if (ui.hudPositionNum) ui.hudPositionNum.textContent = '0';
    ui.showNotification('ROOM', 'ROOM RESET: NEW DRIVERS CAN JOIN');
  };

  // Return to Lobby Button
  if (ui.btnReturnLobby) {
    ui.btnReturnLobby.addEventListener('click', () => {
      socket.resetToLobby();
    });
  }

  // 5b. Track Selection Handler
  ui.onTrackSelected = (trackId) => {
    game.changeTrack(trackId);
    socket.selectTrack(trackId);
    minimap.setTrack(game.track);
    ui.showNotification('CIRCUIT', `TRACK: ${trackId.replaceAll('_', ' ')}`);
  };

  // 6. Camera Spectator & Chase Mode Selection
  ui.onPlayerSelected = (carId, name, rank) => {
    game.cameraManager.selectPlayer(carId);
    ui.setCameraFocus(carId, name, rank);
    ui.showNotification('CHASE MODE', `FOLLOWING: P${rank || 1} ${name.toUpperCase()}`);
  };

  ui.onCameraToggle = () => {
    const label = game.cameraManager.cycleFocus();
    const sorted = game.cameraManager.getSortedActiveCars();
    const rank = sorted.findIndex(c => c.id === game.cameraManager.selectedCarId) + 1;
    ui.setCameraFocus(game.cameraManager.selectedCarId, label, rank > 0 ? rank : null);
    ui.showNotification('CAMERA', label.toUpperCase());
    const camName = document.getElementById('cam-name');
    if (camName) camName.textContent = label.toUpperCase();
  };

  // Keyboard shortcut handlers for presenter camera selection & control
  window.addEventListener('keydown', (e) => {
    if (roomState !== 'RACING') return;

    if (e.code === 'KeyC') {
      ui.onCameraToggle();
    } else if (e.code === 'Digit0' || e.code === 'KeyB') {
      game.cameraManager.selectPlayer(null);
      ui.setCameraFocus(null, 'ALL RACERS', null);
      ui.showNotification('CAMERA', 'VIEW: BROADCAST PACK (ALL)');
    } else if (e.code >= 'Digit1' && e.code <= 'Digit8') {
      const playerIndex = parseInt(e.code.replace('Digit', ''));
      const target = game.cameraManager.selectPlayerByIndex(playerIndex) || game.cameraManager.selectRank(playerIndex);
      if (target) {
        ui.setCameraFocus(target.id, target.config.name, playerIndex);
        ui.showNotification('CHASE MODE', `FOLLOWING: P${playerIndex} ${target.config.name.toUpperCase()}`);
      }
    }
  });

  // 7. Socket Multiplayer Event Listeners
  socket.onRoomUpdated = (room) => {
    if (room.trackId && room.trackId !== ui.activeTrackId) {
      ui.setActiveTrack(room.trackId);
      game.changeTrack(room.trackId, { weather: room.weather, timeOfDay: room.timeOfDay });
      minimap.setTrack(game.track);
    }
    if (room.players) {
      ui.updatePlayerRoster(room.players);
    }
  };

  socket.onPlayerJoined = (player, room) => {
    // If a placeholder bot occupied this slot, replace it
    for (const [id, car] of game.cars.entries()) {
      if (car.isBot && car.config.slot === player.slot) {
        game.removeCar(id);
        break;
      }
    }
    game.audio.init();
    game.addCar(player);
    ui.updatePlayerRoster(room.players);
    ui.showNotification('JOINED', `${player.name.toUpperCase()} ENTERED ARENA 🏎️`);
  };

  socket.onPlayerReconnected = (player, room) => {
    if (!game.cars.has(player.id)) {
      game.addCar(player);
    }
    ui.updatePlayerRoster(room.players);
    ui.showNotification('RECONNECTED', `${player.name.toUpperCase()} REJOINED PADDOCK 🏎️`);
  };

  socket.onPlayerLeft = (playerId, name, room) => {
    game.removeCar(playerId);
    ui.updatePlayerRoster(room.players);
    ui.showNotification('LEFT', `${name.toUpperCase()} DISCONNECTED`);
  };

  socket.onInputs = (allInputs) => {
    for (const [playerId, inputs] of Object.entries(allInputs)) {
      if (!game.cars.get(playerId)?.isBot) game.updatePlayerInputs(playerId, inputs);
    }
  };

  socket.onHorn = (data) => {
    game.audio.playHorn();
    ui.showNotification('HORN', `📢 ${data.car} HONKED!`);
  };

  // 8. Race Flow: Countdown -> Go -> Racing -> Finish
  socket.onCountdownTick = (count) => {
    roomState = 'COUNTDOWN';
    ui.showScreen('race');
    ui.showCountdown(count);
    game.setRaceAllowed(false);
    game.audio.playCountdown(count);
  };

  socket.onRaceGo = () => {
    roomState = 'RACING';
    ui.showCountdown(0);
    game.setRaceAllowed(true);
    game.audio.playCountdown(0);
    ui.startRaceTimer();
    previousRanks.clear();
  };

  // Elimination & Damage Handling
  game.onPlayerEliminated = (carId, reason) => {
    socket.eliminatePlayer(carId, reason);
  };

  game.onNotification = (badge, title, type) => {
    ui.showNotification(badge, title, type);
  };

  socket.onPlayerEliminated = (data) => {
    ui.showNotification('ELIMINATED', `${data.name} IS OUT 🔴`, 'eliminated');
  };

  socket.onTop3Locked = () => {
    ui.showNotification('TOP 3 LOCKED', 'Podium Places Confirmed 🏆');
  };

  // Checkpoint & Progress from Physics Engine
  game.onProgressUpdate = (carId, lap, checkpoint, progress, health) => {
    socket.updateProgress(carId, lap, checkpoint, progress, health);
  };

  // Race Complete (Strict 3 Winners - Section 20 & 21)
  socket.onRaceFinished = (data) => {
    roomState = 'RESULTS';
    ui.stopRaceTimer();
    game.lockAll(); // Stop all cars and movement immediately!

    if (data.winner && game.cars.has(data.winner.id)) {
      const winnerPos = game.cars.get(data.winner.id).physics.position;
      game.particles.emitConfetti(winnerPos);
    }
    game.audio.playFinishFanfare();

    ui.showResults(data.results, data.expoMode);
  };

  socket.onResetLobby = (room) => {
    roomState = 'LOBBY';
    game.resetAllPositions();
    ui.showScreen('lobby');
    ui.updatePlayerRoster(room.players);
    ui.showNotification('PADDOCK', 'READY FOR NEXT HEAT');
  };

  socket.onRaceRestarted = (room) => {
    roomState = 'RACING';
    game.resetAllPositions();
    ui.showScreen('race');
    ui.showNotification('RESTART', 'RACE RESTARTED - ALL CARS RESET! 🏎️');
  };

  socket.onRoomReset = (room) => {
    roomState = 'LOBBY';
    for (const carId of Array.from(game.cars.keys())) {
      game.removeCar(carId);
    }
    game.resetAllPositions();
    ui.stopRaceTimer();
    ui.showScreen('lobby');
    ui.updatePlayerRoster([]);
    ui.clearLeaderboard();
    if (ui.hudPositionNum) ui.hudPositionNum.textContent = '0';
    ui.showNotification('ROOM', 'ROOM RESET - PADDOCK CLEARED');
  };

  // 9. Main HUD & Minimap Tick Loop (30 FPS)
  setInterval(() => {
    if (game.cars.size === 0) return;

    // Minimap radar renders all active racers
    minimap.render(Array.from(game.cars.values()));

    if (roomState === 'RACING') {
      // Sort cars by progress for live leaderboard
      const rankedCars = Array.from(game.cars.values()).sort((a, b) => {
        if (a.physics.eliminated && !b.physics.eliminated) return 1;
        if (!a.physics.eliminated && b.physics.eliminated) return -1;
        return b.physics.progress - a.physics.progress;
      });

      // Update right-side compact leaderboard
      ui.updateLeaderboard(rankedCars);

      // Broadcast lightweight real-time race telemetry to all connected controllers
      const liveRacersData = rankedCars.map((c, idx) => ({
        id: c.id,
        name: c.config.name,
        car: c.config.car,
        slot: c.config.slot,
        position: idx + 1,
        speed: c.physics.speed,
        health: c.physics.health,
        progress: c.physics.progress,
        lap: c.physics.lap,
        eliminated: !!c.physics.eliminated,
        finished: !!c.physics.finished,
        isStopped: !c.physics.eliminated && !c.physics.finished && Math.abs(c.physics.speed || 0) < 0.35,
        x: Math.round(c.physics.position.x * 10) / 10,
        y: Math.round(c.physics.position.y * 10) / 10,
        z: Math.round(c.physics.position.z * 10) / 10,
        rot: Math.round(c.physics.rotation * 100) / 100,
        steer: Math.round((c.physics.steer || 0) * 100) / 100,
        throttle: Math.round((c.physics.throttle || 0) * 100) / 100,
        brake: Math.round((c.physics.brake || 0) * 100) / 100,
        isBoosting: !!c.physics.isBoosting
      }));
      socket.syncRaceState(liveRacersData, game.track ? game.track.trackId : 'GRAND_PRIX');

      // Check for live overtakes
      rankedCars.forEach((c, idx) => {
        const currentRank = idx + 1;
        const prev = previousRanks.get(c.id);
        if (prev && prev > currentRank && !c.physics.eliminated) {
          ui.showNotification('OVERTAKE!', `${c.config.name} &rarr; P${currentRank}`);
        }
        previousRanks.set(c.id, currentRank);
      });

      // Update HUD telemetry
      const activeCars = rankedCars.filter(c => !c.physics.eliminated);
      ui.hudPositionNum.textContent = `${activeCars.length}`;

      // Target telemetry car: selected focused car, or race leader
      const focusCar = (ui.selectedCarId && game.cars.get(ui.selectedCarId)) || activeCars[0] || rankedCars[0];
      if (focusCar) {
        const throttleInput = focusCar.physics.inputs ? focusCar.physics.inputs.throttle : 1.0;
        ui.updateGauges(focusCar.physics.speed, focusCar.physics.nitroFuel, focusCar.physics.health, throttleInput);
      }
    }
  }, 1000 / 30);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initHost);
} else {
  initHost();
}
