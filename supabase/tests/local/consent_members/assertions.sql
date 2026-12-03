-- =====================================================================
-- LOCAL ONLY: what 20260322441750 promises, against seed.sql's families.
-- Every block rolls back, so the file can be run again and again, and the
-- seeded families stay as they are for the screen test.
-- Any failure raises 'FAIL: ...' and stops (ON_ERROR_STOP).
-- =====================================================================
\set ON_ERROR_STOP on

CREATE FUNCTION pg_temp.act_as(_email TEXT) RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE _id UUID := (SELECT id FROM auth.users WHERE email = _email);
BEGIN
  IF _id IS NULL AND _email <> 'nobody' THEN RAISE EXCEPTION 'login % missing', _email; END IF;
  PERFORM set_config('request.jwt.claim.sub', coalesce(_id, gen_random_uuid())::TEXT, false);
  PERFORM set_config('request.jwt.claims',
    jsonb_build_object('sub', coalesce(_id, gen_random_uuid()), 'role', 'authenticated')::TEXT, false);
END $$;

CREATE FUNCTION pg_temp.hh(_name TEXT) RETURNS UUID LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT id FROM church.households WHERE name = _name $$;

CREATE FUNCTION pg_temp.reminded(_name TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (SELECT 1 FROM church.kids_consent_reminders WHERE household_id = pg_temp.hh(_name)) $$;

-- Who was written to, since the block began.
CREATE FUNCTION pg_temp.written_to() RETURNS TEXT[] LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT coalesce(array_agg(recipient_email ORDER BY recipient_email), '{}')
  FROM church.notification_log
  WHERE kind = 'kids_consent_requested' AND created_at >= now() $$;

-- -------------------------------------------------------- 1. coverage
BEGIN;
SELECT pg_temp.act_as('admin@consent.test') \gset
SET LOCAL ROLE authenticated;
DO $t$
DECLARE r RECORD;
BEGIN
  SELECT * INTO r FROM church.kids_consent_coverage('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
  -- Under 18 in a member or regular-attendee household: Liya, Bini (no birth
  -- date), Nati, Tsion (via Meron's), Sami (regular attendee), Ruth (17).
  -- NOT Yonas (visitor), Mimi (no status), Elias or Samuel (18).
  IF r.children_total <> 6 THEN
    RAISE EXCEPTION 'FAIL: coverage counts % children, expected 6', r.children_total;
  END IF;
  IF r.children_covered <> 1 OR r.children_uncovered <> 5 THEN
    RAISE EXCEPTION 'FAIL: covered %/uncovered %, expected 1/5 (Nati signed)', r.children_covered, r.children_uncovered;
  END IF;
  -- Abeba's, Hana's, Meron's, Rahel's (regular), Kebede's. NOT Vera's,
  -- Victor's (Visitor), Nolan's (no status), Selam's (only child is 18).
  IF r.households_total <> 5 OR r.households_signed <> 1 THEN
    RAISE EXCEPTION 'FAIL: households %/signed %, expected 5/1', r.households_total, r.households_signed;
  END IF;
  RAISE NOTICE 'ok coverage: 1 of 6 children, 1 of 5 households; visitor and no-status kids and 18-year-olds not counted; regular attendee, 17-year-old and no-birth-date kids counted';
END $t$;
ROLLBACK;

-- ---------------------------------------------- 2. the Families list
BEGIN;
SELECT pg_temp.act_as('admin@consent.test') \gset
SET LOCAL ROLE authenticated;
DO $t$
DECLARE r RECORD; want JSONB := jsonb_build_object(
  'CT Abeba','member', 'CT Hana','member', 'CT Vera','visitor', 'CT Nolan','not_recorded',
  'CT Rahel','regular_attendee', 'CT Meron','member', 'CT Victor','visitor', 'CT Kebede','member');
  liya JSONB;
  n INTEGER := 0;
BEGIN
  FOR r IN SELECT * FROM church.kids_consent_roster('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11')
           WHERE household_name LIKE 'CT %'
  LOOP
    n := n + 1;
    IF r.family_status IS DISTINCT FROM want->>r.household_name THEN
      RAISE EXCEPTION 'FAIL: % is %, expected %', r.household_name, r.family_status, want->>r.household_name;
    END IF;
    IF r.household_name = 'CT Abeba' THEN
      IF jsonb_array_length(r.adults) <> 2 OR r.adults->0->>'name' <> 'Abeba Memberson'
         OR r.adults->0->>'id' IS NULL THEN
        RAISE EXCEPTION 'FAIL: Abeba''s adults are %, expected Abeba (primary) then Dawit', r.adults;
      END IF;
      SELECT e INTO liya FROM jsonb_array_elements(r.children) e WHERE e->>'name' = 'Liya Memberson';
      IF liya->>'grade' <> 'Grade 1' OR (liya->>'grade_order')::INT <> 30
         OR (liya->>'birth_year')::INT <> 2019 OR (liya->>'birth_month')::INT <> 5 THEN
        RAISE EXCEPTION 'FAIL: Liya''s age and grade are %', liya;
      END IF;
      IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(r.children) e
                      WHERE e->>'name' = 'Bini Memberson' AND e->>'birth_year' IS NULL) THEN
        RAISE EXCEPTION 'FAIL: Bini (no birth date) is not on the list: %', r.children;
      END IF;
    END IF;
    IF r.household_name = 'CT Kebede' AND (jsonb_array_length(r.children) <> 1
       OR r.children->0->>'name' <> 'Ruth Agecheck') THEN
      RAISE EXCEPTION 'FAIL: Kebede''s list should name only Ruth (17), not Elias (18): %', r.children;
    END IF;
    IF r.household_name = 'CT Nolan' AND (r.children->0 ? 'grade') AND r.children->0->>'grade' IS NOT NULL THEN
      RAISE EXCEPTION 'FAIL: Mimi has no grade on file but the list says %', r.children->0->>'grade';
    END IF;
  END LOOP;
  -- Every family with a child under 18, whatever its status: the report
  -- filters, the server does not. Not Selam's: her only child is 18.
  IF n <> 8 THEN RAISE EXCEPTION 'FAIL: % test families on the list, expected 8', n; END IF;
  RAISE NOTICE 'ok list: 8 families (not one whose only child is 18), with status, parents, ages and grades; 18-year-olds left off, no-birth-date kids kept';
END $t$;
ROLLBACK;

-- ----------------------------------------- 3. who may read the list
BEGIN;
SELECT pg_temp.act_as('leader@consent.test') \gset
SET LOCAL ROLE authenticated;
DO $t$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM church.kids_consent_roster('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11')) THEN
    RAISE EXCEPTION 'FAIL: a kids leader cannot read the list';
  END IF;
  RAISE NOTICE 'ok a kids leader reads the list';
END $t$;
ROLLBACK;

BEGIN;
SELECT pg_temp.act_as('nobody') \gset
SET LOCAL ROLE authenticated;
DO $t$
BEGIN
  PERFORM church.kids_consent_roster('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
  RAISE EXCEPTION 'FAIL: a login with no grant read the list';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok a login with no grant is refused the list';
END $t$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE anon;
DO $t$
BEGIN
  PERFORM church.kids_consent_roster('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
  RAISE EXCEPTION 'FAIL: anon read the list';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok anon cannot call the list';
END $t$;
ROLLBACK;

BEGIN;
SET LOCAL ROLE authenticated;
DO $t$
BEGIN
  PERFORM church.kids_household_family_status(gen_random_uuid());
  RAISE EXCEPTION 'FAIL: a client can call kids_household_family_status';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok kids_household_family_status is not callable by clients';
END $t$;
ROLLBACK;

-- ------------------------------------------- 3b. the under-18 rule itself
BEGIN;
DO $t$
DECLARE y INT := extract(year FROM current_date)::INT; m INT := extract(month FROM current_date)::INT;
BEGIN
  IF church.kids_consent_under_18(y - 18, m) THEN RAISE EXCEPTION 'FAIL: 18 this month counts as under 18'; END IF;
  IF NOT church.kids_consent_under_18(y - 17, m) THEN RAISE EXCEPTION 'FAIL: 17 does not count'; END IF;
  IF m < 12 AND NOT church.kids_consent_under_18(y - 18, m + 1) THEN
    RAISE EXCEPTION 'FAIL: turns 18 next month, still 17 today, but not counted';
  END IF;
  IF church.kids_consent_under_18(y - 18, NULL) THEN RAISE EXCEPTION 'FAIL: no month, 18 by year, counted'; END IF;
  IF NOT church.kids_consent_under_18(NULL, NULL) THEN RAISE EXCEPTION 'FAIL: no birth date is not counted'; END IF;
  RAISE NOTICE 'ok under 18: 17 counts, 18 does not, no birth date counts';
END $t$;
SET LOCAL ROLE authenticated;
DO $t$
BEGIN
  PERFORM church.kids_consent_under_18(2010, 1);
  RAISE EXCEPTION 'FAIL: a client can call kids_consent_under_18';
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'ok kids_consent_under_18 is not callable by clients';
END $t$;
ROLLBACK;

-- ------------------------- 4. Remind buttons: a visitor household is skipped
BEGIN;
SELECT pg_temp.act_as('admin@consent.test') \gset
SET LOCAL ROLE authenticated;
DO $t$
DECLARE r RECORD;
BEGIN
  SELECT * INTO r FROM church.kids_send_consent_reminders('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    ARRAY[pg_temp.hh('CT Vera'), pg_temp.hh('CT Nolan'), pg_temp.hh('CT Victor'), pg_temp.hh('CT Selam')]);
  IF r.households <> 0 OR r.emails <> 0 THEN
    RAISE EXCEPTION 'FAIL: a visitor / no-status / only-18 household was sent a request (% households, % emails)',
      r.households, r.emails;
  END IF;
  IF cardinality(pg_temp.written_to()) <> 0 THEN
    RAISE EXCEPTION 'FAIL: notification_log has %', pg_temp.written_to();
  END IF;
  IF pg_temp.reminded('CT Vera') OR pg_temp.reminded('CT Nolan')
     OR pg_temp.reminded('CT Victor') OR pg_temp.reminded('CT Selam') THEN
    RAISE EXCEPTION 'FAIL: a reminder was recorded for a household that is not asked';
  END IF;

  SELECT * INTO r FROM church.kids_send_consent_reminders('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    ARRAY[pg_temp.hh('CT Rahel')]);
  IF r.households <> 1 OR r.emails <> 1 THEN
    RAISE EXCEPTION 'FAIL: the regular-attendee household got % / %, expected 1/1', r.households, r.emails;
  END IF;

  SELECT * INTO r FROM church.kids_send_consent_reminders('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    ARRAY[pg_temp.hh('CT Abeba')]);
  IF r.households <> 1 OR r.emails <> 2 THEN
    RAISE EXCEPTION 'FAIL: Abeba''s member household got % households / % emails, expected 1/2', r.households, r.emails;
  END IF;
  IF pg_temp.written_to() <> ARRAY['abeba@example.test', 'dawit@example.test', 'rahel@example.test'] THEN
    RAISE EXCEPTION 'FAIL: written to %', pg_temp.written_to();
  END IF;
  RAISE NOTICE 'ok Remind: visitor (incl. one with a member child), no-status and only-18 households get nothing; regular attendee and member households are written to';
END $t$;
ROLLBACK;

-- ---------------------- 5. The Thursday sweep: member households only
BEGIN;
DO $t$
DECLARE r RECORD; sent TEXT[];
BEGIN
  SELECT * INTO r FROM church.kids_queue_consent_reminders(
    'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11', NULL, false, NULL, NULL);
  sent := pg_temp.written_to();
  -- Abeba's (both parents), Kebede's, Meron's, Rahel's (regular attendee).
  -- Not Hana's: signed. Not Vera's or Victor's (Visitor), Nolan's (no
  -- status), Selam's (only child is 18).
  IF sent <> ARRAY['abeba@example.test', 'dawit@example.test', 'kebede@example.test',
                   'meron@example.test', 'rahel@example.test'] THEN
    RAISE EXCEPTION 'FAIL: the sweep wrote to %', sent;
  END IF;
  IF r.households <> 4 OR r.emails <> 5 THEN
    RAISE EXCEPTION 'FAIL: sweep reports % households / % emails, expected 4/5', r.households, r.emails;
  END IF;
  -- Kebede's letter names Ruth (17) and not Elias (18).
  IF NOT EXISTS (SELECT 1 FROM church.notification_log WHERE recipient_email = 'kebede@example.test'
                   AND kind = 'kids_consent_requested' AND created_at >= now()
                   AND subject LIKE '%Ruth%' AND subject NOT LIKE '%Elias%' AND body NOT LIKE '%Elias%') THEN
    RAISE EXCEPTION 'FAIL: Kebede''s letter should name Ruth and not Elias';
  END IF;
  RAISE NOTICE 'ok sweep: 4 households, 5 emails; visitor, no-status and only-18 households get nothing; an 18-year-old is never named';
END $t$;
ROLLBACK;

\echo 'ALL CONSENT-MEMBERS ASSERTIONS PASSED'
