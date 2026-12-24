# NEON RUSH ARENA 2.0 — Security, QA & Assets Report

## Security Review

- **Server Authority**: Legacy `host:update_progress` and `host:eliminate_player` reports are ignored. Only the server simulation advances lap progress, checkpoints, damage, elimination, and results.
- **Anti-Shortcut**: Crossing the finish line without passing ordered checkpoints (>= 75% of 16 checkpoints) does not finish the lap.
- **Authentication**: Salted `scrypt` password hashes (`node:crypto`), CSPRNG 32-byte session tokens stored only as SHA-256 hashes, `timingSafeEqual` verification, HttpOnly + SameSite=Lax cookies (`Secure` when `PUBLIC_ORIGIN` is HTTPS), and full account export/deletion.
- **RBAC**: Admin APIs (`/api/admin/*`, `POST /api/tournaments`) strictly require `role === 'admin'`. Admin accounts are bootstrapped only via env vars, never hardcoded credentials.
- **Input Validation & Rate Limits**: JSON body cap (`64kb`), sliding-window rate limits on auth/API routes, Socket.IO per-second packet/join throttling, monotonic input sequence numbers rejecting replayed packets, hex color/username sanitization, and optional password-protected private rooms.
- **HTTP Headers**: `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, `X-Frame-Options: SAMEORIGIN`, `x-powered-by` disabled.
- **Remaining Hardening Gaps Before Public Launch**: Add email verification SMTP (e.g., free tier), forgot-password email flow, optional Google OAuth, and external edge DDoS/WAF (Cloudflare Free).

## Measured Automated QA Results (Local Run — Node v22.24.0)

| Check | Result |
|---|---|
| `npm run build` (all 6 Vite entrypoints) | **Passed** (`514ms`) |
| `test/authoritative_race.test.js` (3 tests) | **Passed** (acceleration bounds, input clamping, anti-shortcut) |
| `test/tracks_and_vehicles.test.js` (3 tests) | **Passed** (6/6 tracks validated, 8 cars, balanced 12-pt upgrade cap, **8-car authoritative lap sim finished 8/8 in 9.0ms CPU**) |
| `test/lanes.js` (8 cars × 3 circuits) | **Passed** (all 8 finished; min car separation `2.26m–2.65m`) |
| `test/api_auth_social.test.js` | **Passed** (register/login, garage sync, friends, RBAC 403, admin tournament, password room, spectator, ping, account delete, all 6 HTML routes HTTP 200) |

> No universal 60 FPS or zero-latency claim is made without physical Android device & mobile-network (4G/5G) benchmarks.

## Asset & License Inventory

All 3D vehicles, tracks, environments, textures, and procedural Web Audio sounds are **100% original procedural creations** generated in TypeScript/JavaScript using Three.js (MIT License) and the Web Audio API. Zero copyrighted brand logos, proprietary 3D models, or paid asset packs are included.
