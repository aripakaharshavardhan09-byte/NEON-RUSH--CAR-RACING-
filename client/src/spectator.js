/**
 * NEON RUSH ARENA 2.0 — Read-Only Spectator & Live Broadcast Director
 * Connects via `spectator:join_room` (no input authority).
 * Provides auto-director cinematic switching, leader chase, pack overview,
 * aerial orbit, live leaderboard, QR join overlay, sponsor banner, and podium.
 */
import * as THREE from 'three';
import { io } from 'socket.io-client';
import { Track } from './game/Track.js';
import { Environment } from './game/Environment.js';
import { Car } from './game/Car.js';
import { Minimap } from './ui/Minimap.js';
import { CAR_CATALOG } from './game/carCatalog.js';

const $ = (id) => document.getElementById(id);
const canvas = $('spec-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(56, window.innerWidth / window.innerHeight, 0.5, 1400);
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

let activeTrackId = 'GRAND_PRIX';
let activeWeather = 'CLEAR';
let track = new Track(scene, activeTrackId);
let env = new Environment(scene, track, activeTrackId);
const minimap = new Minimap($('spec-minimap'), track);

function ensureTrack(id, weather = 'CLEAR', timeOfDay = null) {
  if (id === activeTrackId && weather === activeWeather) return;
  activeTrackId = id;
  activeWeather = weather;
  track.destroy();
  env.destroy();
  track = new Track(scene, id);
  env = new Environment(scene, track, id, { weather, timeOfDay });
  minimap.setTrack(track);
}

const socket = io({ transports: ['websocket', 'polling'] });
const cars = new Map();
let directorMode = 'AUTO';
let focusId = null;
let autoPhase = 0;
let lastAutoSwitch = performance.now();

const params = new URLSearchParams(window.location.search);
if (params.get('room')) $('s-code').value = params.get('room').toUpperCase();
if (params.get('sponsor')) $('s-sponsor').value = params.get('sponsor');
const specToken = params.get('token') || undefined;

// Bounded ring buffer (180 snapshots ≈ 12 seconds at 15 Hz) for instant finish/overtake replays
const REPLAY_MAX = 180;
const replayBuffer = [];
let replaying = false;
let replayIdx = 0;

async function loadQr(code) {
  try {
    const joinUrl = `${window.location.origin}/race?room=${encodeURIComponent(code)}`;
    const r = await fetch(`/api/qr?text=${encodeURIComponent(joinUrl)}`);
    const d = await r.json();
    if (d.qrDataUrl) $('s-qr-img').src = d.qrDataUrl;
  } catch {}
}

function joinSpectator(codeOverride) {
  const code = (codeOverride || $('s-code').value).trim().toUpperCase();
  if (!code) return;
  socket.emit('spectator:join_room', { roomCode: code, token: specToken }, (res) => {
    if (!res?.success) {
      $('spec-err').textContent = res?.error || 'Room not found.';
      return;
    }
    $('spec-join').classList.add('hidden');
    $('spec-overlay').classList.remove('hidden');
    $('s-room-label').textContent = res.room.code;
    $('s-track-label').textContent = res.room.trackId.replaceAll('_', ' ');
    $('s-state-pill').textContent = res.room.state;
    const sponsor = ($('s-sponsor').value || res.room.sponsorText || '').trim();
    if (sponsor) {
      $('s-sponsor-tag').textContent = sponsor;
      $('s-sponsor-tag').classList.remove('hidden');
    }
    ensureTrack(res.room.trackId, res.room.weather, res.room.timeOfDay);
    loadQr(res.room.code);
  });
}

$('btn-spec-watch').onclick = () => joinSpectator();
$('btn-spec-list').onclick = async () => {
  try {
    const d = await (await fetch('/api/rooms/public')).json();
    $('spec-rooms').innerHTML = d.rooms?.length
      ? d.rooms.map((r) => `<button class="btn" style="margin:3px;" data-room="${r.code}">${r.code} (${r.playerCount}/${r.maxPlayers})</button>`).join('')
      : '<span style="color:var(--muted);">No live rooms found.</span>';
    $('spec-rooms').querySelectorAll('button').forEach((b) => { b.onclick = () => joinSpectator(b.dataset.room); });
  } catch {}
};

document.querySelectorAll('[data-cam]').forEach((btn) => {
  btn.onclick = () => {
    directorMode = btn.dataset.cam;
    focusId = null;
    $('s-cam-label').textContent = directorMode === 'AUTO' ? 'AUTO DIRECTOR' : directorMode;
  };
});
$('btn-s-qr').onclick = () => $('s-qr-box').classList.toggle('hidden');
$('btn-s-replay').onclick = () => {
  if (replayBuffer.length < 5) return;
  replaying = !replaying;
  replayIdx = 0;
  $('btn-s-replay').textContent = replaying ? 'Exit Replay' : 'Replay Last 12s';
  $('s-cam-label').textContent = replaying ? 'REPLAY' : directorMode;
};
$('btn-s-full').onclick = () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
  else document.exitFullscreen().catch(() => {});
};

function fmt(ms) {
  const s = ms / 1000;
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}

socket.on('race:complete', (data) => {
  $('s-state-pill').textContent = 'COMPLETE';
  $('spec-podium').classList.remove('hidden');
  $('spec-podium-list').innerHTML = (data.results || []).slice(0, 6).map((r) => `
    <div style="display:flex; justify-content:space-between; padding:7px 4px; border-bottom:1px solid rgba(148,163,184,0.2); font-size:15px;">
      <b>${r.position === 1 ? '🥇' : (r.position === 2 ? '🥈' : (r.position === 3 ? '🥉' : 'P' + r.position))} ${r.name}</b>
      <span class="accent">${r.finishTime ? fmt(r.finishTime) : r.status}</span>
    </div>
  `).join('');
});

socket.on('race:reset_lobby', () => {
  $('spec-podium').classList.add('hidden');
  $('s-state-pill').textContent = 'LOBBY';
});

function applySnapshot(snap) {
  if (!snap?.players) return;
  $('s-state-pill').textContent = replaying ? 'REPLAY' : snap.state;
  $('s-timer').textContent = fmt(snap.raceElapsedMs || 0);
  $('s-track-label').textContent = snap.trackId.replaceAll('_', ' ');
  ensureTrack(snap.trackId, snap.weather, snap.timeOfDay);
  if (snap.state === 'RACING' && !replaying) $('spec-podium').classList.add('hidden');

  const sorted = [...snap.players].sort((a, b) => a.position - b.position);
  $('s-lap-info').textContent = `LAP ${Math.min(sorted[0]?.lap || 1, snap.totalLaps)}/${snap.totalLaps}`;
  $('s-standings').innerHTML = sorted.map((p) => `
    <div class="tower-row ${focusId === p.id ? 'active' : ''}" data-pid="${p.id}">
      <span>P${p.position}</span>
      <span style="width:10px;height:10px;border-radius:50%;background:${p.color};display:inline-block;"></span>
      <span>${p.name}</span>
      <span style="color:var(--cyan);">${p.eliminated ? 'OUT' : Math.round(Math.abs(p.speed) * 3.6)}</span>
    </div>
  `).join('');
  $('s-standings').querySelectorAll('.tower-row').forEach((row) => {
    row.onclick = () => { focusId = row.dataset.pid; directorMode = 'CHASE'; $('s-cam-label').textContent = 'PLAYER TRACK'; };
  });

  const seen = new Set();
  for (const p of snap.players) {
    seen.add(p.id);
    let entry = cars.get(p.id);
    if (!entry) {
      const def = CAR_CATALOG.find((c) => c.id === p.carId) || CAR_CATALOG[0];
      const mesh = new Car(scene, { id: p.id, name: p.name, type: p.carType || def.type, color: p.color || def.color, secondaryColor: p.secondaryColor || def.secondaryColor, slot: p.slot });
      entry = { id: p.id, mesh, x: p.x, z: p.z, heading: p.heading, tx: p.x, tz: p.z, th: p.heading, speed: p.speed, steer: p.steer, brake: p.brake, boosting: p.boosting, eliminated: p.eliminated, position: p.position, health: p.health, color: p.color };
      cars.set(p.id, entry);
    } else {
      entry.tx = p.x; entry.tz = p.z; entry.th = p.heading;
      entry.speed = p.speed; entry.steer = p.steer; entry.brake = p.brake;
      entry.boosting = p.boosting; entry.eliminated = p.eliminated;
      entry.position = p.position; entry.health = p.health;
    }
  }
  for (const [id, entry] of cars.entries()) {
    if (!seen.has(id)) { entry.mesh.destroy(); cars.delete(id); }
  }
}

socket.on('race:server_snapshot', (snap) => {
  if (!snap?.players) return;
  replayBuffer.push(snap);
  if (replayBuffer.length > REPLAY_MAX) replayBuffer.shift();
  if (!replaying) applySnapshot(snap);
});

setInterval(() => {
  if (!replaying || replayBuffer.length === 0) return;
  applySnapshot(replayBuffer[replayIdx % replayBuffer.length]);
  replayIdx++;
  if (replayIdx >= replayBuffer.length) {
    replaying = false;
    $('btn-s-replay').textContent = 'Replay Last 12s';
    $('s-cam-label').textContent = directorMode;
  }
}, 66);

let last = performance.now();
const camPos = new THREE.Vector3(0, 18, -200);
const camLook = new THREE.Vector3(0, 1, -140);

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.08, (now - last) / 1000);
  last = now;
  const blend = 1 - Math.exp(-dt * 12);

  const list = [];
  for (const c of cars.values()) {
    c.x += (c.tx - c.x) * blend;
    c.z += (c.tz - c.z) * blend;
    let d = c.th - c.heading;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    c.heading += d * blend;
    c.mesh.update({ position: new THREE.Vector3(c.x, 0.35, c.z), rotation: c.heading, speed: c.speed, steer: c.steer, brake: c.brake, isBoosting: c.boosting, eliminated: c.eliminated, health: c.health }, dt, c.position);
    list.push(c);
  }
  list.sort((a, b) => a.position - b.position);

  if (directorMode === 'AUTO' && now - lastAutoSwitch > 7500) {
    lastAutoSwitch = now;
    autoPhase = (autoPhase + 1) % 3;
  }
  const activeMode = directorMode === 'AUTO' ? (['CHASE', 'PACK', 'AERIAL'][autoPhase]) : directorMode;

  if (list.length > 0) {
    const target = (focusId && cars.get(focusId)) || list[0];
    const fx = Math.sin(target.heading);
    const fz = Math.cos(target.heading);
    if (activeMode === 'PACK') {
      const cx = list.reduce((s, c) => s + c.x, 0) / list.length;
      const cz = list.reduce((s, c) => s + c.z, 0) / list.length;
      camPos.lerp(new THREE.Vector3(cx - fx * 22, 16, cz - fz * 22), 1 - Math.exp(-dt * 4));
      camLook.lerp(new THREE.Vector3(cx, 1.5, cz), 1 - Math.exp(-dt * 5));
    } else if (activeMode === 'AERIAL') {
      const t = now * 0.0005;
      camPos.lerp(new THREE.Vector3(target.x + Math.cos(t) * 28, 28, target.z + Math.sin(t) * 28), 1 - Math.exp(-dt * 4));
      camLook.lerp(new THREE.Vector3(target.x, 1, target.z), 1 - Math.exp(-dt * 6));
    } else {
      camPos.lerp(new THREE.Vector3(target.x - fx * 10.5, 4.0, target.z - fz * 10.5), 1 - Math.exp(-dt * 8));
      camLook.lerp(new THREE.Vector3(target.x + fx * 6, 1.4, target.z + fz * 6), 1 - Math.exp(-dt * 10));
    }
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    minimap.render(list.map((c) => ({ x: c.x, z: c.z, color: c.color })));
  } else {
    const t = now * 0.00025;
    camera.position.set(Math.sin(t) * 35, 16, -180 + Math.cos(t) * 18);
    camera.lookAt(0, 1, -140);
  }

  env.update(now * 0.001);
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
if (params.get('room')) joinSpectator(params.get('room'));
