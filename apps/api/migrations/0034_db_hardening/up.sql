-- D-239 database hardening (launch audit).
--
-- 1. Our functions run with a fixed search_path (Supabase lint 0011). `extensions` holds pgcrypto on Supabase;
--    a schema that does not exist (local Postgres) is skipped by search_path.
ALTER FUNCTION uuid_v7() SET search_path = public, extensions, pg_temp;
ALTER FUNCTION set_updated_at() SET search_path = public, extensions, pg_temp;
ALTER FUNCTION ensure_monthly_partition(regclass, date) SET search_path = public, extensions, pg_temp;
ALTER FUNCTION ensure_monthly_partitions(text, integer) SET search_path = public, extensions, pg_temp;
ALTER FUNCTION ensure_monthly_partition_for(text, timestamptz) SET search_path = public, extensions, pg_temp;
ALTER FUNCTION drop_monthly_partitions_before(text, integer) SET search_path = public, extensions, pg_temp;

-- 2. Supabase's REST roles (anon, authenticated) must not write PostGIS reference data: deleting a row of
--    spatial_ref_sys would break every geography call. The API never uses these roles; they only exist on Supabase.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE spatial_ref_sys, geometry_columns, geography_columns FROM anon, authenticated;
    GRANT SELECT ON TABLE spatial_ref_sys, geometry_columns, geography_columns TO anon, authenticated;
    REVOKE EXECUTE ON FUNCTION st_estimatedextent(text, text) FROM anon, authenticated, PUBLIC;
    REVOKE EXECUTE ON FUNCTION st_estimatedextent(text, text, text) FROM anon, authenticated, PUBLIC;
    REVOKE EXECUTE ON FUNCTION st_estimatedextent(text, text, text, boolean) FROM anon, authenticated, PUBLIC;
  END IF;
END $$;

-- 3. Covering indexes for foreign keys (Supabase lint 0001), so deleting a user (account erasure), a plan or a
--    venue checks referencing rows by index instead of scanning. Partial: most of these columns are usually NULL.
--    Static taxonomy references (cities, interests, neighbourhoods, vibe tags, badges, icebreaker cards, invite
--    codes) are left out: those rows are never deleted. Registered in docs/ARCHITECTURE.md (index register).

CREATE INDEX IF NOT EXISTS challenges_reward_badge_id_fk_idx ON challenges (reward_badge_id) WHERE reward_badge_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS crews_interest_id_fk_idx ON crews (interest_id) WHERE interest_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS challenge_participants_crew_id_fk_idx ON challenge_participants (crew_id) WHERE crew_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS live_location_shares_event_id_fk_idx ON live_location_shares (event_id) WHERE event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS perk_redemptions_event_id_fk_idx ON perk_redemptions (event_id) WHERE event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS plan_proposals_event_id_fk_idx ON plan_proposals (event_id) WHERE event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS post_event_prompts_event_id_fk_idx ON post_event_prompts (event_id) WHERE event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS referral_reward_uses_event_id_fk_idx ON referral_reward_uses (event_id) WHERE event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS reliability_events_event_id_fk_idx ON reliability_events (event_id) WHERE event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS user_badges_event_id_fk_idx ON user_badges (event_id) WHERE event_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS crews_cover_media_id_fk_idx ON crews (cover_media_id) WHERE cover_media_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS events_cover_media_id_fk_idx ON events (cover_media_id) WHERE cover_media_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS lore_albums_cover_media_id_fk_idx ON lore_albums (cover_media_id) WHERE cover_media_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS verifications_media_asset_id_fk_idx ON verifications (media_asset_id) WHERE media_asset_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS user_sanctions_moderation_item_id_fk_idx ON user_sanctions (moderation_item_id) WHERE moderation_item_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS pending_pushes_notification_id_fk_idx ON pending_pushes (notification_id) WHERE notification_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS poll_votes_option_id_fk_idx ON poll_votes (option_id) WHERE option_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS referral_reward_uses_reward_id_fk_idx ON referral_reward_uses (reward_id) WHERE reward_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS referral_rewards_referral_id_fk_idx ON referral_rewards (referral_id) WHERE referral_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS payment_disputes_refund_id_fk_idx ON payment_disputes (refund_id) WHERE refund_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS payments_transfer_id_fk_idx ON payments (transfer_id) WHERE transfer_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS devices_session_id_fk_idx ON devices (session_id) WHERE session_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS activity_events_subject_user_id_fk_idx ON activity_events (subject_user_id) WHERE subject_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS admin_actions_admin_user_id_fk_idx ON admin_actions (admin_user_id) WHERE admin_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS challenges_created_by_fk_idx ON challenges (created_by) WHERE created_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS check_in_log_actor_user_id_fk_idx ON check_in_log (actor_user_id) WHERE actor_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS conversations_created_by_fk_idx ON conversations (created_by) WHERE created_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS crew_members_invited_by_fk_idx ON crew_members (invited_by) WHERE invited_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS crew_recurrence_host_user_id_fk_idx ON crew_recurrence (host_user_id) WHERE host_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS crews_created_by_fk_idx ON crews (created_by) WHERE created_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS event_check_in_flags_reviewed_by_fk_idx ON event_check_in_flags (reviewed_by) WHERE reviewed_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS event_deposits_set_by_user_id_fk_idx ON event_deposits (set_by_user_id) WHERE set_by_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS event_icebreaker_pushes_pushed_by_fk_idx ON event_icebreaker_pushes (pushed_by) WHERE pushed_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS event_invites_invited_by_fk_idx ON event_invites (invited_by) WHERE invited_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS event_invites_invitee_user_id_fk_idx ON event_invites (invitee_user_id) WHERE invitee_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS event_join_requests_decided_by_fk_idx ON event_join_requests (decided_by) WHERE decided_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS events_featured_by_fk_idx ON events (featured_by) WHERE featured_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS friendships_requester_id_fk_idx ON friendships (requester_id) WHERE requester_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS host_applications_reviewed_by_user_id_fk_idx ON host_applications (reviewed_by_user_id) WHERE reviewed_by_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS host_ratings_rater_id_fk_idx ON host_ratings (rater_id) WHERE rater_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS lore_items_removed_by_user_id_fk_idx ON lore_items (removed_by_user_id) WHERE removed_by_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS message_reactions_user_id_fk_idx ON message_reactions (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS moderation_items_resolved_by_user_id_fk_idx ON moderation_items (resolved_by_user_id) WHERE resolved_by_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS newcomer_welcomes_welcomed_by_fk_idx ON newcomer_welcomes (welcomed_by) WHERE welcomed_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS newcomer_welcomes_user_id_fk_idx ON newcomer_welcomes (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS notification_template_overrides_updated_by_fk_idx ON notification_template_overrides (updated_by) WHERE updated_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS payment_disputes_resolved_by_user_id_fk_idx ON payment_disputes (resolved_by_user_id) WHERE resolved_by_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS payment_disputes_user_id_fk_idx ON payment_disputes (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS payment_splits_host_user_id_fk_idx ON payment_splits (host_user_id) WHERE host_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS payouts_adjusted_by_user_id_fk_idx ON payouts (adjusted_by_user_id) WHERE adjusted_by_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS payouts_marked_paid_by_user_id_fk_idx ON payouts (marked_paid_by_user_id) WHERE marked_paid_by_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS poll_votes_user_id_fk_idx ON poll_votes (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS polls_creator_id_fk_idx ON polls (creator_id) WHERE creator_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS proposal_options_created_by_fk_idx ON proposal_options (created_by) WHERE created_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS ranking_weights_updated_by_fk_idx ON ranking_weights (updated_by) WHERE updated_by IS NOT NULL;
CREATE INDEX IF NOT EXISTS reconnect_pulls_from_user_id_fk_idx ON reconnect_pulls (from_user_id) WHERE from_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS rsvps_plus_one_of_fk_idx ON rsvps (plus_one_of) WHERE plus_one_of IS NOT NULL;
CREATE INDEX IF NOT EXISTS suggestion_dismissals_dismissed_user_id_fk_idx ON suggestion_dismissals (dismissed_user_id) WHERE dismissed_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS user_sanctions_lifted_by_user_id_fk_idx ON user_sanctions (lifted_by_user_id) WHERE lifted_by_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS user_sanctions_created_by_user_id_fk_idx ON user_sanctions (created_by_user_id) WHERE created_by_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS venues_created_by_user_id_fk_idx ON venues (created_by_user_id) WHERE created_by_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS verifications_reviewed_by_user_id_fk_idx ON verifications (reviewed_by_user_id) WHERE reviewed_by_user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS waitlist_offers_user_id_fk_idx ON waitlist_offers (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS check_in_log_venue_id_fk_idx ON check_in_log (venue_id) WHERE venue_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS saved_venues_venue_id_fk_idx ON saved_venues (venue_id) WHERE venue_id IS NOT NULL;

-- 4. Easy Split catch-up (D-238/D-239) scans recent captured ticket payments every minute when a vendor turned
--    active: index the capture time of gateway payments.
CREATE INDEX IF NOT EXISTS payments_captured_gateway_idx ON payments (captured_at)
  WHERE provider_order_id IS NOT NULL AND captured_at IS NOT NULL;
