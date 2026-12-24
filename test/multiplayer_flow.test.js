import { io } from 'socket.io-client';

const SERVER_URL = 'http://localhost:3000';

async function runTest() {
  console.log('=== STARTING NEON RUSH MULTIPLAYER INTEGRATION TEST ===');

  // 1. Connect Host Socket
  const hostSocket = io(SERVER_URL);
  await new Promise((resolve) => hostSocket.once('connect', resolve));
  console.log('✓ Host connected:', hostSocket.id);

  // 2. Host creates room
  const roomRes = await new Promise((resolve) => {
    hostSocket.emit('host:create_room', { expoMode: false, trackId: 'GRAND_PRIX' }, resolve);
  });
  console.log('✓ Room created:', roomRes.roomCode, 'Players in room:', roomRes.room.playerCount);

  if (roomRes.room.playerCount !== 0) {
    throw new Error(`Expected 0 default players, got ${roomRes.room.playerCount}`);
  }

  // 3. Connect Player 1 Phone
  const player1Socket = io(SERVER_URL);
  await new Promise((resolve) => player1Socket.once('connect', resolve));
  const p1JoinRes = await new Promise((resolve) => {
    player1Socket.emit('player:join_room', {
      roomCode: roomRes.roomCode,
      name: 'Alpha Driver',
      carIndex: 0
    }, resolve);
  });
  console.log('✓ Player 1 joined:', p1JoinRes.player.name, 'Slot:', p1JoinRes.player.slot);

  // 4. Connect Player 2 Phone
  const player2Socket = io(SERVER_URL);
  await new Promise((resolve) => player2Socket.once('connect', resolve));
  const p2JoinRes = await new Promise((resolve) => {
    player2Socket.emit('player:join_room', {
      roomCode: roomRes.roomCode,
      name: 'Beta Racer',
      carIndex: 2
    }, resolve);
  });
  console.log('✓ Player 2 joined:', p2JoinRes.player.name, 'Slot:', p2JoinRes.player.slot);

  if (p2JoinRes.room.playerCount !== 2) {
    throw new Error(`Expected 2 connected players, got ${p2JoinRes.room.playerCount}`);
  }

  // 5. Host starts countdown
  console.log('▶ Starting race countdown...');
  const cdPromise = new Promise((resolve) => {
    player1Socket.once('race:countdown_start', (d) => {
      console.log('✓ Received countdown start:', d.count);
    });
    player1Socket.once('race:go', (d) => {
      console.log('✓ Received race:go!');
      resolve(d);
    });
  });
  hostSocket.emit('host:start_countdown', { roomCode: roomRes.roomCode });
  await cdPromise;

  // 6. Test Player inputs transmission
  player1Socket.emit('player:input', { steer: 0.5, throttle: 1.0, brake: 0, nitro: true });
  const receivedInputs = await new Promise((resolve) => {
    hostSocket.once('race:inputs', (data) => {
      resolve(data.inputs);
    });
  });
  console.log('✓ Host received live synchronized inputs from Player 1:', receivedInputs[p1JoinRes.player.id]);

  // 7. Test race progress & finish line detection
  console.log('▶ Simulating finish line pass...');
  const finishPromise = new Promise((resolve) => {
    hostSocket.once('race:player_finish', (d) => {
      console.log(`✓ Player finished: ${d.name} in P${d.position}`);
      resolve(d);
    });
  });
  hostSocket.emit('host:update_progress', {
    roomCode: roomRes.roomCode,
    playerId: player1Socket.id,
    lap: 2, // Completed lap!
    checkpoint: 0,
    progress: 1.05,
    health: 94
  });
  // Also finish Player 2 so all active racers in the room complete
  hostSocket.emit('host:update_progress', {
    roomCode: roomRes.roomCode,
    playerId: p2JoinRes.player.id,
    lap: 2,
    checkpoint: 0,
    progress: 1.05,
    health: 98
  });
  await finishPromise;

  // 8. Test reset to lobby
  console.log('▶ Resetting race back to lobby...');
  const resetPromise = new Promise((resolve) => {
    player1Socket.once('race:reset_lobby', (d) => {
      console.log('✓ Received race:reset_lobby, room state:', d.room.state);
      resolve(d);
    });
  });
  hostSocket.emit('host:reset_to_lobby', { roomCode: roomRes.roomCode });
  await resetPromise;

  // Cleanup sockets
  hostSocket.disconnect();
  player1Socket.disconnect();
  player2Socket.disconnect();

  console.log('\n=========================================');
  console.log('🎉 ALL MULTIPLAYER & GAME ENGINE TESTS PASSED!');
  console.log('=========================================\n');
}

runTest().catch((err) => {
  console.error('❌ Test failed:', err);
  process.exit(1);
});
