-- DOWN for 20260322442400_classroom_scope_for_volunteers
-- Generated 4 Dec 2026 from the migration file and a snapshot of production taken
-- BEFORE it was applied. Run as one transaction:
--   supabase db query --remote --yes -f docs/rollback-dec4/20260322442400_classroom_scope_for_volunteers.down.sql
-- Run the down files in REVERSE order (newest first). Dropping a NEW table
-- deletes the data written to it since the release.

BEGIN;

DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
            WHERE n.nspname = 'church' AND p.proname IN ('kids_actor_room_scope','my_classroom_scope')
  LOOP EXECUTE 'DROP FUNCTION IF EXISTS ' || r.sig || ' CASCADE'; END LOOP;
END $d$;
-- church.kids_still_here: put back exactly as production had it before 4 Dec
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig, pg_get_function_identity_arguments(p.oid) AS a FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'church' AND p.proname = 'kids_still_here'
  LOOP IF r.a NOT IN ('_organization_id uuid') THEN EXECUTE 'DROP FUNCTION ' || r.sig; END IF; END LOOP;
END $d$;
CREATE OR REPLACE FUNCTION church.kids_still_here(_organization_id uuid)
 RETURNS TABLE(check_in_id uuid, child_person_id uuid, child_name text, tag_number integer, room_name text, session_label text, session_date date, session_status text, checked_in_at timestamp with time zone, minutes_in_room integer, guardian_name text, guardian_phone text, has_allergy boolean, has_restriction boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'church', 'public', 'extensions'
AS $function$
BEGIN
  PERFORM church.assert_kids_leader(_organization_id);

  RETURN QUERY
  SELECT
    c.id, c.child_person_id, c.label_child_name, c.tag_number,
    coalesce(c.label_room_name, r.name),
    s.service_label, s.session_date, s.status,
    c.checked_in_at,
    (EXTRACT(EPOCH FROM (now() - c.checked_in_at)) / 60)::INTEGER,
    g.nm, g.phone,
    c.label_allergy_flag,
    church.child_has_active_restriction(c.child_person_id)
  FROM church.kids_check_ins c
  JOIN church.kids_sessions s ON s.id = c.kids_session_id
  LEFT JOIN public.rooms r ON r.id = c.room_id
  LEFT JOIN LATERAL (
    SELECT coalesce(p.preferred_name, p.first_name) || ' ' || p.last_name AS nm,
           p.phone
    FROM church.household_members hm_child
    JOIN church.household_members hm_adult
      ON hm_adult.household_id = hm_child.household_id
     AND hm_adult.end_date IS NULL
    JOIN church.people p
      ON p.id = hm_adult.person_id AND NOT p.is_child AND p.phone IS NOT NULL
    WHERE hm_child.person_id = c.child_person_id
      AND hm_child.end_date IS NULL
    ORDER BY hm_adult.is_primary_contact DESC
    LIMIT 1
  ) g ON true
    -- Scope. kids_leader_room_ids returns every classroom when the viewer is
    -- unscoped, so a director is unaffected; a team lead sees only their own
    -- grades.
  WHERE c.organization_id = _organization_id
    AND (church.kids_leader_sees_all_rooms(_organization_id)
         OR c.room_id IN (SELECT church.kids_leader_room_ids(_organization_id)))
    AND c.status = 'checked_in'
  -- Longest in the room first: that is the child to worry about.
  ORDER BY c.checked_in_at;
END;
$function$;
REVOKE ALL ON FUNCTION church.kids_still_here(_organization_id uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION church.kids_still_here(_organization_id uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION church.kids_still_here(_organization_id uuid) TO service_role;
GRANT EXECUTE ON FUNCTION church.kids_still_here(_organization_id uuid) TO postgres;
-- church.station_room_roster: put back exactly as production had it before 4 Dec
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig, pg_get_function_identity_arguments(p.oid) AS a FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'church' AND p.proname = 'station_room_roster'
  LOOP IF r.a NOT IN ('_kids_session_id uuid, _room_id uuid, _shift_token text') THEN EXECUTE 'DROP FUNCTION ' || r.sig; END IF; END LOOP;
END $d$;
CREATE OR REPLACE FUNCTION church.station_room_roster(_kids_session_id uuid, _room_id uuid DEFAULT NULL::uuid, _shift_token text DEFAULT NULL::text)
 RETURNS TABLE(check_in_id uuid, child_display_name text, tag_number integer, room_id uuid, room_name text, checked_in_at timestamp with time zone, minutes_in_room integer, has_allergy boolean, has_restriction boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'church', 'public', 'extensions'
AS $function$
DECLARE
  a church.resolved_actor;
BEGIN
  a := church.resolve_actor(_shift_token);
  IF NOT a.can_check_in THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    c.id,
    -- Same projection as station_search_households: last initial only.
    coalesce(p.preferred_name, p.first_name) || ' ' || left(p.last_name, 1) || '.',
    c.tag_number,
    c.room_id,
    coalesce(rk.label_room_name, r.name),
    c.checked_in_at,
    (EXTRACT(EPOCH FROM (now() - c.checked_in_at)) / 60)::INTEGER,
    c.label_allergy_flag,
    c.has_pickup_restriction
  FROM church.kids_check_ins c
  JOIN church.people p ON p.id = c.child_person_id
  LEFT JOIN public.rooms r ON r.id = c.room_id
  LEFT JOIN church.room_kids_config rk ON rk.room_id = c.room_id
  WHERE c.kids_session_id = _kids_session_id
    AND c.organization_id = a.organization_id
    AND c.status = 'checked_in'
    AND (_room_id IS NULL OR c.room_id = _room_id)
  ORDER BY coalesce(rk.sort_order, 0), r.name, c.tag_number;
END;
$function$;
REVOKE ALL ON FUNCTION church.station_room_roster(_kids_session_id uuid, _room_id uuid, _shift_token text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION church.station_room_roster(_kids_session_id uuid, _room_id uuid, _shift_token text) TO authenticated;
GRANT EXECUTE ON FUNCTION church.station_room_roster(_kids_session_id uuid, _room_id uuid, _shift_token text) TO service_role;
GRANT EXECUTE ON FUNCTION church.station_room_roster(_kids_session_id uuid, _room_id uuid, _shift_token text) TO postgres;
-- church.station_session_rooms: put back exactly as production had it before 4 Dec
DO $d$ DECLARE r record; BEGIN
  FOR r IN SELECT p.oid::regprocedure AS sig, pg_get_function_identity_arguments(p.oid) AS a FROM pg_proc p
            JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'church' AND p.proname = 'station_session_rooms'
  LOOP IF r.a NOT IN ('_kids_session_id uuid, _shift_token text') THEN EXECUTE 'DROP FUNCTION ' || r.sig; END IF; END LOOP;
END $d$;
CREATE OR REPLACE FUNCTION church.station_session_rooms(_kids_session_id uuid, _shift_token text DEFAULT NULL::text)
 RETURNS TABLE(room_id uuid, room_name text, grade_name text, age_band_name text, capacity integer, checked_in_count bigint, teachers text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'church', 'public', 'extensions'
AS $function$
DECLARE
  a church.resolved_actor;
  _open BOOLEAN;
BEGIN
  a := church.resolve_actor(_shift_token);
  IF NOT a.can_check_in THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;

  -- Same-branch check before writing anything. The listing below filters on the
  -- actor's organization anyway; this stops a session id from another branch
  -- reaching the reconciler at all.
  SELECT (s.status = 'open') INTO _open
  FROM church.kids_sessions s
  WHERE s.id = _kids_session_id AND s.organization_id = a.organization_id;

  IF coalesce(_open, false) THEN
    PERFORM church.kids_sync_session_rooms(_kids_session_id);
  END IF;

  RETURN QUERY
  SELECT
    r.id,
    coalesce(rk.label_room_name, r.name),
    g.display_name,
    b.display_name,
    coalesce(sr.capacity_override, rk.capacity),
    coalesce(live.n, 0),
    teach.names
  FROM church.kids_session_rooms sr
  JOIN public.rooms r ON r.id = sr.room_id
  LEFT JOIN church.room_kids_config rk ON rk.room_id = r.id
  LEFT JOIN church.school_grades g ON g.id = rk.school_grade_id
  LEFT JOIN church.kids_age_bands b ON b.id = rk.kids_age_band_id
  LEFT JOIN LATERAL (
    SELECT count(*) AS n FROM church.kids_check_ins c
    WHERE c.kids_session_id = sr.kids_session_id
      AND c.room_id = r.id AND c.status = 'checked_in'
  ) live ON true
  LEFT JOIN LATERAL (
    SELECT string_agg(coalesce(p.preferred_name, p.first_name),
                      ', ' ORDER BY t.is_lead DESC, p.first_name) AS names
    FROM church.kids_classroom_teachers t
    JOIN church.people p ON p.id = t.person_id
    WHERE t.room_id = r.id AND t.effective_to IS NULL
  ) teach ON true
  WHERE sr.kids_session_id = _kids_session_id
    AND sr.organization_id = a.organization_id
    AND sr.is_open
  -- Grade order, so the picker reads Pre-K to Grade 8 the way the Classrooms
  -- tab does, rather than in room-creation order. A room with no grade sorts
  -- last, where it cannot be picked by accident.
  ORDER BY coalesce(g.sort_order, 9999),
           coalesce(rk.sort_order, 0),
           coalesce(rk.label_room_name, r.name);
END;
$function$;
REVOKE ALL ON FUNCTION church.station_session_rooms(_kids_session_id uuid, _shift_token text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION church.station_session_rooms(_kids_session_id uuid, _shift_token text) TO authenticated;
GRANT EXECUTE ON FUNCTION church.station_session_rooms(_kids_session_id uuid, _shift_token text) TO service_role;
GRANT EXECUTE ON FUNCTION church.station_session_rooms(_kids_session_id uuid, _shift_token text) TO postgres;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20260322442400';
NOTIFY pgrst, 'reload schema';
COMMIT;
