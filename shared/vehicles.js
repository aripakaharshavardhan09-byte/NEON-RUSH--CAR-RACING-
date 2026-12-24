/**
 * NEON RUSH ARENA 2.0 — Shared Vehicle Catalog, Customization & Balanced Upgrades
 * Single source of truth for both server physics and client 3D rendering.
 */

export const CAR_CATALOG = [
  {
    id: 'apex_supercar',
    type: 'SUPERCAR',
    name: 'Apex Supercar GT',
    color: '#dc2626',
    secondaryColor: '#450a0a',
    desc: 'Ultra-low aerodynamic track missile with wide rear haunches and active wing',
    speed: 98,
    accel: 92,
    handling: 95,
    braking: 94,
    weight: 1380,
    nitro: 92,
    topSpeedMs: 64,
    accelRate: 31,
    grip: 1.05
  },
  {
    id: 'solar_hypercar',
    type: 'HYPERCAR',
    name: 'Solar Hypercar Prototype',
    color: '#eab308',
    secondaryColor: '#422006',
    desc: 'Endurance prototype with dorsal fin, side pods and active rear diffuser',
    speed: 97,
    accel: 93,
    handling: 94,
    braking: 95,
    weight: 1220,
    nitro: 95,
    topSpeedMs: 65,
    accelRate: 32,
    grip: 1.04
  },
  {
    id: 'formula_pro',
    type: 'FORMULA',
    name: 'Apex Formula Pro',
    color: '#00f0ff',
    secondaryColor: '#003366',
    desc: 'Open-wheel championship racer with front/rear wings and halo cockpit',
    speed: 99,
    accel: 98,
    handling: 98,
    braking: 99,
    weight: 798,
    nitro: 90,
    topSpeedMs: 66,
    accelRate: 34,
    grip: 1.12
  },
  {
    id: 'speedster_gt',
    type: 'COUPE',
    name: 'GT Sports Coupe',
    color: '#0f172a',
    secondaryColor: '#00f0ff',
    desc: 'Balanced aerodynamic grand tourer with carbon aero kit and alloy rims',
    speed: 95,
    accel: 93,
    handling: 94,
    braking: 93,
    weight: 1460,
    nitro: 93,
    topSpeedMs: 62,
    accelRate: 30,
    grip: 1.02
  },
  {
    id: 'titan_muscle',
    type: 'MUSCLE',
    name: 'V8 Muscle GT',
    color: '#1d4ed8',
    secondaryColor: '#172554',
    desc: 'Wide-body muscle cruiser with hood scoop, aggressive splitter and raw torque',
    speed: 94,
    accel: 97,
    handling: 87,
    braking: 88,
    weight: 1710,
    nitro: 96,
    topSpeedMs: 63,
    accelRate: 33.5,
    grip: 0.93
  },
  {
    id: 'falcon_sedan',
    type: 'SEDAN',
    name: 'Performance Sedan V6',
    color: '#f8fafc',
    secondaryColor: '#1e293b',
    desc: '4-door executive sports saloon with twin-turbo V6 and balanced chassis',
    speed: 92,
    accel: 96,
    handling: 91,
    braking: 92,
    weight: 1620,
    nitro: 91,
    topSpeedMs: 61,
    accelRate: 31.5,
    grip: 0.98
  },
  {
    id: 'thar_suv',
    type: 'SUV',
    name: 'Thar 4x4 Off-Road Beast',
    color: '#1c1917',
    secondaryColor: '#dc2626',
    desc: 'Rugged 4x4 off-road icon with high stance, wide arches and spare wheel',
    speed: 93,
    accel: 95,
    handling: 90,
    braking: 89,
    weight: 1940,
    nitro: 94,
    topSpeedMs: 60.5,
    accelRate: 31,
    grip: 0.96
  },
  {
    id: 'hot_hatch',
    type: 'HATCH',
    name: 'Turbo Drift Hot Hatch',
    color: '#059669',
    secondaryColor: '#064e3b',
    desc: 'Agile rally corner-carver with roof wing, canards and sport diffuser',
    speed: 91,
    accel: 96,
    handling: 96,
    braking: 95,
    weight: 1290,
    nitro: 92,
    topSpeedMs: 60,
    accelRate: 32.5,
    grip: 1.07
  }
];

export const FINISH_TYPES = ['metallic', 'gloss', 'matte'];
export const SPOILER_STYLES = ['gt', 'carbon', 'low', 'none'];
export const WHEEL_STYLES = ['alloy', 'bronze', 'carbon', 'chrome'];
export const EXHAUST_STYLES = ['dual', 'quad', 'center'];

export const DEFAULT_CUSTOMIZATION = {
  finish: 'metallic',
  carbonDetails: true,
  wheelStyle: 'alloy',
  rimColor: '#d0d7de',
  spoiler: 'gt',
  stripes: false,
  stripeColor: '#ffffff',
  raceNumber: '',
  windowTint: 0.85,
  headlightColor: '#ffffff',
  underglowColor: '#00f0ff',
  underglowEnabled: false,
  exhaustStyle: 'dual',
  upgrades: {
    engine: 0,
    tires: 0,
    brakes: 0,
    nitro: 0
  }
};

export function sanitizeHexColor(value, fallback = '#00f0ff') {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim()) ? value.trim().toLowerCase() : fallback;
}

export function sanitizeCustomization(raw = {}, baseCar = CAR_CATALOG[0]) {
  const clampLvl = (v) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return 0;
    return Math.max(0, Math.min(5, Math.round(n)));
  };
  const upgrades = raw && typeof raw.upgrades === 'object' && raw.upgrades !== null ? raw.upgrades : {};
  // Balanced multiplayer budget: max 12 upgrade points total across the 4 tracks
  let engine = clampLvl(upgrades.engine);
  let tires = clampLvl(upgrades.tires);
  let brakes = clampLvl(upgrades.brakes);
  let nitro = clampLvl(upgrades.nitro);
  let total = engine + tires + brakes + nitro;
  if (total > 12) {
    const scale = 12 / total;
    engine = Math.floor(engine * scale);
    tires = Math.floor(tires * scale);
    brakes = Math.floor(brakes * scale);
    nitro = Math.floor(nitro * scale);
  }

  return {
    color: sanitizeHexColor(raw?.color, baseCar.color),
    secondaryColor: sanitizeHexColor(raw?.secondaryColor, baseCar.secondaryColor),
    finish: FINISH_TYPES.includes(raw?.finish) ? raw.finish : DEFAULT_CUSTOMIZATION.finish,
    carbonDetails: raw?.carbonDetails !== false,
    wheelStyle: WHEEL_STYLES.includes(raw?.wheelStyle) ? raw.wheelStyle : DEFAULT_CUSTOMIZATION.wheelStyle,
    rimColor: sanitizeHexColor(raw?.rimColor, DEFAULT_CUSTOMIZATION.rimColor),
    spoiler: SPOILER_STYLES.includes(raw?.spoiler) ? raw.spoiler : DEFAULT_CUSTOMIZATION.spoiler,
    stripes: !!raw?.stripes,
    stripeColor: sanitizeHexColor(raw?.stripeColor, DEFAULT_CUSTOMIZATION.stripeColor),
    raceNumber: typeof raw?.raceNumber === 'string' ? raw.raceNumber.replace(/[^0-9A-Z]/gi, '').slice(0, 3).toUpperCase() : '',
    windowTint: Math.max(0.35, Math.min(0.98, Number.isFinite(Number(raw?.windowTint)) ? Number(raw.windowTint) : 0.85)),
    headlightColor: sanitizeHexColor(raw?.headlightColor, '#ffffff'),
    underglowColor: sanitizeHexColor(raw?.underglowColor, '#00f0ff'),
    underglowEnabled: !!raw?.underglowEnabled,
    exhaustStyle: EXHAUST_STYLES.includes(raw?.exhaustStyle) ? raw.exhaustStyle : 'dual',
    upgrades: { engine, tires, brakes, nitro }
  };
}

/**
 * Compute balanced physical handling parameters for a vehicle + upgrades.
 * Upgrades give meaningful feel while capping total delta to preserve fair multiplayer.
 */
export function computeVehicleStats(car, upgrades = {}) {
  const base = car || CAR_CATALOG[0];
  const eng = Math.max(0, Math.min(5, Number(upgrades?.engine) || 0));
  const tir = Math.max(0, Math.min(5, Number(upgrades?.tires) || 0));
  const brk = Math.max(0, Math.min(5, Number(upgrades?.brakes) || 0));
  const nit = Math.max(0, Math.min(5, Number(upgrades?.nitro) || 0));

  return {
    topSpeedMs: (base.topSpeedMs || 63) + eng * 0.65,
    accelRate: (base.accelRate || 31) + eng * 0.55 + tir * 0.25,
    brakeRate: 48 + brk * 2.1,
    grip: (base.grip || 1.0) + tir * 0.028,
    nitroBoostSpeed: 22 + nit * 1.1,
    nitroBurnRate: Math.max(0.24, 0.35 - nit * 0.018),
    displaySpeed: Math.min(100, (base.speed || 94) + Math.round(eng * 0.6)),
    displayAccel: Math.min(100, (base.accel || 94) + Math.round(eng * 0.4 + tir * 0.3)),
    displayHandling: Math.min(100, (base.handling || 94) + Math.round(tir * 0.6)),
    displayBraking: Math.min(100, (base.braking || 92) + Math.round(brk * 1.0)),
    displayNitro: Math.min(100, (base.nitro || 92) + Math.round(nit * 1.2))
  };
}

export const RACE_MODES = [
  { id: 'QUICK_RACE', name: 'Quick Race', desc: 'Jump straight onto the grid', defaultLaps: 1 },
  { id: 'MULTIPLAYER', name: 'Online Multiplayer', desc: 'Real-time 8-player room over internet', defaultLaps: 1 },
  { id: 'PRIVATE_ROOM', name: 'Private Room', desc: 'Invite-only code or password room', defaultLaps: 2 },
  { id: 'TIME_TRIAL', name: 'Time Trial', desc: 'Solo run against your best lap', defaultLaps: 2 },
  { id: 'AI_RACE', name: 'Single-Player AI', desc: 'Race against AI challengers', defaultLaps: 1 },
  { id: 'ELIMINATION', name: 'Elimination Race', desc: 'High stakes — avoid damage or get knocked out', defaultLaps: 2 },
  { id: 'DRIFT', name: 'Drift Challenge', desc: 'Chain drifts for bonus nitro and score', defaultLaps: 1 },
  { id: 'EXPO', name: 'Technology Expo Mode', desc: 'Continuous auto-loop heats with QR joining', defaultLaps: 1 }
];
