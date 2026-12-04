-- Budget SMS (20260322442700): what it touches beyond the Children SMS
-- prelude (../children_sms/prelude.sql, run first, then 442400 / 442500 /
-- 442600, which this migration builds on). Throwaway local postgres:15 only;
-- never production. Exact copies are marked COPY; simplified stand-ins STUB.

-- profiles.default_organization_id (production column; the Children stub
-- leaves it out).
ALTER TABLE public.profiles ADD COLUMN default_organization_id UUID;

-- COPY (20260320001600): RLS on the log and the Children Ministry's policy,
-- which 442700 re-creates without budget rows.
ALTER TABLE church.notification_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Kids team can view notification log"
  ON church.notification_log FOR SELECT TO authenticated
  USING (organization_id IN (SELECT * FROM church.my_orgs_with_any(
    ARRAY['kids_admin','kids_volunteer','leadership_viewer']::church.module_permission[])));

-- The service role reads public tables in production.
GRANT SELECT ON ALL TABLES IN SCHEMA public TO service_role;

-- COPY (assert_kids_leader, latest), so church.kids_notification_log can run.
CREATE OR REPLACE FUNCTION church.assert_kids_leader(_organization_id UUID)
RETURNS VOID LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = church, public AS $$
BEGIN
  IF _organization_id IS NULL
     OR _organization_id NOT IN (SELECT church.kids_leader_orgs()) THEN
    RAISE EXCEPTION 'not_a_kids_leader' USING ERRCODE = '42501';
  END IF;
END;
$$;
GRANT EXECUTE ON FUNCTION church.assert_kids_leader(UUID) TO authenticated;
