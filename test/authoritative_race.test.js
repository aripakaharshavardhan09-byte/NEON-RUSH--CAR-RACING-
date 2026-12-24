import test from 'node:test';
import assert from 'node:assert/strict';
import { initializeAuthoritativePlayer, stepAuthoritativePlayer } from '../server/authoritativeRace.js';
import { CAR_CATALOG } from '../shared/vehicles.js';

test('authoritative player accelerates and remains bounded on track', () => {
  const player = { id: 'p1', slot: 0, car: CAR_CATALOG[0], lap: 1, checkpoint: 0, health: 100, eliminated: false, finished: false };
  initializeAuthoritativePlayer(player, 'GRAND_PRIX');

  for (let i = 0; i < 180; i++) {
    stepAuthoritativePlayer(player, { throttle: 1, brake: 0, steer: 0, nitro: false }, 1 / 30, { trackId: 'GRAND_PRIX' });
  }

  assert.ok(player.authoritative.speed > 20);
  assert.ok(player.authoritative.speed <= 70);
  assert.ok(Number.isFinite(player.authoritative.x));
  assert.ok(Number.isFinite(player.authoritative.z));
});

test('invalid inputs are clamped safely', () => {
  const player = { id: 'p2', slot: 1, car: CAR_CATALOG[1], lap: 1, checkpoint: 0, health: 100, eliminated: false, finished: false };
  initializeAuthoritativePlayer(player, 'COASTAL');
  stepAuthoritativePlayer(player, { throttle: 999, brake: -1, steer: 999, nitro: true }, 0.1, { trackId: 'COASTAL' });

  assert.ok(player.authoritative.speed <= 95);
  assert.ok(player.authoritative.speed > 0);
  assert.ok(Number.isFinite(player.authoritative.heading));
});

test('anti-shortcut ignores jumping straight to finish without checkpoints', () => {
  const player = { id: 'p3', slot: 2, car: CAR_CATALOG[2], lap: 1, checkpoint: 0, health: 100, eliminated: false, finished: false };
  initializeAuthoritativePlayer(player, 'GRAND_PRIX');
  player.authoritative.x = 0;
  player.authoritative.z = -220;
  let finished = false;
  stepAuthoritativePlayer(player, { throttle: 1 }, 1 / 30, {
    trackId: 'GRAND_PRIX',
    totalLaps: 1,
    onLapFinish: () => { finished = true; }
  });
  assert.equal(finished, false, 'Skipping checkpoints must not count as finishing');
});
