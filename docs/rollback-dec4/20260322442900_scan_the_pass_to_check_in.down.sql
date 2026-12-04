-- DOWN for 20260322442900_scan_the_pass_to_check_in
-- Generated 4 Dec 2026 from the migration file and a snapshot of production taken
-- BEFORE it was applied. Run as one transaction:
--   supabase db query --remote --yes -f docs/rollback-dec4/20260322442900_scan_the_pass_to_check_in.down.sql
-- Run the down files in REVERSE order (newest first). Dropping a NEW table
-- deletes the data written to it since the release.

BEGIN;

DROP TRIGGER IF EXISTS kids_consume_pre_check_in ON church.kids_check_ins;
DROP TABLE IF EXISTS church.kids_pre_check_ins CASCADE;
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'church' AND p.proname IN ('kids_consume_pre_check_in','kids_pass_allergy_label','kids_pass_child_stops','kids_pass_kiosk_station','kids_pre_checked_allergy_ok','kiosk_check_in_by_pass','kiosk_scan_pass','my_kids_session_today','my_pre_check_in_children','my_set_pre_check_in')
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE'; END LOOP;
END $d$;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20260322442900';
NOTIFY pgrst, 'reload schema';
COMMIT;
