-- DOWN for 20260322441800_pastoral_care_grant
-- Generated 4 Dec 2026 from the migration file and a snapshot of production taken
-- BEFORE it was applied. Run as one transaction:
--   supabase db query --remote --yes -f docs/rollback-dec4/20260322441800_pastoral_care_grant.down.sql
-- Run the down files in REVERSE order (newest first). Dropping a NEW table
-- deletes the data written to it since the release.

BEGIN;

-- The enum value 'pastoral_care' cannot be removed in Postgres; it is inert once no grant uses it:
DELETE FROM church.module_grants WHERE permission::text = 'pastoral_care';

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20260322441800';
NOTIFY pgrst, 'reload schema';
COMMIT;
