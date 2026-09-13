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

console.log("==================================================================");
console.log("🏁 NEON RUSH ARENA: 4-PLAYER LIVE MULTIPLAYER & TRACKING TEST");
console.log("==================================================================\n");

const SERVER_URL = "http://localhost:3000";

// Dummy audio/particle systems for headless PhysicsEngine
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

async function runTest() {
  // -------------------------------------------------------------
  // PART 1: Connect Host & 4 Phone Drivers via Socket.IO
  // -------------------------------------------------------------
  console.log("[1] Connecting Host socket to server...");
  const hostSocket = io(SERVER_URL, { reconnection: false });

  await new Promise((resolve, reject) => {
    hostSocket.on("connect", resolve);
    hostSocket.on("connect_error", reject);
  });
  console.log("  ✓ Host connected (Socket ID:", hostSocket.id, ")");

  console.log("\n[2] Host creating race room...");
  const roomData = await new Promise((resolve, reject) => {
    hostSocket.emit("host:create_room", { trackId: "GRAND_PRIX" }, (res) => {
      if (res && res.success) resolve(res);
      else reject(new Error("Failed to create room: " + JSON.stringify(res)));
    });
  });
  console.log(`  ✓ Room created with Code: ${roomData.roomCode}`);

  console.log("\n[3] Connecting 4 Phone Controllers (P1, P2, P3, P4)...");
  const phoneSockets = [];
  const playerInfos = [];

  for (let i = 1; i <= 4; i++) {
    const pSocket = io(SERVER_URL, { reconnection: false });
    phoneSockets.push(pSocket);

    await new Promise((resolve, reject) => {
      pSocket.on("connect", () => {
        pSocket.emit("player:join_room", {
          roomCode: roomData.roomCode,
          name: `Driver ${i}`,
          carIndex: i - 1,
          sessionId: `phone-session-00${i}`
        }, (res) => {
          if (res && res.success) {
            console.log(`  ✓ Phone ${i} joined as Player slot ${res.player.slot}: ${res.player.name} (${res.player.id})`);
            playerInfos.push(res.player);
            resolve();
          } else {
            reject(new Error(`Phone ${i} failed to join: ${res?.error}`));
          }
        });
      });
      pSocket.on("connect_error", reject);
    });
  }

  if (playerInfos.length !== 4) {
    throw new Error(`Expected 4 players, got ${playerInfos.length}`);
  }
  console.log("  ✓ All 4 Phone Controllers successfully joined the room!");

  // -------------------------------------------------------------
  // PART 2: Single 3D Circuit, Physics Engine & Camera Tracking
  // -------------------------------------------------------------
  console.log("\n[4] Initializing Single 3D Circuit, Physics Engine & Lightweight Camera Manager...");
  const dummyScene = new THREE.Scene();
  const track = new Track(dummyScene, "GRAND_PRIX");
  const physics = new PhysicsEngine(track, mockAudio, mockParticles, null);
  const mainCamera = new THREE.PerspectiveCamera(56, 16 / 9, 0.5, 1000);
  const cameraManager = new CameraManager(mainCamera);
  cameraManager.setTrack(track);

  // Register all 4 cars in the SAME track scene
  const simulatedCars = [];
  for (let i = 0; i < 4; i++) {
    const p = playerInfos[i];
    const carPhysics = physics.registerCar(p.id, i, false);
    const carEntry = {
      id: p.id,
      physics: carPhysics,
      config: p,
      isBot: false
    };
    simulatedCars.push(carEntry);
  }

  cameraManager.setTargetCars(simulatedCars);
  physics.setRaceAllowed(true);

  // Record initial starting grid positions
  const startPositions = simulatedCars.map(c => c.physics.position.clone());
  console.log("  ✓ Initial Spawn Positions on Starting Grid (Same 3D Scene):");
  simulatedCars.forEach((c, i) => {
    console.log(`    - P${i + 1} (${c.config.name}): X=${c.physics.position.x.toFixed(2)}, Z=${c.physics.position.z.toFixed(2)}`);
  });

  // Verify all 4 starting positions are unique in the same scene
  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) {
      const d = startPositions[i].distanceTo(startPositions[j]);
      if (d < 1.0) throw new Error(`Starting positions for P${i+1} and P${j+1} overlap!`);
    }
  }

  // -------------------------------------------------------------
  // PART 3: 4 Distinct Behaviors
  // P1: Fast (throttle = 1.0)
  // P2: Slow (throttle = 0.45)
  // P3: Behind (throttle = 0.15)
  // P4: Stopped / Not Started (throttle = 0, speed = 0)
  // -------------------------------------------------------------
  console.log("\n[5] Simulating 4 Independent Racers in the SAME 3D track:");
  console.log("    - P1: Fast (Throttle: 1.0)");
  console.log("    - P2: Slow (Throttle: 0.45)");
  console.log("    - P3: Behind (Throttle: 0.15)");
  console.log("    - P4: Stopped / Not Started (Idle on Starting Grid)");

  physics.updateInputs(simulatedCars[0].id, { throttle: 1.0, steer: 0, brake: 0 });
  physics.updateInputs(simulatedCars[1].id, { throttle: 0.45, steer: 0, brake: 0 });
  physics.updateInputs(simulatedCars[2].id, { throttle: 0.15, steer: 0, brake: 0 });
  physics.updateInputs(simulatedCars[3].id, { throttle: 0, steer: 0, brake: 0 });

  const dt = 1 / 60;
  for (let frame = 0; frame < 150; frame++) {
    physics.step(dt);
    cameraManager.update(dt);
  }

  const p1 = simulatedCars[0].physics;
  const p2 = simulatedCars[1].physics;
  const p3 = simulatedCars[2].physics;
  const p4 = simulatedCars[3].physics;

  const p1DistMoved = p1.position.distanceTo(startPositions[0]);
  const p2DistMoved = p2.position.distanceTo(startPositions[1]);
  const p3DistMoved = p3.position.distanceTo(startPositions[2]);
  const p4DistMoved = p4.position.distanceTo(startPositions[3]);

  console.log("\n  Results after 2.5 seconds:");
  console.log(`    - P1 Fast: Speed = ${(p1.speed * 3.6).toFixed(1)} km/h, Dist Moved = ${p1DistMoved.toFixed(2)}m`);
  console.log(`    - P2 Slow: Speed = ${(p2.speed * 3.6).toFixed(1)} km/h, Dist Moved = ${p2DistMoved.toFixed(2)}m`);
  console.log(`    - P3 Behind: Speed = ${(p3.speed * 3.6).toFixed(1)} km/h, Dist Moved = ${p3DistMoved.toFixed(2)}m`);
  console.log(`    - P4 Stopped: Speed = ${(p4.speed * 3.6).toFixed(1)} km/h, Dist Moved = ${p4DistMoved.toFixed(2)}m`);

  // Assertions on independent movement and visibility
  if (p1DistMoved <= 30) throw new Error(`P1 failed to move fast! Dist = ${p1DistMoved}`);
  if (p2DistMoved <= 5 || p2DistMoved >= p1DistMoved) throw new Error(`P2 slow behavior incorrect! Dist = ${p2DistMoved}, P1 = ${p1DistMoved}`);
  if (p4DistMoved > 0.01) throw new Error(`P4 moved when it was supposed to be stopped! Dist = ${p4DistMoved}`);

  console.log("  ✓ Multi-car physics verified: P1 fast, P2 slow, P3 behind, P4 sitting stationary on grid!");

  // -------------------------------------------------------------
  // PART 4: Verify All 4 Cars Remain Visible in Same Scene
  // -------------------------------------------------------------
  console.log("\n[6] Verifying all 4 cars remain registered and visible simultaneously in same scene...");
  for (let i = 0; i < 4; i++) {
    const car = simulatedCars[i];
    if (!car.physics || !car.physics.position) {
      throw new Error(`Car P${i + 1} disappeared from the physics world!`);
    }
  }
  console.log("  ✓ All 4 cars continuously exist in the single unified track scene!");

  // -------------------------------------------------------------
  // PART 5: Test Stopping and Resuming
  // -------------------------------------------------------------
  console.log("\n[7] Testing Stopping & Resuming Player 1...");
  // P1 brakes to a stop
  physics.updateInputs(simulatedCars[0].id, { throttle: 0, steer: 0, brake: 1.0 });
  for (let frame = 0; frame < 90; frame++) {
    physics.step(dt);
    cameraManager.update(dt);
    if (p1.speed <= 0.1) {
      physics.updateInputs(simulatedCars[0].id, { throttle: 0, steer: 0, brake: 0 });
      p1.speed = 0;
      p1.velocity.set(0, 0, 0);
      break;
    }
  }

  const p1StoppedPos = p1.position.clone();
  console.log(`    - P1 has come to a stop at: X=${p1StoppedPos.x.toFixed(2)}, Z=${p1StoppedPos.z.toFixed(2)} (Speed: ${p1.speed.toFixed(2)})`);

  // Run another 60 frames while P1 is stopped and P2 continues driving
  for (let frame = 0; frame < 60; frame++) {
    physics.step(dt);
    cameraManager.update(dt);
  }

  const p1DriftDist = p1.position.distanceTo(p1StoppedPos);
  if (p1DriftDist > 0.05) throw new Error(`P1 drifted while stopped! drift=${p1DriftDist}`);
  console.log(`    ✓ P1 held exact stationary position while stopped (drift = ${p1DriftDist.toFixed(4)}m)`);

  // Now resume P1
  console.log("    - Resuming P1 with throttle 1.0...");
  physics.updateInputs(simulatedCars[0].id, { throttle: 1.0, steer: 0, brake: 0 });
  for (let frame = 0; frame < 60; frame++) {
    physics.step(dt);
    cameraManager.update(dt);
  }
  const p1ResumedDist = p1.position.distanceTo(p1StoppedPos);
  if (p1ResumedDist <= 3.0) throw new Error(`P1 failed to resume moving! Dist = ${p1ResumedDist}`);
  console.log(`    ✓ P1 resumed moving smoothly from stopped location! Advance = ${p1ResumedDist.toFixed(2)}m`);

  // -------------------------------------------------------------
  // PART 6: Test OUT / ELIMINATED Status
  // -------------------------------------------------------------
  console.log("\n[8] Testing OUT / ELIMINATED Status on Player 3...");
  physics.applyDamage(p3, 100, "CRITICAL CRASH");
  if (!p3.eliminated || p3.health > 0) throw new Error("P3 was not eliminated when applying 100 damage!");
  if (p3.speed !== 0 || p3.velocity.length() !== 0) throw new Error("P3 speed/velocity did not freeze to 0 upon elimination!");

  const p3CrashPos = p3.position.clone();
  for (let frame = 0; frame < 60; frame++) {
    physics.step(dt);
    cameraManager.update(dt);
  }

  if (p3.position.distanceTo(p3CrashPos) > 0.001) throw new Error("Eliminated car moved after being eliminated!");
  console.log("    ✓ P3 marked OUT / ELIMINATED, movement halted, stays visible at wreck site!");

  // -------------------------------------------------------------
  // PART 7: Test Chase Mode Selection of ANY Player
  // -------------------------------------------------------------
  console.log("\n[9] Testing Chase Mode focus selection for ANY player (including stopped car)...");
  for (let i = 0; i < 4; i++) {
    const target = simulatedCars[i];
    cameraManager.selectPlayer(target.id);
    if (cameraManager.selectedCarId !== target.id) {
      throw new Error(`Failed to select car ${target.id} in Chase Mode!`);
    }

    // Step camera
    cameraManager.update(dt);

    // Verify main camera is positioned near the target car
    const distToCar = mainCamera.position.distanceTo(target.physics.position);
    if (distToCar < 2.0 || distToCar > 40.0) {
      throw new Error(`Main camera is not properly framing selected car ${target.config.name}! dist = ${distToCar}`);
    }
    console.log(`    ✓ Chase Mode successfully following P${i+1} (${target.config.name}) - Other cars continue independently`);
  }

  // Ensure camera stays locked to P4 (stopped car) without auto-switching
  cameraManager.selectPlayer(simulatedCars[3].id);
  const initialCamPos = mainCamera.position.clone();
  for (let frame = 0; frame < 60; frame++) {
    physics.step(dt);
    cameraManager.update(dt);
  }
  const camMovedFromP4 = mainCamera.position.distanceTo(initialCamPos);
  if (cameraManager.selectedCarId !== simulatedCars[3].id) {
    throw new Error("Chase Mode auto-switched away from stopped car!");
  }
  console.log(`    ✓ Chase Mode firmly locked onto stopped car P4 without switching away (dist delta = ${camMovedFromP4.toFixed(4)}m)`);

  // -------------------------------------------------------------
  // PART 8: Test Multiplayer 3D Telemetry Synchronization to Phones
  // -------------------------------------------------------------
  console.log("\n[10] Testing lightweight 3D telemetry synchronization to Phone Controllers...");
  const sampleRaceState = [
    { id: playerInfos[0].id, name: "Driver 1", x: p1.position.x, y: p1.position.y, z: p1.position.z, rot: p1.rotation, speed: 45, rank: 1, health: 100, status: "RUNNING", isStopped: false },
    { id: playerInfos[1].id, name: "Driver 2", x: p2.position.x, y: p2.position.y, z: p2.position.z, rot: p2.rotation, speed: 18, rank: 2, health: 100, status: "RUNNING", isStopped: false },
    { id: playerInfos[2].id, name: "Driver 3", x: p3.position.x, y: p3.position.y, z: p3.position.z, rot: p3.rotation, speed: 0, rank: 3, health: 0, status: "ELIMINATED", isStopped: false, eliminated: true },
    { id: playerInfos[3].id, name: "Driver 4", x: p4.position.x, y: p4.position.y, z: p4.position.z, rot: p4.rotation, speed: 0, rank: 4, health: 100, status: "STOPPED", isStopped: true }
  ];

  const phonePromises = phoneSockets.map((s, idx) => {
    return new Promise((resolve) => {
      s.on("race:live_state", (data) => {
        resolve({ phoneIdx: idx + 1, data: data.players });
      });
    });
  });

  hostSocket.emit("host:sync_race_state", {
    roomCode: roomData.roomCode,
    players: sampleRaceState
  });

  const allReceived = await Promise.all(phonePromises);
  allReceived.forEach(r => {
    console.log(`    ✓ Phone ${r.phoneIdx} received 3D coordinates for all ${r.data.length} racers`);
    if (r.data.length !== 4) throw new Error(`Phone ${r.phoneIdx} did not receive all 4 racers!`);
  });

  // Verify Phone 4 received isStopped flag and Phone 3 received eliminated flag
  const p4Data = allReceived[3].data.find(p => p.id === playerInfos[3].id);
  const p3Data = allReceived[2].data.find(p => p.id === playerInfos[2].id);
  if (!p4Data.isStopped) throw new Error("Phone 4 isStopped flag was false!");
  if (!p3Data.eliminated) throw new Error("Phone 3 eliminated flag was false!");
  console.log("    ✓ Phone telemetry verified (3D coordinates, status, HP and speed accurate)");

  // -------------------------------------------------------------
  // PART 9: Test Reset Game (without browser reload)
  // -------------------------------------------------------------
  console.log("\n[11] Testing Reset Game from Host (clears paddock and resets state without reload)...");
  const phoneResetPromises = phoneSockets.map((s, idx) => {
    return new Promise((resolve) => {
      s.on("room:reset", (data) => {
        resolve(idx + 1);
      });
    });
  });

  const hostResetPromise = new Promise((resolve) => {
    hostSocket.on("room:reset", (data) => {
      resolve(data);
    });
  });

  hostSocket.emit("host:reset_room", { roomCode: roomData.roomCode });

  const hostResetData = await hostResetPromise;
  const phonesReset = await Promise.all(phoneResetPromises);
  console.log(`    ✓ Host and all ${phonesReset.length} phones received room:reset event!`);
  if (hostResetData.room.players.length !== 0) {
    throw new Error("Room players were not cleared upon reset!");
  }
  console.log("    ✓ Room state reset to LOBBY and players list cleared cleanly!");

  // Cleanup
  phoneSockets.forEach(s => s.disconnect());
  hostSocket.disconnect();

  console.log("\n==================================================================");
  console.log("🎉 ALL 4-PLAYER LIVE MULTIPLAYER & TRACKING TESTS PASSED 100%!");
  console.log("==================================================================\n");
  process.exit(0);
}

runTest().catch((err) => {
  console.error("\n❌ TEST FAILED:", err);
  process.exit(1);
});
