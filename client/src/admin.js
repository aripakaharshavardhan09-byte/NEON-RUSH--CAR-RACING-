/**
 * NEON RUSH ARENA 2.0 — Protected Administrator Dashboard
 */
import { TRACK_CATALOG } from './game/carCatalog.js';

const $ = (id) => document.getElementById(id);
let token = localStorage.getItem('nr-admin-token') || '';

TRACK_CATALOG.forEach((t) => {
  const opt = document.createElement('option');
  opt.value = t.id;
  opt.textContent = t.name;
  $('t-track').appendChild(opt);
});

const headers = () => ({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` });

async function loadOverview() {
  const res = await fetch('/api/admin/overview', { headers: headers() });
  if (res.status === 401 || res.status === 403) {
    $('adm-login-card').classList.remove('hidden');
    $('adm-dashboard').classList.add('hidden');
    return;
  }
  const d = await res.json();
  $('adm-login-card').classList.add('hidden');
  $('adm-dashboard').classList.remove('hidden');

  $('k-users').textContent = d.users;
  $('k-online').textContent = d.onlinePlayers;
  $('k-rooms').textContent = d.activeRooms;
  $('k-perf').textContent = `${d.lastTickMs ?? 0}ms / ${d.memoryMb}MB`;

  $('adm-rooms').innerHTML = d.rooms.length
    ? d.rooms.map((r) => `
      <tr>
        <td><b>${r.code}</b></td>
        <td>${r.trackId}</td>
        <td><span class="pill">${r.state}</span></td>
        <td>${r.players}</td>
        <td><button class="btn btn-danger" style="padding:4px 8px;" data-close="${r.code}">Close</button></td>
      </tr>`).join('')
    : '<tr><td colspan="5" style="color:var(--muted);">No active rooms.</td></tr>';

  $('adm-rooms').querySelectorAll('[data-close]').forEach((btn) => {
    btn.onclick = async () => {
      await fetch(`/api/admin/rooms/${btn.dataset.close}/close`, { method: 'POST', headers: headers() });
      loadOverview();
    };
  });

  $('adm-reports').innerHTML = d.openReports.length
    ? d.openReports.map((rep) => `
      <tr>
        <td>${rep.target_username}</td>
        <td>${rep.reason}</td>
        <td><button class="btn btn-success" style="padding:4px 8px;" data-resolve="${rep.id}">Resolve</button></td>
      </tr>`).join('')
    : '<tr><td colspan="3" style="color:var(--muted);">No open reports.</td></tr>';

  $('adm-reports').querySelectorAll('[data-resolve]').forEach((btn) => {
    btn.onclick = async () => {
      await fetch(`/api/admin/reports/${btn.dataset.resolve}/resolve`, {
        method: 'POST', headers: headers(), body: JSON.stringify({ status: 'resolved' })
      });
      loadOverview();
    };
  });

  $('adm-tourn-list').innerHTML = d.tournaments.map((t) =>
    `<div style="padding:5px 0; border-bottom:1px solid rgba(148,163,184,0.16); display:flex; justify-content:space-between;"><span><b>${t.title}</b> (${t.track_id})</span><span class="pill green">${t.status}</span></div>`
  ).join('');

  $('adm-logs').innerHTML = d.logs.map((l) =>
    `<div style="padding:4px 0; border-bottom:1px solid rgba(148,163,184,0.12);"><span class="accent">${l.action}</span> — ${l.actor} <span style="color:var(--muted);">${new Date(l.created_at).toLocaleTimeString()}</span></div>`
  ).join('');
}

$('btn-adm-login').onclick = async () => {
  const res = await fetch('/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: $('adm-email').value, password: $('adm-pass').value })
  });
  const d = await res.json();
  if (!res.ok) { $('adm-msg').textContent = d.error || 'Login failed'; return; }
  if (d.user?.role !== 'admin') { $('adm-msg').textContent = 'This account does not have admin privileges.'; return; }
  token = d.token;
  localStorage.setItem('nr-admin-token', token);
  $('adm-msg').textContent = '';
  loadOverview();
};

$('btn-adm-refresh').onclick = loadOverview;

$('btn-create-tourn').onclick = async () => {
  await fetch('/api/tournaments', {
    method: 'POST', headers: headers(),
    body: JSON.stringify({ title: $('t-title').value || 'Arena Cup', trackId: $('t-track').value })
  });
  $('t-title').value = '';
  loadOverview();
};

loadOverview();
