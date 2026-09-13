import { io } from "socket.io-client";
import * as THREE from "three";

// Headless document mock for Three.js CanvasTextures in Node.js
if (typeof document === 'undefined') {
  global.document = {
    createElement: (tag) => {
      if (tag === 'canvas') {
        return {
          width: 512,
          height: 512,
          getContext: () => ({
            fillStyle: '',
            strokeStyle: '',
            lineWidth: 1,
            fillRect: () => {},
            roundRect: () => {},
            fill: () => {},
            stroke: () => {},
            fillText: () => {},
            clearRect: () => {},
            beginPath: () => {},
            createLinearGradient: () => ({
              addColorStop: () => {}
            })
          })
        };
      }
      return {};
    },
    getElementById: () => null
  };
  global.window = { innerWidth: 1920, innerHeight: 1080 };
}

import { Track } from "./client/src/game/Track.js";
import { PhysicsEngine } from "./client/src/game/Physics.js";
import { CameraManager } from "./client/src/game/CameraManager.js";
import { CAR_CATALOG } from "./client/src/game/carCatalog.js";

console.log("==================================================================");
console.log("🏎️ NEON RUSH ARENA: AUDIT & PERFORMANCE VERIFICATION SUITE");
console.log("==================================================================\n");

const SERVER_URL = "http://localhost:3000";

const mockAudio = {
  playNitro: () => {},
  playCrash: () => {},
  playSkid: () => {},
  updateEngineSound: () => {}
};

const mockParticles = {
  emitSkidSmoke: () => {},
  emitSparks: () => {},
  emitBoostFlames: () => {},
  emitExhaust: () => {}
};

function assert(condition, message) {
  if (!condition) {
    console.error(`❌ ASSERTION FAILED: ${message}`);
    process.exit(1);
  }
  console.log(`  ✓ ${message}`);
}

async function runSuite() {
  console.log("[PHASE 1] VERIFY TRACK 1, TRACK 2 AND TRACK 3 GEOMETRY & BOUNDARIES");
  const tracks = ['GRAND_PRIX', 'COASTAL', 'ALPHA_RACING'];

  for (const trackId of tracks) {
    const scene = new THREE.Scene();
    const track = new Track(scene, trackId);
    console.log(`\n--- Verifying Track: ${trackId} ---`);
    assert(track.trackLength > 500, `${trackId}: Track length valid (${Math.round(track.trackLength)}m)`);
    assert(track.roadWidth > 15, `${trackId}: Road width defined (${track.roadWidth}m)`);
    assert(track.checkpoints.length === 16, `${trackId}: 16 checkpoints created`);

    // Verify all 8 spawn slots
    for (let slot = 0; slot < 8; slot++) {
      const spawn = track.getSpawnPosition(slot);
      assert(spawn.position.y === 0.35, `${trackId} Slot ${slot}: Ground height Y = 0.35m`);
      assert(spawn.rotation === 0, `${trackId} Slot ${slot}: Faces +Z forward (rot = 0)`);
      assert(spawn.position.z <= -145, `${trackId} Slot ${slot}: Staggered on starting runway (Z=${spawn.position.z}m)`);

      // Check barrier collision at spawn
      const collision = track.checkBarrierCollision(spawn.position, 1.4);
      assert(!collision.collided, `${trackId} Slot ${slot}: Spawns safely inside tarmac with ZERO barrier collision (dist=${Math.abs(spawn.position.x).toFixed(2)}m < limit=${(track.barrierRadius - 1.4).toFixed(2)}m)`);
    }

    // Verify progress calculation along track
    const startT = track.getProgress(0, -145);
    assert(typeof startT === 'number' && startT >= 0 && startT <= 1, `${trackId}: Start progress valid (${startT.toFixed(3)})`);
  }

  console.log("\n[PHASE 2] MULTIPLAYER CONNECTION & ROOM CREATION");
  const hostSocket = io(SERVER_URL, { reconnection: false });
  await new Promise((res) => hostSocket.on('connect', res));
  assert(hostSocket.connected, `Host socket connected (${hostSocket.id})`);

  let roomCode = null;
  await new Promise((resolve) => {
    hostSocket.emit('host:create_room', { expoMode: false, totalLaps: 1 }, (res) => {
      assert(res.success, `Room created with code ${res.roomCode}`);
      roomCode = res.roomCode;
      resolve();
    });
  });

  console.log("\n[PHASE 3] CONNECT 4 RACERS (P1, P2, P3, P4)");
  const phoneSockets = [];
  const playerIds = [];
  for (let i = 0; i < 4; i++) {
    const s = io(SERVER_URL, { reconnection: false });
    await new Promise(r => s.on('connect', r));
    await new Promise(resolve => {
      s.emit('player:join_room', {
        roomCode,
        name: `Racer_${i + 1}`,
        carIndex: i
      }, (res) => {
        assert(res.success, `Player ${i + 1} (${res.player.name}) joined in slot ${res.player.slot}`);
        assert(res.room.trackId === 'GRAND_PRIX', `Player ${i + 1} received initial trackId: GRAND_PRIX`);
        phoneSockets.push(s);
        playerIds.push(res.player.id);
        resolve();
      });
    });
  }

  console.log("\n[PHASE 4] TEST TRACK SWITCHING SYNC (TRACK 2: COASTAL & TRACK 3: ALPHA_RACING)");
  // Switch to COASTAL
  await new Promise(resolve => {
    let count = 0;
    const checkAll = () => { count++; if (count === 4) resolve(); };
    phoneSockets.forEach(s => s.once('room:updated', (data) => {
      assert(data.trackId === 'COASTAL', `Phone received room:updated trackId = COASTAL`);
      checkAll();
    }));
    hostSocket.emit('host:select_track', { roomCode, trackId: 'COASTAL' });
  });

  // Switch to ALPHA_RACING
  await new Promise(resolve => {
    let count = 0;
    const checkAll = () => { count++; if (count === 4) resolve(); };
    phoneSockets.forEach(s => s.once('room:updated', (data) => {
      assert(data.trackId === 'ALPHA_RACING', `Phone received room:updated trackId = ALPHA_RACING`);
      checkAll();
    }));
    hostSocket.emit('host:select_track', { roomCode, trackId: 'ALPHA_RACING' });
  });

  console.log("\n[PHASE 5] START RACE & MULTI-PLAYER INDEPENDENT TRACKING (P1 Fast, P2 Slow, P3 Stopped, P4 Behind)");
  const testTrack = new Track(new THREE.Scene(), 'ALPHA_RACING');
  const physics = new PhysicsEngine(testTrack, mockAudio, mockParticles, null);

  for (let i = 0; i < 4; i++) {
    physics.registerCar(`player_${i + 1}`, i, false);
  }
  physics.setRaceAllowed(true);

  // Simulate 3 seconds of racing
  for (let step = 0; step < 90; step++) {
    const dt = 1 / 30;
    // P1 Fast
    physics.updateInputs('player_1', { throttle: 1.0, steer: 0, brake: 0, nitro: false });
    // P2 Slow
    physics.updateInputs('player_2', { throttle: 0.4, steer: 0, brake: 0, nitro: false });
    // P3 Stopped (Idle on grid, 0 throttle, 0 brake)
    physics.updateInputs('player_3', { throttle: 0.0, steer: 0, brake: 0.0, nitro: false });
    // P4 Behind
    physics.updateInputs('player_4', { throttle: 0.15, steer: 0, brake: 0, nitro: false });

    physics.step(dt);
  }

  const p1 = physics.cars.get('player_1');
  const p2 = physics.cars.get('player_2');
  const p3 = physics.cars.get('player_3');
  const p4 = physics.cars.get('player_4');

  assert(p1.speed > 50, `P1 Fast moving: Speed=${(p1.speed * 3.6).toFixed(1)} km/h, Z=${p1.position.z.toFixed(1)}m`);
  assert(p2.speed > 10 && p2.speed < p1.speed, `P2 Slow moving: Speed=${(p2.speed * 3.6).toFixed(1)} km/h, Z=${p2.position.z.toFixed(1)}m`);
  assert(p3.speed === 0, `P3 Stopped firmly: Speed=${(p3.speed * 3.6).toFixed(1)} km/h, Z=${p3.position.z.toFixed(1)}m`);
  assert(p4.speed > 0 && p4.speed < p2.speed, `P4 Behind: Speed=${(p4.speed * 3.6).toFixed(1)} km/h, Z=${p4.position.z.toFixed(1)}m`);

  console.log("\n[PHASE 6] BROADCAST LIVE STATE WITH ALL 4 RACERS TO PHONES");
  const liveRacersData = Array.from(physics.cars.values()).map((c, idx) => ({
    id: c.id,
    name: c.name,
    slot: c.slot,
    position: idx + 1,
    speed: c.speed,
    health: c.health,
    progress: c.progress,
    lap: c.lap,
    eliminated: !!c.eliminated,
    finished: !!c.finished,
    isStopped: Math.abs(c.speed) < 0.35,
    x: c.position.x,
    y: c.position.y,
    z: c.position.z,
    rot: c.rotation
  }));

  assert(liveRacersData.length === 4, `All 4 racers exist in live telemetry payload`);
  assert(liveRacersData.some(r => r.id === 'player_3' && r.isStopped), `Player 3 is marked stopped but remains in live state`);

  await new Promise(resolve => {
    let count = 0;
    const checkAll = () => { count++; if (count === 4) resolve(); };
    phoneSockets.forEach(s => s.once('race:live_state', (data) => {
      assert(data.players.length === 4, `Phone received telemetry containing all 4 racers`);
      assert(data.trackId === 'ALPHA_RACING', `Phone received trackId = ALPHA_RACING in live_state`);
      checkAll();
    }));
    hostSocket.emit('host:sync_race_state', { roomCode, players: liveRacersData, trackId: 'ALPHA_RACING' });
  });

  console.log("\n[PHASE 7] CAMERA TRACKING INTEGRITY");
  const camera = new THREE.PerspectiveCamera(56, 16 / 9, 0.5, 1200);
  const camManager = new CameraManager(camera);
  camManager.setTrack(testTrack);
  const mockCarEntries = Array.from(physics.cars.values()).map(c => ({
    id: c.id,
    physics: c,
    config: { slot: c.slot, name: c.name }
  }));
  camManager.setTargetCars(mockCarEntries);

  // Focus on P2
  camManager.selectPlayer('player_2');
  assert(camManager.selectedCarId === 'player_2', `Camera explicitly locked to player_2`);
  camManager.update(0.016);
  assert(camera.position.distanceTo(p2.position) < 20, `Camera follows player_2's own transform closely`);

  // Focus on P3 (Stopped)
  camManager.selectPlayer('player_3');
  assert(camManager.selectedCarId === 'player_3', `Camera explicitly locked to player_3 (stopped car)`);
  camManager.update(0.016);
  assert(camera.position.distanceTo(p3.position) < 20, `Camera maintains locked frame on stopped player_3`);

  console.log("\n[PHASE 8] UNEXPECTED BACK NAVIGATION / AUTO-RESET PROTECTION TEST");
  // Start server race countdown
  console.log("  Starting server countdown (3, 2, 1, GO)...");
  await new Promise(resolve => {
    phoneSockets[0].once('race:go', () => {
      console.log("  ✓ Race GO received! Server in RACING state.");
      resolve();
    });
    hostSocket.emit('host:start_countdown', { roomCode });
  });

  // Simulate racers finishing (3 winners complete the heat)
  await new Promise(resolve => {
    phoneSockets[0].once('race:complete', (data) => {
      assert(data.top3Locked, `Received race:complete event`);
      resolve();
    });
    // Finish P1, P2, P3
    hostSocket.emit('host:update_progress', { roomCode, playerId: playerIds[0], lap: 2, checkpoint: 0, progress: 1.0, health: 100 });
    hostSocket.emit('host:update_progress', { roomCode, playerId: playerIds[1], lap: 2, checkpoint: 0, progress: 1.0, health: 100 });
    hostSocket.emit('host:update_progress', { roomCode, playerId: playerIds[2], lap: 2, checkpoint: 0, progress: 1.0, health: 100 });
  });

  console.log("  Waiting 2 seconds to verify NO unexpected automatic reset to lobby fires...");
  let unexpectedResetFired = false;
  const resetListener = () => { unexpectedResetFired = true; };
  phoneSockets.forEach(s => s.on('race:reset_lobby', resetListener));
  await new Promise(r => setTimeout(r, 2000));
  assert(!unexpectedResetFired, `NO unexpected back navigation or lobby reset fired after race finished!`);
  phoneSockets.forEach(s => s.off('race:reset_lobby', resetListener));

  console.log("\n[PHASE 9] INTENTIONAL RESTART & NEW GAME FLOW");
  // Host triggers intentional restart
  await new Promise(resolve => {
    phoneSockets[0].once('race:restarted', (data) => {
      assert(data.room.state === 'LOBBY', `Intentional restart received with room.state = LOBBY`);
      resolve();
    });
    hostSocket.emit('host:restart_game', { roomCode });
  });

  // Host triggers intentional new game
  await new Promise(resolve => {
    phoneSockets[0].once('race:reset_lobby', (data) => {
      assert(data.room.state === 'LOBBY', `Intentional new game received with room.state = LOBBY`);
      resolve();
    });
    hostSocket.emit('host:new_game', { roomCode });
  });

  // Cleanup
  phoneSockets.forEach(s => s.disconnect());
  hostSocket.disconnect();

  console.log("\n==================================================================");
  console.log("🎉 ALL AUDIT & VERIFICATION REQUIREMENTS PASSED 100%!");
  console.log("==================================================================");
  process.exit(0);
}

runSuite().catch(err => {
  console.error("Test error:", err);
  process.exit(1);
});
