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
  -- Children in a member household: Liya, Nati, Tsion (via Meron's). NOT
  -- Yonas (visitor), Mimi (no status) or Sami (regular attendee).
  IF r.children_total <> 3 THEN
    RAISE EXCEPTION 'FAIL: coverage counts % children, expected the 3 member children', r.children_total;
  END IF;
  IF r.children_covered <> 1 OR r.children_uncovered <> 2 THEN
    RAISE EXCEPTION 'FAIL: covered %/uncovered %, expected 1/2 (Nati signed)', r.children_covered, r.children_uncovered;
  END IF;
  -- Member households: Abeba's, Hana's, Meron's. NOT Victor's (Visitor).
  IF r.households_total <> 3 OR r.households_signed <> 1 THEN
    RAISE EXCEPTION 'FAIL: households %/signed %, expected 3/1', r.households_total, r.households_signed;
  END IF;
  RAISE NOTICE 'ok coverage: 1 of 3 member children, 1 of 3 member households; the visitor child and visitor households are not counted';
END $t$;
ROLLBACK;

-- ---------------------------------------------- 2. the Families list
BEGIN;
SELECT pg_temp.act_as('admin@consent.test') \gset
SET LOCAL ROLE authenticated;
DO $t$
DECLARE r RECORD; want JSONB := jsonb_build_object(
  'CT Abeba','member', 'CT Hana','member', 'CT Vera','visitor', 'CT Nolan','not_recorded',
  'CT Rahel','regular_attendee', 'CT Meron','member', 'CT Victor','visitor');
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
      IF r.children->0->>'grade' <> 'Grade 1' OR (r.children->0->>'grade_order')::INT <> 30
         OR (r.children->0->>'birth_year')::INT <> 2019 OR (r.children->0->>'birth_month')::INT <> 5 THEN
        RAISE EXCEPTION 'FAIL: Liya''s age and grade are %', r.children->0;
      END IF;
    END IF;
    IF r.household_name = 'CT Nolan' AND (r.children->0 ? 'grade') AND r.children->0->>'grade' IS NOT NULL THEN
      RAISE EXCEPTION 'FAIL: Mimi has no grade on file but the list says %', r.children->0->>'grade';
    END IF;
  END LOOP;
  -- The list still shows every family: the report filters, the server does not.
  IF n <> 7 THEN RAISE EXCEPTION 'FAIL: % test families on the list, expected all 7', n; END IF;
  RAISE NOTICE 'ok list: all 7 families, each with its membership, parents, ages and grades';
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

-- ------------------------- 4. Remind buttons: a visitor household is skipped
BEGIN;
SELECT pg_temp.act_as('admin@consent.test') \gset
SET LOCAL ROLE authenticated;
DO $t$
DECLARE r RECORD;
BEGIN
  SELECT * INTO r FROM church.kids_send_consent_reminders('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    ARRAY[pg_temp.hh('CT Vera'), pg_temp.hh('CT Nolan'), pg_temp.hh('CT Rahel'), pg_temp.hh('CT Victor')]);
  IF r.households <> 0 OR r.emails <> 0 THEN
    RAISE EXCEPTION 'FAIL: a visitor / no-status / regular household was sent a request (% households, % emails)',
      r.households, r.emails;
  END IF;
  IF cardinality(pg_temp.written_to()) <> 0 THEN
    RAISE EXCEPTION 'FAIL: notification_log has %', pg_temp.written_to();
  END IF;
  IF pg_temp.reminded('CT Vera') OR pg_temp.reminded('CT Nolan') OR pg_temp.reminded('CT Rahel')
     OR pg_temp.reminded('CT Victor') THEN
    RAISE EXCEPTION 'FAIL: a reminder was recorded for a non-member household';
  END IF;

  SELECT * INTO r FROM church.kids_send_consent_reminders('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
    ARRAY[pg_temp.hh('CT Abeba')]);
  IF r.households <> 1 OR r.emails <> 2 THEN
    RAISE EXCEPTION 'FAIL: Abeba''s member household got % households / % emails, expected 1/2', r.households, r.emails;
  END IF;
  IF pg_temp.written_to() <> ARRAY['abeba@example.test', 'dawit@example.test'] THEN
    RAISE EXCEPTION 'FAIL: written to %', pg_temp.written_to();
  END IF;
  RAISE NOTICE 'ok Remind: visitor (incl. one with a member child), no-status and regular households get nothing; a member household gets both parents';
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
  -- Abeba's (both parents) and Meron's. Not Hana's: signed. Not Vera's,
  -- Nolan's, Rahel's, nor Victor's: a Visitor household, member child or not.
  IF sent <> ARRAY['abeba@example.test', 'dawit@example.test', 'meron@example.test'] THEN
    RAISE EXCEPTION 'FAIL: the sweep wrote to %', sent;
  END IF;
  IF r.households <> 2 OR r.emails <> 3 THEN
    RAISE EXCEPTION 'FAIL: sweep reports % households / % emails, expected 2/3', r.households, r.emails;
  END IF;
  IF 'vera@example.test' = ANY (sent) OR 'victor@example.test' = ANY (sent) THEN
    RAISE EXCEPTION 'FAIL: a visitor household got a request';
  END IF;
  RAISE NOTICE 'ok sweep: 2 member households, 3 emails; visitor (incl. one with a member child), no-status and regular households get nothing';
END $t$;
ROLLBACK;

\echo 'ALL CONSENT-MEMBERS ASSERTIONS PASSED'
