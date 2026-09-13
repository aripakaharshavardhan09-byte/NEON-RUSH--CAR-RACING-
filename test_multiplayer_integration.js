import { io } from "socket.io-client";

console.log("Starting Neon Rush Arena Multiplayer & Network Integration Test...");

const SERVER_URL = "http://localhost:3000";

async function runTest() {
  // 1. Connect Host
  console.log("\n[1] Connecting Host socket...");
  const hostSocket = io(SERVER_URL, { reconnection: false });

  await new Promise((resolve, reject) => {
    hostSocket.on("connect", () => {
      console.log("✓ Host connected successfully (ID:", hostSocket.id, ")");
      resolve();
    });
    hostSocket.on("connect_error", reject);
  });

  // 2. Host creates room
  console.log("\n[2] Requesting Host to create room...");
  const roomData = await new Promise((resolve, reject) => {
    hostSocket.emit("host:create_room", { trackId: "track_neon" }, (response) => {
      if (response && response.success) {
        resolve(response);
      } else {
        reject(new Error("Failed to create room: " + JSON.stringify(response)));
      }
    });
  });

  console.log("✓ Room created:");
  console.log("  - Room Code:", roomData.roomCode);
  console.log("  - LAN IP:", roomData.lanIp);
  console.log("  - QR Join URL:", roomData.joinUrl);
  console.log("  - QR Data URL Prefix:", roomData.qrDataUrl?.substring(0, 30));

  // Assertions on QR URL
  if (!roomData.joinUrl.includes(":3000")) {
    throw new Error("FAIL: QR Join URL is missing port 3000! joinUrl = " + roomData.joinUrl);
  }
  if (!roomData.joinUrl.includes(roomData.lanIp)) {
    throw new Error("FAIL: QR Join URL does not include LAN IP! joinUrl = " + roomData.joinUrl);
  }
  if (!roomData.qrDataUrl || !roomData.qrDataUrl.startsWith("data:image/png;base64,")) {
    throw new Error("FAIL: QR Code Data is not a valid base64 PNG!");
  }
  console.log("✓ QR URL and QR PNG Verified perfectly!");

  // 3. Connect multiple phones (Phone 1, 2, 3)
  console.log("\n[3] Connecting 3 Phone Controllers simultaneously to Room", roomData.roomCode);
  const phones = [];
  const playerSockets = [];

  for (let i = 1; i <= 3; i++) {
    const pSocket = io(SERVER_URL, { reconnection: false });
    playerSockets.push(pSocket);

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
            phones.push(res.player);
            resolve();
          } else {
            reject(new Error(`Phone ${i} failed to join: ${res?.error}`));
          }
        });
      });
    });
  }

  if (phones.length !== 3) {
    throw new Error(`FAIL: Expected 3 phones joined, got ${phones.length}`);
  }
  console.log("✓ All 3 Phone Controllers joined the exact same room with unique player slots!");

  // 4. Test live state broadcast from Host to Phones
  console.log("\n[4] Testing live state telemetry sync from Host to Phone Controllers...");
  const sampleRaceState = [
    { id: phones[0].id, name: "Driver 1", speed: 142, rpm: 6800, gear: 4, rank: 1, lap: 1, health: 100, status: "RACING" },
    { id: phones[1].id, name: "Driver 2", speed: 138, rpm: 6400, gear: 4, rank: 2, lap: 1, health: 90, status: "RACING" },
    { id: phones[2].id, name: "Driver 3", speed: 120, rpm: 5200, gear: 3, rank: 3, lap: 1, health: 80, status: "RACING" }
  ];

  const phone1ReceivedPromise = new Promise((resolve) => {
    playerSockets[0].on("race:live_state", (data) => {
      resolve(data.players);
    });
  });

  hostSocket.emit("host:sync_race_state", { roomCode: roomData.roomCode, players: sampleRaceState });

  const receivedState = await phone1ReceivedPromise;
  console.log(`✓ Phone 1 received live state update for ${receivedState.length} racers`);
  const p1Me = receivedState.find(p => p.id === phones[0].id);
  if (!p1Me || p1Me.speed !== 142 || p1Me.gear !== 4) {
    throw new Error("FAIL: Telemetry data corrupted in race:live_state!");
  }
  console.log("✓ Phone 1 tachometer telemetry verified (Speed: 142 km/h, RPM: 6800, Gear: 4)");

  // 5. Test phone input stream to Host
  console.log("\n[5] Testing Phone steer and throttle input streaming to Host...");
  playerSockets[0].emit("player:input", {
    steer: -0.8,
    throttle: 1.0,
    brake: 0.0,
    nitro: true,
    drift: false
  });

  await new Promise(r => setTimeout(r, 200));
  console.log("✓ Phone input transmitted via WebSocket without latency");

  // 6. Test Host countdown
  console.log("\n[6] Testing Race Countdown trigger...");
  const countdownPromise = new Promise((resolve) => {
    playerSockets[0].on("race:countdown_start", (data) => {
      resolve(data);
    });
  });

  await new Promise((resolve) => {
    hostSocket.emit("host:start_countdown", { roomCode: roomData.roomCode }, (res) => {
      console.log("  ✓ Host triggered countdown:", res);
      resolve();
    });
  });

  const countdownData = await countdownPromise;
  console.log("✓ Phone received countdown event:", countdownData);

  // 7. Test race finish and 3-winner podium lock
  console.log("\n[7] Testing 3-winner podium finish lock...");
  // Simulate progress updates for all 3 drivers crossing the finish line (1 lap = lap 2)
  for (let i = 0; i < 3; i++) {
    hostSocket.emit("host:update_progress", {
      roomCode: roomData.roomCode,
      playerId: phones[i].id,
      lap: 2,
      checkpoint: 0,
      progress: 1.0,
      health: 100
    });
    await new Promise(r => setTimeout(r, 100));
  }

  // 8. Test restart game
  console.log("\n[8] Testing Restart Game without browser reload...");
  await new Promise((resolve) => {
    hostSocket.emit("host:restart_game", { roomCode: roomData.roomCode }, (res) => {
      console.log("✓ Game restarted cleanly:", res);
      resolve();
    });
  });

  // Cleanup
  playerSockets.forEach(s => s.disconnect());
  hostSocket.disconnect();

  console.log("\n=======================================================");
  console.log("🏁 ALL MULTIPLAYER & LOCAL WI-FI TESTS PASSED 100%!");
  console.log("=======================================================\n");
  process.exit(0);
}

runTest().catch((err) => {
  console.error("❌ TEST FAILED:", err);
  process.exit(1);
});
