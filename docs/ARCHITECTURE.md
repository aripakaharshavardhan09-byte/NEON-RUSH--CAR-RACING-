# NEON RUSH ARENA 2.0 — System Architecture

## Overview

100% free, open-source multiplayer 3D racing platform running on a single Node.js 22+ server with **zero paid services**:

- **Shared Simulation Core (`shared/`)**: Pure-JS track splines (`tracks.js`, 6 circuits) and vehicle specs/customization/balanced upgrades (`vehicles.js`, 8 classes) imported by **both** server physics and Three.js clients.
- **Authoritative Backend (`server/`)**:
  - `server.js`: Express REST APIs, Socket.IO real-time hub, multi-page static serving, security headers, rate limiting, and `/healthz` + `/readyz`.
  - `authoritativeRace.js`: 30 Hz fixed-step vehicle dynamics, ordered checkpoint anti-shortcut validation, barrier deflection, car-to-car collisions, damage/elimination, wrong-way recovery, gear/RPM, drift scoring, assisted vs. pro modes, and server-side AI bots.
  - `roomManager.js`: Isolated rooms (up to 8 players), public matchmaking, private/password-protected rooms, deterministic slots (0–7), reconnect grace, host migration.
  - `gameState.js`: Countdown, authoritative tick loop, 15 Hz compact `race:server_snapshot` broadcast, Expo Mode 15s auto-loop, race archiving.
  - `auth.js`: Salted `scrypt` password hashing, CSPRNG tokens stored as SHA-256 hashes, `timingSafeEqual`, sliding-window rate limiter.
  - `store.js`: Built-in `node:sqlite` (WAL mode) persistence with foreign keys, automatic schema creation, account sync, leaderboards, social network, reports, tournaments, and audit logs.
- **Web Clients (`client/`)**:
  - `/` (`index.html`): Host Arena & Expo Screen with QR pairing.
  - `/race` (`race.html`): Independent 3D online player client (desktop, mobile browser, touch, keyboard, gamepad).
  - `/player` (`player.html`): Wireless smartphone controller pad with touch/tilt steering and haptics.
  - `/spectator` (`spectator.html`): 16:9 OBS-compatible read-only broadcast director with auto-switching cameras, QR overlay, and sponsor tag.
  - `/garage` (`garage.html`): Interactive 3D showroom with customization, balanced upgrades, account login/register/export/delete, friends list, and global leaderboard.
  - `/admin` (`admin.html`): RBAC-protected admin dashboard (KPIs, close rooms, moderate reports, tournaments, audit logs).
- **Android Wrapper (`android/`)**: Lightweight zero-cost native Android WebView app (`in.neonrush.arena`) with immersive fullscreen, landscape lock for racing, lifecycle handling, and HTTPS-only enforcement.

## Real-Time Networking Flow

1. Client connects via Socket.IO (WebSocket primary, polling fallback) over HTTPS.
2. Client sends timestamped/sequenced `player:input` packets (`steer`, `throttle`, `brake`, `nitro`, `drift`, `reset`, `sequence`). Stale/replayed packets are dropped.
3. Server steps the authoritative simulation at **30 Hz** and broadcasts `race:server_snapshot` at **15 Hz** to all racers and read-only spectators.
4. Clients interpolate smoothly between snapshots with exponential damping at 60 FPS and measure RTT via `net:ping`.
5. Legacy `host:update_progress` and `host:eliminate_player` events are intentionally ignored so clients cannot forge wins, lap times, or eliminations.
