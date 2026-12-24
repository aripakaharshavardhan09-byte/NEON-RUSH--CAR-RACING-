import assert from 'node:assert/strict';
import { io } from 'socket.io-client';

const SERVER_URL = 'http://localhost:3000';
const connect = () => new Promise((resolve, reject) => {
  const socket = io(SERVER_URL, { reconnection: false });
  socket.once('connect', () => resolve(socket));
  socket.once('connect_error', reject);
});
const emit = (socket, event, payload) => new Promise((resolve) => socket.emit(event, payload, resolve));

const host = await connect();
const intruder = await connect();
const room = await emit(host, 'host:create_room', { trackId: 'GRAND_PRIX' });
assert.equal(room.success, true);

const denied = await emit(intruder, 'host:start_countdown', { roomCode: room.roomCode });
assert.equal(denied.success, false, 'non-host cannot start a race');
assert.equal(denied.error, 'Host authorization required.');

const spectator = await connect();
const spectatorJoin = await emit(spectator, 'spectator:join_room', { roomCode: room.roomCode });
assert.equal(spectatorJoin.success, true, 'spectator can subscribe');

let snapshotReceived = false;
spectator.once('race:server_snapshot', () => { snapshotReceived = true; });
await emit(host, 'host:start_countdown', { roomCode: room.roomCode });
await new Promise((resolve) => setTimeout(resolve, 4200));
assert.equal(snapshotReceived, true, 'spectator receives read-only server snapshots');

host.disconnect();
intruder.disconnect();
spectator.disconnect();
console.log('Security boundary checks passed.');
