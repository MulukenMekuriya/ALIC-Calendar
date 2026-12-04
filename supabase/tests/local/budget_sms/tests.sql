-- Tests for 20260322442700 (budget SMS). Local throwaway Postgres only. All
-- people are fictional. Each check raises 'FAIL <id>: ...'; psql
-- ON_ERROR_STOP ends the run.
--
-- The edge functions decide WHICH logins an event's email went to (tested in
-- vitest: handle-workflow-notification/plan.test.ts). Here each of the 12
-- events is queued exactly as they call it, to those same logins, and the
-- database decides who of them may be texted.
CREATE SCHEMA t;
CREATE FUNCTION t.ok(_cond BOOLEAN, _msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN IF _cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL %', _msg; END IF; END $$;
CREATE FUNCTION t.u(_n TEXT) RETURNS UUID LANGUAGE sql IMMUTABLE AS
$$ SELECT ('10000000-0000-0000-0000-0000000000' || _n)::UUID $$;
CREATE FUNCTION t.p(_n TEXT) RETURNS UUID LANGUAGE sql IMMUTABLE AS
$$ SELECT ('20000000-0000-0000-0000-0000000000' || _n)::UUID $$;
CREATE FUNCTION t.as_user(_n TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', t.u(_n)::TEXT, false) $$;
CREATE FUNCTION t.gsm7(_s TEXT) RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$
  SELECT _s ~ E'^[A-Za-z0-9 \\n.,:;!?''"()&/@#%*+=<>_$-]*$' $$;
-- The error a statement raises, or NULL.
CREATE FUNCTION t.err(_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN EXECUTE _sql; RETURN NULL; EXCEPTION WHEN OTHERS THEN RETURN SQLERRM; END $$;
GRANT USAGE ON SCHEMA t TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO authenticated, service_role;

-- ---------------------------------------------------------------- fixtures
-- MD and VA. Logins (t.u) and their member records (t.p, MD unless noted):
--   11 Abel    contributor  (301) 555-0111  the requester
--   12 Selam   admin        301-555-0112
--   13 Marta   admin        301-555-0113    Children Ministry consent ONLY
--   14 Tesfa   treasury     301-555-0114
--   15 Fikir   finance      301-555-0115
--   16 Board   board (MD+VA) 301-555-0116   one member record, in MD
--   17 Dawit   admin        301-555-0117    will reply STOP
--   18 Hanna   admin        no member record linked
--   19 Yared   admin        (301) 555-0112  shares Selam's number
--   20 Liya    member       301-555-0120    not budget staff
--   21 Noah    admin        no phone
--   22 Ruth    admin        301-555-0122    says yes, then changes number
--   30 Kids    member + kids_admin grant (reads the Children log)
INSERT INTO public.organizations VALUES
  ('00000000-0000-0000-0000-0000000000d1', 'MD', 'America/New_York'),
  ('00000000-0000-0000-0000-0000000000d2', 'VA', 'America/New_York');
INSERT INTO auth.users SELECT t.u(n) FROM unnest(ARRAY['11','12','13','14','15','16','17','18','19','20','21','22','30']) n;
INSERT INTO public.profiles (id, full_name, email, default_organization_id)
  SELECT id, 'Test User ' || right(id::text, 2), right(id::text, 2) || '@example.test',
         '00000000-0000-0000-0000-0000000000d1' FROM auth.users;
INSERT INTO public.user_organizations VALUES
  (t.u('11'), '00000000-0000-0000-0000-0000000000d1', 'contributor'),
  (t.u('12'), '00000000-0000-0000-0000-0000000000d1', 'admin'),
  (t.u('13'), '00000000-0000-0000-0000-0000000000d1', 'admin'),
  (t.u('14'), '00000000-0000-0000-0000-0000000000d1', 'treasury'),
  (t.u('15'), '00000000-0000-0000-0000-0000000000d1', 'finance'),
  (t.u('16'), '00000000-0000-0000-0000-0000000000d1', 'board'),
  (t.u('16'), '00000000-0000-0000-0000-0000000000d2', 'board'),
  (t.u('17'), '00000000-0000-0000-0000-0000000000d1', 'admin'),
  (t.u('18'), '00000000-0000-0000-0000-0000000000d1', 'admin'),
  (t.u('19'), '00000000-0000-0000-0000-0000000000d1', 'admin'),
  (t.u('20'), '00000000-0000-0000-0000-0000000000d1', 'member'),
  (t.u('21'), '00000000-0000-0000-0000-0000000000d1', 'admin'),
  (t.u('22'), '00000000-0000-0000-0000-0000000000d1', 'admin'),
  (t.u('30'), '00000000-0000-0000-0000-0000000000d1', 'member');
INSERT INTO church.module_grants VALUES (t.u('30'), '00000000-0000-0000-0000-0000000000d1', 'kids_admin');
INSERT INTO church.people (id, organization_id, profile_id, first_name, last_name, phone) VALUES
  (t.p('11'), '00000000-0000-0000-0000-0000000000d1', t.u('11'), 'Abel',  'Demo', '(301) 555-0111'),
  (t.p('12'), '00000000-0000-0000-0000-0000000000d1', t.u('12'), 'Selam', 'Demo', '301-555-0112'),
  (t.p('13'), '00000000-0000-0000-0000-0000000000d1', t.u('13'), 'Marta', 'Demo', '301-555-0113'),
  (t.p('14'), '00000000-0000-0000-0000-0000000000d1', t.u('14'), 'Tesfa', 'Demo', '301-555-0114'),
  (t.p('15'), '00000000-0000-0000-0000-0000000000d1', t.u('15'), 'Fikir', 'Demo', '301-555-0115'),
  (t.p('16'), '00000000-0000-0000-0000-0000000000d1', t.u('16'), 'Board', 'Demo', '301-555-0116'),
  (t.p('17'), '00000000-0000-0000-0000-0000000000d1', t.u('17'), 'Dawit', 'Demo', '301-555-0117'),
  (t.p('19'), '00000000-0000-0000-0000-0000000000d1', t.u('19'), 'Yared', 'Demo', '(301) 555-0112'),
  (t.p('20'), '00000000-0000-0000-0000-0000000000d1', t.u('20'), 'Liya',  'Demo', '301-555-0120'),
  (t.p('21'), '00000000-0000-0000-0000-0000000000d1', t.u('21'), 'Noah',  'Demo', NULL),
  (t.p('22'), '00000000-0000-0000-0000-0000000000d1', t.u('22'), 'Ruth',  'Demo', '301-555-0122');

-- Marta: Children Ministry consent (as the office records it), no budget yes.
SELECT church.sms_apply_consent(t.p('13'), true, 'office', 'Office', 'Signed the paper form');

-- ------------------------------------------------- 1. the toggle (as each login)
SET ROLE authenticated;
DO $a$
DECLARE _s RECORD; _e RECORD; _t TEXT;
BEGIN
  PERFORM t.as_user('11');
  SELECT * INTO _s FROM church.my_budget_sms_status();
  PERFORM t.ok(_s.eligible AND _s.linked AND NOT _s.can_text AND _s.consent_at IS NULL, '1a off before a yes');
  _t := 'I agree to receive ALIC Budget text messages at (301) 555-0111: alerts when an expense or budget request needs my review or is decided, and budget request deadline reminders. Message frequency varies. Message and data rates may apply. Reply STOP to opt out, HELP for help. Terms & Privacy: alic.org';
  PERFORM t.ok(_s.consent_text = _t, '1b the consent sentence, with the number shown');

  PERFORM church.set_my_budget_sms_consent(true);
  SELECT * INTO _s FROM church.my_budget_sms_status();
  PERFORM t.ok(_s.can_text AND _s.consent_at IS NOT NULL AND _s.consent_phone = '(301) 555-0111'
               AND NOT _s.phone_changed, '1c on after a yes, on the number shown');

  -- each of the others says yes (Dawit later, in 4)
  FOREACH _t IN ARRAY ARRAY['12', '14', '15', '16', '19', '22'] LOOP
    PERFORM t.as_user(_t);
    PERFORM church.set_my_budget_sms_consent(true);
  END LOOP;

  PERFORM t.as_user('20');
  PERFORM t.ok(t.err('SELECT church.set_my_budget_sms_consent(true)') = 'not_budget_staff', '1d a plain member cannot say yes');
  PERFORM t.ok(NOT (SELECT eligible FROM church.my_budget_sms_status()), '1d the toggle is not shown to a plain member');
  PERFORM t.as_user('21');
  PERFORM t.ok(t.err('SELECT church.set_my_budget_sms_consent(true)') = 'no_mobile_number_on_file', '1e no phone, no yes');
  PERFORM t.as_user('18');
  PERFORM t.ok(t.err('SELECT church.set_my_budget_sms_consent(true)') = 'no_member_record_linked', '1f no member record, no yes');
  PERFORM t.ok(NOT (SELECT linked FROM church.my_budget_sms_status()), '1f the status says not linked');
END $a$;
RESET ROLE;
-- Ruth changes her number after saying yes: off until she says yes again
UPDATE church.people SET phone = '301-555-0199' WHERE id = t.p('22');
SET ROLE authenticated;
DO $a$
DECLARE _s RECORD;
BEGIN
  PERFORM t.as_user('22');
  SELECT * INTO _s FROM church.my_budget_sms_status();
  PERFORM t.ok(_s.phone_changed AND NOT _s.can_text, '1g a new number is off ("your number changed")');

  -- no, then yes again
  PERFORM t.as_user('15');
  PERFORM church.set_my_budget_sms_consent(false);
  PERFORM t.ok(NOT (SELECT can_text FROM church.my_budget_sms_status()), '1h no turns it off');
  PERFORM church.set_my_budget_sms_consent(true);
  PERFORM t.ok((SELECT can_text FROM church.my_budget_sms_status()), '1h yes again turns it on');
  RAISE NOTICE 'PASS 1 (the toggle: yes, no, not staff, no phone, not linked, number changed)';
END $a$;
RESET ROLE;

DO $a$
DECLARE _e RECORD;
BEGIN
  SELECT * INTO _e FROM church.sms_consent_events WHERE person_id = t.p('11');
  PERFORM t.ok(_e.program = 'budget' AND _e.source = 'profile' AND _e.event = 'consented'
               AND _e.consent_version = 1 AND _e.actor_auth_user = t.u('11')
               AND _e.consent_text LIKE 'I agree to receive ALIC Budget text messages at (301) 555-0111:%',
               '1i the yes is logged: program budget, source profile, the words, the version, who');
  PERFORM t.ok((SELECT array_agg(event ORDER BY created_at, event DESC) FROM church.sms_consent_events
                 WHERE person_id = t.p('15')) = ARRAY['consented', 'withdrawn', 'consented'], '1j yes, no, yes are all logged');
  PERFORM t.ok((SELECT program FROM church.sms_consent_events WHERE person_id = t.p('13')) = 'children',
               '1k a Children Ministry yes is logged as children (the default)');
  -- separate programs: a budget yes is not a Children yes, and back
  PERFORM t.ok(NOT church.sms_can_text(t.p('11')) AND church.sms_can_text_budget(t.p('11')),
               '1l a budget yes does not give Children Ministry texts');
  PERFORM t.ok(church.sms_can_text(t.p('13')) AND NOT church.sms_can_text_budget(t.p('13')),
               '1m Children Ministry consent alone does not give budget texts');
  PERFORM t.ok((SELECT notify_by_sms FROM church.people WHERE id = t.p('11')) = false,
               '1n the budget toggle leaves the Children flag alone');
  RAISE NOTICE 'PASS 1b (the log; the two programs are separate)';
END $a$;

-- ------------------------------------------------- 2. the 12 events, word for word
-- As the edge functions call it: the service role, the logins the email went to.
SET ROLE service_role;
DO $a$
DECLARE
  MD UUID := '00000000-0000-0000-0000-0000000000d1';
  VA UUID := '00000000-0000-0000-0000-0000000000d2';
  S TEXT := E'\n\nReply STOP to opt out.';
  -- every admin of MD: Selam, Marta, Dawit, Hanna, Yared, Noah, Ruth
  ADMINS UUID[] := ARRAY[t.u('12'), t.u('13'), t.u('17'), t.u('18'), t.u('19'), t.u('21'), t.u('22')];
  ev RECORD;
  _n INTEGER;
  _rows RECORD;
BEGIN
  FOR ev IN SELECT * FROM (VALUES
    ('2a', 'budget_expense_submitted', MD, ADMINS, t.p('12'),
     'ALIC Budget: Abel (Worship) submitted an expense: "Office Supplies" $250.00. Please review: alic.org/budget'),
    ('2b', 'budget_expense_leader_approved', MD, ARRAY[t.u('14')], t.p('14'),
     'ALIC Budget: "Office Supplies" $250.00 (Worship) was approved by Selam and needs your payment approval: alic.org/budget'),
    ('2c', 'budget_expense_treasury_approved', MD, ARRAY[t.u('15')], t.p('15'),
     'ALIC Budget: Payment for "Office Supplies" $250.00 (Worship) is approved and ready to process: alic.org/budget'),
    ('2d', 'budget_request_submitted', MD, ADMINS, t.p('12'),
     'ALIC Budget: Abel (Worship) submitted a 2027 budget request for $12,000. Please review: alic.org/budget'),
    ('2e', 'budget_sent_to_board', VA, ARRAY[t.u('16')], t.p('16'),
     'ALIC Budget: 2 budget requests for 2027 are ready for Board review: alic.org/budget'),
    ('2f', 'budget_board_returned', MD, ADMINS, t.p('12'),
     'ALIC Budget: The Board sent 2 budget requests back with comments: alic.org/budget'),
    ('2g', 'budget_request_reminder', MD, ARRAY[t.u('11')], t.p('11'),
     'ALIC Budget: Worship''s 2027 budget request is due Jan 31. Submit at alic.org/budget'),
    ('2h', 'budget_expense_denied', MD, ARRAY[t.u('11')], t.p('11'),
     'ALIC Budget: Your expense "Office Supplies" $250.00 was not approved. See the notes: alic.org/budget'),
    ('2i', 'budget_payment_denied', MD, ARRAY[t.u('11')], t.p('11'),
     'ALIC Budget: Payment for "Office Supplies" $250.00 was not approved. See the notes: alic.org/budget'),
    ('2j', 'budget_payment_complete', MD, ARRAY[t.u('11')], t.p('11'),
     'ALIC Budget: Payment for "Office Supplies" $250.00 is complete. Ref: CHK-1042.'),
    ('2k', 'budget_request_approved', MD, ARRAY[t.u('11')], t.p('11'),
     'ALIC Budget: Worship''s 2027 budget is approved: $10,500 of $12,000. Details: alic.org/budget'),
    ('2l', 'budget_request_denied', MD, ARRAY[t.u('11')], t.p('11'),
     'ALIC Budget: Worship''s 2027 budget request was not approved. See the notes: alic.org/budget')
  ) v(id, kind, org, users, person, sentence)
  LOOP
    _n := church.queue_budget_sms(ev.kind, ev.org, ev.users, ev.sentence || S);
    -- Exactly one text, to the one person who said yes: not Marta (Children
    -- consent only), Dawit (no yes), Hanna (no record), Noah (no phone), Ruth
    -- (new number), nor Yared (Selam's number: one text per phone).
    PERFORM t.ok(_n = 1 AND (SELECT count(*) FROM church.notification_log WHERE kind = ev.kind) = 1,
                 ev.id || ' ' || ev.kind || ': one text (got ' || _n || ')');
    SELECT n.recipient_person_id, n.body, n.channel, n.status, n.organization_id, n.recipient_phone,
           p.phone AS person_phone, n.sent_by_name, n.not_before, n.created_at
      INTO _rows FROM church.notification_log n
      JOIN church.people p ON p.id = n.recipient_person_id WHERE n.kind = ev.kind;
    PERFORM t.ok(_rows.recipient_person_id = ev.person, ev.id || ' to the right person');
    PERFORM t.ok(_rows.body = ev.sentence || S, ev.id || ' word for word');
    PERFORM t.ok(_rows.channel = 'sms' AND _rows.status = 'queued' AND _rows.organization_id = ev.org
                 AND _rows.recipient_phone = _rows.person_phone AND _rows.sent_by_name = 'ALIC Budget'
                 AND _rows.not_before IS NOT DISTINCT FROM church.budget_sms_not_before(ev.org, _rows.created_at),
                 ev.id || ' an sms to their number, in their branch, held to the quiet hours');
    PERFORM t.ok(length(_rows.body) <= 160 AND t.gsm7(_rows.body), ev.id || ' one plain GSM-7 segment');
  END LOOP;
  PERFORM t.ok((SELECT count(*) FROM church.notification_log WHERE kind LIKE 'budget\_%') = 12, '2m twelve texts in all');
  PERFORM t.ok(NOT EXISTS (SELECT 1 FROM church.notification_log
                            WHERE recipient_person_id IN (t.p('13'), t.p('17'), t.p('19'), t.p('21'), t.p('22'))),
               '2n nobody without a valid budget yes was queued');
  -- the Board's text is in VA's queue; the Board member's record is in MD
  PERFORM t.ok((SELECT organization_id FROM church.notification_log WHERE kind = 'budget_sent_to_board')
               = '00000000-0000-0000-0000-0000000000d2', '2o the Board text belongs to the branch that sent the batch');
  RAISE NOTICE 'PASS 2 (the 12 events: right text, word for word, right person, one segment)';
END $a$;

-- ------------------------------------------------- 3. what is refused
DO $a$
DECLARE MD TEXT := '''00000000-0000-0000-0000-0000000000d1''';
        U TEXT := 'ARRAY[''' || t.u('11') || ''']::UUID[]';
        k TEXT;
BEGIN
  -- every other budget notification stays email only: no kind for it
  FOREACH k IN ARRAY ARRAY['budget_expense_cancelled', 'budget_expense_recalled', 'budget_conditionally_approved',
                           'budget_board_approved', 'budget_yellow_released', 'budget_ministry_flag',
                           'budget_expense_submitted_confirmation', 'check_in'] LOOP
    PERFORM t.ok(t.err(format('SELECT church.queue_budget_sms(%L, %s, %s, %L)', k, MD, U,
                 E'ALIC Budget: x.\n\nReply STOP to opt out.')) LIKE 'unknown_budget_sms_kind%',
                 '3a not one of the 12: ' || k);
  END LOOP;
  PERFORM t.ok(t.err(format('SELECT church.queue_budget_sms(%L, %s, %s, %L)', 'budget_request_denied', MD, U,
               'ALIC Budget: ' || repeat('x', 124) || E'\n\nReply STOP to opt out.')) = 'budget_sms_body_not_one_plain_segment',
               '3b 161 characters is refused, never split');
  PERFORM t.ok(t.err(format('SELECT church.queue_budget_sms(%L, %s, %s, %L)', 'budget_request_denied', MD, U,
               'ALIC Budget: ' || repeat('x', 123) || E'\n\nReply STOP to opt out.')) IS NULL,
               '3b 160 characters is fine');
  PERFORM t.ok(t.err(format('SELECT church.queue_budget_sms(%L, %s, %s, %L)', 'budget_request_denied', MD, U,
               E'ALIC Budget: “curly”.\n\nReply STOP to opt out.')) = 'budget_sms_body_not_one_plain_segment',
               '3c a character outside plain GSM-7 is refused');
  PERFORM t.ok(t.err(format('SELECT church.queue_budget_sms(%L, %s, %s, %L)', 'budget_request_denied', MD, U,
               'ALIC Budget: no stop line.')) = 'budget_sms_body_not_one_plain_segment', '3d no STOP line, refused');
  PERFORM t.ok(t.err(format('SELECT church.queue_budget_sms(%L, %s, %s, %L)', 'budget_request_denied', MD, U,
               E'Hello.\n\nReply STOP to opt out.')) = 'budget_sms_body_not_one_plain_segment', '3e not from ALIC Budget, refused');
  RAISE NOTICE 'PASS 3 (only the 12 kinds; only one plain segment in the frame)';
END $a$;
RESET ROLE;
DELETE FROM church.notification_log WHERE kind = 'budget_request_denied' AND body LIKE '%xxxx%';

SET ROLE authenticated;
DO $a$
BEGIN
  PERFORM t.as_user('12');
  PERFORM t.ok(t.err(format('SELECT church.queue_budget_sms(%L, %L, ARRAY[%L]::UUID[], %L)', 'budget_request_denied',
               '00000000-0000-0000-0000-0000000000d1', t.u('12'), E'ALIC Budget: x.\n\nReply STOP to opt out.'))
               LIKE 'permission denied%', '3f a signed-in user cannot queue a text');
  PERFORM t.ok(t.err('SELECT church.sms_can_text_budget(''' || t.p('12') || ''')') LIKE 'permission denied%',
               '3g nor read the rule for someone else');
  RAISE NOTICE 'PASS 3b (the service role only)';
END $a$;
RESET ROLE;

DO $a$
DECLARE k TEXT;
BEGIN
  -- every kind the Children Ministry queued before is still accepted
  FOREACH k IN ARRAY ARRAY['check_in', 'check_out', 'volunteer_message', 'kids_auto_expired',
    'kids_access_granted', 'kids_late_pickup', 'kids_check_in_held', 'kids_hold_presented',
    'kids_incident_raised', 'kids_incident_to_parent', 'kids_medical_updated', 'kids_consent_resign_needed',
    'kids_consent_resign_reminder', 'kids_consent_resign_overdue', 'kids_consent_signed', 'kids_consent_filed',
    'kids_records_due', 'kids_consent_requested', 'kids_family_message', 'kids_parent_page',
    'kids_pickup_confirmation'] LOOP
    PERFORM t.ok(t.err(format('INSERT INTO church.notification_log (organization_id, kind, recipient_email, body, status) '
                              'VALUES (%L, %L, %L, %L, %L)', '00000000-0000-0000-0000-0000000000d1', k,
                              'kid@example.test', 'x', 'sent')) IS NULL, '3h still accepted: ' || k);
  END LOOP;
  PERFORM t.ok(t.err(format('INSERT INTO church.notification_log (organization_id, kind, recipient_email, body) '
                            'VALUES (%L, %L, %L, %L)', '00000000-0000-0000-0000-0000000000d1', 'budget_expense_cancelled',
                            'x@example.test', 'x')) LIKE '%chk_notification_kind%', '3i the log itself refuses any other budget kind');
  RAISE NOTICE 'PASS 3c (the kinds: all the old ones, plus the 12)';
END $a$;

-- ------------------------------------------------- 4. STOP is global, START undoes it
SET ROLE authenticated;
SELECT t.as_user('17');
SELECT church.set_my_budget_sms_consent(true);
RESET ROLE;
SET ROLE service_role;
DO $a$
DECLARE
  MD UUID := '00000000-0000-0000-0000-0000000000d1';
  B TEXT := E'ALIC Budget: The Board sent 1 budget request back with comments: alic.org/budget\n\nReply STOP to opt out.';
  _r RECORD;
BEGIN
  PERFORM t.ok(church.queue_budget_sms('budget_board_returned', MD, ARRAY[t.u('17')], B) = 1, '4 Dawit said yes: texted');
  SELECT * INTO _r FROM church.sms_inbound_keyword('+13015550117', 'STOP');
  PERFORM t.ok(church.queue_budget_sms('budget_board_returned', MD, ARRAY[t.u('17')], B) = 0, '4a STOP stops budget texts');
  PERFORM t.ok((SELECT program FROM church.sms_consent_events WHERE person_id = t.p('17') AND source = 'sms_reply')
               = 'all', '4b the STOP is logged for every program on the number');
  -- STOP on Marta's number stops her Children Ministry texts too: one switch
  PERFORM church.sms_inbound_keyword('301.555.0113', 'stop');
  PERFORM t.ok(NOT church.sms_can_text(t.p('13')), '4c STOP is the same switch for Children Ministry texts');
END $a$;
RESET ROLE;
SET ROLE authenticated;
DO $a$
BEGIN
  PERFORM t.as_user('17');
  PERFORM church.set_my_budget_sms_consent(true);
  PERFORM t.ok((SELECT opted_out_at IS NOT NULL AND NOT can_text FROM church.my_budget_sms_status()),
               '4d a budget yes after STOP does not undo the STOP (only START does)');
END $a$;
RESET ROLE;
SET ROLE service_role;
DO $a$
DECLARE
  MD UUID := '00000000-0000-0000-0000-0000000000d1';
  B TEXT := E'ALIC Budget: The Board sent 1 budget request back with comments: alic.org/budget\n\nReply STOP to opt out.';
  _r RECORD;
  _h TEXT;
BEGIN
  PERFORM church.sms_inbound_keyword('3015550117', 'START');
  PERFORM t.ok(church.queue_budget_sms('budget_board_returned', MD, ARRAY[t.u('17')], B) = 1, '4e START: texted again');
  SELECT * INTO _r FROM church.sms_inbound_keyword('+13015550117', 'HELP');
  PERFORM t.ok(_r.reply = 'ALIC alerts: Children Ministry and budget messages. Msg & data rates may apply. Reply STOP to opt out. Help: alic.org',
               '4f HELP names both programs');
  _h := _r.reply;
  PERFORM t.ok(length(_h) <= 160 AND t.gsm7(_h), '4g the HELP reply is one plain segment (' || length(_h) || ')');
  RAISE NOTICE 'PASS 4 (STOP stops everything; a yes does not undo it; START does; HELP)';
END $a$;
RESET ROLE;

-- ------------------------------------------------- 5. quiet hours and staleness
DO $a$
DECLARE MD UUID := '00000000-0000-0000-0000-0000000000d1';
        NY TEXT := 'America/New_York';
BEGIN
  PERFORM t.ok(church.budget_sms_not_before(MD, '2026-12-02 15:00'::TIMESTAMP AT TIME ZONE NY) IS NULL, '5a 3 PM: now');
  PERFORM t.ok(church.budget_sms_not_before(MD, '2026-12-02 08:00'::TIMESTAMP AT TIME ZONE NY) IS NULL, '5a 8 AM: now');
  PERFORM t.ok(church.budget_sms_not_before(MD, '2026-12-02 20:59'::TIMESTAMP AT TIME ZONE NY) IS NULL, '5a 8:59 PM: now');
  PERFORM t.ok(church.budget_sms_not_before(MD, '2026-12-02 21:00'::TIMESTAMP AT TIME ZONE NY)
               = '2026-12-03 08:00'::TIMESTAMP AT TIME ZONE NY, '5a 9 PM: 8 AM tomorrow');
  PERFORM t.ok(church.budget_sms_not_before(MD, '2026-12-02 23:30'::TIMESTAMP AT TIME ZONE NY)
               = '2026-12-03 08:00'::TIMESTAMP AT TIME ZONE NY, '5a 11:30 PM: 8 AM tomorrow');
  PERFORM t.ok(church.budget_sms_not_before(MD, '2026-12-03 02:00'::TIMESTAMP AT TIME ZONE NY)
               = '2026-12-03 08:00'::TIMESTAMP AT TIME ZONE NY, '5a 2 AM: 8 AM today');
  RAISE NOTICE 'PASS 5 (quiet hours, 9 PM to 8 AM)';
END $a$;

-- Everything so far is done; then one of each case, and one claim.
UPDATE church.notification_log SET status = 'sent';
INSERT INTO church.notification_log (organization_id, kind, channel, recipient_phone, recipient_email, body, created_at, not_before, subject) VALUES
  ('00000000-0000-0000-0000-0000000000d1', 'budget_request_denied', 'sms', '3015550111', NULL, 'x', now() - interval '13 hours', NULL, 'stale'),
  ('00000000-0000-0000-0000-0000000000d1', 'budget_request_denied', 'sms', '3015550111', NULL, 'x', now() - interval '20 hours', now() - interval '11 hours', 'held overnight'),
  ('00000000-0000-0000-0000-0000000000d1', 'budget_request_denied', 'sms', '3015550111', NULL, 'x', now(), now() + interval '1 hour', 'quiet hours'),
  ('00000000-0000-0000-0000-0000000000d1', 'budget_request_denied', 'sms', '3015550111', NULL, 'x', now() - interval '1 hour', NULL, 'fresh'),
  ('00000000-0000-0000-0000-0000000000d1', 'kids_medical_updated', 'email', NULL, 'k@example.test', 'x', now() - interval '13 hours', NULL, 'kids old'),
  ('00000000-0000-0000-0000-0000000000d1', 'check_in', 'sms', '3015550111', NULL, 'x', now() - interval '1 hour', NULL, 'kids fresh');
SET ROLE service_role;
DO $a$
DECLARE _claimed TEXT[];
BEGIN
  SELECT array_agg(subject ORDER BY subject) INTO _claimed FROM church.claim_queued_notifications(50);
  PERFORM t.ok(_claimed = ARRAY['fresh', 'held overnight', 'kids fresh', 'kids old'],
               '5b claimed: fresh, held overnight (11 h past 8 AM), and the Children rows as before; got '
               || coalesce(array_to_string(_claimed, ', '), 'none'));
  PERFORM t.ok((SELECT status FROM church.notification_log WHERE subject = 'stale') = 'skipped', '5c 13 hours late: skipped');
  PERFORM t.ok((SELECT status FROM church.notification_log WHERE subject = 'quiet hours') = 'queued', '5d quiet hours: waits');
  RAISE NOTICE 'PASS 5b (budget texts: 12 hours, then skipped; Children rows unchanged)';
END $a$;
RESET ROLE;

-- ------------------------------------------------- 6. who can read the log
SET ROLE authenticated;
DO $a$
BEGIN
  PERFORM t.as_user('30');
  PERFORM t.ok((SELECT count(*) FROM church.notification_log WHERE kind LIKE 'budget\_%') = 0,
               '6a the Children Ministry team cannot read budget texts');
  PERFORM t.ok((SELECT count(*) FROM church.notification_log WHERE kind NOT LIKE 'budget\_%') > 0,
               '6b and still reads its own');
  -- the log RPC (SECURITY DEFINER, so RLS does not apply): no budget rows either
  PERFORM t.ok((SELECT count(*) FROM church.kids_notification_log('00000000-0000-0000-0000-0000000000d1',
                  current_date - 7, current_date + 1) WHERE kind LIKE 'budget\_%') = 0,
               '6c the Children Ministry message log RPC shows no budget texts');
  PERFORM t.ok((SELECT count(*) FROM church.kids_notification_log('00000000-0000-0000-0000-0000000000d1',
                  current_date - 7, current_date + 1)) > 0,
               '6d and still shows the Children rows');
  RAISE NOTICE 'PASS 6 (budget rows are private to the service role)';
END $a$;
RESET ROLE;

SELECT 'ALL BUDGET SMS TESTS PASSED' AS result;
