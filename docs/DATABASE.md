# NEON RUSH ARENA 2.0 — Database Architecture

## Dual Free Storage Strategy

1. **Zero-Cost Default (Included)**: Built-in **Node.js SQLite (`node:sqlite`, WAL mode)** stored at `DB_PATH` (default `arena.sqlite`). Requires zero external database hosting or paid addons.
2. **Production PostgreSQL Migration**: Ready-to-run DDL in [`db/migrations/001_init_postgres.sql`](../db/migrations/001_init_postgres.sql) compatible with PostgreSQL 15+ (self-hosted free Docker container, Oracle Cloud Always Free VM, Supabase Free, or Neon Free).

## Tables

- **Legacy Preserved**: `drivers`, `races`, `entries` (guest session hash history).
- **Accounts & Security**: `users` (unique email/username/player_tag, salted `scrypt` `password_hash`, `role` `player`|`admin`, privacy flags, MMR rating, XP, wins, best lap), `auth_sessions` (SHA-256 `token_hash`, TTL expiry).
- **Garage & Preferences**: `vehicle_customizations` (JSON paint, finish, rims, spoiler, stripes, number, tint, underglow, exhaust, balanced upgrades capped at 12 pts), `user_settings`.
- **Social & Moderation**: `friendships` (`pending`/`accepted`), `player_blocks`, `player_reports`, `notifications`.
- **Competition**: `leaderboard_records` (indexed by `track_id, finish_time_ms ASC`), `achievements`, `user_achievements`, `tournaments`, `race_rooms`, `race_participants`.
- **Operations**: `audit_logs`.

## Backups & Recovery

Run `./scripts/backup.sh` manually or from cron (`0 3 * * * /path/to/scripts/backup.sh`). It safely snapshots SQLite via `.backup`, optionally dumps PostgreSQL via `pg_dump`, compresses with `gzip`, and prunes backups older than 14 days to stay inside free storage quotas.

To restore SQLite:
```sh
gunzip -c backups/arena_YYYYMMDD_HHMMSS.sqlite.gz > /data/arena.sqlite
```
To restore PostgreSQL:
```sh
gunzip -c backups/postgres_YYYYMMDD_HHMMSS.sql.gz | psql "$DATABASE_URL"
```
