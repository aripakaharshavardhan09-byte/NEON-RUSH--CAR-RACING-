/**
 * NEON RUSH ARENA 2.0 — Independent 3D Online Player Racing Client
 * Every player renders and drives their own car in full 3D from any location,
 * synchronized strictly against the server-authoritative `race:server_snapshot`.
 */
import * as THREE from 'three';
import { io } from 'socket.io-client';
import { Track } from './game/Track.js';
import { Environment } from './game/Environment.js';
import { Car } from './game/Car.js';
import { AudioEngine } from './game/AudioEngine.js';
import { Minimap } from './ui/Minimap.js';
import { CAR_CATALOG, TRACK_CATALOG } from './game/carCatalog.js';

const $ = (id) => document.getElementById(id);

const canvas = $('race-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 1400);
camera.position.set(0, 12, -175);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const audio = new AudioEngine();
const minimap = new Minimap($('race-minimap'));

let activeTrackId = 'GRAND_PRIX';
let activeWeather = 'CLEAR';
let activeTimeOfDay = null;
let track = new Track(scene, activeTrackId);
let env = new Environment(scene, track, activeTrackId);
minimap.setTrack(track);

function loadTrack(trackId, weather = 'CLEAR', timeOfDay = null) {
  if (trackId === activeTrackId && weather === activeWeather && timeOfDay === activeTimeOfDay) return;
  activeTrackId = trackId;
  activeWeather = weather;
  activeTimeOfDay = timeOfDay;
  track.destroy();
  env.destroy();
  track = new Track(scene, trackId);
  env = new Environment(scene, track, trackId, { weather, timeOfDay });
  minimap.setTrack(track);
}

// Populate selectors
CAR_CATALOG.forEach((c, idx) => {
  const opt = document.createElement('option');
  opt.value = String(idx);
  opt.textContent = `${c.name} (${c.type})`;
  $('r-car').appendChild(opt);
});
TRACK_CATALOG.forEach((t) => {
  const opt = document.createElement('option');
  opt.value = t.id;
  opt.textContent = `${t.shortName} (${t.lengthKm})`;
  $('r-track').appendChild(opt);
});

const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('room')) $('r-code').value = urlParams.get('room').toUpperCase();
$('r-name').value = localStorage.getItem('neon_racer_name') || '';

function applyGraphics(preset) {
  const dpr = window.devicePixelRatio || 1;
  if (preset === 'low') {
    renderer.setPixelRatio(Math.min(dpr, 1.0));
    renderer.shadowMap.enabled = false;
  } else if (preset === 'medium') {
    renderer.setPixelRatio(Math.min(dpr, 1.25));
    renderer.shadowMap.enabled = true;
  } else if (preset === 'high') {
    renderer.setPixelRatio(Math.min(dpr, 2.0));
    renderer.shadowMap.enabled = true;
  } else {
    renderer.setPixelRatio(Math.min(dpr, 1.5));
    renderer.shadowMap.enabled = true;
  }
}
$('r-graphics').addEventListener('change', (e) => applyGraphics(e.target.value));

// Session ID & optional logged-in token
let sessionId = localStorage.getItem('neon_player_session_id');
if (!sessionId) {
  sessionId = Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => b.toString(16).padStart(2, '0')).join('');
  localStorage.setItem('neon_player_session_id', sessionId);
}

const socket = io({ transports: ['websocket', 'polling'], reconnectionAttempts: Infinity });

let myId = null;
let roomCode = null;
let isHost = false;
let racing = false;
let inputSeq = 0;
let camMode = 'CHASE'; // CHASE | HOOD | AERIAL
let pingMs = 0;
const cars = new Map(); // id -> { mesh, targetX, targetZ, targetHeading, x, z, heading, speed, steer, brake, boosting, eliminated, color, name }

const keys = { up: false, down: false, left: false, right: false, nitro: false, drift: false, reset: false };
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code) && racing) e.preventDefault();
  if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.up = true;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.down = true;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = true;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = true;
  if (e.code === 'Space') keys.nitro = true;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.drift = true;
  if (e.code === 'KeyR') keys.reset = true;
  if (e.code === 'KeyC' && racing) cycleCamera();
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'KeyW' || e.code === 'ArrowUp') keys.up = false;
  if (e.code === 'KeyS' || e.code === 'ArrowDown') keys.down = false;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') keys.left = false;
  if (e.code === 'KeyD' || e.code === 'ArrowRight') keys.right = false;
  if (e.code === 'Space') keys.nitro = false;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') keys.drift = false;
  if (e.code === 'KeyR') keys.reset = false;
});

function bindTouchBtn(id, field) {
  const el = $(id);
  if (!el) return;
  const on = (e) => { e.preventDefault(); audio.init(); keys[field] = true; };
  const off = (e) => { e.preventDefault(); keys[field] = false; };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointercancel', off);
  el.addEventListener('pointerleave', off);
}
bindTouchBtn('tc-left', 'left');
bindTouchBtn('tc-right', 'right');
bindTouchBtn('tc-gas', 'up');
bindTouchBtn('tc-brake', 'down');
bindTouchBtn('tc-nitro', 'nitro');
bindTouchBtn('tc-drift', 'drift');

function cycleCamera() {
  camMode = camMode === 'CHASE' ? 'HOOD' : (camMode === 'HOOD' ? 'AERIAL' : 'CHASE');
  $('btn-h-cam').textContent = camMode;
}
$('btn-h-cam').onclick = cycleCamera;
$('btn-h-reset').onclick = () => {
  keys.reset = true;
  setTimeout(() => { keys.reset = false; }, 120);
};
$('btn-h-leave').onclick = () => window.location.reload();

function readGamepad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  const gp = pads && pads[0];
  if (!gp) return null;
  const steer = Math.abs(gp.axes[0] || 0) > 0.12 ? gp.axes[0] : 0;
  const throttle = gp.buttons[7]?.value || 0;
  const brake = gp.buttons[6]?.value || 0;
  return {
    steer,
    throttle,
    brake,
    nitro: !!gp.buttons[0]?.pressed,
    drift: !!gp.buttons[1]?.pressed
  };
}

setInterval(() => {
  if (!racing || !myId) return;
  const gp = readGamepad();
  const input = gp && (Math.abs(gp.steer) > 0 || gp.throttle > 0 || gp.brake > 0)
    ? { ...gp, reset: keys.reset, sequence: inputSeq++ }
    : {
        steer: (keys.right ? 1 : 0) - (keys.left ? 1 : 0),
        throttle: keys.up ? 1 : 0,
        brake: keys.down ? 1 : 0,
        nitro: keys.nitro,
        drift: keys.drift,
        reset: keys.reset,
        sequence: inputSeq++
      };
  socket.volatile.emit('player:input', input);
}, 50);

// Ping clock sync
setInterval(() => {
  if (!socket.connected) return;
  const sent = performance.now();
  socket.emit('net:ping', { clientTime: Date.now() }, () => {
    pingMs = Math.round(performance.now() - sent);
    $('h-ping').textContent = `${pingMs}ms`;
  });
}, 2500);

function getSavedCustomization(carIdx) {
  try {
    const raw = localStorage.getItem('nr-garage-' + CAR_CATALOG[carIdx].id);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

async function refreshPublicRooms() {
  try {
    const res = await fetch('/api/rooms/public');
    const data = await res.json();
    const list = $('public-rooms-list');
    if (!data.rooms?.length) {
      list.innerHTML = '<div style="color:var(--muted); font-size:13px;">No open public rooms right now. Click <b>Host Solo / AI Race</b> to create one immediately!</div>';
      return;
    }
    list.innerHTML = '';
    data.rooms.forEach((r) => {
      const div = document.createElement('div');
      div.className = 'public-room';
      div.innerHTML = `<div><b>${r.code}</b> <span class="pill">${r.trackId.replaceAll('_', ' ')}</span> <span style="color:var(--muted); font-size:12px;">${r.playerCount}/${r.maxPlayers} • ${r.totalLaps}L ${r.weather}</span></div><button class="btn btn-primary" style="padding:5px 10px;">Join</button>`;
      div.querySelector('button').onclick = () => {
        $('r-code').value = r.code;
        joinExistingRoom(r.code);
      };
      list.appendChild(div);
    });
  } catch {}
}
$('btn-refresh-rooms').onclick = refreshPublicRooms;
refreshPublicRooms();

function showWaitRoom(room) {
  roomCode = room.code;
  $('room-wait-panel').classList.remove('hidden');
  $('wait-code').textContent = room.code;
  $('btn-wait-bot').classList.toggle('hidden', !isHost);
  $('btn-wait-start').classList.toggle('hidden', !isHost);
  $('wait-players').innerHTML = room.players.map((p) =>
    `<div style="display:flex; justify-content:space-between; padding:4px 0; border-bottom:1px solid rgba(148,163,184,0.14);"><span><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${p.car?.color || '#00f0ff'};margin-right:6px;"></span>${p.name}</span><span style="color:var(--muted);">${p.car?.name || ''}</span></div>`
  ).join('');
  loadTrack(room.trackId, room.weather, room.timeOfDay);
}

function joinExistingRoom(codeOverride) {
  audio.init();
  const code = (codeOverride || $('r-code').value).trim().toUpperCase();
  const name = ($('r-name').value || 'Racer').trim().slice(0, 14);
  const carIndex = Number($('r-car').value) || 0;
  const password = $('r-pass').value || '';
  if (!code) {
    $('race-status-msg').textContent = 'Enter a room code or choose a public room.';
    return;
  }
  localStorage.setItem('neon_racer_name', name);
  const customization = getSavedCustomization(carIndex);
  const authToken = localStorage.getItem('nr-auth-token') || undefined;

  socket.emit('player:join_room', { roomCode: code, name, carIndex, sessionId, password, authToken, customization }, (res) => {
    if (!res?.success) {
      $('race-status-msg').textContent = res?.error || 'Could not join room.';
      return;
    }
    myId = res.player.id;
    $('race-status-msg').textContent = `Joined room ${res.roomCode}.`;
    showWaitRoom(res.room);
  });
}

$('btn-join-online').onclick = () => joinExistingRoom();

$('btn-quick-solo').onclick = () => {
  audio.init();
  const name = ($('r-name').value || 'Racer').trim().slice(0, 14);
  const carIndex = Number($('r-car').value) || 0;
  localStorage.setItem('neon_racer_name', name);
  socket.emit('host:create_room', {
    trackId: $('r-track').value,
    totalLaps: Number($('r-laps').value) || 1,
    weather: $('r-weather').value,
    guided: $('r-assist').value === 'assisted',
    mode: 'AI_RACE',
    clientHostname: window.location.hostname
  }, (res) => {
    if (!res?.success) {
      $('race-status-msg').textContent = res?.error || 'Failed to create room.';
      return;
    }
    isHost = true;
    roomCode = res.roomCode;
    $('r-code').value = roomCode;
    joinExistingRoom(roomCode);
    setTimeout(() => {
      socket.emit('host:add_bot', { roomCode });
      socket.emit('host:add_bot', { roomCode });
      socket.emit('host:add_bot', { roomCode });
    }, 250);
  });
};

$('btn-wait-bot').onclick = () => roomCode && socket.emit('host:add_bot', { roomCode });
$('btn-wait-start').onclick = () => roomCode && socket.emit('host:start_countdown', { roomCode });
$('btn-res-lobby').onclick = () => roomCode && isHost ? socket.emit('host:new_game', { roomCode }) : window.location.reload();
$('btn-res-rematch').onclick = () => roomCode && isHost ? socket.emit('host:restart_game', { roomCode }) : $('results-overlay').classList.add('hidden');

socket.on('room:updated', (data) => {
  const room = data?.room || data;
  if (room?.code === roomCode && !racing) showWaitRoom(room);
});

socket.on('room:host_migrated', (data) => {
  if (data.hostId === socket.id) isHost = true;
  if (data.room) showWaitRoom(data.room);
});

socket.on('race:countdown_start', ({ count, trackId }) => {
  if (trackId) loadTrack(trackId, activeWeather, activeTimeOfDay);
  $('race-lobby').classList.add('hidden');
  $('race-topbar').classList.add('hidden');
  $('results-overlay').classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('countdown-el').classList.remove('hidden');
  $('countdown-el').textContent = count;
  audio.playCountdown(count);
});

socket.on('race:countdown_tick', ({ count }) => {
  $('countdown-el').textContent = count;
  audio.playCountdown(count);
});

socket.on('race:go', () => {
  racing = true;
  $('countdown-el').textContent = 'GO!';
  audio.playCountdown(0);
  setTimeout(() => $('countdown-el').classList.add('hidden'), 650);
});

socket.on('race:reset_lobby', (d) => {
  racing = false;
  $('hud').classList.add('hidden');
  $('results-overlay').classList.add('hidden');
  $('race-topbar').classList.remove('hidden');
  $('race-lobby').classList.remove('hidden');
  if (d?.room) showWaitRoom(d.room);
});

socket.on('race:complete', (data) => {
  racing = false;
  audio.playFinishFanfare();
  $('results-overlay').classList.remove('hidden');
  $('btn-res-rematch').classList.toggle('hidden', !isHost);
  $('results-body').innerHTML = (data.results || []).map((r) => `
    <tr>
      <td><b>P${r.position}</b></td>
      <td>${r.name}</td>
      <td><span class="pill ${r.finished ? 'green' : 'red'}">${r.status}</span></td>
      <td>${r.finishTime ? formatTime(r.finishTime) : '--'}</td>
    </tr>
  `).join('');
});

function formatTime(ms) {
  const s = ms / 1000;
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`;
}

socket.on('race:server_snapshot', (snap) => {
  if (!snap?.players) return;
  loadTrack(snap.trackId, snap.weather, snap.timeOfDay);
  $('h-time').textContent = formatTime(snap.raceElapsedMs || 0);

  const seen = new Set();
  for (const p of snap.players) {
    seen.add(p.id);
    let entry = cars.get(p.id);
    if (!entry) {
      const carDef = CAR_CATALOG.find((c) => c.id === p.carId) || CAR_CATALOG[0];
      const mesh = new Car(scene, {
        id: p.id,
        name: p.name,
        type: p.carType || carDef.type,
        color: p.color || carDef.color,
        secondaryColor: p.secondaryColor || carDef.secondaryColor,
        slot: p.slot
      });
      entry = {
        id: p.id,
        mesh,
        x: p.x, z: p.z, heading: p.heading,
        targetX: p.x, targetZ: p.z, targetHeading: p.heading,
        speed: p.speed, steer: p.steer, brake: p.brake,
        boosting: p.boosting, eliminated: p.eliminated,
        position: p.position, health: p.health,
        color: p.color, isMe: p.id === myId
      };
      cars.set(p.id, entry);
    } else {
      entry.targetX = p.x;
      entry.targetZ = p.z;
      entry.targetHeading = p.heading;
      entry.speed = p.speed;
      entry.steer = p.steer;
      entry.brake = p.brake;
      entry.boosting = p.boosting;
      entry.eliminated = p.eliminated;
      entry.position = p.position;
      entry.health = p.health;
    }

    if (p.id === myId) {
      $('h-pos').textContent = p.position;
      $('h-total').textContent = snap.players.length;
      $('h-lap').textContent = `${Math.min(p.lap, snap.totalLaps)}/${snap.totalLaps}`;
      $('h-hp').textContent = `${p.health}%`;
      $('h-hp').style.color = p.health <= 30 ? '#ef4444' : (p.health <= 60 ? '#facc15' : '#22c55e');
      $('h-speed').textContent = Math.round(Math.abs(p.speed) * 3.6);
      $('h-gear').textContent = p.gear;
      $('h-rpm').textContent = p.rpm;
      $('h-nitro-bar').style.width = `${p.nitro}%`;
      $('wrong-way-banner').classList.toggle('hidden', !p.wrongWay);
      audio.updateEngineSound(p.id, Math.abs(p.speed) / 60, true, keys.up ? 1 : 0.2, keys.down ? 1 : 0);
    }
  }
  for (const [id, entry] of cars.entries()) {
    if (!seen.has(id)) {
      entry.mesh.destroy();
      cars.delete(id);
    }
  }
});

let lastFrame = performance.now();
let fpsAcc = 0;
let fpsFrames = 0;
const camPos = new THREE.Vector3(0, 14, -180);
const camLook = new THREE.Vector3(0, 1.5, -140);

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min(0.08, (now - lastFrame) / 1000);
  lastFrame = now;

  fpsAcc += dt;
  fpsFrames++;
  if (fpsAcc >= 0.5) {
    $('h-fps').textContent = Math.round(fpsFrames / fpsAcc);
    fpsAcc = 0;
    fpsFrames = 0;
  }

  const blend = 1 - Math.exp(-dt * 14);
  let myEntry = null;
  const minimapList = [];

  for (const c of cars.values()) {
    // Smooth interpolation between 15Hz authoritative snapshots
    c.x += (c.targetX - c.x) * blend;
    c.z += (c.targetZ - c.z) * blend;
    let diff = c.targetHeading - c.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    c.heading += diff * blend;

    c.mesh.update({
      position: new THREE.Vector3(c.x, 0.35, c.z),
      rotation: c.heading,
      speed: c.speed,
      steer: c.steer,
      throttle: c.speed > 1 ? 1 : 0,
      brake: c.brake,
      isBoosting: c.boosting,
      eliminated: c.eliminated,
      health: c.health
    }, dt, c.position);

    minimapList.push({ x: c.x, z: c.z, color: c.color, isMe: c.isMe });
    if (c.isMe) myEntry = c;
  }

  if (myEntry) {
    const fx = Math.sin(myEntry.heading);
    const fz = Math.cos(myEntry.heading);
    if (camMode === 'HOOD') {
      camPos.set(myEntry.x + fx * 0.6, 1.55, myEntry.z + fz * 0.6);
      camLook.set(myEntry.x + fx * 24, 1.2, myEntry.z + fz * 24);
    } else if (camMode === 'AERIAL') {
      camPos.lerp(new THREE.Vector3(myEntry.x - fx * 18, 22, myEntry.z - fz * 18), 1 - Math.exp(-dt * 5));
      camLook.lerp(new THREE.Vector3(myEntry.x + fx * 4, 1, myEntry.z + fz * 4), 1 - Math.exp(-dt * 6));
    } else {
      const ideal = new THREE.Vector3(myEntry.x - fx * 9.5, 3.6, myEntry.z - fz * 9.5);
      camPos.lerp(ideal, 1 - Math.exp(-dt * 10));
      camLook.lerp(new THREE.Vector3(myEntry.x + fx * 7, 1.4, myEntry.z + fz * 7), 1 - Math.exp(-dt * 12));
    }
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    minimap.render(minimapList);
  } else {
    const t = now * 0.0002;
    camera.position.set(Math.sin(t) * 32, 16, -185 + Math.cos(t) * 18);
    camera.lookAt(0, 1, -140);
  }

  env.update(now * 0.001);
  renderer.render(scene, camera);
}
requestAnimationFrame(animate);
