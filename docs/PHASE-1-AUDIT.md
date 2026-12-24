# NEON RUSH ARENA 2.0 — Phase 1 audit

## Baseline

- Existing app: Vite + Three.js client, Express + Socket.IO server.
- Existing gameplay is an expo-oriented host simulation. The browser that owns the room runs the physics and submits telemetry.
- Existing car, track, mobile controller, QR, reconnect and results flows are preserved.
- `npm run build` passes after the Phase 1 networking changes.

## Implemented in this increment

- Host-only authorization for every mutating `host:*` socket event.
- Monotonic input sequence numbers from the player client; stale/replayed inputs are ignored.
- Input ownership remains bound to the currently authenticated socket mapping.
- `race:server_snapshot` is broadcast at 15 Hz to room members for independent renderers and read-only spectators.
- `spectator:join_room` subscribes to a room without entering the player map or receiving input authority.
- Host migration keeps a room alive when a host disconnects and an active player can become coordinator.
- `/healthz` and `/readyz` endpoints for deployment health checks.
- Basic security headers and production `PUBLIC_ORIGIN` CORS configuration.
- `render.yaml` and `.env.example` contain only free-plan-safe, non-secret configuration.
- An initial fixed-step server-authoritative race core advances bounded vehicle speed, heading and lap progress.
- Legacy host-reported progress is ignored; finishes and race completion originate from the server simulation.

## Verification evidence

| Check | Result |
|---|---|
| `npm run build` | Passed |
| `test/authoritative_race.test.js` | Passed |
| `test/multiplayer_flow.test.js` | Passed against server-authoritative race core |
| `test/security_boundary.test.js` | Passed |
| Server syntax checks | Passed with `OPENSSL_CONF=/dev/null` in this macOS environment |
| `test/multiplayer_flow.test.js` | Passed |
| `test_mobile_performance_and_stability.js` | Passed |
| `test_controller_layer_verification.js` | Passed |
| `test_phone_stage_flow.js` | Passed |
| Public cloud deployment | Pending owner-authorized Render/Supabase access |
| Physical Android/device and mobile-data test | Pending physical devices |

## Feature inventory

| Area | Status | Notes |
|---|---|---|
| Expo QR/controller flow | Verified | Existing test suite passes |
| Local multiplayer lifecycle | Verified | Existing integration suite passes |
| Host authorization boundary | Implemented | Needs dedicated abuse test expansion |
| Spectator read-only subscription | Implemented | Snapshot feed is available; director UI remains |
| Server-authoritative simulation | Implemented (initial gate) | Fixed-step server core exists; detailed tracks, collision and independent client rendering remain |
| Durable accounts/PostgreSQL | Planned | No provider credentials or migrations are present |
| Android APK/AAB | Planned | No Android project is present in this checkout |
| Six original tracks and realistic GLB assets | Planned | Current procedural tracks/cars remain |
| Social network/matchmaking | Planned | Not present in baseline |
| Production cloud deployment | Blocked pending authorization | No account access was assumed |

## Next release gates

1. Extend the headless fixed-step simulation with track-specific checkpoints, boundaries, collisions and finish validation.
2. Add authenticated account identity and PostgreSQL migrations without storing passwords or raw provider tokens.
3. Expand abuse/security tests for cross-room mutation, forged host events, stale inputs and invalid progress.
4. Build the independent player racing renderer against `race:server_snapshot`, then add spectator camera direction.
5. Add Capacitor/Android packaging only after the independent browser client is stable.
