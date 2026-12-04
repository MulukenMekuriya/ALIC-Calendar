-- A volunteer sees, and pages the parents of, only the room they serve in.
--
-- NOT APPLIED. Validated only against a throwaway local Postgres
-- (supabase/tests/local/children_sms). Approved by Mulu, 2 Dec 2026.
-- Runs BEFORE 20260322442500, whose send_parent_message uses the helper here.
--
-- BEFORE: station_room_roster and station_session_rooms let any
-- kids_volunteer open any room's roster, and send_parent_message checked only
-- can_check_in, not the room.
--
-- NOW, by who is asking:
--   kids_admin (directors; branch admins hold every grant)  every room, unchanged
--   team lead (kids_leader)  their rooms: kids_leader_room_ids, unchanged
--                            (every room when they have no scope rows)
--   volunteer (kids_volunteer only, or a station shift token)
--       ONLY the room(s) they are serving in for THIS session: an open row
--       in church.kids_session_staffing (ended_at IS NULL, room set), the same
--       rows the Live tab counts as "volunteers serving in rooms now".
--       No row = no rooms: the screen says "You're not assigned to a
--       classroom today, ask the director".
--
-- ALSO (section 4): kids_still_here, the Live tab's "Still here" list, which
-- was leaders-only, now serves a volunteer their own room(s) the same way.
--
-- NOT SCOPED: the check-in desk. Checking a child in to any room still works
-- for anyone at the desk. station_session_rooms keeps its old behaviour unless
-- the caller asks for the roster view (_for_roster => true); the desk and the
-- kiosk never do.

-- ---------------------------------------------------------------------------
-- 1. Which rooms may this actor see, for this session? NULL = every room.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION church.kids_actor_room_scope(a church.resolved_actor, _kids_session_id UUID)
RETURNS UUID[]
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
BEGIN
  IF a.source = 'kiosk' THEN
    RETURN ARRAY[]::UUID[];
  END IF;

  -- Signed in (not a station token): directors and team leads keep their scope.
  IF a.source IS DISTINCT FROM 'station' THEN
    IF church.has_permission_in_org(a.organization_id,
         ARRAY['kids_admin']::church.module_permission[]) THEN
      RETURN NULL;
    END IF;
    IF church.has_permission_in_org(a.organization_id,
         ARRAY['kids_leader']::church.module_permission[]) THEN
      RETURN ARRAY(SELECT church.kids_leader_room_ids(a.organization_id));
    END IF;
  END IF;

  -- A volunteer: the rooms they are serving in for this session.
  RETURN ARRAY(
    SELECT DISTINCT st.room_id
      FROM church.kids_session_staffing st
     WHERE st.kids_session_id = _kids_session_id
       AND st.organization_id = a.organization_id
       AND st.person_id = a.person_id
       AND st.room_id IS NOT NULL
       AND st.ended_at IS NULL);
END;
$$;
REVOKE ALL ON FUNCTION church.kids_actor_room_scope(church.resolved_actor, UUID) FROM PUBLIC, anon, authenticated;

-- For the screens: what kind of scope, and which rooms. scope_kind 'assigned'
-- with no rooms = show "You're not assigned to a classroom today, ask the
-- director" instead of the room list.
CREATE OR REPLACE FUNCTION church.my_classroom_scope(_kids_session_id UUID, _shift_token TEXT DEFAULT NULL)
RETURNS TABLE (scope_kind TEXT, room_ids UUID[])
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  a church.resolved_actor;
  _scope UUID[];
BEGIN
  a := church.resolve_actor(_shift_token);
  IF NOT a.can_check_in OR a.source = 'kiosk' THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;
  _scope := church.kids_actor_room_scope(a, _kids_session_id);
  RETURN QUERY SELECT
    CASE WHEN _scope IS NULL THEN 'all'
         WHEN a.source IS DISTINCT FROM 'station'
              AND church.has_permission_in_org(a.organization_id,
                    ARRAY['kids_leader']::church.module_permission[]) THEN 'leader'
         ELSE 'assigned' END,
    _scope;
END;
$$;
GRANT EXECUTE ON FUNCTION church.my_classroom_scope(UUID, TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. The classroom roster (unchanged from 20260320002200 apart from the scope)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION church.station_room_roster(
  _kids_session_id UUID,
  _room_id UUID DEFAULT NULL,
  _shift_token TEXT DEFAULT NULL
)
RETURNS TABLE (
  check_in_id UUID,
  child_display_name TEXT,
  tag_number INTEGER,
  room_id UUID,
  room_name TEXT,
  checked_in_at TIMESTAMPTZ,
  minutes_in_room INTEGER,
  has_allergy BOOLEAN,
  has_restriction BOOLEAN
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  a church.resolved_actor;
  _scope UUID[];
BEGIN
  a := church.resolve_actor(_shift_token);
  IF NOT a.can_check_in THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;

  -- 20260322442400: a volunteer, only the room they serve in.
  _scope := church.kids_actor_room_scope(a, _kids_session_id);
  IF _room_id IS NOT NULL AND _scope IS NOT NULL AND NOT (_room_id = ANY(_scope)) THEN
    RAISE EXCEPTION 'not_your_classroom' USING ERRCODE = '42501';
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
    AND (_scope IS NULL OR c.room_id = ANY(_scope))                 -- 442400
  ORDER BY coalesce(rk.sort_order, 0), r.name, c.tag_number;
END;
$$;
GRANT EXECUTE ON FUNCTION church.station_room_roster(UUID, UUID, TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. The room list: unchanged for the desk and kiosk; scoped for the roster
-- ---------------------------------------------------------------------------
-- A new parameter is a new signature: drop the old one, or PostgREST sees two
-- functions that both match a two-argument call.
DROP FUNCTION IF EXISTS church.station_session_rooms(UUID, TEXT);

CREATE FUNCTION church.station_session_rooms(
  _kids_session_id UUID, _shift_token TEXT DEFAULT NULL, _for_roster BOOLEAN DEFAULT false)
RETURNS TABLE (
  room_id UUID,
  room_name TEXT,
  grade_name TEXT,
  age_band_name TEXT,
  capacity INTEGER,
  checked_in_count BIGINT,
  teachers TEXT
)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  a church.resolved_actor;
  _open BOOLEAN;
  _scope UUID[];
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

  -- 20260322442400: only the roster view is scoped. The desk picks any room.
  IF _for_roster THEN
    _scope := church.kids_actor_room_scope(a, _kids_session_id);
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
    AND (NOT _for_roster OR _scope IS NULL OR r.id = ANY(_scope))    -- 442400
  -- Grade order, so the picker reads Pre-K to Grade 8 the way the Classrooms
  -- tab does, rather than in room-creation order. A room with no grade sorts
  -- last, where it cannot be picked by accident.
  ORDER BY coalesce(g.sort_order, 9999),
           coalesce(rk.sort_order, 0),
           coalesce(rk.label_room_name, r.name);
END;
$$;
GRANT EXECUTE ON FUNCTION church.station_session_rooms(UUID, TEXT, BOOLEAN) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. "Still here" for a volunteer's own classroom (Mulu, 2 Dec)
-- ---------------------------------------------------------------------------
-- The volunteer's main screen is the Live tab's "Still here" list for THEIR
-- room(s), with Page parent and Check out on each row. Generated from
-- 20260321001200; the changes are marked 442400. Check out itself is
-- untouched: check_out_children keeps its own rules (code / QR / override).
CREATE OR REPLACE FUNCTION church.kids_still_here(_organization_id uuid)
 RETURNS TABLE(check_in_id uuid, child_person_id uuid, child_name text, tag_number integer, room_name text, session_label text, session_date date, session_status text, checked_in_at timestamp with time zone, minutes_in_room integer, guardian_name text, guardian_phone text, has_allergy boolean, has_restriction boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'church', 'public', 'extensions'
AS $function$
DECLARE
  a church.resolved_actor;
  _leader BOOLEAN := _organization_id IN (SELECT church.kids_leader_orgs());
BEGIN
  -- 20260322442400: leaders and directors exactly as before. A volunteer
  -- (kids_volunteer, signed in) gets the children in the room(s) they are
  -- serving in right now; anyone else is refused as before.
  IF NOT _leader THEN
    a := church.resolve_actor(NULL);
    IF a.source = 'kiosk' OR NOT a.can_check_in
       OR a.organization_id IS DISTINCT FROM _organization_id THEN
      RAISE EXCEPTION 'not_a_kids_leader' USING ERRCODE = '42501';
    END IF;
  END IF;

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
    AND CASE WHEN _leader THEN
          (church.kids_leader_sees_all_rooms(_organization_id)
           OR c.room_id IN (SELECT church.kids_leader_room_ids(_organization_id)))
        ELSE EXISTS (                                                   -- 442400
          SELECT 1 FROM church.kids_session_staffing st
           WHERE st.kids_session_id = c.kids_session_id
             AND st.room_id = c.room_id
             AND st.person_id = a.person_id
             AND st.ended_at IS NULL)
        END
    AND c.status = 'checked_in'
  -- Longest in the room first: that is the child to worry about.
  ORDER BY c.checked_in_at;
END;
$function$
;

NOTIFY pgrst, 'reload schema';
