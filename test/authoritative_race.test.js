import test from 'node:test';
import assert from 'node:assert/strict';
import {initializeAuthoritativePlayer, stepAuthoritativePlayer} from '../server/authoritativeRace.js';

test('authoritative player accelerates and remains bounded', () => {
  const player = { slot: 0, eliminated: false, finished: false };
  initializeAuthoritativePlayer(player);

  for (let i = 0; i < 300; i++) {
    stepAuthoritativePlayer(player, { throttle: 1, brake: 0, steer: 0.25, nitro: false }, 1 / 30);
  }

  assert.ok(player.authoritative.speed > 0);
  assert.ok(player.authoritative.speed <= 48);
  assert.ok(Number.isFinite(player.authoritative.x));
  assert.ok(Number.isFinite(player.authoritative.z));
});

test('invalid inputs are clamped', () => {
  const player = { slot: 1, eliminated: false, finished: false };
  initializeAuthoritativePlayer(player);
  stepAuthoritativePlayer(player, { throttle: 999, brake: -1, steer: 999, nitro: true }, 1);

  assert.equal(player.authoritative.speed <= 58, true);
  assert.equal(player.authoritative.heading >= 0, true);
});
