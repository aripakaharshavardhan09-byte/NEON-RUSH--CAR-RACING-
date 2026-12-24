# NEON RUSH ARENA 2.0 — Zero-Cost Release Status & Evidence Report

Branch: `feature/v2-free-online-racing` (original `main` and `feature/online-arena-android` preserved unchanged).

## Feature Inventory

| Area | Status | Notes |
|---|---|---|
| Shared 6-circuit geometry & validator | **Verified** | `shared/tracks.js` — 6/6 circuits pass self-intersection, clearance, spawn & closure checks |
| 8 distinct vehicles + balanced upgrades | **Verified** | `shared/vehicles.js` — 12-pt cap enforced server-side |
| Server-authoritative 30 Hz race core | **Verified** | `server/authoritativeRace.js` — checkpoints, anti-shortcut, barriers, collisions, bots, wrong-way recovery |
| Host disconnect resilience / migration | **Verified** | `test/release_gates.test.js` — 8-player race finishes after initiating host disconnects mid-race |
| Free-tier room & spectator caps | **Verified** | `MAX_ACTIVE_ROOMS` (`1` in `render.yaml`) & `MAX_SPECTATORS_PER_ROOM` (`25` in `render.yaml`) |
| Private room password & spectator token | **Verified** | `spectatorToken` required for private rooms; verified rejected without token |
| Read-only spectator director + 12s replay | **Implemented** | `client/spectator.html` + bounded 180-snapshot ring buffer + QR + sponsor tag |
| Independent 3D online racer (`/race`) | **Implemented** | Keyboard, touch, gamepad, ping/FPS HUD, graphics presets, smooth snapshot interpolation |
| 3D Garage & customization (`/garage`) | **Implemented** | Paint, finish, rims, spoiler, stripes, number, tint, underglow, exhaust, DB sync |
| Auth, SQLite persistence & RBAC admin | **Verified** | Salted `scrypt`, SHA-256 session tokens, account export/delete, reports, tournaments |
| PostgreSQL + Supabase RLS migrations | **Implemented** | `db/migrations/001_init_postgres.sql` + `002_supabase_rls.sql` (not yet applied to a live Supabase project) |
| Graceful `SIGTERM`/`SIGINT` shutdown | **Implemented** | Stops tick loop, notifies rooms, closes Socket.IO & HTTP cleanly |
| Android WebView APK CI workflow | **Implemented** | `.github/workflows/android-apk.yml` (runs free on GitHub Actions; release keystore pending owner) |
| Render Free Blueprint (`render.yaml`) | **Implemented** | `plan: free`, `region: singapore`, `MAX_ACTIVE_ROOMS=1`, zero paid add-ons |
| Public cloud deployment (Render + Supabase) | **Blocked (Auth)** | Requires owner OAuth sign-in & consent on Render Free and Supabase Free |
| Physical Android / 4G / 5G / Safari tests | **Pending** | Requires physical devices & live HTTPS deployment |
| Responsive screenshots (360×640 to 3840×2160) | **Pending** | CSS responsive rules & safe-area insets implemented; automated screenshot capture pending headless browser |

## Measured Local Verification Evidence (Node v22.24.0)

| Suite / Metric | Result |
|---|---|
| `npm run build` (all 6 Vite entrypoints) | **Passed** (`492ms`) |
| `test/authoritative_race.test.js` + `test/tracks_and_vehicles.test.js` | **6/6 Passed** (8-car lap sim in `9.1ms` CPU) |
| `test/lanes.js` (8 cars × 3 circuits) | **Passed** (min separation `2.26m–2.65m`) |
| `test/api_auth_social.test.js` | **Passed** (auth, garage sync, friends, RBAC 403, admin, password room, spectator token, account delete, HTTP 200 on all 6 routes) |
| `test/release_gates.test.js` (8 real Socket.IO clients) | **Passed** — completed after initiating host disconnected mid-race; caps, token, cross-room & stale-input checks passed |
| Local WebSocket RTT (20 samples) | **p50: `0.08 ms` \| p95: `0.18 ms`** (localhost — **not** 4G/5G latency) |
| Authoritative snapshot payload (15 Hz) | **Avg `3,930 bytes`/snapshot** (`1,020.9 KB`/client over full race, `266` snapshots) |
| Server tick time (8 active racers) | **`2.93 ms`** / `33.3 ms` budget |

## Exact Blockers for Live ₹0 Deployment

1. **Render Free**: Sign in at https://dashboard.render.com/, create a Blueprint from `feature/v2-free-online-racing` (`render.yaml`), and set `PUBLIC_ORIGIN` to the assigned `https://*.onrender.com` URL.
2. **Supabase Free**: Sign in at https://supabase.com/dashboard, create a free project in a nearby region (e.g. Mumbai/Singapore), run `db/migrations/001_init_postgres.sql` then `db/migrations/002_supabase_rls.sql`, and set `DATABASE_URL` in Render secrets (never commit it).
3. **Android APK**: Download the `NeonRush-2.0-APK` artifact from GitHub Actions (free Ubuntu runner). Generate your own private release keystore locally before distributing outside testing.
