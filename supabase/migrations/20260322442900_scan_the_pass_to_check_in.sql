-- =====================================================
-- Scan the pass at the lobby kiosk to check in
-- =====================================================
--
-- The parent holds their pass (20260322442800) to the kiosk tablet's front
-- camera. Two outcomes, and only two:
--
--   PRINT AT ONCE   the parent pre-checked in on their phone (below) and
--                   nothing about those children needs a person: the kiosk
--                   checks them in and prints, with no taps.
--   PRINT IN 5      otherwise, the household's Children Ministry children are
--                   listed, all selected, "Printing in 5... [Change]".
--
--   STOP AND ASK    and neither of those happens, nothing prints by itself,
--                   when any of these is true (stop_reason below):
--                     check_in_held       a leader's hold (20260322200200)
--                     consent_required    the consent rule refuses: mode block
--                                         and enforce_from reached. The date
--                                         is DATA (kids_consent_policy), 3 Jan
--                                         2027; before it, nothing stops.
--                     pickup_restriction  a live pickup restriction
--                     needs_grade         no grade and no birth month
--                                         (kids_ministry_fit): the parent picks
--                                         a classroom, or asks a volunteer
--                     no_open_classroom   nowhere to put them
--                     room_full           the room they would go to is full
--                     allergy_confirm     an allergy on file the parent has not
--                                         confirmed today
--                   plus, for the whole scan: an unknown pass, a revoked pass,
--                   a pass with no children.
--
-- EVERY CHECK IS AN EXISTING ONE, called, not copied: kids_live_hold_for,
-- kids_consent_gate, child_has_active_restriction, kids_ministry_fit,
-- pick_room_for_child and the capacity arithmetic check_in_one_child uses.
-- The check-in itself is church.check_in_children, unchanged, called with
-- _dropped_off_by_person_id = the scanned adult.
--
-- THE SERVER REFUSES WHAT THE SCREEN MUST NOT AUTO-PRINT. kiosk_check_in_by_pass
-- re-checks the pass (a revoke between the scan and the commit wins) and
-- raises stop_and_ask for a restriction, an unconfirmed allergy, a full room
-- or a needs-grade child with no classroom chosen. A held child, or one the
-- consent rule refuses, is refused by check_in_children itself, as data.
--
-- PHONE PRE-CHECK-IN IS NEW. Nothing like it existed ("a hold on the next
-- check-in", 20260322200200, is a leader's refusal, not a parent's request).
-- The smallest version: My Church > My children > "Check in on my phone" for
-- today's open service writes church.kids_pre_check_ins; the kiosk scan
-- completes it; any check-in of that child (kiosk, desk, phone number)
-- consumes it.

CREATE TABLE IF NOT EXISTS church.kids_pre_check_ins (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id        UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  kids_session_id        UUID NOT NULL REFERENCES church.kids_sessions(id) ON DELETE CASCADE,
  child_person_id        UUID NOT NULL,
  requested_by_person_id UUID NOT NULL,
  requested_by_auth_user UUID,
  -- The parent ticked "Yes, <allergy> is still right" on their phone.
  allergy_confirmed      BOOLEAN NOT NULL DEFAULT false,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT now(),
  cancelled_at           TIMESTAMPTZ,
  consumed_at            TIMESTAMPTZ,
  consumed_check_in_id   UUID
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_kids_pre_check_in_pending
  ON church.kids_pre_check_ins (kids_session_id, child_person_id)
  WHERE cancelled_at IS NULL AND consumed_at IS NULL;

REVOKE ALL ON church.kids_pre_check_ins FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON church.kids_pre_check_ins TO service_role;
ALTER TABLE church.kids_pre_check_ins ENABLE ROW LEVEL SECURITY;

-- Any check-in of the child, by any path, completes the request.
CREATE OR REPLACE FUNCTION church.kids_consume_pre_check_in()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = church, public
AS $$
BEGIN
  UPDATE church.kids_pre_check_ins
     SET consumed_at = now(), consumed_check_in_id = NEW.id
   WHERE kids_session_id = NEW.kids_session_id
     AND child_person_id = NEW.child_person_id
     AND cancelled_at IS NULL AND consumed_at IS NULL;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS kids_consume_pre_check_in ON church.kids_check_ins;
CREATE TRIGGER kids_consume_pre_check_in
  AFTER INSERT ON church.kids_check_ins
  FOR EACH ROW EXECUTE FUNCTION church.kids_consume_pre_check_in();

-- The short allergy text a parent is asked to confirm. The label's own
-- pre-approved text first; otherwise the severity in words. NULL = none.
CREATE OR REPLACE FUNCTION church.kids_pass_allergy_label(_child_person_id UUID)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT CASE
    WHEN s.person_id IS NULL OR coalesce(s.allergy_severity, 'none') = 'none' THEN NULL
    ELSE coalesce(nullif(btrim(s.allergy_label_short), ''),
                  initcap(replace(s.allergy_severity, '_', ' ')) || ' allergy') END
    FROM (SELECT 1) one
    LEFT JOIN church.person_sensitive s ON s.person_id = _child_person_id
$$;
REVOKE ALL ON FUNCTION church.kids_pass_allergy_label(UUID) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- THE one place a child's stop reason is decided (scan and commit both use it)
-- ---------------------------------------------------------------------------
-- _room_ids is positional against _child_ids (NULL = decide as check-in
-- would). _allergy_ok: children whose allergy the parent has confirmed.
CREATE OR REPLACE FUNCTION church.kids_pass_child_stops(
  _kids_session_id UUID, _organization_id UUID, _child_ids UUID[],
  _room_ids UUID[] DEFAULT NULL, _allergy_ok UUID[] DEFAULT '{}')
RETURNS TABLE (child_person_id UUID, fit TEXT, allergy_label TEXT, room_id UUID,
               room_name TEXT, room_full BOOLEAN, consent_state TEXT, stop_reason TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  _i INTEGER;
  _c UUID;
  ch church.people%ROWTYPE;
  _hold church.kids_check_in_holds%ROWTYPE;
  _gate RECORD;
  _room UUID;
  _cap INTEGER;
  _n INTEGER;
  _fit TEXT;
  _allergy TEXT;
  _full BOOLEAN;
  _name TEXT;
  _stop TEXT;
BEGIN
  FOR _i IN 1..coalesce(array_length(_child_ids, 1), 0) LOOP
    _c := _child_ids[_i];
    SELECT * INTO ch FROM church.people p
     WHERE p.id = _c AND p.organization_id = _organization_id;
    CONTINUE WHEN NOT FOUND;

    _fit := church.kids_ministry_fit(ch.organization_id, ch.school_grade_id, ch.birth_year, ch.birth_month);
    _allergy := church.kids_pass_allergy_label(_c);
    _hold := church.kids_live_hold_for(_c, _kids_session_id);
    SELECT * INTO _gate FROM church.kids_consent_gate(_c, _kids_session_id);

    -- The classroom: the parent's choice, else what check-in would pick.
    _room := CASE WHEN _room_ids IS NULL THEN NULL ELSE _room_ids[_i] END;
    IF _room IS NULL AND _fit <> 'needs_grade' THEN
      SELECT p.room_id INTO _room
        FROM church.pick_room_for_child(_kids_session_id, _organization_id, _c) p;
    END IF;
    _full := false; _name := NULL;
    IF _room IS NOT NULL THEN
      -- The same arithmetic as check_in_one_child (20260320002500).
      SELECT coalesce(ksr.capacity_override, rkc.capacity),
             coalesce(rkc.label_room_name, r.name)
        INTO _cap, _name
        FROM church.kids_session_rooms ksr
        JOIN public.rooms r ON r.id = ksr.room_id
        LEFT JOIN church.room_kids_config rkc ON rkc.room_id = ksr.room_id
       WHERE ksr.kids_session_id = _kids_session_id AND ksr.room_id = _room AND ksr.is_open;
      IF NOT FOUND THEN
        _room := NULL;
      ELSIF _cap IS NOT NULL THEN
        SELECT count(*) INTO _n FROM church.kids_check_ins k
         WHERE k.kids_session_id = _kids_session_id AND k.room_id = _room
           AND k.status = 'checked_in';
        _full := _n >= _cap;
      END IF;
    END IF;

    _stop := CASE
      WHEN _hold.id IS NOT NULL                       THEN 'check_in_held'
      WHEN NOT coalesce(_gate.allow, true)            THEN 'consent_required'
      WHEN church.child_has_active_restriction(_c)    THEN 'pickup_restriction'
      WHEN _fit = 'needs_grade' AND _room IS NULL     THEN 'needs_grade'
      WHEN _room IS NULL                              THEN 'no_open_classroom'
      WHEN _full                                      THEN 'room_full'
      WHEN _allergy IS NOT NULL AND NOT (_c = ANY(coalesce(_allergy_ok, '{}'))) THEN 'allergy_confirm'
      ELSE NULL END;

    child_person_id := _c; fit := _fit; allergy_label := _allergy; room_id := _room;
    room_name := _name; room_full := _full; consent_state := _gate.state; stop_reason := _stop;
    RETURN NEXT;
  END LOOP;
END;
$$;
REVOKE ALL ON FUNCTION church.kids_pass_child_stops(UUID, UUID, UUID[], UUID[], UUID[])
  FROM PUBLIC, anon, authenticated;

-- Children whose allergy the parent confirmed on their phone this morning.
CREATE OR REPLACE FUNCTION church.kids_pre_checked_allergy_ok(_kids_session_id UUID)
RETURNS UUID[]
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT coalesce(array_agg(child_person_id), '{}') FROM church.kids_pre_check_ins
   WHERE kids_session_id = _kids_session_id AND allergy_confirmed
     AND cancelled_at IS NULL AND consumed_at IS NULL
$$;
REVOKE ALL ON FUNCTION church.kids_pre_checked_allergy_ok(UUID) FROM PUBLIC, anon, authenticated;

-- The kiosk device, as kiosk_find_household_by_phone checks it.
CREATE OR REPLACE FUNCTION church.kids_pass_kiosk_station(a church.resolved_actor, _station_id UUID)
RETURNS UUID
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
DECLARE _st UUID;
BEGIN
  _st := church.kiosk_active_station(_station_id, a.organization_id);
  IF _station_id IS NOT NULL AND _st IS NULL THEN
    RAISE EXCEPTION 'station_not_active'
      USING HINT = 'This device is no longer registered. Please see a Children Ministry leader.';
  END IF;
  RETURN _st;
END;
$$;
REVOKE ALL ON FUNCTION church.kids_pass_kiosk_station(church.resolved_actor, UUID) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- The kiosk: what this pass would check in
-- ---------------------------------------------------------------------------
-- pass_status: ok | unknown | revoked | no_children. On anything but ok there
-- is exactly one row and every other column is NULL: an unknown token learns
-- nothing. Rate-limited with the phone search's own counter (20 misses per
-- 10 minutes per device), and every scan is logged.
CREATE OR REPLACE FUNCTION church.kiosk_scan_pass(
  _kids_session_id UUID, _token TEXT, _station_id UUID DEFAULT NULL)
RETURNS TABLE (
  pass_status TEXT, holder_name TEXT, household_name TEXT,
  child_person_id UUID, child_name TEXT, grade_name TEXT, relation TEXT,
  already_checked_in BOOLEAN, pre_checked BOOLEAN, fit TEXT, allergy_label TEXT,
  room_id UUID, room_name TEXT, consent_state TEXT, stop_reason TEXT)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  a church.resolved_actor;
  _st UUID;
  p church.kids_pickup_passes%ROWTYPE;
  _misses INTEGER;
  _ids UUID[];
  _first TEXT;
BEGIN
  a := church.resolve_actor(NULL);
  IF NOT a.can_check_in THEN RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501'; END IF;
  _st := church.kids_pass_kiosk_station(a, _station_id);

  IF NOT EXISTS (SELECT 1 FROM church.kids_sessions s
                  WHERE s.id = _kids_session_id AND s.organization_id = a.organization_id) THEN
    RAISE EXCEPTION 'session_not_found';
  END IF;

  SELECT count(*) INTO _misses FROM church.check_in_audit au
   WHERE au.organization_id = a.organization_id
     AND (au.action = 'kiosk_search_miss'
          OR (au.action = 'pass_refused' AND au.detail->>'where' = 'kiosk'))
     AND au.created_at > now() - interval '10 minutes'
     AND (_st IS NULL OR au.station_id = _st);
  IF _misses >= 20 THEN
    RAISE EXCEPTION 'too_many_attempts'
      USING HINT = 'Please see a Children Ministry volunteer, who can check you in.';
  END IF;

  p := church.kids_pass_lookup(_token);
  IF p.id IS NULL OR p.organization_id <> a.organization_id OR p.revoked_at IS NOT NULL THEN
    PERFORM church.kids_pass_log(a.organization_id, 'pass_refused', 'denied',
      CASE WHEN p.organization_id = a.organization_id THEN p.id END, NULL, a.actor_name, 'kiosk', _st,
      jsonb_build_object('reason', CASE WHEN p.id IS NULL OR p.organization_id <> a.organization_id
                                        THEN 'unknown' ELSE 'revoked' END));
    pass_status := CASE WHEN p.id IS NULL OR p.organization_id <> a.organization_id
                        THEN 'unknown' ELSE 'revoked' END;
    RETURN NEXT; RETURN;
  END IF;

  UPDATE church.kids_pickup_passes SET last_used_at = now(), use_count = use_count + 1
   WHERE id = p.id;
  PERFORM church.kids_pass_log(a.organization_id, 'pass_used', 'success', p.id, p.person_id,
    a.actor_name, 'kiosk', _st, jsonb_build_object('step', 'scan'));

  SELECT array_agg(x.child_person_id) INTO _ids FROM church.kids_pass_children(p.person_id) x;
  SELECT coalesce(pp.preferred_name, pp.first_name) INTO _first FROM church.people pp WHERE pp.id = p.person_id;
  IF _ids IS NULL THEN
    pass_status := 'no_children'; holder_name := _first;
    RETURN NEXT; RETURN;
  END IF;

  RETURN QUERY
  SELECT 'ok'::TEXT, _first,
         (SELECT h.name FROM church.households h WHERE h.id = x.household_id),
         c.id, coalesce(c.preferred_name, c.first_name) || ' ' || c.last_name,
         g.display_name, x.relation,
         live.id IS NOT NULL,
         pre.id IS NOT NULL,
         s.fit, s.allergy_label, s.room_id, s.room_name, s.consent_state,
         CASE WHEN live.id IS NOT NULL THEN NULL ELSE s.stop_reason END
    FROM church.kids_pass_children(p.person_id) x
    JOIN church.people c ON c.id = x.child_person_id
    LEFT JOIN church.school_grades g ON g.id = c.school_grade_id
    LEFT JOIN church.kids_check_ins live
      ON live.child_person_id = c.id AND live.kids_session_id = _kids_session_id
     AND live.status = 'checked_in'
    LEFT JOIN church.kids_pre_check_ins pre
      ON pre.child_person_id = c.id AND pre.kids_session_id = _kids_session_id
     AND pre.cancelled_at IS NULL AND pre.consumed_at IS NULL
    JOIN church.kids_pass_child_stops(_kids_session_id, a.organization_id, _ids, NULL,
           church.kids_pre_checked_allergy_ok(_kids_session_id)) s
      ON s.child_person_id = c.id
   ORDER BY c.birth_year DESC NULLS LAST, c.first_name;
END;
$$;
GRANT EXECUTE ON FUNCTION church.kiosk_scan_pass(UUID, TEXT, UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- The kiosk: check in by the pass
-- ---------------------------------------------------------------------------
-- Same columns as check_in_children, because it IS check_in_children, with the
-- scanned adult as the person who dropped off. _allergy_confirmed: children
-- whose allergy the parent confirmed on the kiosk screen just now.
CREATE OR REPLACE FUNCTION church.kiosk_check_in_by_pass(
  _kids_session_id UUID, _token TEXT, _child_person_ids UUID[],
  _room_ids UUID[] DEFAULT NULL, _station_id UUID DEFAULT NULL,
  _client_batch_key TEXT DEFAULT NULL, _allergy_confirmed UUID[] DEFAULT '{}')
RETURNS TABLE(
  batch_id UUID, pickup_code TEXT, pickup_token TEXT, check_in_id UUID,
  child_person_id UUID, child_name TEXT, room_id UUID, room_name TEXT,
  tag_number INTEGER, allergy_label TEXT, has_restriction BOOLEAN,
  guardian_phone TEXT, refused BOOLEAN, refusal_code TEXT, refusal_message TEXT,
  consent_state TEXT)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  a church.resolved_actor;
  _st UUID;
  p church.kids_pickup_passes%ROWTYPE;
  _stops JSONB;
  _n INTEGER;
BEGIN
  a := church.resolve_actor(NULL);
  IF NOT a.can_check_in THEN RAISE EXCEPTION 'not_permitted_to_check_in' USING ERRCODE = '42501'; END IF;
  _st := church.kids_pass_kiosk_station(a, _station_id);

  -- A pass revoked or reissued since the scan is dead now.
  p := church.kids_pass_lookup(_token);
  IF p.id IS NULL OR p.revoked_at IS NOT NULL OR p.organization_id <> a.organization_id THEN
    RAISE EXCEPTION 'pass_not_valid' USING ERRCODE = '28000';
  END IF;

  IF _child_person_ids IS NULL OR array_length(_child_person_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'no_children_supplied';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(_child_person_ids) x(id)
              WHERE x.id NOT IN (SELECT k.child_person_id FROM church.kids_pass_children(p.person_id) k)) THEN
    RAISE EXCEPTION 'child_not_on_this_pass' USING ERRCODE = '42501';
  END IF;

  -- Stop and ask: never checked in by the pass alone. (A hold and the consent
  -- rule are left to check_in_children, which refuses those as data.)
  SELECT jsonb_object_agg(s.child_person_id, s.stop_reason) INTO _stops
    FROM church.kids_pass_child_stops(_kids_session_id, a.organization_id, _child_person_ids,
           _room_ids,
           coalesce(_allergy_confirmed, '{}') || church.kids_pre_checked_allergy_ok(_kids_session_id)) s
   WHERE s.stop_reason IN ('pickup_restriction', 'needs_grade', 'no_open_classroom',
                           'room_full', 'allergy_confirm');
  IF _stops IS NOT NULL THEN
    RAISE EXCEPTION 'stop_and_ask' USING ERRCODE = 'P0001', DETAIL = _stops::TEXT,
      HINT = 'Please see a Children Ministry volunteer.';
  END IF;

  RETURN QUERY
  SELECT * FROM church.check_in_children(_kids_session_id, _child_person_ids, _room_ids,
    NULL, _client_batch_key, p.person_id, false, NULL);
  GET DIAGNOSTICS _n = ROW_COUNT;

  UPDATE church.kids_pickup_passes SET last_used_at = now() WHERE id = p.id;
  PERFORM church.kids_pass_log(a.organization_id, 'pass_used', 'success', p.id, p.person_id,
    a.actor_name, 'kiosk', _st, jsonb_build_object('step', 'check_in', 'rows', _n));
END;
$$;
GRANT EXECUTE ON FUNCTION church.kiosk_check_in_by_pass(UUID, TEXT, UUID[], UUID[], UUID, TEXT, UUID[])
  TO authenticated;

-- ---------------------------------------------------------------------------
-- My Church > My children: "Check in on my phone"
-- ---------------------------------------------------------------------------
-- Today's open service, for the signed-in member's branch. _today is the
-- phone's own date (see kiosk_session_bootstrap: current_date is UTC).
CREATE OR REPLACE FUNCTION church.my_kids_session_today(_today DATE DEFAULT NULL)
RETURNS TABLE (kids_session_id UUID, session_label TEXT, session_date DATE)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE me church.people%ROWTYPE;
BEGIN
  me := church.kids_pass_me();
  IF me.id IS NULL THEN RAISE EXCEPTION 'not_linked' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT ks.id, ks.service_label, ks.session_date
    FROM church.kids_sessions ks
   WHERE ks.organization_id = me.organization_id AND ks.status = 'open'
     AND ks.session_date = coalesce(_today, current_date)
   ORDER BY ks.starts_at
   LIMIT 1;
END;
$$;
GRANT EXECUTE ON FUNCTION church.my_kids_session_today(DATE) TO authenticated;

CREATE OR REPLACE FUNCTION church.my_pre_check_in_children(_kids_session_id UUID)
RETURNS TABLE (child_person_id UUID, child_name TEXT, grade_name TEXT, fit TEXT,
               allergy_label TEXT, already_checked_in BOOLEAN, pre_checked BOOLEAN,
               allergy_confirmed BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE me church.people%ROWTYPE;
BEGIN
  me := church.kids_pass_me();
  IF me.id IS NULL THEN RAISE EXCEPTION 'not_linked' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT c.id, coalesce(c.preferred_name, c.first_name) || ' ' || c.last_name,
         g.display_name, x.fit, church.kids_pass_allergy_label(c.id),
         EXISTS (SELECT 1 FROM church.kids_check_ins k WHERE k.child_person_id = c.id
                   AND k.kids_session_id = _kids_session_id AND k.status = 'checked_in'),
         pre.id IS NOT NULL, coalesce(pre.allergy_confirmed, false)
    FROM church.kids_pass_children(me.id) x
    JOIN church.people c ON c.id = x.child_person_id
    LEFT JOIN church.school_grades g ON g.id = c.school_grade_id
    LEFT JOIN church.kids_pre_check_ins pre
      ON pre.child_person_id = c.id AND pre.kids_session_id = _kids_session_id
     AND pre.cancelled_at IS NULL AND pre.consumed_at IS NULL
   WHERE x.relation = 'household'
     AND EXISTS (SELECT 1 FROM church.kids_sessions ks WHERE ks.id = _kids_session_id
                   AND ks.organization_id = me.organization_id)
   ORDER BY c.birth_year DESC NULLS LAST, c.first_name;
END;
$$;
GRANT EXECUTE ON FUNCTION church.my_pre_check_in_children(UUID) TO authenticated;

-- Sets the household's request for this service to exactly _child_ids
-- (empty = cancel it). Only the caller's own household's children, only an
-- open service. Returns how many are now waiting for the kiosk.
CREATE OR REPLACE FUNCTION church.my_set_pre_check_in(
  _kids_session_id UUID, _child_ids UUID[], _allergy_confirmed UUID[] DEFAULT '{}')
RETURNS INTEGER
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE me church.people%ROWTYPE; _mine UUID[]; _n INTEGER;
BEGIN
  me := church.kids_pass_me();
  IF me.id IS NULL THEN RAISE EXCEPTION 'not_linked' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM church.kids_sessions ks WHERE ks.id = _kids_session_id
                  AND ks.organization_id = me.organization_id AND ks.status = 'open') THEN
    RAISE EXCEPTION 'session_not_open';
  END IF;
  SELECT array_agg(x.child_person_id) INTO _mine
    FROM church.kids_pass_children(me.id) x WHERE x.relation = 'household';
  IF EXISTS (SELECT 1 FROM unnest(coalesce(_child_ids, '{}')) c(id)
              WHERE NOT (c.id = ANY(coalesce(_mine, '{}')))) THEN
    RAISE EXCEPTION 'not_your_child' USING ERRCODE = '42501';
  END IF;

  UPDATE church.kids_pre_check_ins pc SET cancelled_at = now()
   WHERE pc.kids_session_id = _kids_session_id AND pc.child_person_id = ANY(coalesce(_mine, '{}'))
     AND pc.cancelled_at IS NULL AND pc.consumed_at IS NULL;

  INSERT INTO church.kids_pre_check_ins (organization_id, kids_session_id, child_person_id,
    requested_by_person_id, requested_by_auth_user, allergy_confirmed)
  SELECT me.organization_id, _kids_session_id, c.id, me.id, auth.uid(),
         c.id = ANY(coalesce(_allergy_confirmed, '{}'))
    FROM (SELECT DISTINCT id FROM unnest(coalesce(_child_ids, '{}')) u(id)) c
   WHERE NOT EXISTS (SELECT 1 FROM church.kids_check_ins k WHERE k.child_person_id = c.id
                       AND k.kids_session_id = _kids_session_id AND k.status = 'checked_in');
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END;
$$;
GRANT EXECUTE ON FUNCTION church.my_set_pre_check_in(UUID, UUID[], UUID[]) TO authenticated;

NOTIFY pgrst, 'reload schema';
