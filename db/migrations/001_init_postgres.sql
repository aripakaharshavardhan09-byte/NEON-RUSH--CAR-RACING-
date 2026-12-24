-- NEON RUSH ARENA 2.0 — Production PostgreSQL Schema Migration (001)
-- Compatible with PostgreSQL 15+ (Oracle Cloud Always Free VM, Supabase Free, Neon Free).
-- Run with: psql "$DATABASE_URL" -f db/migrations/001_init_postgres.sql

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  player_tag VARCHAR(24) UNIQUE NOT NULL,
  username VARCHAR(32) UNIQUE NOT NULL,
  email VARCHAR(160) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role VARCHAR(16) NOT NULL DEFAULT 'player' CHECK (role IN ('player', 'admin')),
  avatar_color CHAR(7) NOT NULL DEFAULT '#00f0ff',
  selected_car_id VARCHAR(48) NOT NULL DEFAULT 'apex_supercar',
  privacy_profile VARCHAR(16) NOT NULL DEFAULT 'public' CHECK (privacy_profile IN ('public', 'friends', 'private')),
  allow_invites BOOLEAN NOT NULL DEFAULT TRUE,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  rating INTEGER NOT NULL DEFAULT 1000,
  xp INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  races_played INTEGER NOT NULL DEFAULT 0,
  best_lap_ms INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash CHAR(64) PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  user_agent VARCHAR(255),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);

CREATE TABLE IF NOT EXISTS tracks (
  id VARCHAR(32) PRIMARY KEY,
  name VARCHAR(96) NOT NULL,
  length_km NUMERIC(4,1) NOT NULL,
  corners INTEGER NOT NULL,
  theme VARCHAR(24) NOT NULL,
  road_width NUMERIC(4,1) NOT NULL
);

CREATE TABLE IF NOT EXISTS vehicle_catalog (
  id VARCHAR(48) PRIMARY KEY,
  vehicle_type VARCHAR(24) NOT NULL,
  name VARCHAR(64) NOT NULL,
  base_speed INTEGER NOT NULL,
  base_accel INTEGER NOT NULL,
  base_handling INTEGER NOT NULL,
  default_color CHAR(7) NOT NULL,
  secondary_color CHAR(7) NOT NULL
);

CREATE TABLE IF NOT EXISTS owned_vehicles (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  car_id VARCHAR(48) NOT NULL REFERENCES vehicle_catalog(id),
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, car_id)
);

CREATE TABLE IF NOT EXISTS vehicle_customizations (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  car_id VARCHAR(48) NOT NULL REFERENCES vehicle_catalog(id),
  config_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, car_id)
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  settings_json JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS friendships (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status VARCHAR(16) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted')),
  requested_by UUID NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, friend_id)
);

CREATE TABLE IF NOT EXISTS player_blocks (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, blocked_id)
);

CREATE TABLE IF NOT EXISTS player_reports (
  id BIGSERIAL PRIMARY KEY,
  reporter_id UUID REFERENCES users(id) ON DELETE SET NULL,
  target_username VARCHAR(32) NOT NULL,
  reason VARCHAR(64) NOT NULL,
  details TEXT,
  status VARCHAR(16) NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS race_rooms (
  code CHAR(6) PRIMARY KEY,
  host_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  track_id VARCHAR(32) NOT NULL REFERENCES tracks(id),
  mode VARCHAR(24) NOT NULL DEFAULT 'MULTIPLAYER',
  is_private BOOLEAN NOT NULL DEFAULT FALSE,
  total_laps INTEGER NOT NULL DEFAULT 1,
  max_players INTEGER NOT NULL DEFAULT 8,
  expo_mode BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS races (
  id BIGSERIAL PRIMARY KEY,
  track_id VARCHAR(32) NOT NULL,
  mode VARCHAR(24) NOT NULL DEFAULT 'MULTIPLAYER',
  started_at TIMESTAMPTZ NOT NULL,
  ended_at TIMESTAMPTZ NOT NULL,
  results JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS race_participants (
  race_id BIGINT NOT NULL REFERENCES races(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  driver_name VARCHAR(32) NOT NULL,
  car_id VARCHAR(48) NOT NULL,
  position INTEGER NOT NULL,
  finish_time_ms INTEGER,
  best_lap_ms INTEGER,
  status VARCHAR(24) NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_rp_user ON race_participants(user_id);

CREATE TABLE IF NOT EXISTS leaderboard_records (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  driver_name VARCHAR(32) NOT NULL,
  track_id VARCHAR(32) NOT NULL,
  car_id VARCHAR(48) NOT NULL,
  finish_time_ms INTEGER NOT NULL,
  best_lap_ms INTEGER,
  mode VARCHAR(24) NOT NULL DEFAULT 'MULTIPLAYER',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_lb_track_time ON leaderboard_records(track_id, finish_time_ms ASC);

CREATE TABLE IF NOT EXISTS achievements (
  id VARCHAR(48) PRIMARY KEY,
  title VARCHAR(64) NOT NULL,
  description TEXT NOT NULL,
  icon VARCHAR(16) NOT NULL,
  xp_reward INTEGER NOT NULL DEFAULT 100
);

CREATE TABLE IF NOT EXISTS user_achievements (
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id VARCHAR(48) NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, achievement_id)
);

CREATE TABLE IF NOT EXISTS tournaments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(96) NOT NULL,
  track_id VARCHAR(32) NOT NULL,
  max_players INTEGER NOT NULL DEFAULT 8,
  status VARCHAR(16) NOT NULL DEFAULT 'open',
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  starts_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor VARCHAR(64),
  action VARCHAR(64) NOT NULL,
  meta JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  id BIGSERIAL PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind VARCHAR(32) NOT NULL,
  payload JSONB NOT NULL,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
