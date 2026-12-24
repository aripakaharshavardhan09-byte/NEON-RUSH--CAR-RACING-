# NEON RUSH ARENA 2.0 — API & Socket.IO Reference

## REST Endpoints

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/healthz` | None | Liveness probe (`status`, `uptime`). |
| `GET` | `/readyz` | None | Readiness probe (`rooms`, `activeRaces`, `lastTickMs`). |
| `GET` | `/api/info` | None | Server metadata, catalogs (6 tracks, 8 cars, modes), QR code. |
| `GET` | `/api/tracks`, `/api/vehicles`, `/api/modes` | None | Shared catalog lists. |
| `GET` | `/api/rooms/public` | None | Open public matchmaking rooms in `LOBBY`. |
| `GET` | `/api/qr?text=...` | None | Generate QR code data URL. |
| `POST` | `/api/auth/register` | None | Create account (`username`, `email`, `password` >= 8 chars). |
| `POST` | `/api/auth/login` | None | Sign in; sets HttpOnly cookie & returns Bearer token. |
| `POST` | `/api/auth/logout` | Cookie/Bearer | Revoke session token. |
| `GET` | `/api/auth/me` | User | Profile, achievements, settings. |
| `GET` | `/api/auth/me/export` | User | Export all user data as JSON. |
| `DELETE` | `/api/auth/account` | User | Permanently delete account & cascade data. |
| `PATCH` | `/api/profile` | User | Update avatar color, selected car, privacy, invites. |
| `GET`/`PUT` | `/api/settings` | User | Sync graphics, audio, control settings. |
| `GET`/`PUT` | `/api/garage`, `/api/garage/:carId` | User | Read/save vehicle customization & balanced upgrades. |
| `GET` | `/api/history`, `/api/achievements` | User | Personal race history & achievements. |
| `GET` | `/api/leaderboards?trackId=ALL` | None | Global MMR or track finish-time leaderboard. |
| `GET` | `/api/tournaments` | None | List tournaments. |
| `POST` | `/api/tournaments` | Admin | Create tournament. |
| `GET` | `/api/friends` | User | Friends & pending requests. |
| `POST` | `/api/friends/request` | User | Send friend request by username or `NR-` tag. |
| `POST` | `/api/friends/respond` | User | Accept/decline request. |
| `POST` | `/api/friends/block` | User | Block player and remove friendship. |
| `POST` | `/api/reports` | Optional | Submit player abuse report. |
| `GET` | `/api/admin/overview` | Admin | KPIs, rooms, open reports, logs, tournaments. |
| `POST` | `/api/admin/rooms/:code/close` | Admin | Force-close an abusive room. |
| `POST` | `/api/admin/reports/:id/resolve` | Admin | Mark report `resolved` or `dismissed`. |

## Socket.IO Events

- **Client → Server**: `net:ping`, `host:create_room`, `host:add_bot`, `host:update_settings`, `host:select_track`, `host:toggle_expo`, `host:start_countdown`, `host:restart_game`, `host:new_game`, `host:reset_room`, `player:join_room`, `player:input`, `spectator:join_room`.
- **Server → Client**: `room:updated`, `room:player_joined`, `room:player_reconnected`, `room:player_left`, `room:host_migrated`, `room:closed`, `race:countdown_start`, `race:countdown_tick`, `race:go`, `race:server_snapshot`, `race:player_finish`, `race:player_eliminated`, `race:complete`, `race:reset_lobby`, `driver:history`.
