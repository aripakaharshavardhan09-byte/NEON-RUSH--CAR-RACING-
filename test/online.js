import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { io } from 'socket.io-client';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'rush-'));
const url = 'http://127.0.0.1:39821';
const origin = 'https://arena.example.org';
const send = (s, e, data) => s.timeout(4000).emitWithAck(e, data);
const timer = setTimeout(() => { throw new Error('Test timed out'); }, 45000);

try {
  for (let run = 0; run < 2; run++) {
    const server = spawn(process.execPath, ['server/server.js'], {
      env: { ...process.env, PORT: '39821', PUBLIC_ORIGIN: origin, NODE_ENV: 'production', DB_PATH: join(dir, 'db.sqlite') },
      stdio: 'ignore'
    });
    for (let i = 0; i < 40; i++) {
      try { const r = await fetch(`${url}/healthz`); if (r.ok) break; } catch {}
      await new Promise((r) => setTimeout(r, 100));
    }

    const h = io(url);
    const p = io(url);
    try {
      await Promise.all([once(h, 'connect'), once(p, 'connect')]);
      const { roomCode, joinUrl } = await send(h, 'host:create_room', { guided: true, totalLaps: 1 });
      assert.equal(joinUrl, origin + '/player?room=' + roomCode);
      assert.equal((await send(p, 'host:add_bot', { roomCode })).success, false, 'non-host cannot add bot');

      const past = once(p, 'driver:history');
      const { player, room } = await send(p, 'player:join_room', {
        roomCode,
        name: 'Nova',
        sessionId: 'sample-player',
        paint: '#ab1234'
      });
      assert.equal(player.car.color, '#ab1234');
      assert(!JSON.stringify(room).includes('sample-player'));

      const [history] = await past;
      assert.equal(history.length, run);
      if (run === 1) {
        assert.equal(history[0].result.position, 1);
        break;
      }

      const go = once(h, 'race:go');
      h.emit('host:start_countdown', { roomCode });
      await go;

      // Verify legacy host:update_progress is ignored
      let prematurelyCompleted = false;
      const checkPremature = () => { prematurelyCompleted = true; };
      h.once('race:complete', checkPremature);
      h.emit('host:update_progress', { roomCode, playerId: player.id, lap: 2 });
      await new Promise((r) => setTimeout(r, 200));
      h.off('race:complete', checkPremature);
      assert.equal(prematurelyCompleted, false, 'forged host progress must be ignored');

      // Drive until server-authoritative race completes
      let seq = 0;
      const loop = setInterval(() => {
        p.emit('player:input', { steer: 0, throttle: 1, brake: 0, nitro: true, sequence: seq++ });
      }, 100);
      const finish = once(h, 'race:complete');
      await finish;
      clearInterval(loop);
    } finally {
      p.close();
      h.close();
      server.kill();
      await once(server, 'exit').catch(() => {});
    }
  }
  console.log('Online room, forged-progress rejection, authoritative finish & persistent history passed');
} finally {
  clearTimeout(timer);
  rmSync(dir, { recursive: true, force: true });
}
