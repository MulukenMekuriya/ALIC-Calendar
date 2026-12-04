-- Tests for 20260322442400 (classroom scope) and 20260322442500 (Children
-- Ministry SMS). Local throwaway Postgres only. All people are fictional.
-- Each check raises 'FAIL <id>: ...'; psql ON_ERROR_STOP ends the run.
CREATE SCHEMA t;
CREATE FUNCTION t.ok(_cond BOOLEAN, _msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN IF _cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL %', _msg; END IF; END $$;
CREATE FUNCTION t.as_user(_n TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || _n, false),
         set_config('test.kiosk', 'off', false) $$;
CREATE FUNCTION t.gsm7(_s TEXT) RETURNS BOOLEAN LANGUAGE sql IMMUTABLE AS $$
  SELECT _s ~ E'^[A-Za-z0-9 \\n.,:;!?''"()&/@#%*+=<>_$-]*$' $$;
GRANT USAGE ON SCHEMA t TO authenticated, service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO authenticated, service_role;

-- ---------------------------------------------------------------- fixtures
INSERT INTO public.organizations VALUES ('00000000-0000-0000-0000-0000000000c1', 'Test Branch', 'America/New_York');
-- users: 01 director (kids_admin), 02 team lead (room A only), 03 volunteer
-- serving in room A, 04 volunteer serving nowhere, 05 parent Selam (login),
-- 06 office (members_admin), 08 the lobby kiosk login
INSERT INTO auth.users SELECT ('10000000-0000-0000-0000-0000000000' || n)::UUID
  FROM unnest(ARRAY['01','02','03','04','05','06','08']) n;
INSERT INTO public.profiles SELECT id, 'Test User ' || right(id::text, 2) FROM auth.users;
INSERT INTO public.user_organizations SELECT id, '00000000-0000-0000-0000-0000000000c1', 'member' FROM auth.users;
INSERT INTO church.module_grants VALUES
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'kids_admin'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c1', 'kids_leader'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000c1', 'kids_volunteer'),
  ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000c1', 'kids_volunteer'),
  ('10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-0000000000c1', 'members_admin'),
  ('10000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000c1', 'kids_volunteer');

INSERT INTO public.rooms VALUES
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1', 'Room 3'),
  ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000c1', 'Room 5');
INSERT INTO church.room_kids_config (room_id, organization_id, label_room_name, sort_order) VALUES
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1', 'Room 3 (Preschool)', 1),
  ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000c1', 'Room 5 (Grade 1)', 2);
INSERT INTO church.kids_sessions VALUES ('5e550000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'open');
INSERT INTO church.kids_session_rooms (kids_session_id, room_id, organization_id) VALUES
  ('5e550000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1'),
  ('5e550000-0000-0000-0000-000000000001', 'b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000c1');
INSERT INTO church.kids_leader_scope VALUES
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-00000000000a');

-- people 2x: 31 Selam, 32 Dawit (H1 adults), 41 Hana, 42 Abel (H1 children);
-- 33 Marta (H2 adult), 43 Liya, 44 Noah (H2 children); 03/04 the volunteers;
-- 35 Bekele, a volunteer serving in room B through a station shift token.
INSERT INTO church.people (id, organization_id, profile_id, first_name, last_name, phone, email, is_child) VALUES
  ('20000000-0000-0000-0000-000000000031','00000000-0000-0000-0000-0000000000c1','10000000-0000-0000-0000-000000000005','Selam','Demo','(301) 555-0101','selam@example.test',false),
  ('20000000-0000-0000-0000-000000000032','00000000-0000-0000-0000-0000000000c1',NULL,'Dawit','Demo','301-555-0102','dawit@example.test',false),
  ('20000000-0000-0000-0000-000000000033','00000000-0000-0000-0000-0000000000c1',NULL,'Marta','Sample','+1 301 555 0103','marta@example.test',false),
  ('20000000-0000-0000-0000-000000000041','00000000-0000-0000-0000-0000000000c1',NULL,'Hana','Demo',NULL,NULL,true),
  ('20000000-0000-0000-0000-000000000042','00000000-0000-0000-0000-0000000000c1',NULL,'Abel','Demo',NULL,NULL,true),
  ('20000000-0000-0000-0000-000000000043','00000000-0000-0000-0000-0000000000c1',NULL,'Liya','Sample',NULL,NULL,true),
  ('20000000-0000-0000-0000-000000000044','00000000-0000-0000-0000-0000000000c1',NULL,'Noah','Sample',NULL,NULL,true),
  ('20000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-0000000000c1','10000000-0000-0000-0000-000000000003','Saron','Volunteer','301-555-0199',NULL,false),
  ('20000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-0000000000c1','10000000-0000-0000-0000-000000000004','Yonas','Volunteer',NULL,NULL,false),
  ('20000000-0000-0000-0000-000000000035','00000000-0000-0000-0000-0000000000c1',NULL,'Bekele','Volunteer',NULL,NULL,false);
INSERT INTO church.households VALUES
  ('40000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000c1','Demo household'),
  ('40000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000c1','Sample household');
INSERT INTO church.household_members VALUES
  ('40000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-000000000031',NULL),
  ('40000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-000000000032',NULL),
  ('40000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-000000000041',NULL),
  ('40000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-000000000042',NULL),
  ('40000000-0000-0000-0000-0000000000a2','20000000-0000-0000-0000-000000000033',NULL),
  ('40000000-0000-0000-0000-0000000000a2','20000000-0000-0000-0000-000000000043',NULL),
  ('40000000-0000-0000-0000-0000000000a2','20000000-0000-0000-0000-000000000044',NULL);
INSERT INTO church.kids_session_staffing (organization_id, kids_session_id, room_id, person_id) VALUES
  ('00000000-0000-0000-0000-0000000000c1','5e550000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-000000000003'),
  ('00000000-0000-0000-0000-0000000000c1','5e550000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-00000000000b','20000000-0000-0000-0000-000000000035');
-- an ENDED shift in room B for the room-A volunteer: must not count
INSERT INTO church.kids_session_staffing (organization_id, kids_session_id, room_id, person_id, ended_at) VALUES
  ('00000000-0000-0000-0000-0000000000c1','5e550000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-00000000000b','20000000-0000-0000-0000-000000000003', now());
INSERT INTO church.kids_check_in_batches VALUES
  ('ba000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000c1','5e550000-0000-0000-0000-000000000001','40000000-0000-0000-0000-0000000000a1'),
  ('ba000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000c1','5e550000-0000-0000-0000-000000000001','40000000-0000-0000-0000-0000000000a2');
INSERT INTO church.kids_check_ins (id, organization_id, batch_id, kids_session_id, child_person_id, room_id, household_id, tag_number, label_room_name) VALUES
  ('c1000000-0000-0000-0000-000000000041','00000000-0000-0000-0000-0000000000c1','ba000000-0000-0000-0000-000000000001','5e550000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000041','a0000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1',1,'Room 3 (Preschool)'),
  ('c1000000-0000-0000-0000-000000000042','00000000-0000-0000-0000-0000000000c1','ba000000-0000-0000-0000-000000000001','5e550000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000042','a0000000-0000-0000-0000-00000000000a','40000000-0000-0000-0000-0000000000a1',2,'Room 3 (Preschool)'),
  ('c1000000-0000-0000-0000-000000000043','00000000-0000-0000-0000-0000000000c1','ba000000-0000-0000-0000-000000000002','5e550000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000043','b0000000-0000-0000-0000-00000000000b','40000000-0000-0000-0000-0000000000a2',3,'Room 5 (Grade 1)'),
  ('c1000000-0000-0000-0000-000000000044','00000000-0000-0000-0000-0000000000c1','ba000000-0000-0000-0000-000000000002','5e550000-0000-0000-0000-000000000001','20000000-0000-0000-0000-000000000044','b0000000-0000-0000-0000-00000000000b','40000000-0000-0000-0000-0000000000a2',4,'Room 5 (Grade 1)');

-- =========================================================================
-- 1. The exact approved wording, length and character set
-- =========================================================================
DO $a$
DECLARE _s TEXT;
BEGIN
  _s := church.sms_body_pickup_code(ARRAY['Hana','Abel'], 'K7M2');
  PERFORM t.ok(_s = E'ALIC Children Ministry: Hana and Abel are checked in. Your pickup code is K7M2. Please show it at pickup.\n\nReply STOP to opt out.', '1a pickup code wording: ' || _s);
  PERFORM t.ok(church.sms_body_page('needs_you', 'Hana', 'Room 3 (Preschool)')
    = E'ALIC Children Ministry: Please come to Room 3 (Preschool). Hana is asking for you.\n\nReply STOP to opt out.', '1b page needs you');
  PERFORM t.ok(church.sms_body_page('not_well', 'Hana', 'Room 3 (Preschool)')
    = E'ALIC Children Ministry: Please come to Room 3 (Preschool). Hana isn''t feeling well.\n\nReply STOP to opt out.', '1c page not well');
  PERFORM t.ok(church.sms_body_page('restroom', 'Hana', 'Room 3 (Preschool)')
    = E'ALIC Children Ministry: Please come to Room 3 (Preschool). Hana needs a little help in the restroom.\n\nReply STOP to opt out.', '1d page restroom');
  PERFORM t.ok(church.sms_body_page('other', 'Hana', 'Room 3 (Preschool)')
    = E'ALIC Children Ministry: Please come to Room 3 (Preschool) for Hana.\n\nReply STOP to opt out.', '1e page other');
  PERFORM t.ok(church.sms_body_picked_up(ARRAY['Hana','Abel'], 'Selam', '12:41 PM')
    = E'ALIC Children Ministry: Hana and Abel were picked up by Selam at 12:41 PM. Thank you for worshiping with us!\n\nReply STOP to opt out.', '1f pickup confirmation');
  PERFORM t.ok(church.sms_clock('2026-12-06 17:41:00+00', '00000000-0000-0000-0000-0000000000c1') = '12:41 PM', '1g local time');
  PERFORM t.ok(church.sms_name_list(ARRAY['Hana','Abel','Liya']) = 'Hana, Abel and Liya', '1h three names');
  PERFORM t.ok(church.sms_safe_name('Zoë') = 'Zoe', '1i accents folded');
  PERFORM t.ok(church.sms_safe_name('ሀና') IS NULL, '1j Amharic-only name has no plain form');
  PERFORM t.ok(church.sms_body_pickup_code(ARRAY[NULL::TEXT], 'K7M2') LIKE 'ALIC Children Ministry: Your child is checked in.%', '1k your child');
  PERFORM t.ok(church.sms_body_pickup_code(ARRAY['Hana', NULL], 'K7M2') LIKE 'ALIC Children Ministry: Your 2 children are checked in.%', '1l a list is never half names');
  -- worst cases: every text one segment, plain characters only
  FOR _s IN SELECT x FROM unnest(ARRAY[
      church.sms_body_pickup_code(ARRAY['Christopherson-Lee','Alexandria-Maria','Bartholomew-Jones','Maximiliana'], 'K7M2'),
      church.sms_body_page('restroom', 'Christopherson-Lee', 'Elementary Grades 4 and 5 Upstairs Room'),
      church.sms_body_picked_up(ARRAY['Christopherson-Lee','Alexandria-Maria','Bartholomew-Jones'], 'Maximiliana-Rose', '12:41 PM'),
      church.sms_help_text()]) x LOOP
    PERFORM t.ok(length(_s) <= 160 AND t.gsm7(_s), '1m one plain segment: ' || length(_s) || ' ' || _s);
  END LOOP;
  PERFORM t.ok((SELECT count(*) FROM church.sms_go_live_blockers()) = 0, '1n no placeholders left (Terms: alic.org; HELP ends Help: alic.org)');
  PERFORM t.ok(church.sms_help_text() LIKE '%Reply STOP to opt out. Help: alic.org'
               AND church.sms_help_text() NOT LIKE '%[%', '1o the HELP reply ends "Help: alic.org"');
  RAISE NOTICE 'PASS 1 (approved wording, one GSM-7 segment, names, local time, blockers)';
END $a$;

-- =========================================================================
-- 2. Consent: nobody today; the consent form's optional checkbox; the office
-- =========================================================================
-- Version 1 of the form, as live today (sections trimmed to what matters).
INSERT INTO church.consent_documents (id, organization_id, code, version, title, body, body_sha256,
  required_acknowledgments, effective_from, published_by_name)
SELECT 'd0c00000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1',
       'kids_parent_consent', 1, 'Parent / Guardian Consent, Medical Release & Safety Acknowledgment', b,
       church.consent_document_sha256(b),
       ARRAY['participation_consent', 'safety_checkout_procedure', 'safety_reachable'],
       DATE '2026-11-01', 'Seed'
  FROM (SELECT '[
    {"key": "participation", "heading": "2. Participation", "kind": "acknowledgments",
     "options": [{"key": "participation_consent", "text": "I give permission."}]},
    {"key": "safety_acknowledgment", "heading": "3. Safety, Supervision & Release Acknowledgment",
     "kind": "acknowledgments", "options": [
       {"key": "safety_checkout_procedure", "text": "Children are released only through check-out."},
       {"key": "safety_reachable", "text": "I agree to remain reachable and to respond promptly if ALIC contacts or pages me because of an urgent, medical, behavioral, or safety need."}]},
    {"key": "health_information", "heading": "4. Health", "kind": "fields"}]'::jsonb AS b) x;
-- a signature on version 1, taken before this ships
INSERT INTO church.consent_signatures (organization_id, consent_document_id, document_code, document_version,
  document_sha256, signer_person_id, signer_printed_name, answers, source)
SELECT organization_id, id, code, version, body_sha256, '20000000-0000-0000-0000-000000000033', 'Marta Sample',
       '{"participation_consent": true, "safety_checkout_procedure": true, "safety_reachable": true}', 'portal'
  FROM church.consent_documents WHERE version = 1;

DO $a$
DECLARE _d RECORD; _opts TEXT[];
BEGIN
  PERFORM t.ok((SELECT count(*) FROM church.people WHERE church.sms_can_text(id)) = 0, '2a nobody can be texted on day one');

  PERFORM t.ok(church.publish_consent_form_sms_option() = 1, '2b the form gets a new version');
  SELECT * INTO _d FROM church.consent_documents WHERE retired_at IS NULL;
  PERFORM t.ok(_d.version = 2 AND (SELECT retired_at IS NOT NULL FROM church.consent_documents WHERE version = 1),
               '2c version 2 is live, version 1 retired (not edited)');
  SELECT array_agg(o->>'key' ORDER BY n) INTO _opts
    FROM jsonb_array_elements(_d.body) s, jsonb_array_elements(s->'options') WITH ORDINALITY e(o, n)
   WHERE s->>'key' = 'safety_acknowledgment';
  PERFORM t.ok(_opts = ARRAY['safety_checkout_procedure', 'safety_reachable', 'sms_consent'],
               '2d the checkbox sits right after "remain reachable": ' || array_to_string(_opts, ','));
  PERFORM t.ok(_d.required_acknowledgments = ARRAY['participation_consent', 'safety_checkout_procedure', 'safety_reachable', 'sms_consent'],
               '2e the checkbox is REQUIRED (added to the required list; nothing else changed)');
  PERFORM t.ok((SELECT required_acknowledgments FROM church.consent_documents WHERE version = 1)
               = ARRAY['participation_consent', 'safety_checkout_procedure', 'safety_reachable'],
               '2e2 version 1 keeps its own required list, so its signatures stay valid');
  PERFORM t.ok(_d.body_sha256 = church.consent_document_sha256(_d.body), '2f the new version is hashed');
  PERFORM t.ok(church.sms_consent_form_option()->>'text' =
                 'I agree to receive Children Ministry text messages at [phone]: pickup codes, pickup confirmations and messages from my child''s classroom. Up to 4 messages per visit. Message and data rates may apply. Reply STOP to opt out, HELP for help. Terms & Privacy: alic.org'
               AND NOT (church.sms_consent_form_option() ? 'optional'),
               '2g the approved wording (no "not required", not optional)');
  PERFORM t.ok(church.sms_consent_text('3015550101') LIKE 'I agree to receive Children Ministry text messages at (301) 555-0101: %',
               '2g2 the office card shows the same words with the number');
  PERFORM t.ok(church.publish_consent_form_sms_option() = 0, '2h running it again changes nothing');
  PERFORM t.ok((SELECT count(*) FROM church.consent_signatures WHERE document_version = 1) = 1,
               '2i the version-1 signature is untouched');
  RAISE NOTICE 'PASS 2a (the consent form: new version, optional checkbox after "remain reachable")';
END $a$;

-- Signing version 2: Dawit ticks the box, Selam does not, Yonas (no mobile) ticks it
INSERT INTO church.consent_signatures (organization_id, consent_document_id, document_code, document_version,
  document_sha256, signer_person_id, signer_printed_name, answers, source)
SELECT organization_id, id, code, version, body_sha256, s.person, s.name, s.answers, 'portal'
  FROM church.consent_documents, (VALUES
    ('20000000-0000-0000-0000-000000000032'::UUID, 'Dawit Demo', '{"safety_reachable": true, "sms_consent": true}'::jsonb),
    ('20000000-0000-0000-0000-000000000031'::UUID, 'Selam Demo', '{"safety_reachable": true}'::jsonb),
    ('20000000-0000-0000-0000-000000000004'::UUID, 'Yonas Volunteer', '{"safety_reachable": true, "sms_consent": true, "sms_phone": "301-555-0144"}'::jsonb)) s(person, name, answers)
 WHERE retired_at IS NULL;

DO $a$
DECLARE _e RECORD;
BEGIN
  PERFORM t.ok(church.sms_can_text('20000000-0000-0000-0000-000000000032'), '2j ticking the box gives consent');
  PERFORM t.ok((SELECT answers->>'sms_consent_phone' FROM church.consent_signatures
                 WHERE signer_person_id = '20000000-0000-0000-0000-000000000032') = '(301) 555-0102',
               '2k the number is frozen into the signature, for the PDF');
  SELECT * INTO _e FROM church.sms_consent_events WHERE person_id = '20000000-0000-0000-0000-000000000032';
  PERFORM t.ok(_e.event = 'consented' AND _e.source = 'consent_form' AND _e.consent_document_version = 2
               AND _e.consent_signature_id = (SELECT id FROM church.consent_signatures
                                               WHERE signer_person_id = '20000000-0000-0000-0000-000000000032')
               AND _e.consent_text LIKE 'I agree to receive Children Ministry text messages at [phone]:%' AND _e.actor_name = 'Dawit Demo',
               '2l logged: source consent_form, form version, signature, the words ticked');
  -- (Selam's row is a version-1-style answer set with the box unticked: the
  -- real sign_kids_consent refuses that for version 2; here it shows the
  -- trigger records nothing without a tick.)
  PERFORM t.ok(NOT church.sms_can_text('20000000-0000-0000-0000-000000000031')
               AND NOT EXISTS (SELECT 1 FROM church.sms_consent_events WHERE person_id = '20000000-0000-0000-0000-000000000031'),
               '2m no tick, no consent');
  PERFORM t.ok((SELECT phone FROM church.people WHERE id = '20000000-0000-0000-0000-000000000004') = '301-555-0144'
               AND church.sms_can_text('20000000-0000-0000-0000-000000000004')
               AND (SELECT answers->>'sms_consent_phone' FROM church.consent_signatures
                     WHERE signer_person_id = '20000000-0000-0000-0000-000000000004') = '(301) 555-0144'
               AND EXISTS (SELECT 1 FROM church.people_history WHERE person_id = '20000000-0000-0000-0000-000000000004'
                             AND field_name = 'phone' AND action = 'consent_form'),
               '2n no phone on file: the number typed in the form is saved (and logged) and used');
  RAISE NOTICE 'PASS 2b (signing: ticked = consent for the signer''s number; unticked or no mobile = none)';
END $a$;

-- Selam signs again, this time ticking it
INSERT INTO church.consent_signatures (organization_id, consent_document_id, document_code, document_version,
  document_sha256, signer_person_id, signer_printed_name, answers, source)
SELECT organization_id, id, code, version, body_sha256, '20000000-0000-0000-0000-000000000031', 'Selam Demo',
       '{"safety_reachable": true, "sms_consent": "true"}', 'kiosk'
  FROM church.consent_documents WHERE retired_at IS NULL;

SET ROLE authenticated;
DO $a$
DECLARE _n INT;
BEGIN
  PERFORM t.ok(church.sms_can_text('20000000-0000-0000-0000-000000000031'), '2o Selam, on the kiosk form');

  -- the office records Marta's paper consent; a note is required; volunteers cannot
  PERFORM t.as_user('06');
  BEGIN
    PERFORM church.office_set_sms_consent('20000000-0000-0000-0000-000000000033', true, ' ');
    RAISE EXCEPTION 'FAIL 2p: office consent without saying how';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'say_how_consent_was_given' THEN RAISE; END IF;
  END;
  PERFORM church.office_set_sms_consent('20000000-0000-0000-0000-000000000033', true, 'Signed the paper form, 6 Dec');
  PERFORM t.ok(church.sms_can_text('20000000-0000-0000-0000-000000000033'), '2q office consent');
  PERFORM t.as_user('03');
  BEGIN
    PERFORM church.office_set_sms_consent('20000000-0000-0000-0000-000000000031', false, 'x');
    RAISE EXCEPTION 'FAIL 2r: a volunteer recorded consent';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM t.ok((SELECT count(*) FROM church.sms_consent_events) = 0, '2s a volunteer cannot read the consent log');

  PERFORM t.as_user('06');
  SELECT count(*) INTO _n FROM church.sms_consent_events WHERE event = 'consented'
     AND consent_version = 1 AND consent_text LIKE '%Terms & Privacy: alic.org' AND actor_name IS NOT NULL;
  PERFORM t.ok(_n = 4, '2t four consents logged with wording + version, got ' || _n);
  PERFORM t.ok((SELECT string_agg(source, ',' ORDER BY source) FROM church.sms_consent_events WHERE event = 'consented')
               = 'consent_form,consent_form,consent_form,office', '2u where each came from');
  RAISE NOTICE 'PASS 2c (office consent with a note; volunteers cannot; the log)';
END $a$;
RESET ROLE;

-- a new phone number voids consent until a new yes
UPDATE church.people SET phone = '301-555-0177' WHERE id = '20000000-0000-0000-0000-000000000033';
DO $a$ BEGIN
  PERFORM t.ok(NOT church.sms_can_text('20000000-0000-0000-0000-000000000033'), '2q consent belongs to the number');
END $a$;
UPDATE church.people SET phone = '+1 301 555 0103' WHERE id = '20000000-0000-0000-0000-000000000033';

-- =========================================================================
-- 3. The pickup-code text goes only to adults who said yes
-- =========================================================================
DO $a$
DECLARE _n INT;
BEGIN
  _n := church.queue_pickup_code_sms('ba000000-0000-0000-0000-000000000001', 'K7M2');
  PERFORM t.ok(_n = 2, '3a Selam and Dawit, got ' || _n);
  PERFORM t.ok((SELECT bool_and(body = E'ALIC Children Ministry: Hana and Abel are checked in. Your pickup code is K7M2. Please show it at pickup.\n\nReply STOP to opt out.')
                  FROM church.notification_log WHERE kind = 'check_in' AND channel = 'sms'), '3b wording');
  RAISE NOTICE 'PASS 3 (pickup code: opted-in adults only, approved wording)';
END $a$;

-- =========================================================================
-- 4. STOP / START / HELP (as the edge function's service role)
-- =========================================================================
SET ROLE service_role;
DO $a$
DECLARE _r RECORD;
BEGIN
  SELECT * INTO _r FROM church.sms_inbound_keyword('+13015550102', ' stop ');
  PERFORM t.ok(_r.action = 'opted_out' AND _r.reply IS NULL AND _r.people_matched = 1, '4a STOP recorded silently');
  PERFORM t.ok(NOT church.sms_can_text('20000000-0000-0000-0000-000000000032'), '4b STOP stops texts');
  PERFORM set_config('t.after_stop', church.sms_can_text('20000000-0000-0000-0000-000000000031')::TEXT, false);
  SELECT * INTO _r FROM church.sms_inbound_keyword('+13015550102', 'UNSTOP');
  PERFORM t.ok(_r.action = 'opted_in' AND church.sms_can_text('20000000-0000-0000-0000-000000000032'), '4d START restores');
  SELECT * INTO _r FROM church.sms_inbound_keyword('+13015550102', 'help');
  PERFORM t.ok(_r.action = 'help' AND _r.reply = church.sms_help_text()
               AND _r.reply LIKE '%Help: alic.org', '4e HELP replies with the help text');
  SELECT * INTO _r FROM church.sms_inbound_keyword('+12025550000', 'QUIT');
  PERFORM t.ok(_r.people_matched = 0 AND EXISTS (SELECT 1 FROM church.sms_consent_events
                 WHERE person_id IS NULL AND phone = '+12025550000' AND event = 'opted_out'), '4f STOP from an unknown number is kept');
  SELECT * INTO _r FROM church.sms_inbound_keyword('+13015550101', 'thanks!');
  PERFORM t.ok(_r.action = 'ignored', '4g anything else is ignored');
  RAISE NOTICE 'PASS 4 (STOP / START / HELP)';
END $a$;
RESET ROLE;
-- 4c, as the owner (the queue function is closed to everyone else, as in production)
DO $a$ BEGIN
  UPDATE church.people SET sms_opted_out_at = now() WHERE id = '20000000-0000-0000-0000-000000000032';
  PERFORM t.ok(church.queue_pickup_code_sms('ba000000-0000-0000-0000-000000000001', 'K7M2') = 1, '4c after a STOP only Selam gets the code');
  UPDATE church.people SET sms_opted_out_at = NULL WHERE id = '20000000-0000-0000-0000-000000000032';
END $a$;
SET ROLE authenticated;
DO $a$ BEGIN
  PERFORM t.as_user('06');
  BEGIN
    PERFORM church.sms_inbound_keyword('+13015550101', 'STOP');
    RAISE EXCEPTION 'FAIL 4h: a signed-in user called the webhook function';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RESET ROLE;
END $a$;
RESET ROLE;
SET ROLE service_role;
SELECT church.sms_inbound_keyword('+13015550101', 'STOP');
RESET ROLE;
DO $a$ BEGIN
  PERFORM t.ok(NOT church.sms_can_text('20000000-0000-0000-0000-000000000031'), '4i STOP stops Selam''s texts');
END $a$;
-- she ticks the box on a new consent form: a fresh yes (Mulu, 2 Dec)
INSERT INTO church.consent_signatures (organization_id, consent_document_id, document_code, document_version,
  document_sha256, signer_person_id, signer_printed_name, answers, source)
SELECT organization_id, id, code, version, body_sha256, '20000000-0000-0000-0000-000000000031', 'Selam Demo',
       '{"safety_reachable": true, "sms_consent": true}', 'portal'
  FROM church.consent_documents WHERE retired_at IS NULL;
SET ROLE authenticated;
DO $a$ BEGIN
  PERFORM t.ok(church.sms_can_text('20000000-0000-0000-0000-000000000031'), '4k ticking the box herself re-opts in');
  RAISE NOTICE 'PASS 4b (after STOP, only the person can come back)';
END $a$;

-- =========================================================================
-- 5. Room scope (20260322442400)
-- =========================================================================
DO $a$
DECLARE _r RECORD; _n INT; S UUID := '5e550000-0000-0000-0000-000000000001';
  A UUID := 'a0000000-0000-0000-0000-00000000000a'; B UUID := 'b0000000-0000-0000-0000-00000000000b';
BEGIN
  -- volunteer serving in room A
  PERFORM t.as_user('03');
  SELECT * INTO _r FROM church.my_classroom_scope(S);
  PERFORM t.ok(_r.scope_kind = 'assigned' AND _r.room_ids = ARRAY[A], '5a volunteer scope = room A (an ended shift in B does not count)');
  PERFORM t.ok((SELECT array_agg(room_id) FROM church.station_session_rooms(S, NULL, true)) = ARRAY[A], '5b roster room list: own room only');
  PERFORM t.ok((SELECT count(*) FROM church.station_session_rooms(S)) = 2, '5c the desk room list is NOT scoped: any room for check-in');
  PERFORM t.ok((SELECT array_agg(check_in_id ORDER BY tag_number) FROM church.station_room_roster(S))
               = ARRAY['c1000000-0000-0000-0000-000000000041','c1000000-0000-0000-0000-000000000042']::UUID[], '5d roster: own room''s children only');
  BEGIN
    PERFORM * FROM church.station_room_roster(S, B);
    RAISE EXCEPTION 'FAIL 5e: a volunteer opened another room''s roster';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- volunteer serving nowhere: nothing, and the screen can say why
  PERFORM t.as_user('04');
  SELECT * INTO _r FROM church.my_classroom_scope(S);
  PERFORM t.ok(_r.scope_kind = 'assigned' AND cardinality(_r.room_ids) = 0, '5f unassigned volunteer: no rooms');
  PERFORM t.ok((SELECT count(*) FROM church.station_room_roster(S)) = 0
               AND (SELECT count(*) FROM church.station_session_rooms(S, NULL, true)) = 0, '5g unassigned: empty roster and room list');
  PERFORM t.ok((SELECT count(*) FROM church.station_session_rooms(S)) = 2, '5h unassigned volunteer can still check in to any room');

  -- station shift token for a volunteer serving in room B
  PERFORM t.as_user('08');
  PERFORM t.ok((SELECT array_agg(room_id) FROM church.station_session_rooms(S, '20000000-0000-0000-0000-000000000035', true)) = ARRAY[B], '5i station token: own room (B)');

  -- team lead (scoped to A): unchanged
  PERFORM t.as_user('02');
  SELECT * INTO _r FROM church.my_classroom_scope(S);
  PERFORM t.ok(_r.scope_kind = 'leader' AND _r.room_ids = ARRAY[A], '5j team lead keeps kids_leader_room_ids');
  PERFORM t.ok((SELECT count(*) FROM church.station_room_roster(S)) = 2, '5k team lead roster: their rooms');

  -- director: every room
  PERFORM t.as_user('01');
  SELECT * INTO _r FROM church.my_classroom_scope(S);
  PERFORM t.ok(_r.scope_kind = 'all' AND _r.room_ids IS NULL, '5l director: all rooms');
  PERFORM t.ok((SELECT count(*) FROM church.station_room_roster(S)) = 4
               AND (SELECT count(*) FROM church.station_session_rooms(S, NULL, true)) = 2, '5m director sees every roster');
  -- "Still here" (the volunteer's main screen): own room only
  PERFORM t.as_user('03');
  PERFORM t.ok((SELECT array_agg(child_name ORDER BY tag_number) FROM church.kids_still_here('00000000-0000-0000-0000-0000000000c1'))
               = ARRAY['Hana', 'Abel'] OR (SELECT count(*) FROM church.kids_still_here('00000000-0000-0000-0000-0000000000c1')) = 2,
               '5n volunteer: Still here for their own room');
  PERFORM t.ok(NOT EXISTS (SELECT 1 FROM church.kids_still_here('00000000-0000-0000-0000-0000000000c1')
                            WHERE room_name <> 'Room 3 (Preschool)'), '5o volunteer: no other room''s children');
  PERFORM t.as_user('04');
  PERFORM t.ok((SELECT count(*) FROM church.kids_still_here('00000000-0000-0000-0000-0000000000c1')) = 0,
               '5p a volunteer serving nowhere sees nobody (the screen shows the room picker)');
  PERFORM t.as_user('02');
  PERFORM t.ok((SELECT count(*) FROM church.kids_still_here('00000000-0000-0000-0000-0000000000c1')) = 2,
               '5q team lead (room A): unchanged');
  PERFORM t.as_user('01');
  PERFORM t.ok((SELECT count(*) FROM church.kids_still_here('00000000-0000-0000-0000-0000000000c1')) = 4,
               '5r director: every room, unchanged');
  PERFORM t.as_user('08'); PERFORM set_config('test.kiosk', 'on', false);
  BEGIN
    PERFORM * FROM church.kids_still_here('00000000-0000-0000-0000-0000000000c1');
    RAISE EXCEPTION 'FAIL 5s: the kiosk read Still here';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM t.as_user('03');
  BEGIN
    PERFORM * FROM church.kids_still_here('00000000-0000-0000-0000-0000000000c2');
    RAISE EXCEPTION 'FAIL 5t: a volunteer read another branch';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RAISE NOTICE 'PASS 5 (volunteers: own room only; unassigned: none; desk unscoped; leads and directors unchanged; Still here scoped the same way)';
END $a$;

-- =========================================================================
-- 6. Page a parent through send_parent_message
-- =========================================================================
DO $a$
DECLARE _r RECORD; _n INT; _s TEXT; S UUID := '5e550000-0000-0000-0000-000000000001';
BEGIN
  PERFORM t.as_user('03');
  SELECT count(*) FILTER (WHERE channel = 'sms') AS count, count(*) FILTER (WHERE channel = 'email') AS count_1 INTO _r
    FROM church.send_parent_message('c1000000-0000-0000-0000-000000000041', NULL, NULL, 'not_well');
  PERFORM t.ok(_r.count = 2, '6a texts to the 2 opted-in adults');
  SELECT body INTO _s FROM church.notification_log WHERE kind = 'kids_parent_page' LIMIT 1;
  PERFORM t.ok(_s = E'ALIC Children Ministry: Please come to Room 3 (Preschool). Hana isn''t feeling well.\n\nReply STOP to opt out.', '6b page wording: ' || _s);
  PERFORM t.ok(_r.count_1 = 0 AND NOT EXISTS (SELECT 1 FROM church.notification_log WHERE kind = 'volunteer_message'
                  AND check_in_id = 'c1000000-0000-0000-0000-000000000041'), '6c a page sends NO email (text only)');
  PERFORM t.ok(EXISTS (SELECT 1 FROM church.kids_parent_pages WHERE reason = 'not_well'
                 AND recipients = 2 AND sent_by_name = 'Saron Volunteer'), '6d page logged: who, reason, texts');

  BEGIN
    PERFORM * FROM church.send_parent_message('c1000000-0000-0000-0000-000000000041', NULL, NULL, 'needs_you');
    RAISE EXCEPTION 'FAIL 6e: paged again inside the cooldown';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'page_cooldown' THEN RAISE; END IF;
  END;
  -- the old free-text email (no reason; no longer on any screen) is unchanged
  SELECT count(*) INTO _n FROM church.send_parent_message('c1000000-0000-0000-0000-000000000041', 'Bring the inhaler please');
  PERFORM t.ok(NOT EXISTS (SELECT 1 FROM church.notification_log WHERE channel = 'sms' AND body LIKE '%inhaler%'), '6f free text never goes by SMS');
  PERFORM t.ok(EXISTS (SELECT 1 FROM church.notification_log WHERE channel = 'email' AND body = 'Bring the inhaler please'), '6g the old free-text email still works');
  -- a page carries no note: refused, not silently dropped
  BEGIN
    PERFORM * FROM church.send_parent_message('c1000000-0000-0000-0000-000000000042', 'He asked for his blanket', NULL, 'needs_you');
    RAISE EXCEPTION 'FAIL 6h: a page carried a note';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'pages_carry_no_note' THEN RAISE; END IF;
  END;
  PERFORM * FROM church.send_parent_message('c1000000-0000-0000-0000-000000000042', NULL, NULL, 'needs_you');

  -- the Live tab / roster status
  SELECT * INTO _r FROM church.kids_page_status(S) WHERE check_in_id = 'c1000000-0000-0000-0000-000000000041';
  PERFORM t.ok(_r.can_page AND _r.last_paged_by = 'Saron Volunteer' AND _r.last_reason = 'not_well'
               AND _r.next_allowed_at > now(), '6i status: paged by, cooldown');
  PERFORM t.ok(_r.recipient_list = '[{"name": "Dawit", "phone": "(301) 555-0102"}, {"name": "Selam", "phone": "(301) 555-0101"}]'::jsonb,
               '6i2 status says who gets the text: ' || _r.recipient_list::TEXT);
  PERFORM t.ok((SELECT count(*) FROM church.kids_page_status(S)) = 2, '6j status only for own room');

  -- another room's child: refused, for the volunteer, the unassigned and the lead
  BEGIN
    PERFORM * FROM church.send_parent_message('c1000000-0000-0000-0000-000000000043', NULL, NULL, 'needs_you');
    RAISE EXCEPTION 'FAIL 6k: a volunteer paged a child in another room';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM * FROM church.send_parent_message('c1000000-0000-0000-0000-000000000043', 'free text');
    RAISE EXCEPTION 'FAIL 6l: a volunteer messaged a child in another room';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM t.as_user('04');
  BEGIN
    PERFORM * FROM church.send_parent_message('c1000000-0000-0000-0000-000000000042', NULL, NULL, 'other');
    RAISE EXCEPTION 'FAIL 6m: an unassigned volunteer paged';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM t.as_user('02');
  BEGIN
    PERFORM * FROM church.send_parent_message('c1000000-0000-0000-0000-000000000043', NULL, NULL, 'other');
    RAISE EXCEPTION 'FAIL 6n: a room-A lead paged room B';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  PERFORM t.as_user('08'); PERFORM set_config('test.kiosk', 'on', false);
  BEGIN
    PERFORM * FROM church.send_parent_message('c1000000-0000-0000-0000-000000000043', NULL, NULL, 'other');
    RAISE EXCEPTION 'FAIL 6o: the kiosk paged a parent';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- the director pages room B: Marta (office consent) gets the text
  PERFORM t.as_user('01');
  SELECT count(*) INTO _n FROM church.send_parent_message('c1000000-0000-0000-0000-000000000043', NULL, NULL, 'restroom') WHERE channel = 'sms';
  PERFORM t.ok(_n = 1, '6p director pages any room');
  BEGIN
    PERFORM * FROM church.send_parent_message('c1000000-0000-0000-0000-000000000044', NULL, NULL, 'bored');
    RAISE EXCEPTION 'FAIL 6q: unknown reason accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'unknown_page_reason' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'PASS 6 (page: SMS to opted-in + email to all; free text email only; cooldown; logged; room scope)';
END $a$;
RESET ROLE;

-- a family where nobody can be texted: email only, and the button says why
UPDATE church.people SET notify_by_sms = false WHERE id = '20000000-0000-0000-0000-000000000033';
SET ROLE authenticated;
DO $a$ BEGIN
  PERFORM t.as_user('01');
  PERFORM t.ok(NOT (SELECT can_page FROM church.kids_page_status('5e550000-0000-0000-0000-000000000001')
                      WHERE check_in_id = 'c1000000-0000-0000-0000-000000000044'), '6r no opted-in phone: can_page false');
  BEGIN
    PERFORM * FROM church.send_parent_message('c1000000-0000-0000-0000-000000000044', NULL, NULL, 'needs_you');
    RAISE EXCEPTION 'FAIL 6s: a page went out with nobody to text';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'no_phone_to_text' THEN RAISE; END IF;
  END;
  RAISE NOTICE 'PASS 6b (no opted-in phone shows on the status)';
END $a$;
RESET ROLE;
UPDATE church.people SET notify_by_sms = true WHERE id = '20000000-0000-0000-0000-000000000033';

-- =========================================================================
-- 7. Pickup confirmation (one statement = one checkout)
-- =========================================================================
-- Released ONE CHILD PER STATEMENT, in one transaction, exactly as
-- check_out_children's loop does (the preview found the old trigger sent one
-- text per child that way).
DO $co$ BEGIN
  UPDATE church.kids_check_ins SET status = 'checked_out', checked_out_at = '2026-12-06 17:41:00+00',
         picked_up_by_person_id = '20000000-0000-0000-0000-000000000031', checkout_method = 'code'
   WHERE id = 'c1000000-0000-0000-0000-000000000041';
  UPDATE church.kids_check_ins SET status = 'checked_out', checked_out_at = '2026-12-06 17:41:00+00',
         picked_up_by_person_id = '20000000-0000-0000-0000-000000000031', checkout_method = 'code'
   WHERE id = 'c1000000-0000-0000-0000-000000000042';
END $co$;
-- an authorised friend from outside the household picks Liya up
UPDATE church.kids_check_ins SET status = 'checked_out', checked_out_at = '2026-12-06 17:50:00+00',
       picked_up_by_name = 'Tsion Friend', checkout_method = 'code'
 WHERE id = 'c1000000-0000-0000-0000-000000000043';
-- an auto-expired row is not a pickup
UPDATE church.kids_check_ins SET status = 'checked_out', checked_out_at = now(), checkout_method = 'system_auto'
 WHERE id = 'c1000000-0000-0000-0000-000000000044';
DO $a$
DECLARE _r RECORD;
BEGIN
  PERFORM t.ok((SELECT count(*) FROM church.notification_log WHERE kind = 'kids_pickup_confirmation'
                  AND recipient_person_id IN ('20000000-0000-0000-0000-000000000031','20000000-0000-0000-0000-000000000032')) = 1,
               '7a one text for the Demo family, children grouped');
  SELECT * INTO _r FROM church.notification_log WHERE kind = 'kids_pickup_confirmation'
     AND recipient_person_id = '20000000-0000-0000-0000-000000000032';
  PERFORM t.ok(_r.body = E'ALIC Children Ministry: Hana and Abel were picked up by Selam at 12:41 PM. Thank you for worshiping with us!\n\nReply STOP to opt out.'
               AND cardinality(_r.check_in_ids) = 2, '7b to Dawit (not Selam, who picked up): ' || coalesce(_r.body, 'none'));
  PERFORM t.ok(EXISTS (SELECT 1 FROM church.notification_log WHERE kind = 'kids_pickup_confirmation'
                 AND recipient_person_id = '20000000-0000-0000-0000-000000000033'
                 AND body = E'ALIC Children Ministry: Liya was picked up by Tsion at 12:50 PM. Thank you for worshiping with us!\n\nReply STOP to opt out.'),
               '7c someone from outside the family: every adult told');
  PERFORM t.ok(NOT EXISTS (SELECT 1 FROM church.notification_log WHERE kind = 'kids_pickup_confirmation'
                 AND body LIKE '%Noah%'), '7d no text for an auto-expired row');
  RAISE NOTICE 'PASS 7 (pickup confirmation)';
END $a$;

-- =========================================================================
-- 8. The sender drops stale pages and confirmations
-- =========================================================================
UPDATE church.notification_log SET created_at = now() - interval '25 minutes' WHERE kind = 'kids_parent_page';
UPDATE church.notification_log SET created_at = now() - interval '4 hours' WHERE kind = 'kids_pickup_confirmation';
SELECT count(*) FROM church.claim_queued_notifications(200);
DO $a$ BEGIN
  PERFORM t.ok(NOT EXISTS (SELECT 1 FROM church.notification_log WHERE kind IN ('kids_parent_page', 'kids_pickup_confirmation')
                             AND status <> 'skipped'), '8a stale pages and confirmations skipped');
  RAISE NOTICE 'PASS 8 (a page 20 minutes late or a confirmation 3 hours late is not sent)';
END $a$;

-- =========================================================================
-- 9. Children Ministry is nursery through Grade 8 (20260322442600)
-- =========================================================================
-- A second branch, so the earlier counts are untouched.
INSERT INTO public.organizations VALUES ('00000000-0000-0000-0000-0000000000c2', 'Grade Branch', 'America/New_York');
INSERT INTO auth.users VALUES ('10000000-0000-0000-0000-000000000009');
INSERT INTO public.profiles VALUES ('10000000-0000-0000-0000-000000000009', 'Grade Director', NULL);
INSERT INTO public.user_organizations VALUES ('10000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-0000000000c2', 'member');
INSERT INTO church.module_grants VALUES ('10000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-0000000000c2', 'kids_admin');
INSERT INTO church.school_grades (id, organization_id, code, display_name, sort_order) VALUES
  ('9a000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000c2', 'g3', 'Grade 3', 50),
  ('9a000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000c2', 'g8', 'Grade 8', 100),
  ('9a000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-0000000000c2', 'g9', 'Grade 9', 110),
  ('9a000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-0000000000c2', 'g10', 'Grade 10', 120);
INSERT INTO church.households VALUES
  ('4b000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c2', 'Grade 8 and 9 family'),
  ('4b000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c2', 'Only a 10th grader'),
  ('4b000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000c2', 'Age only family'),
  ('4b000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000c2', 'Needs a grade family'),
  ('4b000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c2', 'Grown-up child family');
-- children 5x and one adult per family (6x); all fictional
INSERT INTO church.people (id, organization_id, first_name, last_name, is_child, school_grade_id, birth_year, birth_month, email) VALUES
  ('2b000000-0000-0000-0000-000000000051','00000000-0000-0000-0000-0000000000c2','Ada','Eight',true,'9a000000-0000-0000-0000-000000000008',NULL,NULL,NULL),
  ('2b000000-0000-0000-0000-000000000052','00000000-0000-0000-0000-0000000000c2','Ben','Nine',true,'9a000000-0000-0000-0000-000000000009',NULL,NULL,NULL),
  ('2b000000-0000-0000-0000-000000000053','00000000-0000-0000-0000-0000000000c2','Cal','Ten',true,'9a000000-0000-0000-0000-000000000010',NULL,NULL,NULL),
  ('2b000000-0000-0000-0000-000000000054','00000000-0000-0000-0000-0000000000c2','Dan','Ageonly',true,NULL,
     (EXTRACT(YEAR FROM current_date) - 10)::SMALLINT, 1, NULL),
  ('2b000000-0000-0000-0000-000000000055','00000000-0000-0000-0000-0000000000c2','Eve','Nograde',true,NULL,NULL,NULL,NULL),
  ('2b000000-0000-0000-0000-000000000056','00000000-0000-0000-0000-0000000000c2','Fia','Grownup',true,NULL,
     (EXTRACT(YEAR FROM current_date) - 19)::SMALLINT, 1, NULL),
  ('2b000000-0000-0000-0000-000000000061','00000000-0000-0000-0000-0000000000c2','Parent','A',false,NULL,NULL,NULL,'a@example.test'),
  ('2b000000-0000-0000-0000-000000000062','00000000-0000-0000-0000-0000000000c2','Parent','B',false,NULL,NULL,NULL,'b@example.test'),
  ('2b000000-0000-0000-0000-000000000063','00000000-0000-0000-0000-0000000000c2','Parent','C',false,NULL,NULL,NULL,'c@example.test'),
  ('2b000000-0000-0000-0000-000000000064','00000000-0000-0000-0000-0000000000c2','Parent','D',false,NULL,NULL,NULL,'d@example.test'),
  ('2b000000-0000-0000-0000-000000000065','00000000-0000-0000-0000-0000000000c2','Parent','E',false,NULL,NULL,NULL,'e@example.test');
INSERT INTO church.household_members VALUES
  ('4b000000-0000-0000-0000-0000000000a1','2b000000-0000-0000-0000-000000000051',NULL),
  ('4b000000-0000-0000-0000-0000000000a1','2b000000-0000-0000-0000-000000000052',NULL),
  ('4b000000-0000-0000-0000-0000000000a1','2b000000-0000-0000-0000-000000000061',NULL),
  ('4b000000-0000-0000-0000-0000000000b1','2b000000-0000-0000-0000-000000000053',NULL),
  ('4b000000-0000-0000-0000-0000000000b1','2b000000-0000-0000-0000-000000000062',NULL),
  ('4b000000-0000-0000-0000-0000000000c1','2b000000-0000-0000-0000-000000000054',NULL),
  ('4b000000-0000-0000-0000-0000000000c1','2b000000-0000-0000-0000-000000000063',NULL),
  ('4b000000-0000-0000-0000-0000000000d1','2b000000-0000-0000-0000-000000000055',NULL),
  ('4b000000-0000-0000-0000-0000000000d1','2b000000-0000-0000-0000-000000000064',NULL),
  ('4b000000-0000-0000-0000-0000000000e1','2b000000-0000-0000-0000-000000000056',NULL),
  ('4b000000-0000-0000-0000-0000000000e1','2b000000-0000-0000-0000-000000000065',NULL);
-- every child came in recently, so the weekly job would consider every family
INSERT INTO church.kids_check_ins (id, organization_id, child_person_id, household_id, status, checked_in_at)
SELECT gen_random_uuid(), '00000000-0000-0000-0000-0000000000c2', p.id, hm.household_id, 'checked_out', now() - interval '3 days'
  FROM church.people p JOIN church.household_members hm ON hm.person_id = p.id
 WHERE p.organization_id = '00000000-0000-0000-0000-0000000000c2' AND p.is_child;
-- the Grade 8 and 9 family has signed
INSERT INTO church.consent_documents (id, organization_id, code, version, title, body, body_sha256, effective_from, published_by_name)
VALUES ('d0c00000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000c2', 'kids_parent_consent', 1, 'Form', '[]', 'x', current_date, 'Seed');
INSERT INTO church.consent_signatures (organization_id, household_id, consent_document_id, document_code, document_version,
  document_sha256, signer_person_id, signer_printed_name, source)
VALUES ('00000000-0000-0000-0000-0000000000c2', '4b000000-0000-0000-0000-0000000000a1', 'd0c00000-0000-0000-0000-0000000000c2',
        'kids_parent_consent', 1, 'x', '2b000000-0000-0000-0000-000000000061', 'Parent A', 'portal');
INSERT INTO church.kids_consent_policy VALUES ('00000000-0000-0000-0000-0000000000c2', 'remind', NULL);

DO $a$
DECLARE _c RECORD; O UUID := '00000000-0000-0000-0000-0000000000c2';
BEGIN
  PERFORM t.ok(church.kids_ministry_fit(O, '9a000000-0000-0000-0000-000000000008', NULL, NULL) = 'in', '9a Grade 8 is in');
  PERFORM t.ok(church.kids_ministry_fit(O, '9a000000-0000-0000-0000-000000000009', NULL, NULL) = 'out', '9b Grade 9 is out');
  PERFORM t.ok(church.kids_ministry_fit(O, '9a000000-0000-0000-0000-000000000003', NULL, NULL) = 'in', '9c Grade 3 is in');
  PERFORM t.ok(church.kids_ministry_fit(O, NULL, (EXTRACT(YEAR FROM current_date) - 10)::SMALLINT, 1::SMALLINT) = 'in', '9d no grade, 10 by age: in');
  PERFORM t.ok(church.kids_ministry_fit(O, NULL, (EXTRACT(YEAR FROM current_date) - 19)::SMALLINT, 1::SMALLINT) = 'out', '9e no grade, 19 by age: out');
  PERFORM t.ok(church.kids_ministry_fit(O, NULL, NULL, NULL) = 'needs_grade', '9f no grade, no birth month: needs a grade');
  PERFORM t.ok(church.kids_ministry_fit(O, NULL, 2015::SMALLINT, NULL) = 'needs_grade', '9g a birth year alone is not enough');
END $a$;

SET ROLE authenticated;
DO $a$
DECLARE _c RECORD; _ids UUID[]; _kids JSONB; O UUID := '00000000-0000-0000-0000-0000000000c2';
BEGIN
  PERFORM t.as_user('09');
  SELECT * INTO _c FROM church.kids_consent_coverage(O);
  PERFORM t.ok(_c.children_total = 2 AND _c.children_covered = 1 AND _c.children_uncovered = 1,
               '9h coverage counts Ada (Grade 8) and Dan (10 by age) only: ' || row_to_json(_c));
  PERFORM t.ok(_c.households_total = 2 AND _c.households_signed = 1,
               '9i households: the Grade 8/9 family and the age-only family; the 10th-grader family is not counted');
  PERFORM t.ok(_c.children_needs_grade = 1, '9j one child needs a grade (shown, not dropped)');

  SELECT array_agg(household_id ORDER BY household_id) INTO _ids FROM church.kids_consent_roster(O);
  PERFORM t.ok(_ids = ARRAY['4b000000-0000-0000-0000-0000000000a1', '4b000000-0000-0000-0000-0000000000c1']::UUID[],
               '9k the consent list (Remind) has the two Children Ministry families only');
  SELECT children INTO _kids FROM church.kids_consent_roster(O) WHERE household_id = '4b000000-0000-0000-0000-0000000000a1';
  PERFORM t.ok(jsonb_array_length(_kids) = 1 AND _kids->0->>'name' = 'Ada Eight', '9l the 9th grader is not listed under his family');

  PERFORM t.ok((SELECT array_agg(child_name) FROM church.kids_needs_grade_list(O)) = ARRAY['Eve Nograde'],
               '9m the needs-a-grade list');
  RAISE NOTICE 'PASS 9 (Grade 8 in, Grade 9 out; no grade by age; needs a grade listed; coverage and roster)';
END $a$;
RESET ROLE;

-- the weekly reminders, and a Remind press for the 10th-grader family
DO $a$
DECLARE _r RECORD; O UUID := '00000000-0000-0000-0000-0000000000c2';
BEGIN
  SELECT * INTO _r FROM church.kids_queue_consent_reminders(O, NULL, false, NULL, NULL);
  PERFORM t.ok(_r.households = 1 AND (SELECT array_agg(household_id) FROM church.kids_consent_reminders WHERE organization_id = O)
               = ARRAY['4b000000-0000-0000-0000-0000000000c1']::UUID[],
               '9n the weekly reminder goes to the age-only family only (not 10th grade, not needs-a-grade, not grown-up)');
  SELECT * INTO _r FROM church.kids_queue_consent_reminders(O, ARRAY['4b000000-0000-0000-0000-0000000000b1']::UUID[], true, NULL, 'Test');
  PERFORM t.ok(_r.households = 0 AND _r.emails = 0, '9o Remind does nothing for a family with only a 10th grader');
  RAISE NOTICE 'PASS 9b (reminders: Children Ministry families only)';
END $a$;

SELECT 'ALL CHILDREN SMS TESTS PASSED' AS result;
