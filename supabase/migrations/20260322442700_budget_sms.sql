-- Budget SMS: 12 texts alongside the existing budget emails, with their own
-- consent ("Text me budget alerts" on My Church > My details).
--
-- NOT APPLIED. Validated only against a throwaway local Postgres
-- (supabase/tests/local/budget_sms). Needs Mulu's approval before production.
-- Branch feature/budget-sms. Builds on 20260322442500 (Children Ministry SMS),
-- which must be applied first.
--
-- WHAT THIS DOES NOT DO: decide who is written to or what a text says. The
-- 12 texts are decided where their emails are decided, in the edge functions
-- (handle-workflow-notification, send-budget-reminders), and worded in ONE
-- place, supabase/functions/_shared/budgetSms.ts. A text is queued only for
-- an email that was sent, to the login that email went to. This file holds:
--   * the consent: who has said yes to budget texts, on which number;
--   * church.queue_budget_sms, which the edge functions call with the logins
--     and the text, and which applies THE RULE before anything is queued;
--   * the queue's kinds, the staleness rule, and the log's privacy.
--
-- THE RULE (church.sms_can_text_budget): a budget text goes only to someone
-- who said yes to budget texts, on the number they said yes for, who has not
-- replied STOP, and who has a phone. Children Ministry consent does not count:
-- it is a separate yes. STOP is global: it stops every text to that number.
--
-- Nobody has budget consent today, so on the day this ships NO budget texts go
-- out. Every budget email is unchanged.

-- ---------------------------------------------------------------------------
-- 1. Where budget consent lives on a person
-- ---------------------------------------------------------------------------
-- Two columns beside the Children ones (sms_consent_at / sms_consent_phone,
-- 20260322442500), not a new table: one yes per program, read on every text,
-- and the same "consent belongs to a phone number" rule.
ALTER TABLE church.people
  ADD COLUMN IF NOT EXISTS budget_sms_consent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS budget_sms_consent_phone TEXT;

COMMENT ON COLUMN church.people.budget_sms_consent_at IS
  'When the person said yes to budget texts (My Church > My details). NULL = no. '
  'Separate from Children Ministry consent (sms_consent_at).';
COMMENT ON COLUMN church.people.budget_sms_consent_phone IS
  'The number they said yes to budget texts for. A new number needs a new yes.';

-- The budget consent wording has its own version.
ALTER TABLE church.sms_program
  ADD COLUMN IF NOT EXISTS budget_consent_version INTEGER NOT NULL DEFAULT 1;

-- ---------------------------------------------------------------------------
-- 2. The consent log: one log, two programs, a new source
-- ---------------------------------------------------------------------------
-- program: which yes (or no) the row is about. 'all' is a STOP / START / HELP
-- reply, which is about the phone number and every program on it.
ALTER TABLE church.sms_consent_events
  ADD COLUMN IF NOT EXISTS program TEXT NOT NULL DEFAULT 'children';
ALTER TABLE church.sms_consent_events DROP CONSTRAINT IF EXISTS chk_sms_consent_program;
ALTER TABLE church.sms_consent_events ADD CONSTRAINT chk_sms_consent_program
  CHECK (program IN ('children', 'budget', 'all'));
ALTER TABLE church.sms_consent_events DROP CONSTRAINT IF EXISTS chk_sms_consent_source;
ALTER TABLE church.sms_consent_events ADD CONSTRAINT chk_sms_consent_source CHECK (source IN
  ('consent_form', 'office', 'sms_reply',
   'profile'));                                                        -- 442700

-- ---------------------------------------------------------------------------
-- 3. The consent sentence and THE RULE
-- ---------------------------------------------------------------------------
-- The same structure as the Children sentence (church.sms_consent_form_option):
-- what is sent, how often, rates, STOP / HELP, Terms & Privacy, the number.
CREATE OR REPLACE FUNCTION church.budget_sms_consent_text(_phone TEXT)
RETURNS TEXT
LANGUAGE sql STABLE
SET search_path = church, public
AS $$
  SELECT 'I agree to receive ALIC Budget text messages at '
         || coalesce(church.sms_phone_display(_phone), '[phone]') || ': '
         || 'alerts when an expense or budget request needs my review or is decided, '
         || 'and budget request deadline reminders. '
         || 'Message frequency varies. Message and data rates may apply. '
         || 'Reply STOP to opt out, HELP for help. Terms & Privacy: '
         || (SELECT terms_url FROM church.sms_program WHERE id = 1)
$$;
GRANT EXECUTE ON FUNCTION church.budget_sms_consent_text(TEXT) TO authenticated;

-- May this person be sent a budget text right now? THE rule, in one place.
-- Mirrors church.sms_can_text, with the budget yes in place of the Children
-- one. notify_by_sms (the Children yes) is deliberately NOT read.
CREATE OR REPLACE FUNCTION church.sms_can_text_budget(_person_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT coalesce((
    SELECT p.is_active AND p.merged_into_person_id IS NULL AND NOT p.is_child
       AND p.budget_sms_consent_at IS NOT NULL
       AND p.sms_opted_out_at IS NULL
       AND length(church.sms_digits10(p.phone)) = 10
       AND church.sms_digits10(p.phone) = church.sms_digits10(p.budget_sms_consent_phone)
      FROM church.people p WHERE p.id = _person_id), false)
$$;
REVOKE ALL ON FUNCTION church.sms_can_text_budget(UUID) FROM PUBLIC, anon, authenticated;

-- A login's member record, for a budget text. Budget emails go to logins
-- (public.profiles); a phone and a consent live on church.people, linked by
-- people.profile_id (one row per branch at most, uq_people_profile_per_org).
-- The row that can be texted wins, then the row in the event's own branch:
-- the Board login holds a seat in every branch.
CREATE OR REPLACE FUNCTION church.budget_sms_person(_user_id UUID, _organization_id UUID)
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT p.id FROM church.people p
   WHERE p.profile_id = _user_id AND p.merged_into_person_id IS NULL
   ORDER BY church.sms_can_text_budget(p.id) DESC,
            (p.organization_id = _organization_id) DESC, p.id
   LIMIT 1
$$;
REVOKE ALL ON FUNCTION church.budget_sms_person(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- Budget news is not urgent: a text that would land between 9 PM and 8 AM in
-- the branch's time zone waits until 8 AM.
CREATE OR REPLACE FUNCTION church.budget_sms_not_before(_organization_id UUID, _at TIMESTAMPTZ DEFAULT now())
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql STABLE
SET search_path = church, public
AS $$
DECLARE
  _tz TEXT := coalesce((SELECT o.timezone FROM public.organizations o WHERE o.id = _organization_id),
                       'America/New_York');
  _local TIMESTAMP := _at AT TIME ZONE _tz;
BEGIN
  IF _local::TIME >= TIME '08:00' AND _local::TIME < TIME '21:00' THEN
    RETURN NULL;
  END IF;
  RETURN (CASE WHEN _local::TIME >= TIME '21:00' THEN _local::DATE + 1 ELSE _local::DATE END
          + TIME '08:00') AT TIME ZONE _tz;
END;
$$;

-- ---------------------------------------------------------------------------
-- 4. New kinds of notification
-- ---------------------------------------------------------------------------
ALTER TABLE church.notification_log DROP CONSTRAINT IF EXISTS chk_notification_kind;
ALTER TABLE church.notification_log ADD CONSTRAINT chk_notification_kind CHECK (kind = ANY (ARRAY[
  'check_in', 'check_out', 'volunteer_message', 'kids_auto_expired',
  'kids_access_granted', 'kids_late_pickup', 'kids_check_in_held',
  'kids_hold_presented', 'kids_incident_raised', 'kids_incident_to_parent',
  'kids_medical_updated', 'kids_consent_resign_needed',
  'kids_consent_resign_reminder', 'kids_consent_resign_overdue',
  'kids_consent_signed', 'kids_consent_filed', 'kids_records_due',
  'kids_consent_requested', 'kids_family_message',
  -- 20260322442500
  'kids_parent_page', 'kids_pickup_confirmation',
  -- 20260322442700: the 12 budget texts, and nothing else of the budget's
  'budget_expense_submitted', 'budget_expense_leader_approved',
  'budget_expense_treasury_approved', 'budget_request_submitted',
  'budget_sent_to_board', 'budget_board_returned', 'budget_request_reminder',
  'budget_expense_denied', 'budget_payment_denied', 'budget_payment_complete',
  'budget_request_approved', 'budget_request_denied']::TEXT[]));

-- The log is the Children Ministry's to read (20260320001600). A budget text
-- carries an expense title, an amount and a leader's number, which is no
-- business of a classroom volunteer: budget rows are read by nobody through
-- the API (the service role, which sends them, bypasses RLS).
DROP POLICY IF EXISTS "Kids team can view notification log" ON church.notification_log;
CREATE POLICY "Kids team can view notification log"
  ON church.notification_log FOR SELECT TO authenticated
  USING (organization_id IN (SELECT * FROM church.my_orgs_with_any(
    ARRAY['kids_admin','kids_volunteer','leadership_viewer']::church.module_permission[]))
    AND kind NOT LIKE 'budget\_%');                                    -- 442700

-- ---------------------------------------------------------------------------
-- 5. Queue a budget text (called by the edge functions, service role only)
-- ---------------------------------------------------------------------------
-- _user_ids are the logins the matching EMAIL went to. Each is mapped to its
-- member record; only those who pass THE RULE are queued. Two logins sharing
-- one number get one text. The body must already be one plain GSM-7 segment
-- in the approved frame; anything else is refused, never cut or split here.
-- Returns how many texts were queued.
CREATE OR REPLACE FUNCTION church.queue_budget_sms(
  _kind TEXT, _organization_id UUID, _user_ids UUID[], _body TEXT)
RETURNS INTEGER
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public
AS $$
DECLARE
  _person UUID;
  _u UUID;
  p church.people%ROWTYPE;
  _seen TEXT[] := '{}';
  _n INTEGER := 0;
  _wait TIMESTAMPTZ := church.budget_sms_not_before(_organization_id);
BEGIN
  IF _kind NOT IN ('budget_expense_submitted', 'budget_expense_leader_approved',
                   'budget_expense_treasury_approved', 'budget_request_submitted',
                   'budget_sent_to_board', 'budget_board_returned', 'budget_request_reminder',
                   'budget_expense_denied', 'budget_payment_denied', 'budget_payment_complete',
                   'budget_request_approved', 'budget_request_denied') THEN
    RAISE EXCEPTION 'unknown_budget_sms_kind: %', _kind;
  END IF;
  IF _organization_id IS NULL THEN RAISE EXCEPTION 'organization_required'; END IF;
  IF _body IS NULL
     OR length(_body) > 160
     OR _body !~ E'^[A-Za-z0-9 \\n.,:;!?''"()&/@#%*+=<>_$-]*$'
     OR left(_body, 13) <> 'ALIC Budget: '
     OR right(_body, 24) <> E'\n\nReply STOP to opt out.' THEN
    RAISE EXCEPTION 'budget_sms_body_not_one_plain_segment';
  END IF;

  FOREACH _u IN ARRAY coalesce(_user_ids, '{}') LOOP
    CONTINUE WHEN _u IS NULL;
    _person := church.budget_sms_person(_u, _organization_id);
    CONTINUE WHEN _person IS NULL OR NOT church.sms_can_text_budget(_person);
    SELECT * INTO p FROM church.people WHERE id = _person;
    CONTINUE WHEN church.sms_digits10(p.phone) = ANY(_seen);
    _seen := _seen || church.sms_digits10(p.phone);

    INSERT INTO church.notification_log (organization_id, kind, channel, recipient_person_id,
      recipient_name, recipient_phone, body, not_before, sent_by_name)
    VALUES (_organization_id, _kind, 'sms', p.id, coalesce(p.preferred_name, p.first_name),
            p.phone, _body, _wait, 'ALIC Budget');
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END;
$$;
REVOKE ALL ON FUNCTION church.queue_budget_sms(TEXT, UUID, UUID[], TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION church.queue_budget_sms(TEXT, UUID, UUID[], TEXT) TO service_role;

-- How late is too late. Unchanged from 20260322442500 except the marked
-- lines: a budget text more than 12 hours past when it was due to go is
-- skipped ("due Nov 1" on 2 November helps nobody; the email already went).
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

  UPDATE church.notification_log n                                       -- 442700
     SET status = 'skipped',                                             -- 442700
         error = 'not sent: a budget text more than 12 hours late'       -- 442700
   WHERE n.status = 'queued'                                             -- 442700
     AND n.kind LIKE 'budget\_%'                                         -- 442700
     AND coalesce(n.not_before, n.created_at) < now() - interval '12 hours'; -- 442700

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

-- ---------------------------------------------------------------------------
-- 6. The toggle: "Text me budget alerts" (My Church > My details)
-- ---------------------------------------------------------------------------
-- Who may say yes: a login holding a budget role (admin, contributor,
-- treasury, finance or board) in any branch, linked to a member record. Only
-- they are ever sent a budget text.
CREATE OR REPLACE FUNCTION church.budget_sms_eligible(_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_organizations uo
                  WHERE uo.user_id = _user_id
                    AND uo.role::TEXT IN ('admin', 'contributor', 'treasury', 'finance', 'board'))
$$;
REVOKE ALL ON FUNCTION church.budget_sms_eligible(UUID) FROM PUBLIC, anon, authenticated;

-- The caller's own budget-text status, for the toggle. The record shown is the
-- one budget texts would use: the same order as church.budget_sms_person, in
-- the login's default branch.
CREATE OR REPLACE FUNCTION church.my_budget_sms_status()
RETURNS TABLE (eligible BOOLEAN, linked BOOLEAN, can_text BOOLEAN, consent_at TIMESTAMPTZ,
               consent_phone TEXT, phone TEXT, phone_changed BOOLEAN,
               opted_out_at TIMESTAMPTZ, consent_text TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
DECLARE
  _uid UUID := auth.uid();
  _person UUID;
  p church.people%ROWTYPE;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  _person := church.budget_sms_person(_uid,
               (SELECT pr.default_organization_id FROM public.profiles pr WHERE pr.id = _uid));
  IF _person IS NULL THEN
    RETURN QUERY SELECT church.budget_sms_eligible(_uid), false, false, NULL::TIMESTAMPTZ,
      NULL::TEXT, NULL::TEXT, false, NULL::TIMESTAMPTZ, NULL::TEXT;
    RETURN;
  END IF;
  SELECT * INTO p FROM church.people WHERE id = _person;
  RETURN QUERY SELECT church.budget_sms_eligible(_uid), true, church.sms_can_text_budget(p.id),
    p.budget_sms_consent_at, p.budget_sms_consent_phone, p.phone,
    (p.budget_sms_consent_at IS NOT NULL
       AND church.sms_digits10(p.phone) IS DISTINCT FROM church.sms_digits10(p.budget_sms_consent_phone)),
    p.sms_opted_out_at,
    CASE WHEN length(church.sms_digits10(p.phone)) = 10 THEN church.budget_sms_consent_text(p.phone) END;
END;
$$;
GRANT EXECUTE ON FUNCTION church.my_budget_sms_status() TO authenticated;

-- Say yes or no. A yes needs a mobile number on the record; it applies to
-- every member record linked to the login (one per branch), each on its own
-- number, and is logged word for word (program 'budget', source 'profile').
-- A yes does NOT undo a STOP: STOP is global and only START (texted to the
-- number) undoes it, so a budget yes can never restart Children Ministry
-- texts someone stopped. The screen says so.
CREATE OR REPLACE FUNCTION church.set_my_budget_sms_consent(_consent BOOLEAN)
RETURNS VOID
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public
AS $$
DECLARE
  _uid UUID := auth.uid();
  _primary UUID;
  _name TEXT;
  _v INTEGER := (SELECT budget_consent_version FROM church.sms_program WHERE id = 1);
  p church.people%ROWTYPE;
BEGIN
  IF _uid IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  IF _consent IS NULL THEN RAISE EXCEPTION 'consent_required'; END IF;
  IF NOT church.budget_sms_eligible(_uid) THEN
    RAISE EXCEPTION 'not_budget_staff' USING ERRCODE = '42501';
  END IF;
  _primary := church.budget_sms_person(_uid,
                (SELECT pr.default_organization_id FROM public.profiles pr WHERE pr.id = _uid));
  IF _primary IS NULL THEN RAISE EXCEPTION 'no_member_record_linked'; END IF;
  IF _consent AND length(church.sms_digits10((SELECT phone FROM church.people WHERE id = _primary))) <> 10 THEN
    RAISE EXCEPTION 'no_mobile_number_on_file';
  END IF;
  _name := coalesce((SELECT full_name FROM public.profiles WHERE id = _uid), 'Self');

  FOR p IN SELECT * FROM church.people
            WHERE profile_id = _uid AND merged_into_person_id IS NULL
            ORDER BY id FOR UPDATE LOOP
    IF _consent THEN
      CONTINUE WHEN length(church.sms_digits10(p.phone)) <> 10;
      UPDATE church.people SET budget_sms_consent_at = now(), budget_sms_consent_phone = p.phone,
             updated_at = now()
       WHERE id = p.id;
    ELSE
      CONTINUE WHEN p.budget_sms_consent_at IS NULL;
      UPDATE church.people SET budget_sms_consent_at = NULL, updated_at = now() WHERE id = p.id;
    END IF;
    INSERT INTO church.sms_consent_events (organization_id, person_id, phone, event, source, program,
      consent_version, consent_text, actor_auth_user, actor_name, note)
    VALUES (p.organization_id, p.id, coalesce(p.phone, ''),
            CASE WHEN _consent THEN 'consented' ELSE 'withdrawn' END, 'profile', 'budget',
            CASE WHEN _consent THEN _v END,
            CASE WHEN _consent THEN church.budget_sms_consent_text(p.phone) END,
            _uid, _name, 'Text me budget alerts (My Church)');
  END LOOP;
END;
$$;
GRANT EXECUTE ON FUNCTION church.set_my_budget_sms_consent(BOOLEAN) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. Replies: one number, two programs
-- ---------------------------------------------------------------------------
-- HELP now names both programs: budget texts come from the same number, and a
-- leader who only gets budget texts should not be told about pickup codes.
--   ALIC alerts: Children Ministry and budget messages. Msg & data rates may
--   apply. Reply STOP to opt out. Help: alic.org
-- 117 characters: one segment (Mulu, 2 Dec: no church phone number).
CREATE OR REPLACE FUNCTION church.sms_help_text()
RETURNS TEXT
LANGUAGE sql STABLE
SET search_path = church, public
AS $$
  SELECT 'ALIC alerts: Children Ministry and budget messages. '            -- 442700
         || 'Msg & data rates may apply. Reply STOP to opt out. Help: '
         || help_web
    FROM church.sms_program WHERE id = 1
$$;

-- Unchanged from 20260322442500 except the marked lines: a reply is about the
-- number and every program on it, so its log rows say program 'all'.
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
    INSERT INTO church.sms_consent_events (organization_id, person_id, phone, event, source, actor_name, note,
      program)                                                           -- 442700
    VALUES (r.organization_id, r.id, _from, _act, 'sms_reply', 'Text reply', _kw,
      'all');                                                            -- 442700
    _n := _n + 1;
  END LOOP;

  IF _n = 0 THEN
    -- A number we do not know. Kept, so a STOP from it is on record.
    INSERT INTO church.sms_consent_events (phone, event, source, actor_name, note,
      program)                                                           -- 442700
    VALUES (_from, _act, 'sms_reply', 'Text reply', _kw,
      'all');                                                            -- 442700
  END IF;

  RETURN QUERY SELECT _act, CASE WHEN _act = 'help' THEN church.sms_help_text() END, _n;
END;
$$;
REVOKE ALL ON FUNCTION church.sms_inbound_keyword(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION church.sms_inbound_keyword(TEXT, TEXT) TO service_role;

-- ---------------------------------------------------------------------------
-- The Children Ministry message log RPC, closed to budget rows (2 Dec)
-- ---------------------------------------------------------------------------
-- The table policy above hides budget_* rows, but this SECURITY DEFINER RPC
-- (20260320002000) bypasses RLS and returned every row of the branch to any
-- Children Ministry leader: a budget text's kind, recipient name and phone
-- (not its body). No screen calls it today; closed before one does.
-- Unchanged from 20260320002000 except the marked line.
CREATE OR REPLACE FUNCTION church.kids_notification_log(
  _organization_id UUID, _from DATE, _to DATE)
RETURNS TABLE (
  created_at TIMESTAMPTZ,
  kind TEXT,
  recipient_name TEXT,
  destination TEXT,
  channel TEXT,
  status TEXT,
  attempts INTEGER,
  error TEXT,
  subject TEXT,
  sent_by_name TEXT
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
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
    AND n.kind NOT LIKE 'budget\_%'                                     -- 442700
  ORDER BY n.created_at DESC
  LIMIT 500;
END;
$$;
GRANT EXECUTE ON FUNCTION church.kids_notification_log(UUID, DATE, DATE)
  TO authenticated;

NOTIFY pgrst, 'reload schema';
