/**
 * NEON RUSH ARENA 2.0 — Server-Authoritative Fixed-Step Racing Simulation
 * Uses shared spline track geometry so server physics, checkpoints, barriers,
 * car-to-car collisions, AI bots, damage, and lap completion match the 3D client 1:1.
 */
import { getTrackGeometry, getSpawnPositionForTrack, projectOntoTrack } from '../shared/tracks.js';
import { computeVehicleStats } from '../shared/vehicles.js';

const CLAMP = (value, min, max) => Math.max(min, Math.min(max, value));

function normalizeAngle(rad) {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function computeGearAndRpm(speedMs, throttle = 0) {
  const kmh = Math.abs(speedMs) * 3.6;
  let gear = 1;
  let ratio = 0;
  if (kmh < 42) { gear = 1; ratio = kmh / 42; }
  else if (kmh < 82) { gear = 2; ratio = (kmh - 42) / 40; }
  else if (kmh < 128) { gear = 3; ratio = (kmh - 82) / 46; }
  else if (kmh < 168) { gear = 4; ratio = (kmh - 128) / 40; }
  else if (kmh < 200) { gear = 5; ratio = (kmh - 168) / 32; }
  else { gear = 6; ratio = Math.min(1, (kmh - 200) / 40); }
  const rpm = Math.round(950 + ratio * 6850 + (throttle > 0.35 ? 600 : 0));
  return { gear: speedMs < -0.5 ? 'R' : gear, rpm: Math.min(9000, rpm) };
}

export function initializeAuthoritativePlayer(player, trackId = 'GRAND_PRIX') {
  const spawn = getSpawnPositionForTrack(trackId, player.slot ?? 0);
  const geom = getTrackGeometry(trackId);
  const proj = projectOntoTrack(geom, spawn.x, spawn.z);
  const stats = computeVehicleStats(player.car, player.customization?.upgrades);

  player.authoritative = {
    trackId: geom.id,
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    heading: spawn.rotation,
    speed: 0,
    steer: 0,
    throttle: 0,
    brake: 0,
    nitroFuel: 1.0,
    isBoosting: false,
    boostTimer: 0,
    isDrifting: false,
    driftScore: 0,
    gear: 1,
    rpm: 950,
    laneOffset: spawn.laneOffset,
    trackIndex: proj.idx,
    trackT: proj.t,
    lapDistance: 0,
    wrongWay: false,
    wrongWayTimer: 0,
    stuckTimer: 0,
    impactCooldown: 0,
    resetCooldown: 0,
    checkpointsPassed: 0,
    stats,
    lastLapStartMs: Date.now()
  };
  return player.authoritative;
}

export function computeBotInputs(player, geom, allPlayers, difficulty = 'NORMAL') {
  const state = player.authoritative;
  if (!state) return { steer: 0, throttle: 0, brake: 0, nitro: false, drift: false };

  const lookAheadSteps = Math.max(10, Math.round(14 + state.speed * 0.28));
  const targetIdx = (state.trackIndex + lookAheadSteps) % geom.sampleCount;
  const pt = geom.points[targetIdx];
  const bin = geom.binormals[targetIdx];

  // Slight dynamic lane shift to avoid blocking cars directly ahead
  let laneShift = state.laneOffset;
  if (allPlayers) {
    for (const other of allPlayers) {
      if (other.id === player.id || !other.authoritative || other.eliminated) continue;
      const dx = other.authoritative.x - state.x;
      const dz = other.authoritative.z - state.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 9) {
        const diffLat = other.authoritative.laneOffset - laneShift;
        if (Math.abs(diffLat) < 2.5) {
          const maxLat = geom.barrierRadius - 2.4;
          laneShift = CLAMP(laneShift + (laneShift >= 0 ? -3.0 : 3.0), -maxLat, maxLat);
        }
      }
    }
  }

  const tx = pt.x + bin.x * laneShift;
  const tz = pt.z + bin.z * laneShift;
  const targetAngle = Math.atan2(tx - state.x, tz - state.z);
  const angleDiff = normalizeAngle(targetAngle - state.heading);
  const steer = CLAMP(-angleDiff * 2.4, -1, 1);

  const skill = difficulty === 'PRO' ? 1.0 : (difficulty === 'EASY' ? 0.8 : 0.92);
  const cornerBrake = Math.abs(angleDiff) > 0.52 ? 0.35 : 0;
  const throttle = cornerBrake > 0 ? skill * 0.65 : skill;
  const nitro = Math.abs(angleDiff) < 0.08 && state.nitroFuel > 0.65 && state.speed > 28 && difficulty !== 'EASY';

  return {
    steer,
    throttle,
    brake: cornerBrake,
    nitro,
    drift: Math.abs(angleDiff) > 0.45 && state.speed > 26
  };
}

export function resetPlayerToCheckpoint(player, geom) {
  const state = player.authoritative;
  if (!state) return;
  const cpIdx = Math.max(0, Math.min(geom.checkpoints.length - 1, player.checkpoint || 0));
  const cp = geom.checkpoints[cpIdx];
  const binX = -cp.tz;
  const binZ = cp.tx;
  const offset = CLAMP(state.laneOffset || 0, -(geom.barrierRadius - 2.0), geom.barrierRadius - 2.0);
  state.x = cp.x + binX * offset;
  state.z = cp.z + binZ * offset;
  state.heading = Math.atan2(cp.tx, cp.tz);
  state.speed = 0;
  state.wrongWay = false;
  state.wrongWayTimer = 0;
  state.stuckTimer = 0;
  const proj = projectOntoTrack(geom, state.x, state.z);
  state.trackIndex = proj.idx;
  state.trackT = proj.t;
}

export function stepAuthoritativePlayer(player, inputs, dt, options = {}) {
  const state = player.authoritative;
  if (!state || player.eliminated || player.finished) return state;

  const trackId = options.trackId || state.trackId || 'GRAND_PRIX';
  const geom = getTrackGeometry(trackId);
  const guided = !!options.guided;
  const weather = options.weather || 'CLEAR';
  const surfaceGrip = (geom.surfaceGrip || 1.0) * (weather === 'RAIN' ? 0.84 : 1.0);
  const totalLaps = options.totalLaps || 1;
  const collisionsEnabled = options.collisions !== false;

  const stats = state.stats || computeVehicleStats(player.car, player.customization?.upgrades);
  const clampedDt = CLAMP(Number(dt) || 1 / 30, 0.001, 0.1);

  if (state.impactCooldown > 0) state.impactCooldown = Math.max(0, state.impactCooldown - clampedDt);
  if (state.resetCooldown > 0) state.resetCooldown = Math.max(0, state.resetCooldown - clampedDt);

  if (inputs?.reset && state.resetCooldown <= 0) {
    resetPlayerToCheckpoint(player, geom);
    state.resetCooldown = 3.0;
    return state;
  }

  const throttle = CLAMP(Number(inputs?.throttle) || 0, 0, 1);
  const brake = CLAMP(Number(inputs?.brake) || 0, 0, 1);
  const steer = CLAMP(Number(inputs?.steer) || 0, -1, 1);
  const wantNitro = inputs?.nitro === true;
  const drift = inputs?.drift === true;

  state.throttle = throttle;
  state.brake = brake;
  state.steer = steer;
  state.isDrifting = drift && Math.abs(state.speed) > 16;

  // Nitro fuel & boost timer
  if (wantNitro && state.nitroFuel > 0.06 && !state.isBoosting) {
    state.isBoosting = true;
    state.boostTimer = 1.6;
  }
  if (state.isBoosting) {
    state.boostTimer -= clampedDt;
    state.nitroFuel = Math.max(0, state.nitroFuel - clampedDt * stats.nitroBurnRate);
    if (state.boostTimer <= 0 || state.nitroFuel <= 0) {
      state.isBoosting = false;
    }
  } else {
    state.nitroFuel = Math.min(1.0, state.nitroFuel + clampedDt * 0.085);
  }

  const maxSpeed = stats.topSpeedMs + (state.isBoosting ? stats.nitroBoostSpeed : 0);
  const accelRate = stats.accelRate * (state.isBoosting ? 1.48 : 1.0);

  if (throttle > 0) {
    state.speed += throttle * accelRate * clampedDt;
    if (state.speed > maxSpeed) {
      state.speed += (maxSpeed - state.speed) * Math.min(1, clampedDt * 2.5);
    }
  } else if (brake > 0) {
    if (state.speed > 1.0) {
      state.speed -= brake * stats.brakeRate * clampedDt;
    } else {
      state.speed = Math.max(-18, state.speed - brake * accelRate * 0.5 * clampedDt);
    }
  } else {
    const drag = 14 + state.speed * state.speed * 0.0022;
    if (state.speed > 0) state.speed = Math.max(0, state.speed - drag * clampedDt);
    else if (state.speed < 0) state.speed = Math.min(0, state.speed + drag * clampedDt);
  }

  // Steering (matches Three.js coordinate convention: +steer turns right / -heading)
  if (!guided && steer !== 0) {
    const speedRatio = Math.min(1, Math.abs(state.speed) / stats.topSpeedMs);
    const baseTurn = (state.isDrifting ? 3.2 : 2.55 - speedRatio * 0.65) * stats.grip * surfaceGrip;
    const steerDir = state.speed < -0.2 ? -1 : 1;
    state.heading = normalizeAngle(state.heading - steer * baseTurn * steerDir * clampedDt);
  }

  // Drift bonus score & nitro recharge
  if (state.isDrifting && Math.abs(steer) > 0.25) {
    state.driftScore += Math.abs(state.speed) * Math.abs(steer) * clampedDt * 12;
    state.nitroFuel = Math.min(1.0, state.nitroFuel + clampedDt * 0.04);
  }

  // Move along forward vector (with slight lateral drift slip)
  let moveHeading = state.heading;
  if (state.isDrifting && !guided) {
    moveHeading = normalizeAngle(state.heading - steer * 0.22);
  }
  const forwardX = Math.sin(moveHeading);
  const forwardZ = Math.cos(moveHeading);
  const prevIdx = state.trackIndex;

  state.x += forwardX * state.speed * clampedDt;
  state.z += forwardZ * state.speed * clampedDt;

  // Project onto shared circuit geometry
  let proj = projectOntoTrack(geom, state.x, state.z, prevIdx);

  // Assisted / Guided lane mode keeps car smoothly centered in its assigned lane
  if (guided) {
    const desiredLat = CLAMP(state.laneOffset, -(geom.barrierRadius - 1.8), geom.barrierRadius - 1.8);
    const corr = desiredLat - proj.lateral;
    state.x += proj.binormal.x * corr;
    state.z += proj.binormal.z * corr;
    state.heading = Math.atan2(proj.tangent.x, proj.tangent.z);
    proj = projectOntoTrack(geom, state.x, state.z, proj.idx);
  } else if (collisionsEnabled) {
    // Barrier collision containment & glancing deflection
    const carRadius = 1.4;
    const maxSafe = geom.barrierRadius - carRadius;
    if (Math.abs(proj.lateral) > maxSafe) {
      const sign = proj.lateral > 0 ? 1 : -1;
      const overlap = Math.abs(proj.lateral) - maxSafe;
      state.x -= proj.binormal.x * sign * (overlap + 0.2);
      state.z -= proj.binormal.z * sign * (overlap + 0.2);

      const tangentAngle = Math.atan2(proj.tangent.x, proj.tangent.z);
      const angleDiff = normalizeAngle(tangentAngle - state.heading);
      state.heading = normalizeAngle(state.heading + angleDiff * Math.min(1, clampedDt * 12));
      state.speed *= Math.abs(angleDiff) > 0.65 ? 0.78 : 0.92;

      if (state.impactCooldown <= 0 && Math.abs(state.speed) > 10) {
        const dmg = Math.max(4, Math.min(14, Math.round(Math.abs(state.speed) * 0.16)));
        player.health = Math.max(0, (player.health ?? 100) - dmg);
        state.impactCooldown = 0.55;
        if (options.onDamage) options.onDamage(player, dmg, 'BARRIER IMPACT');
      }
      proj = projectOntoTrack(geom, state.x, state.z, proj.idx);
    }
  } else {
    // Non-collision ghost mode still clamps cars to track corridor
    const maxSafe = geom.barrierRadius - 1.4;
    if (Math.abs(proj.lateral) > maxSafe) {
      const sign = proj.lateral > 0 ? 1 : -1;
      const overlap = Math.abs(proj.lateral) - maxSafe;
      state.x -= proj.binormal.x * sign * overlap;
      state.z -= proj.binormal.z * sign * overlap;
      proj = projectOntoTrack(geom, state.x, state.z, proj.idx);
    }
  }

  state.trackIndex = proj.idx;
  state.trackT = proj.t;

  // Wrong-way detection & auto-recovery watchdog
  const fwdDot = Math.sin(state.heading) * proj.tangent.x + Math.cos(state.heading) * proj.tangent.z;
  state.wrongWay = fwdDot < -0.25 && state.speed > 2.5;
  if (state.wrongWay) {
    state.wrongWayTimer += clampedDt;
    if (state.wrongWayTimer > 2.0) {
      state.heading = Math.atan2(proj.tangent.x, proj.tangent.z);
      state.wrongWayTimer = 0;
      state.wrongWay = false;
    }
  } else {
    state.wrongWayTimer = 0;
  }

  if (throttle > 0.25 && Math.abs(state.speed) < 0.8) {
    state.stuckTimer += clampedDt;
    if (state.stuckTimer > 1.5) {
      state.x += (proj.point.x - state.x) * 0.4;
      state.z += (proj.point.z - state.z) * 0.4;
      state.heading = Math.atan2(proj.tangent.x, proj.tangent.z);
      state.speed = 10;
      state.stuckTimer = 0;
    }
  } else {
    state.stuckTimer = 0;
  }

  // Track distance accumulation (sanity bounded)
  state.lapDistance += Math.max(0, state.speed) * clampedDt;

  // Ordered checkpoint & anti-shortcut lap validation
  const cpCount = geom.checkpoints.length;
  const nextCpIdx = ((player.checkpoint || 0) + 1) % cpCount;
  const nextCp = geom.checkpoints[nextCpIdx];
  const distToNext = Math.hypot(state.x - nextCp.x, state.z - nextCp.z);
  if (distToNext < nextCp.radius) {
    const prevCp = player.checkpoint || 0;
    player.checkpoint = nextCpIdx;
    state.checkpointsPassed += 1;
    if (nextCpIdx === 0 && prevCp >= cpCount - 4 && state.checkpointsPassed >= Math.floor(cpCount * 0.75)) {
      const now = Date.now();
      const lapMs = now - (state.lastLapStartMs || now);
      state.lastLapStartMs = now;
      if (!player.bestLapTime || lapMs < player.bestLapTime) {
        player.bestLapTime = lapMs;
      }
      player.lap = (player.lap || 1) + 1;
      if (player.lap > totalLaps && options.onLapFinish) {
        options.onLapFinish(player);
      }
    }
  }

  // Progress metric strictly reflects validated lap + track progress
  const normalizedT = player.checkpoint === 0 && state.checkpointsPassed < 3 ? Math.min(0.05, proj.t) : proj.t;
  player.progress = Math.max(0, (player.lap - 1) + (player.finished ? 1 : normalizedT));

  const gr = computeGearAndRpm(state.speed, throttle);
  state.gear = gr.gear;
  state.rpm = gr.rpm;

  // Safety fallback bounds (world envelope)
  state.x = CLAMP(state.x, -380, 380);
  state.z = CLAMP(state.z, -380, 380);

  return state;
}

/**
 * Pairwise car-to-car collision resolution with overlap separation and damage.
 */
export function resolveAuthoritativeCollisions(players, options = {}) {
  if (options.collisions === false) return;
  const minDist = 2.15;
  const list = players.filter((p) => p.authoritative && !p.eliminated);
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const p1 = list[i];
      const p2 = list[j];
      const a = p1.authoritative;
      const b = p2.authoritative;
      const dx = a.x - b.x;
      const dz = a.z - b.z;
      const dist = Math.hypot(dx, dz);
      if (dist < minDist) {
        const nx = dist > 0.0001 ? dx / dist : 1;
        const nz = dist > 0.0001 ? dz / dist : 0;
        const sep = (minDist - dist) * 0.5;
        a.x += nx * sep;
        a.z += nz * sep;
        b.x -= nx * sep;
        b.z -= nz * sep;

        const avg = (a.speed + b.speed) * 0.5;
        a.speed = a.speed + (avg - a.speed) * 0.2;
        b.speed = b.speed + (avg - b.speed) * 0.2;

        if (a.impactCooldown <= 0 && b.impactCooldown <= 0 && (Math.abs(a.speed) > 5 || Math.abs(b.speed) > 5)) {
          p1.health = Math.max(0, (p1.health ?? 100) - 5);
          p2.health = Math.max(0, (p2.health ?? 100) - 5);
          a.impactCooldown = 0.45;
          b.impactCooldown = 0.45;
          if (options.onDamage) {
            options.onDamage(p1, 5, 'VEHICLE IMPACT');
            options.onDamage(p2, 5, 'VEHICLE IMPACT');
          }
        }
      }
    }
  }
}

export function updateRoomRankings(room) {
  const ranked = Array.from(room.players.values()).sort((a, b) => {
    if (a.eliminated && !b.eliminated) return 1;
    if (!a.eliminated && b.eliminated) return -1;
    if (a.finished && !b.finished) return -1;
    if (!a.finished && b.finished) return 1;
    if (a.finished && b.finished) return (a.finishTime || 0) - (b.finishTime || 0);
    return (b.progress || 0) - (a.progress || 0);
  });
  ranked.forEach((p, idx) => {
    p.position = idx + 1;
  });
  return ranked;
}
