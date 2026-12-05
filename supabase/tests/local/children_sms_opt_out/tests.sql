-- LOCAL ONLY. Break tests for 20260322443100 (Children Ministry texts are
-- opt-out). Runs against the local preview database and ROLLS BACK.
-- Needs an open kids session with a room (the preview has one).
\set ON_ERROR_STOP 1
begin;
create temp table _t as
  select (select organization_id from church.kids_sessions where status = 'open' order by session_date desc limit 1) org,
         (select id from church.kids_sessions where status = 'open' order by session_date desc limit 1) sess,
         (select r.room_id from church.kids_session_rooms r join church.kids_sessions s on s.id = r.kids_session_id
           where s.status = 'open' order by s.session_date desc limit 1) room,
         (select u.id from auth.users u where u.email = 'children-director@preview.test') director;
DO $t$
DECLARE t record; h uuid; never uuid; stopper uuid; office uuid; kid uuid; n int; who text;
BEGIN
  SELECT * INTO t FROM _t;
  IF t.sess IS NULL OR t.room IS NULL THEN RAISE EXCEPTION 'SETUP: no open session with a room today'; END IF;
  INSERT INTO church.households (organization_id, name) VALUES (t.org, 'Optout Testfamily') RETURNING id INTO h;
  INSERT INTO church.people (organization_id, first_name, last_name, phone, is_child, is_active)
    VALUES (t.org, 'Never', 'Ticked', '(240) 555-0101', false, true) RETURNING id INTO never;
  INSERT INTO church.people (organization_id, first_name, last_name, phone, is_child, is_active)
    VALUES (t.org, 'Said', 'Stop', '(240) 555-0102', false, true) RETURNING id INTO stopper;
  INSERT INTO church.people (organization_id, first_name, last_name, phone, is_child, is_active)
    VALUES (t.org, 'Office', 'Off', '(240) 555-0103', false, true) RETURNING id INTO office;
  INSERT INTO church.people (organization_id, first_name, last_name, is_child, is_active, birth_year, birth_month)
    VALUES (t.org, 'Tiny', 'Optout', true, true, 2019, 5) RETURNING id INTO kid;
  INSERT INTO church.household_members (organization_id, household_id, person_id)
    SELECT t.org, h, x FROM unnest(array[never, stopper, office, kid]) x;

  -- 1. A parent who never ticked the box CAN be texted (notify_by_sms is false, no consent).
  IF NOT church.sms_can_text(never) THEN RAISE EXCEPTION 'FAIL: never-ticked parent cannot be texted'; END IF;

  -- 2. STOP: replied by text, through the same function the sms-inbound webhook calls.
  PERFORM church.sms_inbound_keyword('+12405550102', 'STOP');
  IF church.sms_can_text(stopper) THEN RAISE EXCEPTION 'FAIL: STOP parent can still be texted'; END IF;

  -- 3. The office turned one parent off.
  PERFORM church.sms_apply_consent(office, false, 'office', 'Test office', 'asked us to stop');
  IF church.sms_can_text(office) THEN RAISE EXCEPTION 'FAIL: office-off parent can still be texted'; END IF;

  -- 4. END TO END: check the child in; the pickup-code text goes to Never only.
  PERFORM set_config('request.jwt.claim.sub', t.director::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', t.director, 'role', 'authenticated')::text, true);
  PERFORM church.check_in_children(t.sess, array[kid], array[t.room], null, 'optout-test', null, true, 'opt-out test');
  SELECT count(*), string_agg(recipient_name, ',') INTO n, who FROM church.notification_log
   WHERE channel = 'sms' AND kind = 'check_in' AND recipient_person_id IN (never, stopper, office);
  IF n <> 1 OR who <> 'Never' THEN RAISE EXCEPTION 'FAIL: pickup code went to % (%), want Never only', n, who; END IF;
  IF NOT EXISTS (SELECT 1 FROM church.notification_log WHERE recipient_person_id = never AND channel = 'sms'
                  AND body LIKE '%Reply STOP to opt out.') THEN
    RAISE EXCEPTION 'FAIL: the text does not end with Reply STOP to opt out.';
  END IF;

  -- 5. START re-subscribes; the office switching back on re-enables.
  PERFORM church.sms_inbound_keyword('+12405550102', 'START');
  IF NOT church.sms_can_text(stopper) THEN RAISE EXCEPTION 'FAIL: START did not re-subscribe'; END IF;
  -- Everything here shares one transaction time; the "off" came first, so date it earlier.
  UPDATE church.sms_consent_events SET created_at = created_at - interval '1 minute' WHERE person_id = office;
  PERFORM church.sms_apply_consent(office, true, 'office', 'Test office', 'asked to be texted again');
  IF NOT church.sms_can_text(office) THEN RAISE EXCEPTION 'FAIL: office on did not re-enable'; END IF;

  -- 6. Page parent greys out only when nobody can be texted.
  SELECT count(*) INTO n FROM church.sms_household_recipients(h);
  IF n <> 3 THEN RAISE EXCEPTION 'FAIL: % recipients, want 3', n; END IF;
  PERFORM church.sms_inbound_keyword('+12405550101', 'STOP');
  PERFORM church.sms_inbound_keyword('+12405550102', 'STOP');
  PERFORM church.sms_inbound_keyword('+12405550103', 'STOP');
  IF EXISTS (SELECT 1 FROM church.sms_household_recipients(h)) THEN RAISE EXCEPTION 'FAIL: all STOP but still recipients'; END IF;

  -- 7. HELP unchanged; budget texts still need their own yes.
  IF (SELECT reply FROM church.sms_inbound_keyword('+12405550101', 'HELP')) IS DISTINCT FROM church.sms_help_text() THEN
    RAISE EXCEPTION 'FAIL: HELP reply changed';
  END IF;
  PERFORM church.sms_inbound_keyword('+12405550101', 'START');
  IF church.sms_can_text_budget(never) THEN RAISE EXCEPTION 'FAIL: budget texts became opt-out'; END IF;

  -- 8. The live form has no required SMS box and carries the info line.
  IF EXISTS (SELECT 1 FROM church.consent_documents WHERE code = 'kids_parent_consent' AND retired_at IS NULL
              AND ('sms_consent' = ANY(required_acknowledgments)
                   OR body::text LIKE '%"sms_consent"%'
                   OR body::text NOT LIKE '%Reply STOP anytime to opt out.%')) THEN
    RAISE EXCEPTION 'FAIL: live consent form still has the SMS box or lacks the info line';
  END IF;
  RAISE NOTICE 'ALL OPT-OUT CHECKS PASSED';
END $t$;
rollback;
