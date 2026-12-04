-- DOWN for 20260322442700_budget_sms
-- Generated 4 Dec 2026 from the migration file and a snapshot of production taken
-- BEFORE it was applied. Run as one transaction:
--   supabase db query --remote --yes -f docs/rollback-dec4/20260322442700_budget_sms.down.sql
-- Run the down files in REVERSE order (newest first). Dropping a NEW table
-- deletes the data written to it since the release.

BEGIN;

DROP POLICY IF EXISTS "Kids team can view notification log" ON church.notification_log;
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'church' AND p.proname IN ('budget_sms_consent_text','budget_sms_eligible','budget_sms_not_before','budget_sms_person','my_budget_sms_status','queue_budget_sms','set_my_budget_sms_consent','sms_can_text_budget')
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE'; END LOOP;
END $d$;
-- church.kids_notification_log: put back exactly as production had it before 4 Dec
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig, pg_get_function_identity_arguments(p.oid) AS a FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'church' AND p.proname = 'kids_notification_log'
  LOOP IF r.a NOT IN ('_organization_id uuid, _from date, _to date') THEN EXECUTE 'DROP FUNCTION ' || r.sig; END IF; END LOOP;
END $d$;
CREATE OR REPLACE FUNCTION church.kids_notification_log(_organization_id uuid, _from date, _to date)
 RETURNS TABLE(created_at timestamp with time zone, kind text, recipient_name text, destination text, channel text, status text, attempts integer, error text, subject text, sent_by_name text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'church', 'public', 'extensions'
AS $function$
BEGIN
  PERFORM church.assert_kids_leader(_organization_id);
  IF _from IS NULL OR _to IS NULL OR _to < _from THEN
    RAISE EXCEPTION 'invalid_date_range';
  END IF;

  RETURN QUERY
  SELECT n.created_at, n.kind, n.recipient_name,
         coalesce(n.recipient_email, n.recipient_phone),
         n.channel, n.status, n.attempts, n.error, n.subject, n.sent_by_name
  FROM church.notification_log n
  WHERE n.organization_id = _organization_id
    AND n.created_at::DATE BETWEEN _from AND _to
  ORDER BY n.created_at DESC
  LIMIT 500;
END;
$function$;
REVOKE ALL ON FUNCTION church.kids_notification_log(_organization_id uuid, _from date, _to date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION church.kids_notification_log(_organization_id uuid, _from date, _to date) TO authenticated;
GRANT EXECUTE ON FUNCTION church.kids_notification_log(_organization_id uuid, _from date, _to date) TO service_role;
GRANT EXECUTE ON FUNCTION church.kids_notification_log(_organization_id uuid, _from date, _to date) TO postgres;
ALTER TABLE church.people DROP COLUMN IF EXISTS budget_sms_consent_at CASCADE;  -- data in this new column is lost
ALTER TABLE church.people DROP COLUMN IF EXISTS budget_sms_consent_phone CASCADE;  -- data in this new column is lost
ALTER TABLE church.sms_program DROP COLUMN IF EXISTS budget_consent_version CASCADE;  -- data in this new column is lost
ALTER TABLE church.sms_consent_events DROP COLUMN IF EXISTS program CASCADE;  -- data in this new column is lost
ALTER TABLE church.sms_consent_events DROP CONSTRAINT IF EXISTS chk_sms_consent_program;
ALTER TABLE church.sms_consent_events DROP CONSTRAINT IF EXISTS chk_sms_consent_source;
ALTER TABLE church.notification_log DROP CONSTRAINT IF EXISTS chk_notification_kind;
CREATE POLICY "Kids team can view notification log" ON church.notification_log AS PERMISSIVE FOR SELECT TO authenticated USING ((organization_id IN ( SELECT my_orgs_with_any.my_orgs_with_any
   FROM church.my_orgs_with_any(ARRAY['kids_admin'::church.module_permission, 'kids_volunteer'::church.module_permission, 'leadership_viewer'::church.module_permission]) my_orgs_with_any(my_orgs_with_any))));

-- Back to the Children SMS (442500) versions, so Children SMS keeps working if only Budget SMS is rolled back:
CREATE OR REPLACE FUNCTION church.claim_queued_notifications(_limit integer DEFAULT 50)
 RETURNS SETOF church.notification_log
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'church', 'public', 'extensions'
AS $function$
BEGIN
  -- One sender at a time. The lock makes the check below and the claim one
  -- step; a run that finds another mid-batch hands out nothing, and the next
  -- minute's run picks the rows up.
  PERFORM pg_advisory_xact_lock(hashtext('church.claim_queued_notifications'));
  IF EXISTS (SELECT 1 FROM church.notification_log n
              WHERE n.status = 'sending'
                AND n.claimed_at > now() - interval '2 minutes') THEN
    RETURN;
  END IF;

  -- A check-in, pickup or urgent classroom notice three hours late is worse
  -- than none: "Hana is checked in" on Monday morning helps nobody.
  UPDATE church.notification_log n
     SET status = 'skipped',
         error = 'not sent: more than 3 hours late, so no longer useful'
   WHERE n.status = 'queued'
     AND n.kind IN ('check_in', 'check_out', 'volunteer_message',
                    'kids_pickup_confirmation')                         -- 442500
     AND n.created_at < now() - interval '3 hours';

  UPDATE church.notification_log n                                       -- 442500
     SET status = 'skipped',
         error = 'not sent: a page more than 20 minutes late is no longer useful'
   WHERE n.status = 'queued'
     AND n.kind = 'kids_parent_page'
     AND n.created_at < now() - interval '20 minutes';

  RETURN QUERY
  WITH claimable AS (
    SELECT n.id
    FROM church.notification_log n
    WHERE n.attempts < 5
      AND (n.not_before IS NULL OR n.not_before <= now())
      AND (
        n.status = 'queued'
        OR (n.status = 'sending' AND n.claimed_at < now() - interval '5 minutes')
      )
    -- Bulk last: false sorts before true.
    ORDER BY (n.kind IN ('kids_family_message', 'kids_consent_requested')), n.created_at
    LIMIT greatest(1, least(coalesce(_limit, 50), 200))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE church.notification_log n
     SET status = 'sending',
         claimed_at = now(),
         attempts = n.attempts + 1
    FROM claimable c
   WHERE n.id = c.id
  RETURNING n.*;
END;
$function$;
CREATE OR REPLACE FUNCTION church.sms_help_text()
RETURNS TEXT
LANGUAGE sql STABLE
SET search_path = church, public
AS $$
  SELECT 'ALIC Children Ministry alerts: pickup codes and classroom messages. '
         || 'Msg & data rates may apply. Reply STOP to opt out. Help: '
         || help_web
    FROM church.sms_program WHERE id = 1
$$;
CREATE OR REPLACE FUNCTION church.sms_inbound_keyword(_from TEXT, _body TEXT)
RETURNS TABLE (action TEXT, reply TEXT, people_matched INTEGER)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public
AS $$
DECLARE
  _kw TEXT := upper(btrim(coalesce(_body, '')));
  _d TEXT := church.sms_digits10(_from);
  _act TEXT;
  _n INTEGER := 0;
  r RECORD;
BEGIN
  _act := CASE
    WHEN _kw IN ('STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT') THEN 'opted_out'
    WHEN _kw IN ('START', 'UNSTOP') THEN 'opted_in'
    WHEN _kw = 'HELP' THEN 'help'
    ELSE 'ignored' END;
  IF _act = 'ignored' OR length(_d) <> 10 THEN
    RETURN QUERY SELECT 'ignored'::TEXT, NULL::TEXT, 0; RETURN;
  END IF;

  FOR r IN SELECT p.id, p.organization_id, p.phone FROM church.people p
            WHERE church.sms_digits10(p.phone) = _d AND p.merged_into_person_id IS NULL LOOP
    IF _act = 'opted_out' THEN
      UPDATE church.people SET sms_opted_out_at = coalesce(sms_opted_out_at, now()) WHERE id = r.id;
    ELSIF _act = 'opted_in' THEN
      UPDATE church.people SET sms_opted_out_at = NULL WHERE id = r.id;
    END IF;
    INSERT INTO church.sms_consent_events (organization_id, person_id, phone, event, source, actor_name, note)
    VALUES (r.organization_id, r.id, _from, _act, 'sms_reply', 'Text reply', _kw);
    _n := _n + 1;
  END LOOP;

  IF _n = 0 THEN
    -- A number we do not know. Kept, so a STOP from it is on record.
    INSERT INTO church.sms_consent_events (phone, event, source, actor_name, note)
    VALUES (_from, _act, 'sms_reply', 'Text reply', _kw);
  END IF;

  RETURN QUERY SELECT _act, CASE WHEN _act = 'help' THEN church.sms_help_text() END, _n;
END;
$$;
ALTER TABLE church.notification_log ADD CONSTRAINT chk_notification_kind CHECK (kind = ANY (ARRAY[
  'check_in', 'check_out', 'volunteer_message', 'kids_auto_expired',
  'kids_access_granted', 'kids_late_pickup', 'kids_check_in_held',
  'kids_hold_presented', 'kids_incident_raised', 'kids_incident_to_parent',
  'kids_medical_updated', 'kids_consent_resign_needed',
  'kids_consent_resign_reminder', 'kids_consent_resign_overdue',
  'kids_consent_signed', 'kids_consent_filed', 'kids_records_due',
  'kids_consent_requested', 'kids_family_message',
  -- 20260322442500
  'kids_parent_page', 'kids_pickup_confirmation']::TEXT[])) NOT VALID;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20260322442700';
NOTIFY pgrst, 'reload schema';
COMMIT;
