/**
 * NEON RUSH ARENA 2.0 — Shared Track Catalog & Geometry Module
 * Pure JavaScript (zero DOM / Three.js dependencies) so the server-authoritative
 * physics engine and the Three.js 3D renderer share identical circuit geometry,
 * checkpoints, barriers, starting grids, and lap progress math.
 */

export const TRACK_IDS = [
  'GRAND_PRIX',
  'COASTAL',
  'ALPHA_RACING',
  'MOUNTAIN',
  'DESERT',
  'NIGHT_CHAMP'
];

export const TRACK_CATALOG = [
  {
    id: 'GRAND_PRIX',
    name: 'Professional Grand Prix Circuit',
    shortName: 'Indian Pro GP',
    subtitle: 'Championship Circuit',
    tag: 'PRO GP',
    desc: 'High-speed European-style Grand Prix circuit with a 300m start straight, manicured turf runoffs, FIA curbs, and sweeping corners.',
    lengthKm: '3.8 KM',
    corners: '14 TURNS',
    theme: 'DAYLIGHT',
    defaultTimeOfDay: 'DAY',
    surfaceGrip: 1.0,
    roadWidth: 24,
    points: [
      { x: 0, z: -220 },
      { x: 0, z: -180 },
      { x: 0, z: -150 },
      { x: 0, z: -120 },
      { x: 0, z: 0 },
      { x: 0, z: 80 },
      { x: 30, z: 150 },
      { x: 85, z: 195 },
      { x: 155, z: 180 },
      { x: 215, z: 120 },
      { x: 190, z: 40 },
      { x: 225, z: -40 },
      { x: 200, z: -135 },
      { x: 150, z: -210 },
      { x: 85, z: -260 },
      { x: 35, z: -280 },
      { x: 0, z: -270 },
      { x: 0, z: -245 }
    ]
  },
  {
    id: 'COASTAL',
    name: 'Coastal Ocean Circuit',
    shortName: 'Coastal Express',
    subtitle: 'Marine Drive Highway',
    tag: 'SCENIC COAST',
    desc: 'Seaside speedway along an azure ocean with golden sunset lighting, palm runoffs, and flowing high-speed coastal bends.',
    lengthKm: '4.2 KM',
    corners: '11 TURNS',
    theme: 'SUNSET',
    defaultTimeOfDay: 'SUNSET',
    surfaceGrip: 0.96,
    roadWidth: 21,
    points: [
      { x: 0, z: -220 },
      { x: 0, z: -180 },
      { x: 0, z: -150 },
      { x: 0, z: -120 },
      { x: 0, z: 0 },
      { x: 0, z: 80 },
      { x: 22, z: 140 },
      { x: 60, z: 185 },
      { x: 115, z: 195 },
      { x: 165, z: 160 },
      { x: 180, z: 95 },
      { x: 150, z: 30 },
      { x: 175, z: -45 },
      { x: 155, z: -125 },
      { x: 110, z: -180 },
      { x: 55, z: -235 },
      { x: 15, z: -265 },
      { x: 0, z: -260 },
      { x: 0, z: -240 }
    ]
  },
  {
    id: 'ALPHA_RACING',
    name: 'Futuristic City Circuit',
    shortName: 'Alpha City Arena',
    subtitle: 'Neon Urban Grand Prix',
    tag: 'CITY PRO',
    desc: 'Championship city arena with illuminated apex kerbs, stadium floodlights, glass towers, and technical S-bend chicanes.',
    lengthKm: '4.5 KM',
    corners: '16 TURNS',
    theme: 'DUSK',
    defaultTimeOfDay: 'DUSK',
    surfaceGrip: 1.02,
    roadWidth: 19.5,
    points: [
      { x: 0, z: -220 },
      { x: 0, z: -180 },
      { x: 0, z: -150 },
      { x: 0, z: -120 },
      { x: 0, z: 0 },
      { x: 0, z: 80 },
      { x: 30, z: 130 },
      { x: 75, z: 155 },
      { x: 120, z: 135 },
      { x: 145, z: 75 },
      { x: 105, z: 15 },
      { x: 135, z: -50 },
      { x: 140, z: -120 },
      { x: 100, z: -170 },
      { x: 50, z: -220 },
      { x: 15, z: -260 },
      { x: 0, z: -260 },
      { x: 0, z: -240 }
    ]
  },
  {
    id: 'MOUNTAIN',
    name: 'Mountain Racing Circuit',
    shortName: 'Alpine Ridge',
    subtitle: 'High-Altitude Switchbacks',
    tag: 'ALPINE',
    desc: 'Sweeping mountain pass with dramatic hairpins, pine forests, rocky cliff faces, and demanding braking zones.',
    lengthKm: '4.6 KM',
    corners: '15 TURNS',
    theme: 'ALPINE',
    defaultTimeOfDay: 'DAY',
    surfaceGrip: 0.94,
    roadWidth: 20,
    points: [
      { x: 0, z: -220 },
      { x: 0, z: -180 },
      { x: 0, z: -150 },
      { x: 0, z: -120 },
      { x: 0, z: 0 },
      { x: 0, z: 70 },
      { x: 35, z: 130 },
      { x: 95, z: 155 },
      { x: 155, z: 125 },
      { x: 175, z: 60 },
      { x: 130, z: 0 },
      { x: 185, z: -65 },
      { x: 180, z: -145 },
      { x: 125, z: -215 },
      { x: 60, z: -255 },
      { x: 18, z: -268 },
      { x: 0, z: -260 },
      { x: 0, z: -240 }
    ]
  },
  {
    id: 'DESERT',
    name: 'Desert Speed Circuit',
    shortName: 'Canyon Velocity',
    subtitle: 'Red-Rock Endurance Loop',
    tag: 'DESERT',
    desc: 'Blistering desert straightaways framed by red-rock mesas, wide apex runoff aprons, and flat-out parabolic bends.',
    lengthKm: '4.9 KM',
    corners: '10 TURNS',
    theme: 'DESERT',
    defaultTimeOfDay: 'DAY',
    surfaceGrip: 0.92,
    roadWidth: 23,
    points: [
      { x: 0, z: -220 },
      { x: 0, z: -180 },
      { x: 0, z: -150 },
      { x: 0, z: -120 },
      { x: 0, z: 15 },
      { x: 0, z: 110 },
      { x: 40, z: 195 },
      { x: 125, z: 225 },
      { x: 215, z: 175 },
      { x: 245, z: 65 },
      { x: 235, z: -65 },
      { x: 205, z: -170 },
      { x: 130, z: -250 },
      { x: 45, z: -285 },
      { x: 0, z: -272 },
      { x: 0, z: -245 }
    ]
  },
  {
    id: 'NIGHT_CHAMP',
    name: 'Night Championship Circuit',
    shortName: 'Midnight Grand Prix',
    subtitle: 'Floodlit World Finals',
    tag: 'FINALS',
    desc: 'Under-lights grand finale circuit combining high-speed straights, dual hairpins, and luminous kerbs built for spectacle.',
    lengthKm: '4.4 KM',
    corners: '14 TURNS',
    theme: 'NIGHT',
    defaultTimeOfDay: 'NIGHT',
    surfaceGrip: 0.98,
    roadWidth: 22,
    points: [
      { x: 0, z: -220 },
      { x: 0, z: -180 },
      { x: 0, z: -150 },
      { x: 0, z: -120 },
      { x: 0, z: 0 },
      { x: 0, z: 85 },
      { x: 35, z: 155 },
      { x: 98, z: 185 },
      { x: 165, z: 155 },
      { x: 195, z: 90 },
      { x: 150, z: 25 },
      { x: 195, z: -50 },
      { x: 178, z: -145 },
      { x: 120, z: -220 },
      { x: 55, z: -268 },
      { x: 12, z: -270 },
      { x: 0, z: -260 },
      { x: 0, z: -242 }
    ]
  }
];

export function getTrackDef(trackId) {
  return TRACK_CATALOG.find((t) => t.id === trackId) || TRACK_CATALOG[0];
}

export function isValidTrackId(trackId) {
  return TRACK_IDS.includes(trackId);
}

/**
 * Pure-JS closed Catmull-Rom spline sampler (centripetal-like uniform spacing via arc-length table).
 */
function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * t +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * t3
  );
}

export function sampleClosedSpline(controlPoints, totalSamples = 600) {
  const n = controlPoints.length;
  const denseCount = n * 24;
  const dense = [];
  const cumLen = [0];
  for (let i = 0; i < denseCount; i++) {
    const u = (i / denseCount) * n;
    const seg = Math.floor(u) % n;
    const localT = u - Math.floor(u);
    const p0 = controlPoints[(seg - 1 + n) % n];
    const p1 = controlPoints[seg];
    const p2 = controlPoints[(seg + 1) % n];
    const p3 = controlPoints[(seg + 2) % n];
    const x = catmullRom(p0.x, p1.x, p2.x, p3.x, localT);
    const z = catmullRom(p0.z, p1.z, p2.z, p3.z, localT);
    dense.push({ x, z });
    if (i > 0) {
      const prev = dense[i - 1];
      cumLen.push(cumLen[i - 1] + Math.hypot(x - prev.x, z - prev.z));
    }
  }
  const closeDist = Math.hypot(dense[0].x - dense[denseCount - 1].x, dense[0].z - dense[denseCount - 1].z);
  const totalLength = cumLen[denseCount - 1] + closeDist;

  const points = [];
  let cursor = 0;
  for (let i = 0; i < totalSamples; i++) {
    const target = (i / totalSamples) * totalLength;
    while (cursor < denseCount - 1 && cumLen[cursor + 1] < target) cursor++;
    const nextIdx = (cursor + 1) % denseCount;
    const d0 = cumLen[cursor];
    const d1 = cursor === denseCount - 1 ? totalLength : cumLen[nextIdx];
    const alpha = d1 > d0 ? (target - d0) / (d1 - d0) : 0;
    points.push({
      x: dense[cursor].x + (dense[nextIdx].x - dense[cursor].x) * alpha,
      z: dense[cursor].z + (dense[nextIdx].z - dense[cursor].z) * alpha
    });
  }

  const tangents = [];
  const binormals = [];
  for (let i = 0; i < totalSamples; i++) {
    const prev = points[(i - 1 + totalSamples) % totalSamples];
    const next = points[(i + 1) % totalSamples];
    const tx = next.x - prev.x;
    const tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    const nx = tx / len;
    const nz = tz / len;
    tangents.push({ x: nx, z: nz });
    // Right-hand perpendicular on XZ plane (matches Three.js cross(tangent, +Y))
    binormals.push({ x: -nz, z: nx });
  }

  return { points, tangents, binormals, length: totalLength };
}

const _cache = new Map();

export function getTrackGeometry(trackId = 'GRAND_PRIX', sampleCount = 600) {
  const def = getTrackDef(trackId);
  const key = `${def.id}:${sampleCount}`;
  if (_cache.has(key)) return _cache.get(key);

  const sampled = sampleClosedSpline(def.points, sampleCount);
  const checkpointCount = 16;
  const checkpoints = [];
  for (let i = 0; i < checkpointCount; i++) {
    const idx = Math.floor((i / checkpointCount) * sampleCount);
    checkpoints.push({
      index: i,
      t: i / checkpointCount,
      x: sampled.points[idx].x,
      z: sampled.points[idx].z,
      tx: sampled.tangents[idx].x,
      tz: sampled.tangents[idx].z,
      radius: def.roadWidth * 0.98
    });
  }

  const geom = {
    ...def,
    sampleCount,
    length: sampled.length,
    barrierRadius: def.roadWidth / 2,
    points: sampled.points,
    tangents: sampled.tangents,
    binormals: sampled.binormals,
    checkpoints
  };
  _cache.set(key, geom);
  return geom;
}

export function getSpawnPositionForTrack(trackId, slot = 0) {
  const def = getTrackDef(trackId);
  const clampedSlot = Math.max(0, Math.min(7, Number(slot) || 0));
  const widthRatio = (def.roadWidth || 24) / 24.0;
  const x = (clampedSlot - 3.5) * Math.max(2.26, 2.65 * widthRatio);
  const z = -145 - clampedSlot * 8;
  return {
    x,
    y: 0.35,
    z,
    rotation: 0,
    laneOffset: -x,
    route: `LANE_${clampedSlot + 1}`
  };
}

/**
 * Find closest sample index, lateral offset, and tangent for a world XZ coordinate.
 */
export function projectOntoTrack(geom, x, z, hintIndex = -1) {
  const n = geom.sampleCount;
  let bestIdx = 0;
  let minDistSq = Infinity;

  if (hintIndex >= 0 && hintIndex < n) {
    // Search local window first to prevent jumping across nearby segments
    const window = 45;
    for (let offset = -window; offset <= window; offset++) {
      const i = (hintIndex + offset + n) % n;
      const pt = geom.points[i];
      const dx = pt.x - x;
      const dz = pt.z - z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minDistSq) {
        minDistSq = dSq;
        bestIdx = i;
      }
    }
    // Fallback to global search only if car is very far (> 35m) from window
    if (minDistSq <= 1225) {
      return buildProjection(geom, x, z, bestIdx, Math.sqrt(minDistSq));
    }
  }

  for (let i = 0; i < n; i++) {
    const pt = geom.points[i];
    const dx = pt.x - x;
    const dz = pt.z - z;
    const dSq = dx * dx + dz * dz;
    if (dSq < minDistSq) {
      minDistSq = dSq;
      bestIdx = i;
    }
  }
  return buildProjection(geom, x, z, bestIdx, Math.sqrt(minDistSq));
}

function buildProjection(geom, x, z, idx, dist) {
  const pt = geom.points[idx];
  const tan = geom.tangents[idx];
  const bin = geom.binormals[idx];
  const lateral = (x - pt.x) * bin.x + (z - pt.z) * bin.z;
  return {
    idx,
    t: idx / geom.sampleCount,
    point: pt,
    tangent: tan,
    binormal: bin,
    lateral,
    distance: dist
  };
}

/**
 * Automated geometry validation for QA: checks self-intersections, spawn separation,
 * lap closure, and road clearance.
 */
function segmentsIntersect(a, b, c, d) {
  const cross = (p, q, r) => (q.x - p.x) * (r.z - p.z) - (q.z - p.z) * (r.x - p.x);
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

export function validateTrack(trackId) {
  const geom = getTrackGeometry(trackId, 240);
  const issues = [];
  const n = geom.sampleCount;

  // Check self-intersections between non-adjacent segments
  for (let i = 0; i < n; i++) {
    const a = geom.points[i];
    const b = geom.points[(i + 1) % n];
    for (let j = i + 4; j < n; j++) {
      if (i === 0 && j >= n - 3) continue;
      const c = geom.points[j];
      const d = geom.points[(j + 1) % n];
      if (segmentsIntersect(a, b, c, d)) {
        issues.push(`Self-intersection between segment ${i} and ${j}`);
      }
    }
  }

  // Check minimum road clearance between non-adjacent segments
  let minGap = Infinity;
  for (let i = 0; i < n; i += 2) {
    for (let j = i + 25; j < n - 25; j += 2) {
      const dist = Math.hypot(geom.points[i].x - geom.points[j].x, geom.points[i].z - geom.points[j].z);
      if (dist < minGap) minGap = dist;
    }
  }
  if (minGap < geom.roadWidth * 1.1) {
    issues.push(`Tight parallel clearance: ${minGap.toFixed(1)}m < ${(geom.roadWidth * 1.1).toFixed(1)}m`);
  }

  // Check spawn slots
  let minSpawnDist = Infinity;
  for (let s1 = 0; s1 < 8; s1++) {
    const p1 = getSpawnPositionForTrack(trackId, s1);
    const proj = projectOntoTrack(geom, p1.x, p1.z);
    if (Math.abs(proj.lateral) > geom.barrierRadius - 1.1) {
      issues.push(`Spawn slot ${s1} too close to barrier (${proj.lateral.toFixed(2)}m)`);
    }
    for (let s2 = s1 + 1; s2 < 8; s2++) {
      const p2 = getSpawnPositionForTrack(trackId, s2);
      const d = Math.hypot(p1.x - p2.x, p1.z - p2.z);
      if (d < minSpawnDist) minSpawnDist = d;
    }
  }
  if (minSpawnDist < 2.2) {
    issues.push(`Spawn slots overlap: min distance ${minSpawnDist.toFixed(2)}m`);
  }

  // Check lap closure
  const start = geom.points[0];
  const last = geom.points[n - 1];
  const closure = Math.hypot(start.x - last.x, start.z - last.z);
  const avgSeg = geom.length / n;
  if (closure > avgSeg * 2.5) {
    issues.push(`Lap closure gap too large: ${closure.toFixed(2)}m`);
  }

  return {
    trackId: geom.id,
    valid: issues.length === 0,
    length: Math.round(geom.length),
    roadWidth: geom.roadWidth,
    checkpoints: geom.checkpoints.length,
    minClearance: Math.round(minGap * 10) / 10,
    minSpawnDistance: Math.round(minSpawnDist * 100) / 100,
    issues
  };
}
