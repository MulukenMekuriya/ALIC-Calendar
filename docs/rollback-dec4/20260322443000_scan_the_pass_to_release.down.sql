-- DOWN for 20260322443000_scan_the_pass_to_release
-- Generated 4 Dec 2026 from the migration file and a snapshot of production taken
-- BEFORE it was applied. Run as one transaction:
--   supabase db query --remote --yes -f docs/rollback-dec4/20260322443000_scan_the_pass_to_release.down.sql
-- Run the down files in REVERSE order (newest first). Dropping a NEW table
-- deletes the data written to it since the release.

BEGIN;

DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'church' AND p.proname IN ('release_by_pass','release_preview_by_pass')
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE'; END LOOP;
END $d$;
ALTER TABLE church.kids_check_ins DROP CONSTRAINT IF EXISTS chk_kids_check_ins_method;
ALTER TABLE church.kids_check_ins ADD CONSTRAINT chk_kids_check_ins_method CHECK (((checkout_method IS NULL) OR (checkout_method = ANY (ARRAY['qr'::text, 'security_code'::text, 'operator_override'::text, 'system_auto'::text])))) NOT VALID;  -- as before; NOT VALID keeps rows written since

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20260322443000';
NOTIFY pgrst, 'reload schema';
COMMIT;
