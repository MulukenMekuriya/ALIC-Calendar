-- DOWN for 20260322442600_children_ministry_is_grade_8_and_under
-- Generated 4 Dec 2026 from the migration file and a snapshot of production taken
-- BEFORE it was applied. Run as one transaction:
--   supabase db query --remote --yes -f docs/rollback-dec4/20260322442600_children_ministry_is_grade_8_and_under.down.sql
-- Run the down files in REVERSE order (newest first). Dropping a NEW table
-- deletes the data written to it since the release.

BEGIN;

DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'church' AND p.proname IN ('kids_ministry_fit','kids_needs_grade_list')
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE'; END LOOP;
END $d$;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20260322442600';
NOTIFY pgrst, 'reload schema';
COMMIT;
