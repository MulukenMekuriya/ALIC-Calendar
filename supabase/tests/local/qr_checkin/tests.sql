-- Tests for 20260322442800 (the pass), 442900 (scan to check in) and 443000
-- (scan to release). Local throwaway Postgres only. All people are fictional.
-- Each check raises 'FAIL <id>: ...'; psql ON_ERROR_STOP ends the run.
CREATE SCHEMA t;
CREATE FUNCTION t.ok(_cond BOOLEAN, _msg TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN IF _cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL %', _msg; END IF; END $$;
CREATE FUNCTION t.as_user(_n TEXT) RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || _n, false),
         set_config('test.kiosk', 'off', false) $$;
CREATE FUNCTION t.as_kiosk() RETURNS VOID LANGUAGE sql AS $$
  SELECT set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000008', false),
         set_config('test.kiosk', 'on', false) $$;
CREATE TABLE t.tok (k TEXT PRIMARY KEY, v TEXT NOT NULL);
-- What a call raised, or NULL if it did not.
CREATE FUNCTION t.raised(_sql TEXT) RETURNS TEXT LANGUAGE plpgsql AS $$
BEGIN EXECUTE _sql; RETURN NULL;
EXCEPTION WHEN OTHERS THEN RETURN SQLSTATE || ' ' || SQLERRM; END $$;
CREATE FUNCTION t.tk(_k TEXT) RETURNS TEXT LANGUAGE sql AS $$ SELECT v FROM t.tok WHERE k = _k $$;
GRANT USAGE ON SCHEMA t TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA t TO authenticated;
GRANT SELECT ON t.tok TO authenticated;

-- ---------------------------------------------------------------- fixtures
INSERT INTO public.organizations VALUES ('00000000-0000-0000-0000-0000000000c1', 'Test Branch', 'America/New_York');
-- users: 01 director, 03 volunteer in room A, 04 volunteer in room B, 05 Selam,
-- 06 office (members_admin), 07 Dawit, 08 the lobby kiosk, 09 Marta, 10 Solo,
-- 11 Lemma
INSERT INTO auth.users SELECT ('10000000-0000-0000-0000-0000000000' || n)::UUID
  FROM unnest(ARRAY['01','03','04','05','06','07','08','09','10','11']) n;
INSERT INTO public.profiles SELECT id, 'Test User ' || right(id::text, 2) FROM auth.users;
INSERT INTO public.user_organizations SELECT id, '00000000-0000-0000-0000-0000000000c1', 'member' FROM auth.users;
INSERT INTO church.module_grants VALUES
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'kids_admin'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000c1', 'kids_volunteer'),
  ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000c1', 'kids_volunteer'),
  ('10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-0000000000c1', 'members_admin');

INSERT INTO church.school_grades (id, organization_id, code, display_name, sort_order) VALUES
  ('9a000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'prek', 'Pre-K', 10),
  ('9a000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c1', 'g1', 'Grade 1', 30),
  ('9a000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000c1', 'g2', 'Grade 2', 40),
  ('9a000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000c1', 'g8', 'Grade 8', 100),
  ('9a000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-0000000000c1', 'g9', 'Grade 9', 110);
INSERT INTO public.rooms VALUES
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1', 'Room A'),
  ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000c1', 'Room B'),
  ('c0000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-0000000000c1', 'Room C'),
  ('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-0000000000c1', 'Room D');
INSERT INTO church.room_kids_config (room_id, organization_id, label_room_name, sort_order, capacity, school_grade_id) VALUES
  ('a0000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1', 'Joy 1st Grade', 1, 10, '9a000000-0000-0000-0000-000000000002'),
  ('b0000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000c1', 'Preschool', 2, 10, '9a000000-0000-0000-0000-000000000001'),
  ('c0000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-0000000000c1', 'Blossom 2nd Grade', 3, 1, '9a000000-0000-0000-0000-000000000003'),
  ('d0000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-0000000000c1', 'Redeemed 8th Grade', 4, 10, '9a000000-0000-0000-0000-000000000008');
INSERT INTO church.kids_sessions (id, organization_id, status) VALUES
  ('5e550000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'open');
INSERT INTO church.kids_session_rooms (kids_session_id, room_id, organization_id)
SELECT '5e550000-0000-0000-0000-000000000001', id, '00000000-0000-0000-0000-0000000000c1' FROM public.rooms;
INSERT INTO church.check_in_stations (id, organization_id, code, name) VALUES
  ('57000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'lobby', 'Lobby tablet'),
  ('57000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c1', 'side', 'Side door tablet');

-- people 2x. H1 Demo: 31 Selam, 32 Dawit, 41 Hana (G1), 42 Abel (G1).
-- H2 Sample: 33 Marta, 43 Liya (Pre-K, peanut allergy), 44 Noah (Pre-K,
-- restriction naming Kebede), 45 Eve (no grade, no birth month).
-- H3 Older: 34 Ruth, 46 Ben (Grade 9), 49 Ada (Grade 8).
-- H4 Full: 35 Sara's mother Hiwot, 47 Sara (G2: room C is full).
-- H5: 48 Kal (G2, already in room C). H6 Unsigned: 39 Lemma, 50 Mimi (G1, no consent form).
-- H7 Solo: 37 Solo, no children. 36 Tsion: on Hana and Abel's pickup list.
-- 38 Kebede: on Liya's pickup list, named in Noah's restriction.
-- 03 Saron and 04 Yonas, the volunteers.
INSERT INTO church.people (id, organization_id, profile_id, first_name, last_name, phone, is_child, school_grade_id, birth_year, birth_month) VALUES
  ('20000000-0000-0000-0000-000000000031','00000000-0000-0000-0000-0000000000c1','10000000-0000-0000-0000-000000000005','Selam','Demo','(301) 555-0101',false,NULL,NULL,NULL),
  ('20000000-0000-0000-0000-000000000032','00000000-0000-0000-0000-0000000000c1','10000000-0000-0000-0000-000000000007','Dawit','Demo','301-555-0102',false,NULL,NULL,NULL),
  ('20000000-0000-0000-0000-000000000033','00000000-0000-0000-0000-0000000000c1','10000000-0000-0000-0000-000000000009','Marta','Sample','301-555-0103',false,NULL,NULL,NULL),
  ('20000000-0000-0000-0000-000000000034','00000000-0000-0000-0000-0000000000c1',NULL,'Ruth','Older','301-555-0104',false,NULL,NULL,NULL),
  ('20000000-0000-0000-0000-000000000035','00000000-0000-0000-0000-0000000000c1',NULL,'Hiwot','Full','301-555-0105',false,NULL,NULL,NULL),
  ('20000000-0000-0000-0000-000000000036','00000000-0000-0000-0000-0000000000c1',NULL,'Tsion','Friend','301-555-0106',false,NULL,NULL,NULL),
  ('20000000-0000-0000-0000-000000000037','00000000-0000-0000-0000-0000000000c1','10000000-0000-0000-0000-000000000010','Solo','Single','301-555-0107',false,NULL,NULL,NULL),
  ('20000000-0000-0000-0000-000000000038','00000000-0000-0000-0000-0000000000c1',NULL,'Kebede','Other','301-555-0108',false,NULL,NULL,NULL),
  ('20000000-0000-0000-0000-000000000039','00000000-0000-0000-0000-0000000000c1','10000000-0000-0000-0000-000000000011','Lemma','Unsigned','301-555-0109',false,NULL,NULL,NULL),
  ('20000000-0000-0000-0000-000000000041','00000000-0000-0000-0000-0000000000c1',NULL,'Hana','Demo',NULL,true,'9a000000-0000-0000-0000-000000000002',NULL,NULL),
  ('20000000-0000-0000-0000-000000000042','00000000-0000-0000-0000-0000000000c1',NULL,'Abel','Demo',NULL,true,'9a000000-0000-0000-0000-000000000002',NULL,NULL),
  ('20000000-0000-0000-0000-000000000043','00000000-0000-0000-0000-0000000000c1',NULL,'Liya','Sample',NULL,true,'9a000000-0000-0000-0000-000000000001',NULL,NULL),
  ('20000000-0000-0000-0000-000000000044','00000000-0000-0000-0000-0000000000c1',NULL,'Noah','Sample',NULL,true,'9a000000-0000-0000-0000-000000000001',NULL,NULL),
  ('20000000-0000-0000-0000-000000000045','00000000-0000-0000-0000-0000000000c1',NULL,'Eve','Sample',NULL,true,NULL,NULL,NULL),
  ('20000000-0000-0000-0000-000000000046','00000000-0000-0000-0000-0000000000c1',NULL,'Ben','Older',NULL,true,'9a000000-0000-0000-0000-000000000009',NULL,NULL),
  ('20000000-0000-0000-0000-000000000049','00000000-0000-0000-0000-0000000000c1',NULL,'Ada','Older',NULL,true,'9a000000-0000-0000-0000-000000000008',NULL,NULL),
  ('20000000-0000-0000-0000-000000000047','00000000-0000-0000-0000-0000000000c1',NULL,'Sara','Full',NULL,true,'9a000000-0000-0000-0000-000000000003',NULL,NULL),
  ('20000000-0000-0000-0000-000000000048','00000000-0000-0000-0000-0000000000c1',NULL,'Kal','Early',NULL,true,'9a000000-0000-0000-0000-000000000003',NULL,NULL),
  ('20000000-0000-0000-0000-000000000050','00000000-0000-0000-0000-0000000000c1',NULL,'Mimi','Unsigned',NULL,true,'9a000000-0000-0000-0000-000000000002',NULL,NULL),
  ('20000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-0000000000c1','10000000-0000-0000-0000-000000000003','Saron','Volunteer',NULL,false,NULL,NULL,NULL),
  ('20000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-0000000000c1','10000000-0000-0000-0000-000000000004','Yonas','Volunteer',NULL,false,NULL,NULL,NULL);
-- Selam and Dawit have said yes to texts for their current numbers.
UPDATE church.people SET notify_by_sms = true, sms_consent_at = now() - interval '1 day', sms_consent_phone = phone
 WHERE id IN ('20000000-0000-0000-0000-000000000031', '20000000-0000-0000-0000-000000000032');
INSERT INTO church.households VALUES
  ('40000000-0000-0000-0000-0000000000a1','00000000-0000-0000-0000-0000000000c1','Demo household'),
  ('40000000-0000-0000-0000-0000000000a2','00000000-0000-0000-0000-0000000000c1','Sample household'),
  ('40000000-0000-0000-0000-0000000000a3','00000000-0000-0000-0000-0000000000c1','Older household'),
  ('40000000-0000-0000-0000-0000000000a4','00000000-0000-0000-0000-0000000000c1','Full household'),
  ('40000000-0000-0000-0000-0000000000a5','00000000-0000-0000-0000-0000000000c1','Early household'),
  ('40000000-0000-0000-0000-0000000000a6','00000000-0000-0000-0000-0000000000c1','Unsigned household'),
  ('40000000-0000-0000-0000-0000000000a7','00000000-0000-0000-0000-0000000000c1','Solo household');
INSERT INTO church.household_members (household_id, person_id, end_date) VALUES
  ('40000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-000000000031',NULL),
  ('40000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-000000000032',NULL),
  ('40000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-000000000041',NULL),
  ('40000000-0000-0000-0000-0000000000a1','20000000-0000-0000-0000-000000000042',NULL),
  ('40000000-0000-0000-0000-0000000000a2','20000000-0000-0000-0000-000000000033',NULL),
  ('40000000-0000-0000-0000-0000000000a2','20000000-0000-0000-0000-000000000043',NULL),
  ('40000000-0000-0000-0000-0000000000a2','20000000-0000-0000-0000-000000000044',NULL),
  ('40000000-0000-0000-0000-0000000000a2','20000000-0000-0000-0000-000000000045',NULL),
  ('40000000-0000-0000-0000-0000000000a3','20000000-0000-0000-0000-000000000034',NULL),
  ('40000000-0000-0000-0000-0000000000a3','20000000-0000-0000-0000-000000000046',NULL),
  ('40000000-0000-0000-0000-0000000000a3','20000000-0000-0000-0000-000000000049',NULL),
  ('40000000-0000-0000-0000-0000000000a4','20000000-0000-0000-0000-000000000035',NULL),
  ('40000000-0000-0000-0000-0000000000a4','20000000-0000-0000-0000-000000000047',NULL),
  ('40000000-0000-0000-0000-0000000000a5','20000000-0000-0000-0000-000000000048',NULL),
  ('40000000-0000-0000-0000-0000000000a6','20000000-0000-0000-0000-000000000039',NULL),
  ('40000000-0000-0000-0000-0000000000a6','20000000-0000-0000-0000-000000000050',NULL),
  ('40000000-0000-0000-0000-0000000000a7','20000000-0000-0000-0000-000000000037',NULL);
INSERT INTO church.person_sensitive (person_id, organization_id, allergy_severity, allergy_label_short) VALUES
  ('20000000-0000-0000-0000-000000000043','00000000-0000-0000-0000-0000000000c1','severe','PEANUT');
INSERT INTO church.kids_pickup_restrictions (organization_id, child_person_id, restricted_person_id, reason_restricted) VALUES
  ('00000000-0000-0000-0000-0000000000c1','20000000-0000-0000-0000-000000000044','20000000-0000-0000-0000-000000000038','Court order');
INSERT INTO church.kids_pickup_authorizations (organization_id, child_person_id, authorized_person_id, relationship_note) VALUES
  ('00000000-0000-0000-0000-0000000000c1','20000000-0000-0000-0000-000000000041','20000000-0000-0000-0000-000000000036','Aunt'),
  ('00000000-0000-0000-0000-0000000000c1','20000000-0000-0000-0000-000000000042','20000000-0000-0000-0000-000000000036','Aunt'),
  ('00000000-0000-0000-0000-0000000000c1','20000000-0000-0000-0000-000000000043','20000000-0000-0000-0000-000000000038','Uncle');
INSERT INTO church.kids_session_staffing (organization_id, kids_session_id, room_id, person_id) VALUES
  ('00000000-0000-0000-0000-0000000000c1','5e550000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-000000000003'),
  ('00000000-0000-0000-0000-0000000000c1','5e550000-0000-0000-0000-000000000001','b0000000-0000-0000-0000-00000000000b','20000000-0000-0000-0000-000000000004');
-- A signed consent form for every household except H6 (Unsigned).
INSERT INTO church.consent_documents (id, organization_id, code, version, title, body, body_sha256, effective_from, published_by_name)
VALUES ('cd000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'kids_parent_consent', 1, 'Consent',
        '[]', 'x', current_date, 'Office');
INSERT INTO church.consent_signatures (organization_id, household_id, consent_document_id, document_code, document_version,
  document_sha256, signer_person_id, signer_printed_name, source)
SELECT '00000000-0000-0000-0000-0000000000c1', h, 'cd000000-0000-0000-0000-000000000001', 'kids_parent_consent', 1, 'x',
       '20000000-0000-0000-0000-000000000031', 'Signer', 'portal'
  FROM unnest(ARRAY['40000000-0000-0000-0000-0000000000a1','40000000-0000-0000-0000-0000000000a2',
                    '40000000-0000-0000-0000-0000000000a3','40000000-0000-0000-0000-0000000000a4',
                    '40000000-0000-0000-0000-0000000000a5','40000000-0000-0000-0000-0000000000a7']::UUID[]) h;
-- The consent rule as production has it: block from 3 Jan 2027 (data, not a migration).
INSERT INTO church.kids_consent_policy (organization_id, mode, enforce_from)
VALUES ('00000000-0000-0000-0000-0000000000c1', 'block', DATE '2027-01-03');
-- Room C (capacity 1) is already full: Kal checked in at the desk.
SELECT t.as_user('03');
SELECT count(*) FROM church.check_in_children('5e550000-0000-0000-0000-000000000001',
  ARRAY['20000000-0000-0000-0000-000000000048']::UUID[]);

-- =========================================================================
-- 1. The token: random, long, looked up only by its hash
-- =========================================================================
DO $a$
DECLARE _r RECORD; _r2 RECORD; _n INT;
BEGIN
  PERFORM t.as_user('05');
  SELECT * INTO _r FROM church.my_pickup_pass();
  INSERT INTO t.tok VALUES ('selam1', _r.token);
  PERFORM t.ok(_r.token ~ '^ALICPASS1\.[A-Za-z0-9_-]{32}$', '1a token is ALICPASS1. + 32 base64url chars (192 bits): ' || _r.token);
  PERFORM t.ok(_r.children = ARRAY['Hana', 'Abel'] OR _r.children = ARRAY['Abel', 'Hana'], '1b the pass names the household''s children');
  PERFORM t.ok((SELECT token_hash = digest(_r.token, 'sha256') AND octet_length(token_hash) = 32
                  FROM church.kids_pickup_passes WHERE id = _r.pass_id), '1c stored as sha256(token)');
  -- Seen again: the same pass, not a new one.
  SELECT * INTO _r2 FROM church.my_pickup_pass();
  PERFORM t.ok(_r2.token = _r.token AND _r2.pass_id = _r.pass_id, '1d the owner sees the same pass again');
  -- 500 fresh tokens: all different, all the full length.
  SELECT count(DISTINCT x) INTO _n FROM (SELECT church.kids_pass_new_token() x FROM generate_series(1, 500)) s;
  PERFORM t.ok(_n = 500, '1e 500 tokens, 500 different');
  -- The lookup is by hash only: the person id, the pass id, the phone and a
  -- one-character-off token are all unknown at the kiosk.
  PERFORM t.as_kiosk();
  PERFORM t.ok((SELECT pass_status FROM church.kiosk_scan_pass('5e550000-0000-0000-0000-000000000001', x))
               = 'unknown', '1f not a pass: ' || x)
     FROM unnest(ARRAY['20000000-0000-0000-0000-000000000031', _r.pass_id::TEXT, '3015550101',
                       left(_r.token, 41) || CASE WHEN right(_r.token, 1) = 'A' THEN 'B' ELSE 'A' END, '']) x;
  PERFORM t.ok((SELECT count(*) FROM church.kiosk_scan_pass('5e550000-0000-0000-0000-000000000001', 'nope')) = 1
               AND (SELECT child_person_id FROM church.kiosk_scan_pass('5e550000-0000-0000-0000-000000000001', 'nope')) IS NULL,
               '1g an unknown pass learns nothing: one row, no children');
  RAISE NOTICE 'PASS 1 (the token)';
END $a$;

-- Nobody signed in can read the table or call the internals.
SELECT t.as_user('05');
SET ROLE authenticated;
DO $a$ BEGIN
  PERFORM t.ok(t.raised('SELECT count(*) FROM church.kids_pickup_passes') LIKE '42501%', '1h authenticated cannot read the passes table');
  PERFORM t.ok(t.raised('SELECT church.kids_pass_lookup(''x'')') LIKE '42501%', '1i authenticated cannot call the lookup');
  PERFORM t.ok(t.raised('SELECT church.kids_pass_issue(''20000000-0000-0000-0000-000000000033'', ''office'', ''me'')') LIKE '42501%',
               '1j authenticated cannot issue a pass directly');
  PERFORM t.ok(t.raised('SELECT count(*) FROM church.kids_pre_check_ins') LIKE '42501%', '1k nor read the pre-check-ins');
  RAISE NOTICE 'PASS 1h-k (closed tables)';
END $a$;
RESET ROLE;

-- =========================================================================
-- 2. Issued by the household and the office
-- =========================================================================
DO $a$
DECLARE _r RECORD;
BEGIN
  -- Selam issues the aunt's pass, to share.
  PERFORM t.as_user('05');
  PERFORM t.ok((SELECT array_agg(display_name) FROM church.my_household_pickup_people()) = ARRAY['Tsion Friend'],
               '2a the household''s pickup list');
  SELECT * INTO _r FROM church.household_pickup_pass('20000000-0000-0000-0000-000000000036');
  INSERT INTO t.tok VALUES ('tsion1', _r.token);
  PERFORM t.ok(_r.kind = 'pickup_person' AND _r.token ~ '^ALICPASS1\.', '2b a pickup person''s pass');
  -- Marta's household has nothing to do with Tsion.
  PERFORM t.as_user('09');
  PERFORM t.ok(t.raised('SELECT * FROM church.household_pickup_pass(''20000000-0000-0000-0000-000000000036'')') LIKE '42501%',
               '2c another household cannot issue or see Tsion''s pass');
  -- Dawit and Marta open their own.
  PERFORM t.as_user('07');
  INSERT INTO t.tok SELECT 'dawit1', token FROM church.my_pickup_pass();
  PERFORM t.as_user('09');
  INSERT INTO t.tok SELECT 'marta1', token FROM church.my_pickup_pass();
  PERFORM t.as_user('10');
  INSERT INTO t.tok SELECT 'solo1', token FROM church.my_pickup_pass();
  PERFORM t.as_user('11');
  INSERT INTO t.tok SELECT 'lemma1', token FROM church.my_pickup_pass();
  -- The office issues Hiwot's, Ruth's and Kebede's (no logins) and can see status.
  PERFORM t.as_user('06');
  INSERT INTO t.tok SELECT 'hiwot1', token FROM church.office_reissue_pickup_pass('20000000-0000-0000-0000-000000000035');
  INSERT INTO t.tok SELECT 'ruth1', token FROM church.office_reissue_pickup_pass('20000000-0000-0000-0000-000000000034');
  INSERT INTO t.tok SELECT 'kebede1', token FROM church.office_reissue_pickup_pass('20000000-0000-0000-0000-000000000038');
  SELECT * INTO _r FROM church.office_pickup_pass_status('20000000-0000-0000-0000-000000000031');
  PERFORM t.ok(_r.has_pass AND _r.issued_via = 'my_church' AND _r.eligible, '2d office sees Selam''s pass');
  -- A volunteer is not the office.
  PERFORM t.as_user('03');
  PERFORM t.ok(t.raised('SELECT * FROM church.office_reissue_pickup_pass(''20000000-0000-0000-0000-000000000031'')') LIKE '42501%',
               '2e a volunteer cannot reissue');
  RAISE NOTICE 'PASS 2 (issued by the household and the office)';
END $a$;

-- =========================================================================
-- 3. Scan at the kiosk: listed, checked in, dropper recorded
-- =========================================================================
DO $a$
DECLARE S UUID := '5e550000-0000-0000-0000-000000000001'; _n INT; _r RECORD;
BEGIN
  PERFORM t.as_kiosk();
  PERFORM t.ok((SELECT array_agg(child_name ORDER BY child_name) FROM church.kiosk_scan_pass(S, t.tk('selam1')))
               = ARRAY['Abel Demo', 'Hana Demo'], '3a the household''s children are listed');
  PERFORM t.ok((SELECT bool_and(pass_status = 'ok' AND stop_reason IS NULL AND NOT already_checked_in AND holder_name = 'Selam')
                  FROM church.kiosk_scan_pass(S, t.tk('selam1'))), '3b nothing stops Hana and Abel: the 5-second countdown');
  -- Grade 9 is not Children Ministry: Ben is never listed, Ada (Grade 8) is.
  PERFORM t.ok((SELECT array_agg(child_name) FROM church.kiosk_scan_pass(S, t.tk('ruth1'))) = ARRAY['Ada Older'],
               '3c Grade 8 and under only (kids_ministry_fit)');
  PERFORM t.ok((SELECT pass_status FROM church.kiosk_scan_pass(S, t.tk('solo1'))) = 'no_children', '3d a pass with no children');
  -- The countdown runs out: check in by the pass.
  SELECT count(*) INTO _n FROM church.kiosk_check_in_by_pass(S, t.tk('selam1'),
    ARRAY['20000000-0000-0000-0000-000000000041','20000000-0000-0000-0000-000000000042']::UUID[],
    NULL, '57000000-0000-0000-0000-000000000001', 'kiosk-pass-1') r WHERE NOT r.refused AND r.pickup_code IS NOT NULL;
  PERFORM t.ok(_n = 2, '3e both checked in, with a pickup code for the labels');
  PERFORM t.ok((SELECT bool_and(dropped_off_by_person_id = '20000000-0000-0000-0000-000000000031' AND room_id = 'a0000000-0000-0000-0000-00000000000a')
                  FROM church.kids_check_ins WHERE child_person_id IN ('20000000-0000-0000-0000-000000000041','20000000-0000-0000-0000-000000000042')),
               '3f dropped off by = the scanned adult (Selam), in their grade''s room');
  PERFORM t.ok((SELECT bool_and(already_checked_in AND stop_reason IS NULL) FROM church.kiosk_scan_pass(S, t.tk('selam1'))),
               '3g a second scan shows them already in');
  -- A child not on this pass cannot ride along.
  PERFORM t.ok(t.raised(format('SELECT * FROM church.kiosk_check_in_by_pass(%L, %L, ARRAY[%L]::UUID[])',
                 S, t.tk('selam1'), '20000000-0000-0000-0000-000000000050')) LIKE '42501%child_not_on_this_pass%',
               '3h a child not on the pass is refused');
  RAISE NOTICE 'PASS 3 (scan to check in)';
END $a$;

-- =========================================================================
-- 4. Every stop condition stops the auto-print
-- =========================================================================
DO $a$
DECLARE S UUID := '5e550000-0000-0000-0000-000000000001'; _m JSONB; _e TEXT;
BEGIN
  PERFORM t.as_kiosk();
  SELECT jsonb_object_agg(split_part(child_name, ' ', 1), coalesce(stop_reason, '-')) INTO _m
    FROM church.kiosk_scan_pass(S, t.tk('marta1'));
  PERFORM t.ok(_m->>'Noah' = 'pickup_restriction', '4a restriction stops: ' || _m::TEXT);
  PERFORM t.ok(_m->>'Liya' = 'allergy_confirm', '4b an allergy needs confirming: ' || _m::TEXT);
  PERFORM t.ok(_m->>'Eve' = 'needs_grade', '4c no grade, no birth month: stop and ask: ' || _m::TEXT);
  PERFORM t.ok((SELECT stop_reason FROM church.kiosk_scan_pass(S, t.tk('hiwot1'))) = 'room_full', '4d the room is full');
  -- And the server refuses to check any of them in by the pass alone.
  _e := t.raised(format('SELECT * FROM church.kiosk_check_in_by_pass(%L, %L, ARRAY[%L]::UUID[])', S, t.tk('marta1'), '20000000-0000-0000-0000-000000000044'));
  PERFORM t.ok(_e LIKE '%stop_and_ask%', '4e restriction refused at commit: ' || coalesce(_e, 'not raised'));
  _e := t.raised(format('SELECT * FROM church.kiosk_check_in_by_pass(%L, %L, ARRAY[%L]::UUID[])', S, t.tk('marta1'), '20000000-0000-0000-0000-000000000043'));
  PERFORM t.ok(_e LIKE '%stop_and_ask%', '4f unconfirmed allergy refused at commit');
  _e := t.raised(format('SELECT * FROM church.kiosk_check_in_by_pass(%L, %L, ARRAY[%L]::UUID[])', S, t.tk('marta1'), '20000000-0000-0000-0000-000000000045'));
  PERFORM t.ok(_e LIKE '%stop_and_ask%', '4g needs a grade, no room chosen: refused at commit');
  _e := t.raised(format('SELECT * FROM church.kiosk_check_in_by_pass(%L, %L, ARRAY[%L]::UUID[])', S, t.tk('hiwot1'), '20000000-0000-0000-0000-000000000047'));
  PERFORM t.ok(_e LIKE '%stop_and_ask%', '4h full room refused at commit');
  -- Asked and answered: Eve with a classroom chosen goes in.
  PERFORM t.ok((SELECT count(*) FROM church.kiosk_check_in_by_pass(S, t.tk('marta1'), ARRAY['20000000-0000-0000-0000-000000000045']::UUID[],
                   ARRAY['b0000000-0000-0000-0000-00000000000b']::UUID[], NULL, 'k-eve') WHERE NOT refused) = 1,
               '4i needs a grade + a classroom chosen on the screen: checked in');

  -- The consent rule: block from 3 Jan 2027. Today is before it: no stop.
  PERFORM t.ok((SELECT stop_reason FROM church.kiosk_scan_pass(S, t.tk('lemma1'))) IS NULL
               AND (SELECT consent_state FROM church.kiosk_scan_pass(S, t.tk('lemma1'))) <> 'covered',
               '4j no consent form, BEFORE 3 Jan 2027: not a stop (warned only)');
  -- The day arrives (enforce_from = today), and after it (yesterday).
  UPDATE church.kids_consent_policy SET enforce_from = current_date;
  PERFORM t.ok((SELECT stop_reason FROM church.kiosk_scan_pass(S, t.tk('lemma1'))) = 'consent_required',
               '4k ON the enforce date: consent missing stops');
  UPDATE church.kids_consent_policy SET enforce_from = current_date - 1;
  PERFORM t.ok((SELECT stop_reason FROM church.kiosk_scan_pass(S, t.tk('lemma1'))) = 'consent_required',
               '4l AFTER the enforce date: consent missing stops');
  PERFORM t.ok((SELECT bool_and(refused AND refusal_code = 'consent_not_on_file')
                  FROM church.kiosk_check_in_by_pass(S, t.tk('lemma1'), ARRAY['20000000-0000-0000-0000-000000000050']::UUID[])),
               '4m and check_in_children itself refuses her');
  UPDATE church.kids_consent_policy SET enforce_from = current_date + 1;
  PERFORM t.ok((SELECT stop_reason FROM church.kiosk_scan_pass(S, t.tk('lemma1'))) IS NULL, '4n the day before: no stop');
  UPDATE church.kids_consent_policy SET enforce_from = DATE '2027-01-03';
  PERFORM t.ok((SELECT stop_reason FROM church.kiosk_scan_pass(S, t.tk('lemma1'))) IS NULL, '4o back to 3 Jan 2027');

  -- A leader's hold stops too.
  INSERT INTO church.kids_check_in_holds (organization_id, child_person_id, reason, expires_at)
  VALUES ('00000000-0000-0000-0000-0000000000c1', '20000000-0000-0000-0000-000000000050', 'Collected late twice', now() + interval '30 days');
  PERFORM t.ok((SELECT stop_reason FROM church.kiosk_scan_pass(S, t.tk('lemma1'))) = 'check_in_held', '4p a hold stops');
  DELETE FROM church.kids_check_in_holds;

  -- Unknown and revoked passes (revoked: section 6).
  PERFORM t.ok((SELECT pass_status FROM church.kiosk_scan_pass(S, 'ALICPASS1.' || repeat('A', 32))) = 'unknown', '4q unknown QR');
  -- Twenty misses on one tablet and it stops guessing.
  FOR i IN 1..20 LOOP
    PERFORM * FROM church.kiosk_scan_pass(S, 'guess-' || i, '57000000-0000-0000-0000-000000000002');
  END LOOP;
  PERFORM t.ok(t.raised(format('SELECT * FROM church.kiosk_scan_pass(%L, %L, %L)', S, t.tk('selam1'), '57000000-0000-0000-0000-000000000002'))
               LIKE '%too_many_attempts%', '4r 20 misses in 10 minutes: too_many_attempts');
  -- Ten minutes pass.
  UPDATE church.check_in_audit SET created_at = now() - interval '11 minutes'
   WHERE action = 'pass_refused' AND station_id = '57000000-0000-0000-0000-000000000002';
  PERFORM t.ok((SELECT bool_and(pass_status = 'ok') FROM church.kiosk_scan_pass(S, t.tk('selam1'), '57000000-0000-0000-0000-000000000002')),
               '4s ten minutes later the tablet scans again');
  RAISE NOTICE 'PASS 4 (every stop condition)';
END $a$;

-- =========================================================================
-- 5. Pre-checked on the phone: the kiosk prints with no taps
-- =========================================================================
DO $a$
DECLARE S UUID := '5e550000-0000-0000-0000-000000000001'; _r RECORD; _n INT;
BEGIN
  PERFORM t.as_user('09');
  PERFORM t.ok((SELECT kids_session_id FROM church.my_kids_session_today(current_date)) = S, '5a today''s open service');
  SELECT * INTO _r FROM church.my_pre_check_in_children(S) WHERE child_name = 'Liya Sample';
  PERFORM t.ok(_r.allergy_label = 'PEANUT' AND NOT _r.pre_checked, '5b the phone shows Liya''s allergy to confirm');
  PERFORM t.ok(church.my_set_pre_check_in(S, ARRAY['20000000-0000-0000-0000-000000000043']::UUID[],
                                         ARRAY['20000000-0000-0000-0000-000000000043']::UUID[]) = 1, '5c Liya pre-checked, allergy confirmed');
  PERFORM t.ok(t.raised(format('SELECT church.my_set_pre_check_in(%L, ARRAY[%L]::UUID[])', S, '20000000-0000-0000-0000-000000000041'))
               LIKE '42501%', '5d not your child: refused');
  PERFORM t.as_kiosk();
  SELECT * INTO _r FROM church.kiosk_scan_pass(S, t.tk('marta1')) WHERE child_name = 'Liya Sample';
  PERFORM t.ok(_r.pre_checked AND _r.stop_reason IS NULL, '5e scan: Liya pre-checked and nothing stops her (allergy confirmed on the phone)');
  -- The kiosk checks in exactly the pre-checked children, with no confirmation passed.
  SELECT count(*) INTO _n FROM church.kiosk_check_in_by_pass(S, t.tk('marta1'), ARRAY['20000000-0000-0000-0000-000000000043']::UUID[],
    NULL, NULL, 'k-liya') WHERE NOT refused;
  PERFORM t.ok(_n = 1, '5f checked in with no taps');
  PERFORM t.ok((SELECT consumed_at IS NOT NULL AND consumed_check_in_id IS NOT NULL FROM church.kids_pre_check_ins
                  WHERE child_person_id = '20000000-0000-0000-0000-000000000043'), '5g the request is consumed');
  RAISE NOTICE 'PASS 5 (pre-check-in)';
END $a$;

-- =========================================================================
-- 6. Revoked or reissued passes are dead at once (parent and pickup passes)
-- =========================================================================
DO $a$
DECLARE S UUID := '5e550000-0000-0000-0000-000000000001'; _n INT; _r RECORD;
BEGIN
  -- Selam revokes Tsion's pass; Tsion tries to collect Hana and Abel.
  PERFORM t.as_user('05');
  PERFORM t.ok(church.household_revoke_pickup_pass('20000000-0000-0000-0000-000000000036'), '6a household revokes the aunt''s pass');
  PERFORM t.as_user('03');
  PERFORM t.ok((SELECT pass_status FROM church.release_preview_by_pass(S, t.tk('tsion1'))) = 'revoked', '6b teacher sees: revoked');
  SELECT count(*) INTO _n FROM church.release_by_pass(t.tk('tsion1'),
    (SELECT array_agg(id) FROM church.kids_check_ins WHERE household_id = '40000000-0000-0000-0000-0000000000a1' AND status = 'checked_in'));
  PERFORM t.ok(_n = 0 AND (SELECT count(*) FROM church.kids_check_ins WHERE household_id = '40000000-0000-0000-0000-0000000000a1'
                             AND status = 'checked_in') = 2, '6c a revoked pickup pass releases nobody');
  -- The office reissues Selam's: the old one is dead at the kiosk and the door.
  PERFORM t.as_user('06');
  INSERT INTO t.tok SELECT 'selam2', token FROM church.office_reissue_pickup_pass('20000000-0000-0000-0000-000000000031');
  PERFORM t.ok(t.tk('selam2') <> t.tk('selam1'), '6d a new token');
  PERFORM t.ok((SELECT token IS NULL FROM church.kids_pickup_passes WHERE token_hash = digest(t.tk('selam1'), 'sha256')),
               '6e the old raw token is wiped');
  PERFORM t.as_kiosk();
  PERFORM t.ok((SELECT pass_status FROM church.kiosk_scan_pass(S, t.tk('selam1'))) = 'revoked', '6f reissued: the old pass is revoked at the kiosk');
  PERFORM t.ok(t.raised(format('SELECT * FROM church.kiosk_check_in_by_pass(%L, %L, ARRAY[%L]::UUID[])', S, t.tk('selam1'), '20000000-0000-0000-0000-000000000041'))
               LIKE '%pass_not_valid%', '6g and cannot check in');
  PERFORM t.as_user('03');
  SELECT count(*) INTO _n FROM church.release_by_pass(t.tk('selam1'),
    (SELECT array_agg(id) FROM church.kids_check_ins WHERE household_id = '40000000-0000-0000-0000-0000000000a1' AND status = 'checked_in'));
  PERFORM t.ok(_n = 0, '6h nor release at the door');
  -- The office revokes Dawit's outright.
  PERFORM t.as_user('06');
  PERFORM t.ok(church.office_revoke_pickup_pass('20000000-0000-0000-0000-000000000032', 'Lost phone'), '6i office revokes');
  PERFORM t.as_kiosk();
  PERFORM t.ok((SELECT pass_status FROM church.kiosk_scan_pass(S, t.tk('dawit1'))) = 'revoked', '6j revoked at the kiosk');
  -- A revoked pass is never shown again: the owner gets a NEW one.
  PERFORM t.as_user('07');
  PERFORM t.ok((SELECT token FROM church.my_pickup_pass()) <> t.tk('dawit1'), '6k the owner is given a new pass, not the dead one');
  RAISE NOTICE 'PASS 6 (revoke and reissue)';
END $a$;

-- =========================================================================
-- 7. Scan to release: own room only, approved collectors only, one text
-- =========================================================================
DO $a$
DECLARE S UUID := '5e550000-0000-0000-0000-000000000001'; _n INT; _ids UUID[]; _e TEXT; _r RECORD;
BEGIN
  SELECT array_agg(id) INTO _ids FROM church.kids_check_ins
   WHERE household_id = '40000000-0000-0000-0000-0000000000a1' AND status = 'checked_in';
  -- Yonas serves in room B: Hana and Abel are in room A.
  PERFORM t.as_user('04');
  PERFORM t.ok((SELECT bool_and(verdict = 'not_your_room' AND child_name IN ('Hana', 'Abel'))
                  FROM church.release_preview_by_pass(S, t.tk('selam2'))), '7a another room: first names only, no release');
  _e := t.raised(format('SELECT * FROM church.release_by_pass(%L, %L::UUID[])', t.tk('selam2'), _ids));
  PERFORM t.ok(_e LIKE '42501%not_your_classroom%', '7b release from another room is 42501: ' || coalesce(_e, 'not raised'));
  -- The lobby kiosk never releases.
  PERFORM t.as_kiosk();
  PERFORM t.ok(t.raised(format('SELECT * FROM church.release_by_pass(%L, %L::UUID[])', t.tk('selam2'), _ids)) LIKE '42501%',
               '7c the kiosk cannot release');
  -- Saron serves in room A. Marta is not an approved collector for Hana.
  PERFORM t.as_user('03');
  SELECT count(*) INTO _n FROM church.release_by_pass(t.tk('marta1'), _ids);
  PERFORM t.ok(_n = 0 AND (SELECT count(*) FROM church.kids_check_ins WHERE id = ANY(_ids) AND status = 'checked_in') = 2,
               '7d an unauthorised adult releases nobody');
  PERFORM t.ok(EXISTS (SELECT 1 FROM church.check_in_audit WHERE action = 'check_out' AND outcome = 'denied'
                         AND detail->>'reason' = 'collector is not on the approved list'), '7e and it is logged');
  -- Selam: highlighted, one tap, both released.
  PERFORM t.ok((SELECT array_agg(verdict) FROM church.release_preview_by_pass(S, t.tk('selam2'))) = ARRAY['ok', 'ok'],
               '7f Selam''s scan highlights Hana and Abel');
  SELECT count(*) INTO _n FROM church.release_by_pass(t.tk('selam2'), _ids);
  PERFORM t.ok(_n = 2, '7g one tap releases both');
  PERFORM t.ok((SELECT bool_and(status = 'checked_out' AND checkout_method = 'parent_pass'
                                AND picked_up_by_person_id = '20000000-0000-0000-0000-000000000031'
                                AND picked_up_by_name = 'Selam Demo' AND checked_out_by_name = 'Saron Volunteer')
                  FROM church.kids_check_ins WHERE id = ANY(_ids)), '7h picked up by = the scanned adult, method parent_pass');
  PERFORM t.ok((SELECT count(*) FROM church.notification_log WHERE kind = 'kids_pickup_confirmation') = 1,
               '7i ONE pickup confirmation for the household');
  SELECT * INTO _r FROM church.notification_log WHERE kind = 'kids_pickup_confirmation';
  PERFORM t.ok(_r.recipient_person_id = '20000000-0000-0000-0000-000000000032' AND _r.channel = 'sms'
               AND _r.body LIKE 'ALIC Children Ministry: Hana and Abel were picked up by Selam at %'
               AND cardinality(_r.check_in_ids) = 2, '7j to Dawit (the other adult), naming both children: ' || coalesce(_r.body, 'none'));
  PERFORM t.ok((SELECT bool_and(consumed_at IS NOT NULL) FROM church.kids_check_in_secrets s
                  WHERE s.batch_id IN (SELECT batch_id FROM church.kids_check_ins WHERE id = ANY(_ids))),
               '7k the family''s pickup code is spent');

  -- Noah (restriction naming Kebede) at the desk, then Kebede at room B's door.
  PERFORM t.as_user('04');
  PERFORM count(*) FROM church.check_in_children(S, ARRAY['20000000-0000-0000-0000-000000000044']::UUID[]);
  SELECT jsonb_object_agg(child_name, verdict) INTO _e FROM church.release_preview_by_pass(S, t.tk('kebede1'));
  PERFORM t.ok(_e::JSONB->>'Noah Sample' = 'restricted' AND _e::JSONB->>'Liya Sample' = 'ok', '7l preview: Noah restricted (STOP), Liya ok: ' || _e);
  SELECT count(*) INTO _n FROM church.release_by_pass(t.tk('kebede1'),
    (SELECT array_agg(id) FROM church.kids_check_ins WHERE child_person_id = '20000000-0000-0000-0000-000000000044' AND status = 'checked_in'));
  PERFORM t.ok(_n = 0 AND EXISTS (SELECT 1 FROM church.check_in_audit WHERE action = 'restricted_pickup_attempt'
                                    AND detail->>'method' = 'parent_pass'), '7m the person a restriction names: nobody released, logged');
  -- Kebede IS on Liya's list: she goes, and Marta (H2's adult) is not texted
  -- because she has not said yes to texts.
  SELECT count(*) INTO _n FROM church.release_by_pass(t.tk('kebede1'),
    (SELECT array_agg(id) FROM church.kids_check_ins WHERE child_person_id = '20000000-0000-0000-0000-000000000043' AND status = 'checked_in'));
  PERFORM t.ok(_n = 1, '7n an authorised pickup person''s pass releases the child they are listed for');
  RAISE NOTICE 'PASS 7 (scan to release)';
END $a$;

-- =========================================================================
-- 8. The fallbacks are untouched
-- =========================================================================
DO $a$
DECLARE S UUID := '5e550000-0000-0000-0000-000000000001'; _n INT; _code TEXT; _ci UUID;
BEGIN
  -- Phone-number check-in at the kiosk.
  PERFORM t.as_kiosk();
  PERFORM t.ok((SELECT array_agg(child_name) FROM church.kiosk_find_household_by_phone(S, '3015550109')) = ARRAY['Mimi Unsigned'],
               '8a the kiosk still finds a family by phone');
  SELECT count(*) INTO _n FROM church.check_in_children(S, ARRAY['20000000-0000-0000-0000-000000000050']::UUID[], NULL, NULL, 'k-phone');
  PERFORM t.ok(_n = 1 AND (SELECT dropped_off_by_person_id IS NULL FROM church.kids_check_ins
                             WHERE child_person_id = '20000000-0000-0000-0000-000000000050'), '8b and checks them in, as before');
  -- Pickup code at the door.
  SELECT id INTO _ci FROM church.kids_check_ins WHERE child_person_id = '20000000-0000-0000-0000-000000000050';
  SELECT s.pickup_code INTO _code FROM church.kids_check_in_secrets s JOIN church.kids_check_ins c ON c.batch_id = s.batch_id WHERE c.id = _ci;
  PERFORM t.as_user('03');
  SELECT count(*) INTO _n FROM church.check_out_children(ARRAY[_ci], _code, NULL, '20000000-0000-0000-0000-000000000039');
  PERFORM t.ok(_n = 1 AND (SELECT checkout_method = 'security_code' FROM church.kids_check_ins WHERE id = _ci),
               '8c the pickup code still releases (security_code)');
  -- The slip's QR token at the door.
  SELECT id INTO _ci FROM church.kids_check_ins WHERE child_person_id = '20000000-0000-0000-0000-000000000045';
  SELECT s.pickup_token INTO _code FROM church.kids_check_in_secrets s JOIN church.kids_check_ins c ON c.batch_id = s.batch_id WHERE c.id = _ci;
  SELECT count(*) INTO _n FROM church.check_out_children(ARRAY[_ci], _code);
  PERFORM t.ok(_n = 1, '8d the slip''s QR still releases');
  RAISE NOTICE 'PASS 8 (fallbacks)';
END $a$;

-- =========================================================================
-- 9. Everything is logged: who, when, where
-- =========================================================================
DO $a$
DECLARE _m JSONB;
BEGIN
  SELECT jsonb_object_agg(action, n) INTO _m FROM (SELECT action, count(*) n FROM church.check_in_audit
    WHERE action LIKE 'pass_%' GROUP BY action) s;
  PERFORM t.ok((_m->>'pass_issued')::INT >= 8 AND (_m->>'pass_reissued')::INT >= 1 AND (_m->>'pass_revoked')::INT >= 2
               AND (_m->>'pass_used')::INT >= 5 AND (_m->>'pass_refused')::INT >= 20, '9a every kind of pass event is logged: ' || _m::TEXT);
  PERFORM t.ok(NOT EXISTS (SELECT 1 FROM church.check_in_audit WHERE action LIKE 'pass_%'
                             AND (actor_name IS NULL OR created_at IS NULL OR detail->>'where' IS NULL)),
               '9b each says who, when and where');
  PERFORM t.ok(NOT EXISTS (SELECT 1 FROM church.check_in_audit a, t.tok k WHERE a.detail::TEXT LIKE '%' || k.v || '%'),
               '9c no token is ever written to the log');
  PERFORM t.ok(EXISTS (SELECT 1 FROM church.check_in_audit WHERE action = 'pass_used' AND detail->>'where' = 'kiosk'
                         AND station_id = '57000000-0000-0000-0000-000000000001'), '9d the kiosk tablet is named');
  RAISE NOTICE 'PASS 9 (the log)';
END $a$;

SELECT 'ALL QR CHECK-IN TESTS PASSED' AS result;
