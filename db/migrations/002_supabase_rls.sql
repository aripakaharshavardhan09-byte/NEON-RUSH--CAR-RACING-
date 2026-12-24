-- NEON RUSH ARENA 2.0 — Supabase Free Row-Level Security (RLS) Migration (002)
-- Run AFTER 001_init_postgres.sql on Supabase PostgreSQL.
-- Ensures authenticated users only access their own private records and prevents
-- unauthorized cross-user reads or writes via the public PostgREST anon key.

ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE auth_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicle_customizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE owned_vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE friendships ENABLE ROW LEVEL SECURITY;
ALTER TABLE player_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE player_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE leaderboard_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicle_catalog ENABLE ROW LEVEL SECURITY;
ALTER TABLE achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE tournaments ENABLE ROW LEVEL SECURITY;

-- Public read-only game catalogs and non-private leaderboard rows
CREATE POLICY "public_read_tracks" ON tracks FOR SELECT USING (TRUE);
CREATE POLICY "public_read_vehicles" ON vehicle_catalog FOR SELECT USING (TRUE);
CREATE POLICY "public_read_achievements" ON achievements FOR SELECT USING (TRUE);
CREATE POLICY "public_read_tournaments" ON tournaments FOR SELECT USING (TRUE);
CREATE POLICY "public_read_leaderboards" ON leaderboard_records FOR SELECT USING (TRUE);

-- Users: read own row or public profiles; mutate only own row (role escalation blocked)
CREATE POLICY "users_read_own_or_public" ON users
  FOR SELECT USING (id = auth.uid() OR privacy_profile = 'public');
CREATE POLICY "users_update_own" ON users
  FOR UPDATE USING (id = auth.uid())
  WITH CHECK (id = auth.uid() AND role = (SELECT role FROM users WHERE id = auth.uid()));

-- Owned vehicles, customizations, settings, achievements, notifications: owner only
CREATE POLICY "owned_vehicles_owner" ON owned_vehicles
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "customizations_owner" ON vehicle_customizations
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "settings_owner" ON user_settings
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
CREATE POLICY "user_achievements_owner" ON user_achievements
  FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "notifications_owner" ON notifications
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Friendships & blocks: participants only
CREATE POLICY "friendships_participant" ON friendships
  FOR SELECT USING (user_id = auth.uid() OR friend_id = auth.uid());
CREATE POLICY "friendships_insert_self" ON friendships
  FOR INSERT WITH CHECK (requested_by = auth.uid() AND (user_id = auth.uid() OR friend_id = auth.uid()));
CREATE POLICY "friendships_update_participant" ON friendships
  FOR UPDATE USING (user_id = auth.uid() OR friend_id = auth.uid());
CREATE POLICY "blocks_owner" ON player_blocks
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Reports: users can create reports; only service_role/admin reads or updates
CREATE POLICY "reports_insert_auth" ON player_reports
  FOR INSERT WITH CHECK (reporter_id IS NULL OR reporter_id = auth.uid());

-- auth_sessions, audit_logs: zero direct anon/authenticated access (server service_role only)
-- (No permissive policies created -> default DENY for anon & authenticated roles.)
