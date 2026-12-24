import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACK_IDS, validateTrack, getTrackGeometry, getSpawnPositionForTrack } from '../shared/tracks.js';
import { CAR_CATALOG, sanitizeCustomization, computeVehicleStats } from '../shared/vehicles.js';
import { initializeAuthoritativePlayer, stepAuthoritativePlayer, computeBotInputs, resolveAuthoritativeCollisions } from '../server/authoritativeRace.js';

test('all 6 circuits pass geometry, clearance, spawn, and closure validation', () => {
  assert.equal(TRACK_IDS.length, 6);
  for (const id of TRACK_IDS) {
    const report = validateTrack(id);
    assert.equal(report.valid, true, `Track ${id} invalid: ${report.issues.join('; ')}`);
    assert.equal(report.checkpoints, 16);
    assert.ok(report.minSpawnDistance >= 2.2, `Spawn overlap on ${id}`);
  }
});

test('all 8 distinct vehicle classes exist and enforce balanced upgrade cap', () => {
  assert.equal(CAR_CATALOG.length, 8);
  const custom = sanitizeCustomization({
    color: '#112233',
    finish: 'matte',
    spoiler: 'carbon',
    raceNumber: '99x!',
    upgrades: { engine: 5, tires: 5, brakes: 5, nitro: 5 }
  }, CAR_CATALOG[0]);
  const totalPts = custom.upgrades.engine + custom.upgrades.tires + custom.upgrades.brakes + custom.upgrades.nitro;
  assert.ok(totalPts <= 12, `Expected balanced upgrade cap <= 12, got ${totalPts}`);
  assert.equal(custom.raceNumber, '99X');
  assert.equal(custom.finish, 'matte');
  const stats = computeVehicleStats(CAR_CATALOG[0], custom.upgrades);
  assert.ok(stats.topSpeedMs > CAR_CATALOG[0].topSpeedMs);
});

test('8-car AI race stays on track and completes lap on server simulation', () => {
  const trackId = 'GRAND_PRIX';
  const geom = getTrackGeometry(trackId);
  const players = Array.from({ length: 8 }, (_, slot) => {
    const p = {
      id: `bot_${slot}`,
      slot,
      car: CAR_CATALOG[slot],
      checkpoint: 0,
      lap: 1,
      progress: 0,
      health: 100,
      finished: false,
      eliminated: false
    };
    initializeAuthoritativePlayer(p, trackId);
    return p;
  });

  let finishedCount = 0;
  const start = process.hrtime.bigint();
  for (let tick = 0; tick < 3600 && finishedCount < 8; tick++) {
    for (const p of players) {
      if (p.finished || p.eliminated) continue;
      const inputs = computeBotInputs(p, geom, players, 'PRO');
      stepAuthoritativePlayer(p, inputs, 1 / 30, {
        trackId,
        guided: true,
        totalLaps: 1,
        onLapFinish: (fin) => {
          fin.finished = true;
          finishedCount++;
        }
      });
    }
    resolveAuthoritativeCollisions(players, { collisions: false });
  }
  const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
  console.log(`8-car authoritative lap sim finished ${finishedCount}/8 in ${elapsedMs.toFixed(1)}ms CPU`);
  assert.equal(finishedCount, 8, 'All 8 cars must complete a validated lap');
  const spawn0 = getSpawnPositionForTrack(trackId, 0);
  assert.ok(Number.isFinite(spawn0.x) && Number.isFinite(spawn0.z));
});
