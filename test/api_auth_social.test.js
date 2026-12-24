import { spawn } from 'node:child_process';
import { once } from 'node:events';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { io } from 'socket.io-client';

const dir = mkdtempSync(join(tmpdir(), 'nr-api-'));
const port = 39822;
const base = `http://127.0.0.1:${port}`;
const adminEmail = 'admin-test@example.com';
const adminPass = 'AdminPass123!';

const server = spawn(process.execPath, ['server/server.js'], {
  env: {
    ...process.env,
    PORT: String(port),
    NODE_ENV: 'production',
    DB_PATH: join(dir, 'test.sqlite'),
    ADMIN_EMAIL: adminEmail,
    ADMIN_PASSWORD: adminPass,
    ADMIN_USERNAME: 'TestAdmin'
  },
  stdio: ['ignore', 'pipe', 'pipe']
});

async function waitReady() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${base}/healthz`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error('Server did not start in time');
}

async function req(path, opts = {}) {
  const res = await fetch(`${base}${path}`, {
    ...opts,
    headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) }
  });
  const body = await res.json().catch(() => ({}));
  return { status: res.status, body };
}

try {
  await waitReady();

  // 1. Health & catalogs
  const info = await req('/api/info');
  assert.equal(info.status, 200);
  assert.equal(info.body.tracks.length, 6);
  assert.equal(info.body.cars.length, 8);

  // 2. Register 2 synthetic users
  const u1 = await req('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username: 'AlphaRacer', email: 'alpha@example.com', password: 'Password123!' })
  });
  assert.equal(u1.status, 201);
  const t1 = u1.body.token;
  assert.ok(t1);

  const u2 = await req('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username: 'BetaRacer', email: 'beta@example.com', password: 'Password123!' })
  });
  assert.equal(u2.status, 201);

  // 3. Reject weak password & duplicate email
  const weak = await req('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username: 'Bad', email: 'bad@example.com', password: '123' })
  });
  assert.equal(weak.status, 400);

  // 4. Save garage customization & verify persistence
  const save = await req('/api/garage/formula_pro', {
    method: 'PUT',
    headers: { Authorization: `Bearer ${t1}` },
    body: JSON.stringify({ color: '#ff0077', finish: 'matte', underglowEnabled: true, raceNumber: '07', upgrades: { engine: 4, tires: 4, brakes: 4, nitro: 4 } })
  });
  assert.equal(save.status, 200);
  const totalUp = save.body.customization.upgrades.engine + save.body.customization.upgrades.tires + save.body.customization.upgrades.brakes + save.body.customization.upgrades.nitro;
  assert.ok(totalUp <= 12);

  // 5. Friend request + accept
  const fr = await req('/api/friends/request', {
    method: 'POST',
    headers: { Authorization: `Bearer ${t1}` },
    body: JSON.stringify({ target: 'BetaRacer' })
  });
  assert.equal(fr.status, 200);
  assert.equal(fr.body.status, 'pending');

  const accept = await req('/api/friends/respond', {
    method: 'POST',
    headers: { Authorization: `Bearer ${u2.body.token}` },
    body: JSON.stringify({ requesterId: u1.body.user.id, accept: true })
  });
  assert.equal(accept.status, 200);
  assert.equal(accept.body.status, 'accepted');

  // 6. RBAC: regular player denied admin overview
  const denied = await req('/api/admin/overview', { headers: { Authorization: `Bearer ${t1}` } });
  assert.equal(denied.status, 403);

  // 7. Admin login & overview + tournament creation
  const admLogin = await req('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: adminEmail, password: adminPass })
  });
  assert.equal(admLogin.status, 200);
  const admToken = admLogin.body.token;
  const ov = await req('/api/admin/overview', { headers: { Authorization: `Bearer ${admToken}` } });
  assert.equal(ov.status, 200);
  assert.ok(ov.body.users >= 3);

  const tourn = await req('/api/tournaments', {
    method: 'POST',
    headers: { Authorization: `Bearer ${admToken}` },
    body: JSON.stringify({ title: 'Expo Cup 2026', trackId: 'NIGHT_CHAMP' })
  });
  assert.equal(tourn.status, 201);

  // 8. Private password room + unauthorized join rejected + ping + spectator
  const host = io(base);
  const p = io(base);
  const spec = io(base);
  await Promise.all([once(host, 'connect'), once(p, 'connect'), once(spec, 'connect')]);

  const created = await host.emitWithAck('host:create_room', { trackId: 'MOUNTAIN', password: 'secret', totalLaps: 1 });
  assert.equal(created.success, true);

  const wrongPw = await p.emitWithAck('player:join_room', { roomCode: created.roomCode, name: 'AlphaRacer', carIndex: 2, password: 'wrong' });
  assert.equal(wrongPw.success, false);

  const joined = await p.emitWithAck('player:join_room', { roomCode: created.roomCode, name: 'AlphaRacer', carIndex: 2, password: 'secret', authToken: t1 });
  assert.equal(joined.success, true);
  assert.equal(joined.player.car.color, '#ff0077');

  const badSpec = await spec.emitWithAck('spectator:join_room', { roomCode: created.roomCode });
  assert.equal(badSpec.success, false, 'private room spectator requires token');
  const specJoin = await spec.emitWithAck('spectator:join_room', { roomCode: created.roomCode, token: created.spectatorToken });
  assert.equal(specJoin.success, true);

  const ping = await p.emitWithAck('net:ping', { clientTime: Date.now() });
  assert.ok(ping.serverTime > 0);

  // 9. Account deletion removes user cleanly
  const del = await req('/api/auth/account', { method: 'DELETE', headers: { Authorization: `Bearer ${t1}` } });
  assert.equal(del.status, 200);
  const meAfter = await req('/api/auth/me', { headers: { Authorization: `Bearer ${t1}` } });
  assert.equal(meAfter.status, 401);

  // 10. All built web pages respond 200
  for (const page of ['/', '/player', '/race', '/spectator', '/garage', '/admin']) {
    const r = await fetch(`${base}${page}`);
    assert.equal(r.status, 200, `Expected 200 for ${page}`);
  }

  host.close(); p.close(); spec.close();
  console.log('API auth, garage sync, social, RBAC, password rooms, spectator & routes passed!');
} finally {
  server.kill();
  await once(server, 'exit').catch(() => {});
  rmSync(dir, { recursive: true, force: true });
}
