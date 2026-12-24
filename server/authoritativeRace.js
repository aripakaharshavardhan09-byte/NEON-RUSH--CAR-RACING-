const CLAMP = (value, min, max) => Math.max(min, Math.min(max, value));

export function initializeAuthoritativePlayer(player) {
  const slotAngle = (player.slot / 8) * Math.PI * 2;
  player.authoritative = {
    x: 0,
    z: player.slot * 4,
    heading: 0,
    speed: 0,
    lapDistance: 0,
    laneOffset: player.slot % 2 === 0 ? -2 : 2,
    slotAngle
  };
}

export function stepAuthoritativePlayer(player, inputs, dt) {
  const state = player.authoritative;
  if (!state || player.eliminated || player.finished) return;

  const throttle = CLAMP(Number(inputs?.throttle) || 0, 0, 1);
  const brake = CLAMP(Number(inputs?.brake) || 0, 0, 1);
  const steer = CLAMP(Number(inputs?.steer) || 0, -1, 1);
  const nitro = inputs?.nitro === true;
  const maxSpeed = nitro ? 58 : 48;

  const acceleration = throttle * 18 * (nitro ? 1.25 : 1);
  const braking = brake * 28;
  state.speed += (acceleration - braking - state.speed * 0.018) * dt;
  state.speed = CLAMP(state.speed, 0, maxSpeed);
  state.heading += steer * (0.55 + state.speed / 120) * dt;
  state.lapDistance += state.speed * dt;

  state.x = Math.cos(state.heading) * (70 + state.laneOffset);
  state.z = Math.sin(state.heading) * (70 + state.laneOffset);
  state.x = CLAMP(state.x, -95, 95);
  state.z = CLAMP(state.z, -95, 95);

  return state;
}
