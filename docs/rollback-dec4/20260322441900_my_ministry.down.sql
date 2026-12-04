-- DOWN for 20260322441900_my_ministry
-- Generated 4 Dec 2026 from the migration file and a snapshot of production taken
-- BEFORE it was applied. Run as one transaction:
--   supabase db query --remote --yes -f docs/rollback-dec4/20260322441900_my_ministry.down.sql
-- Run the down files in REVERSE order (newest first). Dropping a NEW table
-- deletes the data written to it since the release.

BEGIN;

DROP POLICY IF EXISTS "Care teams can view people" ON church.people;
DROP POLICY IF EXISTS "Care teams can view households" ON church.households;
DROP POLICY IF EXISTS "Care teams can view household members" ON church.household_members;
DROP POLICY IF EXISTS "Care teams can view their ministry assignments" ON church.ministry_assignments;
DROP POLICY IF EXISTS "Care teams can view groups" ON church.groups;
DROP POLICY IF EXISTS "Care teams can add groups" ON church.groups;
DROP POLICY IF EXISTS "Care teams can edit their groups" ON church.groups;
DROP POLICY IF EXISTS "Care teams can view rosters" ON church.group_memberships;
DROP POLICY IF EXISTS "Care teams can manage their rosters" ON church.group_memberships;
DROP POLICY IF EXISTS "Visitation can view people history" ON church.people_history;
DROP TRIGGER IF EXISTS record_household_change ON church.households;
DROP VIEW IF EXISTS church.visitation_coverage CASCADE;
DROP VIEW IF EXISTS church.visit_assignment_status CASCADE;
DROP TABLE IF EXISTS church.household_history CASCADE;
DROP TABLE IF EXISTS church.visit_assignment_visitors CASCADE;
DROP TABLE IF EXISTS church.visit_assignments CASCADE;
DROP TABLE IF EXISTS church.prayer_requests CASCADE;
DROP TABLE IF EXISTS church.visit_visitors CASCADE;
DROP TABLE IF EXISTS church.visits CASCADE;
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'church' AND p.proname IN ('can_care_edit','can_manage_group','care_can_manage_group_roster','care_can_view_group_roster','is_care_group_type','is_care_ministry','is_care_team','is_pastor','log_visit','my_care_ministries','my_care_orgs','my_care_workspaces','my_home_cell_orgs','prayer_request_keeps_its_writer','record_household_change')
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE'; END LOOP;
END $d$;
-- church.add_child_to_household: put back exactly as production had it before 4 Dec
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig, pg_get_function_identity_arguments(p.oid) AS a FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'church' AND p.proname = 'add_child_to_household'
  LOOP IF r.a NOT IN ('_household_id uuid, _child jsonb') THEN EXECUTE 'DROP FUNCTION ' || r.sig; END IF; END LOOP;
END $d$;
CREATE OR REPLACE FUNCTION church.add_child_to_household(_household_id uuid, _child jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'church', 'public', 'extensions'
AS $function$
DECLARE
  _org UUID;
  _actor TEXT;
  _child_id UUID;
  _parent_type UUID;
  _adult RECORD;
  _surname TEXT;
  _adults INTEGER := 0;
BEGIN
  SELECT h.organization_id INTO _org
  FROM church.households h WHERE h.id = _household_id;
  IF _org IS NULL THEN RAISE EXCEPTION 'household_not_found'; END IF;

  IF NOT (church.has_permission_in_org(
            _org, ARRAY['members_admin']::church.module_permission[])
          OR church.i_am_an_adult_of(_household_id)) THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;

  IF coalesce(btrim(_child->>'first_name'), '') = '' THEN
    RAISE EXCEPTION 'first_name_required';
  END IF;

  _actor := coalesce(
    (SELECT full_name FROM public.profiles WHERE id = auth.uid()), 'Administrator');

  SELECT id INTO _parent_type FROM church.relationship_types
   WHERE organization_id = _org AND code = 'parent';

  SELECT p.last_name INTO _surname
  FROM church.household_members hm
  JOIN church.people p ON p.id = hm.person_id
  WHERE hm.household_id = _household_id AND hm.end_date IS NULL
    AND NOT p.is_child
  ORDER BY hm.is_primary_contact DESC
  LIMIT 1;

  _child_id := church.insert_person_from_json(
    _org,
    _child || jsonb_build_object(
      'last_name',
      coalesce(NULLIF(btrim(coalesce(_child->>'last_name', '')), ''),
               _surname, 'Unknown')),
    true, _actor);

  PERFORM church.set_child_sensitive_from_json(_child_id, _org, _child, _actor);

  INSERT INTO church.household_members
    (organization_id, household_id, person_id, household_role, is_primary_household)
  VALUES (_org, _household_id, _child_id, 'child', true);

  FOR _adult IN
    SELECT p.id
    FROM church.household_members hm
    JOIN church.people p ON p.id = hm.person_id
    WHERE hm.household_id = _household_id
      AND hm.end_date IS NULL
      AND NOT p.is_child
      AND p.is_active
  LOOP
    _adults := _adults + 1;

    INSERT INTO church.person_relationships
      (organization_id, person_id, related_person_id, relationship_type_id)
    VALUES (_org, _adult.id, _child_id, _parent_type)
    ON CONFLICT (person_id, related_person_id, relationship_type_id) DO NOTHING;

    INSERT INTO church.kids_pickup_authorizations
      (organization_id, child_person_id, authorized_person_id,
       relationship_note, created_by, created_by_name)
    VALUES (_org, _child_id, _adult.id, 'Parent', auth.uid(), _actor)
    ON CONFLICT (child_person_id, authorized_person_id) DO NOTHING;
  END LOOP;

  -- THE ONE ADDITION. Written to the child's own history, which is where the
  -- office already looks to see how a record came to be the way it is.
  IF _adults = 0 THEN
    INSERT INTO church.people_history
      (organization_id, person_id, action, actor_id, actor_name, notes)
    VALUES (_org, _child_id, 'created', auth.uid(), _actor,
            'Added to a family with no adult on it, so no parent and nobody '
            'authorised to collect them was recorded. The check-in desk can '
            'find this child by their own name only.');
  END IF;

  RETURN _child_id;
END;
$function$;
REVOKE ALL ON FUNCTION church.add_child_to_household(_household_id uuid, _child jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION church.add_child_to_household(_household_id uuid, _child jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION church.add_child_to_household(_household_id uuid, _child jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION church.add_child_to_household(_household_id uuid, _child jsonb) TO postgres;
-- church.update_my_household: put back exactly as production had it before 4 Dec
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig, pg_get_function_identity_arguments(p.oid) AS a FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'church' AND p.proname = 'update_my_household'
  LOOP IF r.a NOT IN ('_household_id uuid, _patch jsonb') THEN EXECUTE 'DROP FUNCTION ' || r.sig; END IF; END LOOP;
END $d$;
CREATE OR REPLACE FUNCTION church.update_my_household(_household_id uuid, _patch jsonb)
 RETURNS church.households
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'church', 'public'
AS $function$
DECLARE
  h church.households%ROWTYPE;
  _bad TEXT[];
  _allowed TEXT[] := ARRAY[
    'name', 'address_line1', 'address_line2',
    'city', 'state', 'postal_code', 'primary_phone'];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO h FROM church.households WHERE id = _household_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'household_not_found';
  END IF;

  -- The office keeps its existing path through RLS; this is the member one.
  IF NOT (church.i_am_an_adult_of(_household_id)
          OR church.has_permission_in_org(
               h.organization_id,
               ARRAY['members_admin']::church.module_permission[])) THEN
    RAISE EXCEPTION 'not_your_household' USING ERRCODE = '42501';
  END IF;

  SELECT array_agg(k) INTO _bad
    FROM jsonb_object_keys(_patch) AS k
   WHERE NOT (k = ANY(_allowed));
  IF _bad IS NOT NULL THEN
    RAISE EXCEPTION 'unknown_field: %', array_to_string(_bad, ', ');
  END IF;

  IF _patch ? 'name' AND coalesce(btrim(_patch->>'name'), '') = '' THEN
    RAISE EXCEPTION 'household_name_required';
  END IF;

  UPDATE church.households SET
    name = CASE WHEN _patch ? 'name'
                THEN btrim(_patch->>'name') ELSE name END,
    address_line1 = CASE WHEN _patch ? 'address_line1'
                THEN NULLIF(btrim(coalesce(_patch->>'address_line1','')),'') ELSE address_line1 END,
    address_line2 = CASE WHEN _patch ? 'address_line2'
                THEN NULLIF(btrim(coalesce(_patch->>'address_line2','')),'') ELSE address_line2 END,
    city = CASE WHEN _patch ? 'city'
                THEN NULLIF(btrim(coalesce(_patch->>'city','')),'') ELSE city END,
    state = CASE WHEN _patch ? 'state'
                THEN NULLIF(btrim(coalesce(_patch->>'state','')),'') ELSE state END,
    postal_code = CASE WHEN _patch ? 'postal_code'
                THEN NULLIF(btrim(coalesce(_patch->>'postal_code','')),'') ELSE postal_code END,
    primary_phone = CASE WHEN _patch ? 'primary_phone'
                THEN NULLIF(btrim(coalesce(_patch->>'primary_phone','')),'') ELSE primary_phone END,
    updated_at = now()
  WHERE id = _household_id
  RETURNING * INTO h;

  RETURN h;
END;
$function$;
REVOKE ALL ON FUNCTION church.update_my_household(_household_id uuid, _patch jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION church.update_my_household(_household_id uuid, _patch jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION church.update_my_household(_household_id uuid, _patch jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION church.update_my_household(_household_id uuid, _patch jsonb) TO postgres;
GRANT EXECUTE ON FUNCTION church.update_my_household(_household_id uuid, _patch jsonb) TO PUBLIC;
-- church.update_person_details: put back exactly as production had it before 4 Dec
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig, pg_get_function_identity_arguments(p.oid) AS a FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'church' AND p.proname = 'update_person_details'
  LOOP IF r.a NOT IN ('_person_id uuid, _patch jsonb') THEN EXECUTE 'DROP FUNCTION ' || r.sig; END IF; END LOOP;
END $d$;
CREATE OR REPLACE FUNCTION church.update_person_details(_person_id uuid, _patch jsonb)
 RETURNS church.people
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'church', 'public', 'extensions'
AS $function$
DECLARE
  p        church.people%ROWTYPE;
  _before  church.people%ROWTYPE;
  _is_self BOOLEAN;
  _is_admin BOOLEAN;
  _actor   TEXT;
  _bad     TEXT[];

  -- Everything a member may set on their own record.
  _open TEXT[] := ARRAY[
    'first_name', 'middle_name', 'last_name', 'preferred_name', 'amharic_name',
    'birth_year', 'birth_month', 'gender', 'marital_status',
    'email', 'phone', 'membership_status_id', 'member_since',
    'accepted_lord_year', 'accepted_lord_month', 'accepted_lord_is_approximate',
    'notes'];
  -- Everything that additionally requires the members module.
  _admin_only TEXT[] := ARRAY[
    'is_active', 'inactive_reason', 'is_child', 'member_number',
    'school_grade_id'];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO _before FROM church.people
   WHERE id = _person_id AND merged_into_person_id IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'person_not_found';
  END IF;

  -- coalesce, NOT a bare comparison. Most member records have no profile_id at
  -- all — 40 of the imported 582, and every child — so `profile_id = auth.uid()`
  -- evaluates to NULL rather than false, and `IF NOT (NULL OR false)` is NULL,
  -- which does not fire. Without this, any signed-in member could edit any
  -- person who has no login. Caught by the permission test, not by reading.
  _is_self  := coalesce(_before.profile_id = auth.uid(), false);
  _is_admin := coalesce(church.has_permission_in_org(
                 _before.organization_id,
                 ARRAY['members_admin', 'members_import']::church.module_permission[]), false);

  IF NOT (_is_self OR _is_admin) THEN
    RAISE EXCEPTION 'not_your_record' USING ERRCODE = '42501';
  END IF;

  -- Refuse the whole patch rather than silently dropping the parts the caller
  -- may not set. A form that quietly discards half its fields teaches people
  -- the save button lies.
  SELECT array_agg(k) INTO _bad
    FROM jsonb_object_keys(_patch) AS k
   WHERE NOT (k = ANY(_open) OR (k = ANY(_admin_only) AND _is_admin));
  IF _bad IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM unnest(_bad) b WHERE b = ANY(_admin_only)) THEN
      RAISE EXCEPTION 'requires_members_admin: %', array_to_string(_bad, ', ')
        USING ERRCODE = '42501';
    END IF;
    RAISE EXCEPTION 'unknown_field: %', array_to_string(_bad, ', ');
  END IF;

  -- ---------------------------------------------------------------- validate
  IF _patch ? 'email' AND coalesce(btrim(_patch->>'email'), '') <> ''
     AND btrim(_patch->>'email') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'invalid_email';
  END IF;

  IF _patch ? 'first_name' AND coalesce(btrim(_patch->>'first_name'), '') = '' THEN
    RAISE EXCEPTION 'first_name_required';
  END IF;
  IF _patch ? 'last_name' AND coalesce(btrim(_patch->>'last_name'), '') = '' THEN
    RAISE EXCEPTION 'last_name_required';
  END IF;

  IF _patch ? 'membership_status_id'
     AND NULLIF(btrim(coalesce(_patch->>'membership_status_id', '')), '') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM church.membership_statuses ms
        WHERE ms.id = (_patch->>'membership_status_id')::UUID
          AND ms.organization_id = _before.organization_id) THEN
    RAISE EXCEPTION 'status_belongs_to_another_branch';
  END IF;

  -- ------------------------------------------------------------------- apply
  -- COALESCE on the jsonb operator, not on the column: `_patch ? key` is what
  -- decides whether a field is touched, so an explicit null clears and an
  -- absent key does not.
  UPDATE church.people SET
    first_name = CASE WHEN _patch ? 'first_name'
                      THEN btrim(_patch->>'first_name') ELSE first_name END,
    middle_name = CASE WHEN _patch ? 'middle_name'
                      THEN NULLIF(btrim(coalesce(_patch->>'middle_name','')),'') ELSE middle_name END,
    last_name = CASE WHEN _patch ? 'last_name'
                      THEN btrim(_patch->>'last_name') ELSE last_name END,
    preferred_name = CASE WHEN _patch ? 'preferred_name'
                      THEN NULLIF(btrim(coalesce(_patch->>'preferred_name','')),'') ELSE preferred_name END,
    amharic_name = CASE WHEN _patch ? 'amharic_name'
                      THEN NULLIF(btrim(coalesce(_patch->>'amharic_name','')),'') ELSE amharic_name END,
    birth_year = CASE WHEN _patch ? 'birth_year'
                      THEN NULLIF(_patch->>'birth_year','')::SMALLINT ELSE birth_year END,
    birth_month = CASE WHEN _patch ? 'birth_month'
                      THEN NULLIF(_patch->>'birth_month','')::SMALLINT ELSE birth_month END,
    gender = CASE WHEN _patch ? 'gender'
                      THEN NULLIF(btrim(coalesce(_patch->>'gender','')),'') ELSE gender END,
    marital_status = CASE WHEN _patch ? 'marital_status'
                      THEN NULLIF(btrim(coalesce(_patch->>'marital_status','')),'') ELSE marital_status END,
    email = CASE WHEN _patch ? 'email'
                      THEN NULLIF(btrim(coalesce(_patch->>'email','')),'') ELSE email END,
    phone = CASE WHEN _patch ? 'phone'
                      THEN NULLIF(btrim(coalesce(_patch->>'phone','')),'') ELSE phone END,
    membership_status_id = CASE WHEN _patch ? 'membership_status_id'
                      THEN NULLIF(_patch->>'membership_status_id','')::UUID ELSE membership_status_id END,
    member_since = CASE WHEN _patch ? 'member_since'
                      THEN NULLIF(_patch->>'member_since','')::DATE ELSE member_since END,
    accepted_lord_year = CASE WHEN _patch ? 'accepted_lord_year'
                      THEN NULLIF(_patch->>'accepted_lord_year','')::SMALLINT ELSE accepted_lord_year END,
    accepted_lord_month = CASE WHEN _patch ? 'accepted_lord_month'
                      THEN NULLIF(_patch->>'accepted_lord_month','')::SMALLINT ELSE accepted_lord_month END,
    accepted_lord_is_approximate = CASE WHEN _patch ? 'accepted_lord_is_approximate'
                      THEN coalesce((_patch->>'accepted_lord_is_approximate')::BOOLEAN, false)
                      ELSE accepted_lord_is_approximate END,
    notes = CASE WHEN _patch ? 'notes'
                      THEN NULLIF(btrim(coalesce(_patch->>'notes','')),'') ELSE notes END,
    -- admin-only from here
    is_active = CASE WHEN _patch ? 'is_active'
                      THEN coalesce((_patch->>'is_active')::BOOLEAN, true) ELSE is_active END,
    inactive_reason = CASE WHEN _patch ? 'inactive_reason'
                      THEN NULLIF(btrim(coalesce(_patch->>'inactive_reason','')),'') ELSE inactive_reason END,
    is_child = CASE WHEN _patch ? 'is_child'
                      THEN coalesce((_patch->>'is_child')::BOOLEAN, false) ELSE is_child END,
    member_number = CASE WHEN _patch ? 'member_number'
                      THEN NULLIF(btrim(coalesce(_patch->>'member_number','')),'') ELSE member_number END,
    school_grade_id = CASE WHEN _patch ? 'school_grade_id'
                      THEN NULLIF(_patch->>'school_grade_id','')::UUID ELSE school_grade_id END,
    updated_at = now()
  WHERE id = _person_id
  RETURNING * INTO p;

  -- ----------------------------------------------------------------- history
  -- One row per field that actually changed, so the office can see what moved
  -- rather than "somebody saved this record".
  _actor := coalesce(
    (SELECT full_name FROM public.profiles WHERE id = auth.uid()),
    (SELECT email FROM public.profiles WHERE id = auth.uid()),
    'Unknown');

  INSERT INTO church.people_history (
    organization_id, person_id, action, field_name, old_value, new_value,
    actor_id, actor_name, notes)
  SELECT p.organization_id, p.id,
         CASE WHEN _is_self AND NOT _is_admin THEN 'self_update' ELSE 'admin_update' END,
         d.field, d.old_value, d.new_value,
         auth.uid(), _actor,
         CASE WHEN _is_self AND NOT _is_admin
              THEN 'Updated by the member on their own record'
              ELSE 'Updated by an administrator' END
    FROM church.person_field_diff(_before, p, _patch) d
   WHERE d.old_value IS DISTINCT FROM d.new_value;

  RETURN p;
END;
$function$;
REVOKE ALL ON FUNCTION church.update_person_details(_person_id uuid, _patch jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION church.update_person_details(_person_id uuid, _patch jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION church.update_person_details(_person_id uuid, _patch jsonb) TO service_role;
GRANT EXECUTE ON FUNCTION church.update_person_details(_person_id uuid, _patch jsonb) TO postgres;
ALTER TABLE budget.ministries DROP COLUMN IF EXISTS care_type CASCADE;  -- data in this new column is lost
ALTER TABLE church.groups DROP COLUMN IF EXISTS host_person_id CASCADE;  -- data in this new column is lost
ALTER TABLE budget.ministries DROP CONSTRAINT IF EXISTS chk_ministries_care_type;
ALTER TABLE church.groups DROP CONSTRAINT IF EXISTS fk_groups_host;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20260322441900';
NOTIFY pgrst, 'reload schema';
COMMIT;
