-- DOWN for 20260322442800_parent_pickup_pass
-- Generated 4 Dec 2026 from the migration file and a snapshot of production taken
-- BEFORE it was applied. Run as one transaction:
--   supabase db query --remote --yes -f docs/rollback-dec4/20260322442800_parent_pickup_pass.down.sql
-- Run the down files in REVERSE order (newest first). Dropping a NEW table
-- deletes the data written to it since the release.

BEGIN;

DROP TABLE IF EXISTS church.kids_pickup_passes CASCADE;
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'church' AND p.proname IN ('household_pickup_pass','household_revoke_pickup_pass','kids_pass_assert_office','kids_pass_children','kids_pass_hash','kids_pass_household_may_manage','kids_pass_is_household_adult','kids_pass_issue','kids_pass_log','kids_pass_lookup','kids_pass_me','kids_pass_name','kids_pass_new_token','kids_pass_revoke','my_household_pickup_people','my_pickup_pass','office_pickup_pass_status','office_reissue_pickup_pass','office_revoke_pickup_pass')
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE'; END LOOP;
END $d$;
ALTER TABLE church.check_in_audit DROP CONSTRAINT IF EXISTS chk_check_in_audit_action;
ALTER TABLE church.check_in_audit ADD CONSTRAINT chk_check_in_audit_action CHECK ((action = ANY (ARRAY['check_in'::text, 'check_out'::text, 'transfer'::text, 'code_failed'::text, 'override'::text, 'sensitive_viewed'::text, 'restricted_pickup_attempt'::text, 'restricted_pickup_override'::text, 'pin_failed'::text, 'auto_expired'::text, 'label_reprint'::text, 'shift_opened'::text, 'shift_closed'::text, 'visitor_registered'::text, 'late_pickup_recorded'::text, 'late_pickup_notified'::text, 'late_pickup_dismissed'::text, 'hold_raised'::text, 'hold_lifted'::text, 'hold_settled'::text, 'check_in_held'::text, 'incident_raised'::text, 'incident_noted'::text, 'incident_severity_changed'::text, 'incident_reviewed'::text, 'incident_signed_off'::text, 'incident_declined'::text, 'incident_external_report'::text, 'incident_sent'::text, 'consent_signed'::text, 'consent_revoked'::text, 'consent_child_withdrawn'::text, 'consent_reviewed'::text, 'medical_updated'::text, 'consent_exception'::text, 'kiosk_search_miss'::text, 'records_purged'::text, 'legal_hold_changed'::text, 'access_log_read'::text]))) NOT VALID;  -- as before; NOT VALID keeps rows written since

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20260322442800';
NOTIFY pgrst, 'reload schema';
COMMIT;
