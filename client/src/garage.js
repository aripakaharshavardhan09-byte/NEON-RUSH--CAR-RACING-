/**
 * NEON RUSH ARENA 2.0 — Interactive 3D Garage, Customization & Account Sync
 */
import * as THREE from 'three';
import { Car } from './game/Car.js';
import { CAR_CATALOG, DEFAULT_CUSTOMIZATION, computeVehicleStats, sanitizeCustomization } from './game/carCatalog.js';

const $ = (id) => document.getElementById(id);

const canvas = $('garage-canvas');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x050b16);
scene.fog = new THREE.FogExp2(0x050b16, 0.02);

const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

scene.add(new THREE.AmbientLight(0xffffff, 1.1));
const key = new THREE.DirectionalLight(0xffffff, 2.2);
key.position.set(8, 12, 10);
scene.add(key);
const rim = new THREE.DirectionalLight(0x00f0ff, 1.4);
rim.position.set(-10, 6, -8);
scene.add(rim);

// Showroom turntable
const floor = new THREE.Mesh(
  new THREE.CylinderGeometry(4.4, 4.7, 0.25, 48),
  new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.75, roughness: 0.25 })
);
floor.position.y = -0.13;
scene.add(floor);
const ring = new THREE.Mesh(
  new THREE.RingGeometry(4.35, 4.46, 64),
  new THREE.MeshBasicMaterial({ color: 0x00f0ff, side: THREE.DoubleSide })
);
ring.rotation.x = -Math.PI / 2;
ring.position.y = 0.01;
scene.add(ring);

// Orbit controls (drag to inspect vehicle)
let orbitYaw = 0.7;
let orbitPitch = 0.25;
let dragging = false;
let lastX = 0;
let lastY = 0;
canvas.addEventListener('pointerdown', (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; });
window.addEventListener('pointerup', () => { dragging = false; });
window.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  orbitYaw -= (e.clientX - lastX) * 0.01;
  orbitPitch = Math.max(0.08, Math.min(0.85, orbitPitch + (e.clientY - lastY) * 0.005));
  lastX = e.clientX;
  lastY = e.clientY;
});

let selectedIndex = 0;
let carMesh = null;
let authToken = localStorage.getItem('nr-auth-token') || '';
let currentUser = null;

function storageKey(carId) {
  return 'nr-garage-' + carId;
}

function readFormConfig(baseCar) {
  return sanitizeCustomization({
    color: $('g-color').value,
    secondaryColor: $('g-secondary').value,
    finish: $('g-finish').value,
    wheelStyle: $('g-wheel-style').value,
    rimColor: $('g-rim-color').value,
    spoiler: $('g-spoiler').value,
    stripes: $('g-stripes').checked,
    stripeColor: $('g-stripe-color').value,
    raceNumber: $('g-number').value,
    windowTint: Number($('g-tint').value),
    headlightColor: $('g-headlight').value,
    underglowColor: $('g-underglow-color').value,
    underglowEnabled: $('g-underglow').checked,
    carbonDetails: $('g-carbon').checked,
    exhaustStyle: $('g-exhaust').value,
    upgrades: {
      engine: Number($('u-engine').value),
      tires: Number($('u-tires').value),
      brakes: Number($('u-brakes').value),
      nitro: Number($('u-nitro').value)
    }
  }, baseCar);
}

function applyConfigToForm(cfg) {
  $('g-color').value = cfg.color;
  $('g-secondary').value = cfg.secondaryColor;
  $('g-finish').value = cfg.finish;
  $('g-wheel-style').value = cfg.wheelStyle;
  $('g-rim-color').value = cfg.rimColor;
  $('g-spoiler').value = cfg.spoiler;
  $('g-stripes').checked = !!cfg.stripes;
  $('g-stripe-color').value = cfg.stripeColor;
  $('g-number').value = cfg.raceNumber || '';
  $('g-tint').value = cfg.windowTint;
  $('g-headlight').value = cfg.headlightColor;
  $('g-underglow-color').value = cfg.underglowColor;
  $('g-underglow').checked = !!cfg.underglowEnabled;
  $('g-carbon').checked = cfg.carbonDetails !== false;
  $('g-exhaust').value = cfg.exhaustStyle;
  $('u-engine').value = cfg.upgrades.engine;
  $('u-tires').value = cfg.upgrades.tires;
  $('u-brakes').value = cfg.upgrades.brakes;
  $('u-nitro').value = cfg.upgrades.nitro;
}

function renderCar() {
  const car = CAR_CATALOG[selectedIndex];
  const cfg = readFormConfig(car);
  if (carMesh) carMesh.destroy();
  carMesh = new Car(scene, {
    id: 'showroom',
    name: car.name,
    type: car.type,
    color: cfg.color,
    secondaryColor: cfg.secondaryColor,
    customization: cfg,
    slot: 0
  });
  if (carMesh.nameplate) carMesh.nameplate.visible = false;

  $('g-car-type').textContent = car.type;
  $('g-car-name').textContent = car.name;
  $('g-car-desc').textContent = car.desc;

  const pts = cfg.upgrades.engine + cfg.upgrades.tires + cfg.upgrades.brakes + cfg.upgrades.nitro;
  $('lbl-eng').textContent = cfg.upgrades.engine;
  $('lbl-tir').textContent = cfg.upgrades.tires;
  $('lbl-brk').textContent = cfg.upgrades.brakes;
  $('lbl-nit').textContent = cfg.upgrades.nitro;
  $('g-points').textContent = `${pts} / 12 PTS`;

  const st = computeVehicleStats(car, cfg.upgrades);
  const bars = [
    ['TOP SPEED', st.displaySpeed],
    ['ACCELERATION', st.displayAccel],
    ['HANDLING', st.displayHandling],
    ['BRAKING', st.displayBraking],
    ['NITRO', st.displayNitro]
  ];
  $('g-stats').innerHTML = bars.map(([label, val]) => `
    <div class="stat-bar">
      <div class="stat-bar-head"><span>${label}</span><span>${val}</span></div>
      <div class="stat-track"><div class="stat-fill" style="width:${val}%;"></div></div>
    </div>
  `).join('');
}

function selectVehicle(idx) {
  selectedIndex = idx;
  document.querySelectorAll('.car-chip').forEach((c, i) => c.classList.toggle('active', i === idx));
  const car = CAR_CATALOG[idx];
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(storageKey(car.id)) || 'null'); } catch {}
  const cfg = sanitizeCustomization(saved || { ...DEFAULT_CUSTOMIZATION, color: car.color, secondaryColor: car.secondaryColor }, car);
  applyConfigToForm(cfg);
  renderCar();
}

const picker = $('car-picker');
CAR_CATALOG.forEach((c, idx) => {
  const b = document.createElement('button');
  b.className = 'car-chip';
  b.textContent = c.name;
  b.onclick = () => selectVehicle(idx);
  picker.appendChild(b);
});

['g-color', 'g-secondary', 'g-rim-color', 'g-stripe-color', 'g-headlight', 'g-underglow-color', 'g-finish', 'g-wheel-style', 'g-spoiler', 'g-exhaust', 'g-number', 'g-tint', 'g-stripes', 'g-underglow', 'g-carbon', 'u-engine', 'u-tires', 'u-brakes', 'u-nitro']
  .forEach((id) => $(id).addEventListener('input', renderCar));

$('btn-reset-build').onclick = () => {
  const car = CAR_CATALOG[selectedIndex];
  localStorage.removeItem(storageKey(car.id));
  applyConfigToForm(sanitizeCustomization({ ...DEFAULT_CUSTOMIZATION, color: car.color, secondaryColor: car.secondaryColor }, car));
  renderCar();
  $('g-save-msg').textContent = 'Reset to factory spec.';
};

$('btn-save-build').onclick = async () => {
  const car = CAR_CATALOG[selectedIndex];
  const cfg = readFormConfig(car);
  localStorage.setItem(storageKey(car.id), JSON.stringify(cfg));
  if (authToken) {
    const res = await fetch(`/api/garage/${car.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify(cfg)
    });
    $('g-save-msg').textContent = res.ok ? 'Saved & synced to account!' : 'Saved locally (sign in to sync).';
  } else {
    $('g-save-msg').textContent = 'Saved locally in browser. Sign in to sync across devices.';
  }
};

// Account & Social
function authHeaders() {
  return { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` };
}

async function refreshAccount() {
  if (!authToken) {
    $('auth-guest-view').classList.remove('hidden');
    $('auth-user-view').classList.add('hidden');
    return;
  }
  const res = await fetch('/api/auth/me', { headers: authHeaders() });
  if (!res.ok) {
    authToken = '';
    localStorage.removeItem('nr-auth-token');
    $('auth-guest-view').classList.remove('hidden');
    $('auth-user-view').classList.add('hidden');
    return;
  }
  const data = await res.json();
  currentUser = data.user;
  $('auth-guest-view').classList.add('hidden');
  $('auth-user-view').classList.remove('hidden');
  $('u-summary').textContent = `${currentUser.username} (${currentUser.playerTag})`;
  $('u-stats').textContent = `Rating ${currentUser.rating} • ${currentUser.wins}W / ${currentUser.racesPlayed}R • ${currentUser.xp} XP`;
  $('btn-auth-toggle').textContent = currentUser.username;

  // Load synced garage
  const gRes = await fetch('/api/garage', { headers: authHeaders() });
  if (gRes.ok) {
    const gData = await gRes.json();
    gData.vehicles.forEach((v) => localStorage.setItem(storageKey(v.id), JSON.stringify(v.customization)));
    selectVehicle(selectedIndex);
  }

  // Load friends
  const fRes = await fetch('/api/friends', { headers: authHeaders() });
  if (fRes.ok) {
    const { friends } = await fRes.json();
    $('u-friends').innerHTML = friends.length
      ? friends.map((f) => `<div style="padding:3px 0; display:flex; justify-content:space-between;"><span>${f.username} (${f.player_tag})</span><span class="pill ${f.status === 'accepted' ? 'green' : 'gold'}">${f.status}</span></div>`).join('')
      : '<span style="color:var(--muted);">No friends added yet.</span>';
  }
}

$('btn-login').onclick = async () => {
  const res = await fetch('/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: $('a-email').value, password: $('a-pass').value })
  });
  const data = await res.json();
  if (!res.ok) { $('a-msg').textContent = data.error || 'Sign in failed.'; return; }
  authToken = data.token;
  localStorage.setItem('nr-auth-token', authToken);
  $('a-msg').textContent = 'Signed in!';
  refreshAccount();
};

$('btn-register').onclick = async () => {
  const res = await fetch('/api/auth/register', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: $('a-user').value, email: $('a-email').value, password: $('a-pass').value })
  });
  const data = await res.json();
  if (!res.ok) { $('a-msg').textContent = data.error || 'Registration failed.'; return; }
  authToken = data.token;
  localStorage.setItem('nr-auth-token', authToken);
  $('a-msg').textContent = 'Account created!';
  refreshAccount();
};

$('btn-logout').onclick = async () => {
  await fetch('/api/auth/logout', { method: 'POST', headers: authHeaders() });
  authToken = '';
  localStorage.removeItem('nr-auth-token');
  $('btn-auth-toggle').textContent = 'Account';
  refreshAccount();
};

$('btn-add-friend').onclick = async () => {
  const res = await fetch('/api/friends/request', {
    method: 'POST', headers: authHeaders(),
    body: JSON.stringify({ target: $('f-target').value })
  });
  const data = await res.json();
  $('a-msg').textContent = data.error || `Friend request: ${data.status}`;
  refreshAccount();
};

$('btn-export-data').onclick = async () => {
  const res = await fetch('/api/auth/me/export', { headers: authHeaders() });
  if (!res.ok) return;
  const blob = new Blob([JSON.stringify(await res.json(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'neon-rush-account-export.json'; a.click();
  URL.revokeObjectURL(url);
};

$('btn-delete-acct').onclick = async () => {
  if (!confirm('Permanently delete your account and all saved data?')) return;
  const res = await fetch('/api/auth/account', { method: 'DELETE', headers: authHeaders() });
  if (res.ok) {
    authToken = '';
    localStorage.removeItem('nr-auth-token');
    $('a-msg').textContent = 'Account deleted.';
    refreshAccount();
  }
};

$('btn-auth-toggle').onclick = () => $('auth-card').scrollIntoView({ behavior: 'smooth' });

async function loadLeaderboard() {
  try {
    const data = await (await fetch('/api/leaderboards?trackId=ALL&limit=10')).json();
    $('g-leaderboard').innerHTML = data.entries?.length
      ? data.entries.map((e, i) => `<div style="display:flex; justify-content:space-between; padding:4px 0; border-bottom:1px solid rgba(148,163,184,0.14);"><span>#${i + 1} ${e.driver_name}</span><span class="accent">${e.rating} MMR • ${e.wins}W</span></div>`).join('')
      : '<span style="color:var(--muted);">Register and race to appear on the leaderboard.</span>';
  } catch {}
}

selectVehicle(0);
refreshAccount();
loadLeaderboard();

function animate() {
  requestAnimationFrame(animate);
  if (!dragging) orbitYaw += 0.004;
  const radius = 6.9;
  camera.position.set(
    Math.sin(orbitYaw) * Math.cos(orbitPitch) * radius,
    1.1 + Math.sin(orbitPitch) * radius,
    Math.cos(orbitYaw) * Math.cos(orbitPitch) * radius
  );
  camera.lookAt(0, 0.75, 0);
  renderer.render(scene, camera);
}
animate();
