-- DOWN for 20260322442000_my_ministry_youth_true_vine_smt
-- Generated 4 Dec 2026 from the migration file and a snapshot of production taken
-- BEFORE it was applied. Run as one transaction:
--   supabase db query --remote --yes -f docs/rollback-dec4/20260322442000_my_ministry_youth_true_vine_smt.down.sql
-- Run the down files in REVERSE order (newest first). Dropping a NEW table
-- deletes the data written to it since the release.

BEGIN;

DROP VIEW IF EXISTS church.smt_serving_where CASCADE;
DROP VIEW IF EXISTS church.smt_batch_report CASCADE;
DROP TABLE IF EXISTS church.smt_follow_ups CASCADE;
DROP TABLE IF EXISTS church.smt_participants CASCADE;
DROP TABLE IF EXISTS church.smt_batches CASCADE;
DROP TABLE IF EXISTS church.ministry_members CASCADE;
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'church' AND p.proname IN ('care_add_person','ministry_care_type','ministry_impact','ministry_members_kind_check','on_ministry_team','smt_record_follow_up')
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE'; END LOOP;
END $d$;
-- church.groups.room_id existed before this release (with groups_room_id_fkey): kept.
ALTER TABLE church.groups DROP CONSTRAINT IF EXISTS fk_groups_room;
-- Rows this migration seeded into existing tables (church.group_types, church.ministry_roles) are left in place: harmless without the code.

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20260322442000';
NOTIFY pgrst, 'reload schema';
COMMIT;
