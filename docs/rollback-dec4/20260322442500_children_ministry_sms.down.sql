-- DOWN for 20260322442500_children_ministry_sms
-- Generated 4 Dec 2026 from the migration file and a snapshot of production taken
-- BEFORE it was applied. Run as one transaction:
--   supabase db query --remote --yes -f docs/rollback-dec4/20260322442500_children_ministry_sms.down.sql
-- Run the down files in REVERSE order (newest first). Dropping a NEW table
-- deletes the data written to it since the release.

BEGIN;

DROP TRIGGER IF EXISTS consent_form_sms_choice ON church.consent_signatures;
DROP TRIGGER IF EXISTS kids_pickup_confirmation_sms ON church.kids_check_ins;
DROP TABLE IF EXISTS church.kids_parent_pages CASCADE;
DROP TABLE IF EXISTS church.sms_consent_events CASCADE;
DROP TABLE IF EXISTS church.sms_program CASCADE;
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'church' AND p.proname IN ('consent_form_sms_choice','kids_page_status','office_set_sms_consent','page_reason_sentence','publish_consent_form_sms_option','queue_pickup_confirmation_sms','sms_apply_consent','sms_body_page','sms_body_picked_up','sms_body_pickup_code','sms_can_text','sms_clock','sms_consent_form_option','sms_consent_status','sms_consent_text','sms_digits10','sms_go_live_blockers','sms_help_text','sms_household_recipients','sms_inbound_keyword','sms_name_list','sms_phone_display','sms_safe_name')
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE'; END LOOP;
END $d$;
-- church.claim_queued_notifications: put back exactly as production had it before 4 Dec
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig, pg_get_function_identity_arguments(p.oid) AS a FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'church' AND p.proname = 'claim_queued_notifications'
  LOOP IF r.a NOT IN ('_limit integer') THEN EXECUTE 'DROP FUNCTION ' || r.sig; END IF; END LOOP;
END $d$;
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
     AND n.kind IN ('check_in', 'check_out', 'volunteer_message')
     AND n.created_at < now() - interval '3 hours';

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
REVOKE ALL ON FUNCTION church.claim_queued_notifications(_limit integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION church.claim_queued_notifications(_limit integer) TO service_role;
GRANT EXECUTE ON FUNCTION church.claim_queued_notifications(_limit integer) TO postgres;
-- church.queue_pickup_code_sms: put back exactly as production had it before 4 Dec
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig, pg_get_function_identity_arguments(p.oid) AS a FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'church' AND p.proname = 'queue_pickup_code_sms'
  LOOP IF r.a NOT IN ('_batch_id uuid, _code text') THEN EXECUTE 'DROP FUNCTION ' || r.sig; END IF; END LOOP;
END $d$;
CREATE OR REPLACE FUNCTION church.queue_pickup_code_sms(_batch_id uuid, _code text)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'church', 'public', 'extensions'
AS $function$
DECLARE
  b church.kids_check_in_batches%ROWTYPE;
  t RECORD;
  _n INTEGER := 0;
  _children TEXT;
  _formatted TEXT;
BEGIN
  SELECT * INTO b FROM church.kids_check_in_batches WHERE id = _batch_id;
  IF NOT FOUND OR b.household_id IS NULL THEN RETURN 0; END IF;

  SELECT string_agg(ci.label_child_name, ', ' ORDER BY ci.tag_number)
    INTO _children
  FROM church.kids_check_ins ci WHERE ci.batch_id = _batch_id;

  -- Grouped the way it is printed, so the text and the slip read alike.
  _formatted := CASE WHEN length(_code) = 6
                     THEN left(_code, 3) || '-' || right(_code, 3)
                     ELSE _code END;

  FOR t IN
    SELECT p.id, coalesce(p.preferred_name, p.first_name) AS nm, p.phone
    FROM church.household_members hm
    JOIN church.people p ON p.id = hm.person_id
    WHERE hm.household_id = b.household_id
      AND hm.end_date IS NULL
      AND NOT p.is_child
      AND p.is_active
      AND p.phone IS NOT NULL
      AND btrim(p.phone) <> ''
  LOOP
    BEGIN
      INSERT INTO church.notification_log
        (organization_id, kind, channel, recipient_person_id, recipient_name,
         recipient_phone, kids_session_id, body)
      VALUES (b.organization_id, 'check_in', 'sms', t.id, t.nm, t.phone,
              b.kids_session_id,
              'ALIC Kids pickup code: ' || _formatted ||
              coalesce(' for ' || _children, '') ||
              '. Keep this — you will need it to collect.');
      _n := _n + 1;
    EXCEPTION WHEN OTHERS THEN
      -- Swallowed on purpose. See the note above: a failed text must never
      -- undo a completed check-in.
      NULL;
    END;
  END LOOP;

  RETURN _n;
END;
$function$;
REVOKE ALL ON FUNCTION church.queue_pickup_code_sms(_batch_id uuid, _code text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION church.queue_pickup_code_sms(_batch_id uuid, _code text) TO service_role;
GRANT EXECUTE ON FUNCTION church.queue_pickup_code_sms(_batch_id uuid, _code text) TO postgres;
-- church.send_parent_message: put back exactly as production had it before 4 Dec
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig, pg_get_function_identity_arguments(p.oid) AS a FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'church' AND p.proname = 'send_parent_message'
  LOOP IF r.a NOT IN ('_check_in_id uuid, _message text, _shift_token text') THEN EXECUTE 'DROP FUNCTION ' || r.sig; END IF; END LOOP;
END $d$;
CREATE OR REPLACE FUNCTION church.send_parent_message(_check_in_id uuid, _message text, _shift_token text DEFAULT NULL::text)
 RETURNS TABLE(recipient_name text, channel text, destination text, status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'church', 'public', 'extensions'
AS $function$
DECLARE
  a church.resolved_actor;
  ci church.kids_check_ins%ROWTYPE;
  _queued INTEGER;
BEGIN
  a := church.resolve_actor(_shift_token);
  IF NOT a.can_check_in THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;

  IF coalesce(btrim(_message), '') = '' THEN
    RAISE EXCEPTION 'message_required';
  END IF;

  -- Qualified: `status` is also an output column of this function.
  SELECT * INTO ci FROM church.kids_check_ins k
   WHERE k.id = _check_in_id
     AND k.organization_id = a.organization_id
     AND k.status = 'checked_in';
  IF NOT FOUND THEN RAISE EXCEPTION 'check_in_not_active'; END IF;

  _queued := church.queue_child_notification(
    'volunteer_message', _check_in_id,
    btrim(_message),
    -- Where to go, in the subject: it is what a parent reads on a lock screen
    -- in the middle of a service.
    format('Please come to %s', coalesce(ci.label_room_name, 'the Children''s Ministry')),
    'email', a.person_id, a.actor_name);

  INSERT INTO church.check_in_audit (
    organization_id, action, outcome, check_in_id, child_person_id,
    station_id, volunteer_id, actor_auth_user_id, actor_name, detail)
  VALUES (
    a.organization_id, 'sensitive_viewed',
    CASE WHEN _queued > 0 THEN 'success' ELSE 'error' END,
    _check_in_id, ci.child_person_id, a.station_id, a.volunteer_id,
    auth.uid(), a.actor_name,
    jsonb_build_object('action', 'volunteer_message', 'recipients', _queued));

  RETURN QUERY
  SELECT n.recipient_name, n.channel,
         coalesce(n.recipient_email, n.recipient_phone), n.status
  FROM church.notification_log n
  WHERE n.check_in_id = _check_in_id
    AND n.kind = 'volunteer_message'
    AND n.created_at > now() - interval '10 seconds'
  ORDER BY n.recipient_name;
END;
$function$;
REVOKE ALL ON FUNCTION church.send_parent_message(_check_in_id uuid, _message text, _shift_token text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION church.send_parent_message(_check_in_id uuid, _message text, _shift_token text) TO authenticated;
GRANT EXECUTE ON FUNCTION church.send_parent_message(_check_in_id uuid, _message text, _shift_token text) TO service_role;
GRANT EXECUTE ON FUNCTION church.send_parent_message(_check_in_id uuid, _message text, _shift_token text) TO postgres;
ALTER TABLE church.people DROP COLUMN IF EXISTS sms_consent_phone CASCADE;  -- data in this new column is lost
ALTER TABLE church.notification_log DROP CONSTRAINT IF EXISTS chk_notification_kind;
ALTER TABLE church.notification_log ADD CONSTRAINT chk_notification_kind CHECK ((kind = ANY (ARRAY['check_in'::text, 'check_out'::text, 'volunteer_message'::text, 'kids_auto_expired'::text, 'kids_access_granted'::text, 'kids_late_pickup'::text, 'kids_check_in_held'::text, 'kids_hold_presented'::text, 'kids_incident_raised'::text, 'kids_incident_to_parent'::text, 'kids_medical_updated'::text, 'kids_consent_resign_needed'::text, 'kids_consent_resign_reminder'::text, 'kids_consent_resign_overdue'::text, 'kids_consent_signed'::text, 'kids_consent_filed'::text, 'kids_records_due'::text, 'kids_consent_requested'::text, 'kids_family_message'::text]))) NOT VALID;  -- as before; NOT VALID keeps rows written since
-- Rows this migration seeded into existing tables () are left in place: harmless without the code.

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20260322442500';
NOTIFY pgrst, 'reload schema';
COMMIT;
