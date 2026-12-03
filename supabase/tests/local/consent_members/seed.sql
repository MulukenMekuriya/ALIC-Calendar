-- =====================================================================
-- LOCAL ONLY: fictional families for the consent-for-member-families test
-- (20260322441750). run-local.sh refuses any database that is not on
-- 127.0.0.1. Every name, email and date here is invented.
--
-- Prerequisite: run-local.sh has created the logins admin@consent.test and
-- leader@consent.test in the local GoTrue.
--
-- The families, and what the new rule should make of each:
--
--   Household              adults (status)                children        household status (as People shows it)
--   Abeba's (unsigned)     Abeba (Member), Dawit (none)   Liya 2019-05    member
--   Hana's (signed)        Hana (Member)                  Nati 2016-09    member, covered
--   Vera's (unsigned)      Vera (Visitor)                 Yonas 2021-02   visitor
--   Nolan's (unsigned)     Nolan (none)                   Mimi 2014       not_recorded
--   Rahel's (unsigned)     Rahel (Regular attendee)       Sami 2012-11    regular_attendee
--   Meron's (unsigned)     Meron (Member)                 Tsion 2017-03   member
--   Victor's (unsigned)    Victor (Visitor)               Tsion (again)   visitor, though Tsion is a member child:
--                                                                          never written to; Tsion is asked for via Meron
--
-- Added for Mulu's second rule (children under 18), ages relative to today
-- so the file stays true whenever it runs:
--   Abeba's also has   Bini, no birth year             counted (no birth date)
--   Kebede's (member)  Kebede (Member) adult;
--                      Elias, 18 this month            NOT counted, never named
--                      Ruth, 17 this month             counted
--   Selam's (member)   Selam (Member) adult;
--                      Samuel, 18 this month           only child is 18: not on the
--                                                      list, never written to
--
-- Every child came to church two weeks ago, so the Thursday sweep would
-- consider every family; only membership should decide who it writes to.
-- =====================================================================
\set ON_ERROR_STOP on
BEGIN;

CREATE FUNCTION pg_temp.uid(_email TEXT) RETURNS UUID LANGUAGE sql STABLE AS
$$ SELECT id FROM auth.users WHERE email = _email $$;

-- Logins: one branch (MD). The admin is an org admin, the way production's
-- admins are; the leader holds only the kids_leader grant.
-- (Re-runnable: new logins land in VA as members; move them once.)
DELETE FROM public.user_organizations
 WHERE user_id IN (SELECT id FROM auth.users WHERE email LIKE '%@consent.test')
   AND organization_id <> 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
INSERT INTO public.user_organizations (user_id, organization_id, role, is_primary, email)
SELECT u.id, 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
       (CASE WHEN u.email = 'admin@consent.test' THEN 'admin' ELSE 'member' END)::public.app_role,
       true, u.email
FROM auth.users u WHERE u.email LIKE '%@consent.test'
  AND NOT EXISTS (SELECT 1 FROM public.user_organizations uo
                   WHERE uo.user_id = u.id AND uo.organization_id = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
UPDATE public.profiles SET default_organization_id = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
                           full_name = CASE WHEN email = 'admin@consent.test' THEN 'Test Admin' ELSE 'Test Leader' END
 WHERE email LIKE '%@consent.test';
INSERT INTO church.module_grants (user_id, organization_id, permission, granted_by_name, notes)
SELECT pg_temp.uid('leader@consent.test'), 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
       'kids_leader', 'Local test', 'CONSENT_TEST'
WHERE NOT EXISTS (SELECT 1 FROM church.module_grants WHERE notes = 'CONSENT_TEST');

DO $seed$
DECLARE
  org CONSTANT UUID := 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  st_member UUID; st_visitor UUID; st_regular UUID;
  doc RECORD;
  ev UUID; ses UUID; room UUID; batch UUID;
  h UUID; a UUID; c UUID; sig UUID;
  n INTEGER := 0;
  fam RECORD;
BEGIN
  SELECT id INTO st_member  FROM church.membership_statuses WHERE organization_id = org AND code = 'member';
  SELECT id INTO st_visitor FROM church.membership_statuses WHERE organization_id = org AND code = 'visitor';
  SELECT id INTO st_regular FROM church.membership_statuses WHERE organization_id = org AND code = 'regular_attendee';

  -- A service two weeks ago, in any room.
  SELECT id INTO room FROM public.rooms WHERE organization_id = org ORDER BY name LIMIT 1;
  INSERT INTO church.kids_events (organization_id, name) VALUES (org, 'CONSENT_TEST service') RETURNING id INTO ev;
  INSERT INTO church.kids_sessions (organization_id, kids_event_id, session_date, starts_at, ends_at, service_label, status)
  VALUES (org, ev, current_date - 14, now() - interval '14 days', now() - interval '14 days' + interval '2 hours',
          'CONSENT_TEST', 'closed')
  RETURNING id INTO ses;
  INSERT INTO church.kids_session_rooms (organization_id, kids_session_id, room_id) VALUES (org, ses, room);
  INSERT INTO church.kids_check_in_batches (organization_id, kids_session_id, created_by_name)
  VALUES (org, ses, 'CONSENT_TEST') RETURNING id INTO batch;

  FOR fam IN
    SELECT * FROM (VALUES
      ('CT Abeba',  'Abeba',  'Memberson', st_member,  'Liya',  2019, 5,  'g1'),
      ('CT Hana',   'Hana',   'Signer',    st_member,  'Nati',  2016, 9,  'g4'),
      ('CT Vera',   'Vera',   'Visitorova',st_visitor, 'Yonas', 2021, 2,  'prek'),
      ('CT Nolan',  'Nolan',  'Nostatus',  NULL,       'Mimi',  2014, NULL, NULL),
      ('CT Rahel',  'Rahel',  'Regular',   st_regular, 'Sami',  2012, 11, 'g8'),
      ('CT Meron',  'Meron',  'Splitmom',  st_member,  'Tsion', 2017, 3,  'g3')
    ) v(hname, first, last, status, kid, byear, bmonth, grade)
  LOOP
    INSERT INTO church.households (organization_id, name) VALUES (org, fam.hname) RETURNING id INTO h;
    INSERT INTO church.people (organization_id, first_name, last_name, membership_status_id, email, notify_by_email)
    VALUES (org, fam.first, fam.last, fam.status, lower(fam.first) || '@example.test', true) RETURNING id INTO a;
    INSERT INTO church.household_members (organization_id, household_id, person_id, household_role, is_primary_contact)
    VALUES (org, h, a, 'head', true);
    INSERT INTO church.people (organization_id, first_name, last_name, is_child, birth_year, birth_month, school_grade_id)
    VALUES (org, fam.kid, fam.last, true, fam.byear, fam.bmonth,
            (SELECT id FROM church.school_grades WHERE organization_id = org AND code = fam.grade))
    RETURNING id INTO c;
    INSERT INTO church.household_members (organization_id, household_id, person_id, household_role)
    VALUES (org, h, c, 'child');
    n := n + 1;
    INSERT INTO church.kids_check_ins (organization_id, batch_id, kids_session_id, child_person_id, room_id,
                                       status, tag_number, label_child_name, checked_in_at, checked_in_by_name)
    VALUES (org, batch, ses, c, room, 'expired', 900 + n, fam.kid,
            now() - interval '14 days', 'CONSENT_TEST');

    IF fam.first = 'Abeba' THEN
      -- A second parent with no status of their own: still a member household.
      INSERT INTO church.people (organization_id, first_name, last_name, email, notify_by_email)
      VALUES (org, 'Dawit', 'Memberson', 'dawit@example.test', true) RETURNING id INTO a;
      INSERT INTO church.household_members (organization_id, household_id, person_id, household_role)
      VALUES (org, h, a, 'spouse');
    END IF;

    IF fam.first = 'Hana' THEN
      -- Hana's family has signed: a signature naming Nati.
      SELECT * INTO doc FROM church.consent_documents ORDER BY effective_from DESC LIMIT 1;
      INSERT INTO church.consent_signatures (organization_id, household_id, consent_document_id, document_code,
             document_version, document_sha256, signer_person_id, signer_printed_name, source, answers,
             signer_auth_user_id)
      VALUES (org, h, doc.id, doc.code, doc.version, doc.body_sha256,
              (SELECT person_id FROM church.household_members WHERE household_id = h AND household_role = 'head'),
              'Hana Signer', 'portal', '{}'::jsonb, pg_temp.uid('admin@consent.test'))
      RETURNING id INTO sig;
      INSERT INTO church.consent_children (consent_signature_id, organization_id, child_person_id, child_name_at_signing)
      VALUES (sig, org, c, 'Nati Signer');
    END IF;

    IF fam.first = 'Meron' THEN
      -- Tsion's father lives elsewhere and is a Visitor.
      INSERT INTO church.households (organization_id, name) VALUES (org, 'CT Victor') RETURNING id INTO h;
      INSERT INTO church.people (organization_id, first_name, last_name, membership_status_id, email, notify_by_email)
      VALUES (org, 'Victor', 'Splitdad', st_visitor, 'victor@example.test', true) RETURNING id INTO a;
      INSERT INTO church.household_members (organization_id, household_id, person_id, household_role, is_primary_contact)
      VALUES (org, h, a, 'head', true);
      INSERT INTO church.household_members (organization_id, household_id, person_id, household_role, is_primary_household)
      VALUES (org, h, c, 'child', false);
    END IF;
  END LOOP;
END
$seed$;

DO $seed2$
DECLARE
  org CONSTANT UUID := 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';
  st_member UUID;
  y INT := extract(year FROM current_date)::INT;
  m INT := extract(month FROM current_date)::INT;
  ses UUID; room UUID; batch UUID; h UUID; a UUID; c UUID; kid RECORD; n INT := 50;
BEGIN
  SELECT id INTO st_member FROM church.membership_statuses WHERE organization_id = org AND code = 'member';
  SELECT s.id INTO ses FROM church.kids_sessions s WHERE s.service_label = 'CONSENT_TEST';
  SELECT r.room_id INTO room FROM church.kids_session_rooms r WHERE r.kids_session_id = ses;
  SELECT b.id INTO batch FROM church.kids_check_in_batches b WHERE b.kids_session_id = ses;

  -- Bini: no birth year, in Abeba's member household.
  INSERT INTO church.people (organization_id, first_name, last_name, is_child)
  VALUES (org, 'Bini', 'Memberson', true) RETURNING id INTO c;
  INSERT INTO church.household_members (organization_id, household_id, person_id, household_role)
  VALUES (org, (SELECT id FROM church.households WHERE name = 'CT Abeba'), c, 'child');

  FOR kid IN SELECT * FROM (VALUES
      ('CT Kebede', 'Kebede', 'Elias',  y - 18),
      ('CT Kebede', 'Kebede', 'Ruth',   y - 17),
      ('CT Selam',  'Selam',  'Samuel', y - 18)) v(hname, adult, first, byear)
  LOOP
    SELECT id INTO h FROM church.households WHERE name = kid.hname;
    IF h IS NULL THEN
      INSERT INTO church.households (organization_id, name) VALUES (org, kid.hname) RETURNING id INTO h;
      INSERT INTO church.people (organization_id, first_name, last_name, membership_status_id, email, notify_by_email)
      VALUES (org, kid.adult, 'Agecheck', st_member, lower(kid.adult) || '@example.test', true) RETURNING id INTO a;
      INSERT INTO church.household_members (organization_id, household_id, person_id, household_role, is_primary_contact)
      VALUES (org, h, a, 'head', true);
    END IF;
    INSERT INTO church.people (organization_id, first_name, last_name, is_child, birth_year, birth_month)
    VALUES (org, kid.first, 'Agecheck', true, kid.byear, m) RETURNING id INTO c;
    INSERT INTO church.household_members (organization_id, household_id, person_id, household_role)
    VALUES (org, h, c, 'child');
    n := n + 1;
    INSERT INTO church.kids_check_ins (organization_id, batch_id, kids_session_id, child_person_id, room_id,
                                       status, tag_number, label_child_name, checked_in_at, checked_in_by_name)
    VALUES (org, batch, ses, c, room, 'expired', 900 + n, kid.first, now() - interval '14 days', 'CONSENT_TEST');
  END LOOP;
END
$seed2$;

COMMIT;
