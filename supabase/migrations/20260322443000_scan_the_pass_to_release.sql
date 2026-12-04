-- =====================================================
-- "Scan to release": a teacher scans a parent's pass at the classroom door
-- =====================================================
--
-- On the volunteer's and the leader's "Still here" screen, the teacher's phone
-- (back camera) reads the pass (20260322442800). The children of that family
-- who are in THIS TEACHER'S ROOM(S) light up; one tap releases them, recorded
-- as picked up by the scanned adult, checkout method 'parent_pass'.
--
-- THE RULES ARE check_out_children'S, NOT NEW ONES. The latest definition is
-- 20260322200100; its lines are copied below where they are needed and marked
-- "-- COPY check_out_children (20260322200100)", and the shared helpers are
-- CALLED, not copied: restriction_names_person, is_approved_collector,
-- child_has_active_restriction, kids_record_late_pickup and the room scope,
-- kids_actor_room_scope (20260322442400).
--
-- THE ONE DELIBERATE DIFFERENCE. check_out_children lets a child with no
-- restriction go to whoever holds the family's code: the code is the
-- credential. A pass is not the family's code, it is ONE PERSON's identity.
-- So here every child must go to an approved collector (is_approved_collector:
-- an adult of the child's household, someone on the pickup list, or a
-- guardian by relationship), restriction or not. Anything else is a STOP; the
-- override stays where it is, on the ordinary /checkout screen, for a leader
-- (can_override). Nothing here lets a volunteer override.
--
-- ONE STATEMENT. All of a household's children are released in ONE UPDATE,
-- so the statement-level pickup-confirmation trigger (20260322442500) queues
-- one text per household, naming every child, to the OTHER adults.
--
-- DENIALS. Another room is a RAISE (42501 not_your_classroom), the same answer
-- station_room_roster gives. Every other denial follows check_out_children:
-- an audit row and ZERO rows returned, so the audit row survives (a RAISE
-- would roll it back). The screen shows a big red STOP for zero rows.

-- The method, added to the existing CHECK.
ALTER TABLE church.kids_check_ins DROP CONSTRAINT IF EXISTS chk_kids_check_ins_method;
ALTER TABLE church.kids_check_ins ADD CONSTRAINT chk_kids_check_ins_method
  CHECK (checkout_method IS NULL OR checkout_method IN
    ('qr', 'security_code', 'operator_override', 'system_auto', 'parent_pass'));

-- ---------------------------------------------------------------------------
-- What the teacher sees after the scan
-- ---------------------------------------------------------------------------
-- pass_status: ok | unknown | revoked. One row per child of this family still
-- checked in to this service, with a verdict:
--   ok             in my room, and the scanned adult may take them
--   restricted     the scanned adult is named in a restriction for this child
--   not_approved   the scanned adult is not an approved collector
--   not_your_room  in another room: first name and room only, no release
CREATE OR REPLACE FUNCTION church.release_preview_by_pass(
  _kids_session_id UUID, _token TEXT, _shift_token TEXT DEFAULT NULL)
RETURNS TABLE (pass_status TEXT, holder_name TEXT, check_in_id UUID, child_name TEXT,
               tag_number INTEGER, room_name TEXT, verdict TEXT, has_allergy BOOLEAN)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  a church.resolved_actor;
  p church.kids_pickup_passes%ROWTYPE;
  _scope UUID[];
  _holder TEXT;
BEGIN
  a := church.resolve_actor(_shift_token);
  IF NOT a.can_check_out OR a.source = 'kiosk' THEN
    RAISE EXCEPTION 'not_permitted_to_check_out' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM church.kids_sessions s
                  WHERE s.id = _kids_session_id AND s.organization_id = a.organization_id) THEN
    RAISE EXCEPTION 'session_not_found';
  END IF;
  _scope := church.kids_actor_room_scope(a, _kids_session_id);

  p := church.kids_pass_lookup(_token);
  IF p.id IS NULL OR p.organization_id <> a.organization_id OR p.revoked_at IS NOT NULL THEN
    PERFORM church.kids_pass_log(a.organization_id, 'pass_refused', 'denied',
      CASE WHEN p.organization_id = a.organization_id THEN p.id END, NULL, a.actor_name, 'release',
      a.station_id, jsonb_build_object('reason', CASE WHEN p.id IS NULL OR p.organization_id <> a.organization_id
                                                      THEN 'unknown' ELSE 'revoked' END));
    pass_status := CASE WHEN p.id IS NULL OR p.organization_id <> a.organization_id
                        THEN 'unknown' ELSE 'revoked' END;
    RETURN NEXT; RETURN;
  END IF;

  _holder := church.kids_pass_name(p.person_id);
  PERFORM church.kids_pass_log(a.organization_id, 'pass_used', 'success', p.id, p.person_id,
    a.actor_name, 'release', a.station_id, jsonb_build_object('step', 'scan'));

  RETURN QUERY
  WITH family AS (
    -- The children this adult is linked to (household, pickup list), and any
    -- child whose restriction names them, so a named person is a STOP rather
    -- than "no children here".
    SELECT x.child_person_id FROM church.kids_pass_children(p.person_id) x
    UNION
    SELECT pr.child_person_id FROM church.kids_pickup_restrictions pr
     WHERE pr.restricted_person_id = p.person_id AND pr.lifted_at IS NULL
       AND pr.effective_from <= CURRENT_DATE
       AND (pr.effective_to IS NULL OR pr.effective_to >= CURRENT_DATE)
  )
  SELECT 'ok'::TEXT, _holder, k.id,
         CASE WHEN _scope IS NULL OR k.room_id = ANY(_scope)
              THEN k.label_child_name
              ELSE split_part(k.label_child_name, ' ', 1) END,
         k.tag_number, k.label_room_name,
         CASE
           WHEN church.restriction_names_person(k.child_person_id, p.person_id, NULL) THEN 'restricted'
           WHEN NOT (_scope IS NULL OR k.room_id = ANY(_scope))                    THEN 'not_your_room'
           WHEN NOT church.is_approved_collector(k.child_person_id, p.person_id, NULL) THEN 'not_approved'
           ELSE 'ok' END,
         k.label_allergy_flag
    FROM church.kids_check_ins k
   WHERE k.kids_session_id = _kids_session_id
     AND k.organization_id = a.organization_id
     AND k.status = 'checked_in'
     AND k.child_person_id IN (SELECT f.child_person_id FROM family f)
   ORDER BY k.tag_number;
END;
$$;
GRANT EXECUTE ON FUNCTION church.release_preview_by_pass(UUID, TEXT, TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- Release
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION church.release_by_pass(
  _token TEXT, _check_in_ids UUID[], _shift_token TEXT DEFAULT NULL)
RETURNS TABLE (check_in_id UUID, child_name TEXT, checked_out_at TIMESTAMPTZ)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  a church.resolved_actor;
  p church.kids_pickup_passes%ROWTYPE;
  ci church.kids_check_ins%ROWTYPE;
  _ids UUID[];
  _live UUID[];
  _scope UUID[];
  _holder TEXT;
  _released UUID[];
  _id UUID;
BEGIN
  -- COPY check_out_children (20260322200100): who may release at all. Plus:
  -- never the lobby kiosk, which resolve_actor already gives can_check_out = false.
  a := church.resolve_actor(_shift_token);
  IF NOT a.can_check_out OR a.source = 'kiosk' THEN
    RAISE EXCEPTION 'not_permitted_to_check_out' USING ERRCODE = '42501';
  END IF;

  -- COPY check_out_children (20260322200100): the ids, de-duplicated.
  IF _check_in_ids IS NULL OR array_length(_check_in_ids, 1) IS NULL THEN
    RAISE EXCEPTION 'no_check_ins_supplied';
  END IF;
  SELECT array_agg(DISTINCT x) INTO _ids FROM unnest(_check_in_ids) AS x WHERE x IS NOT NULL;
  IF _ids IS NULL THEN RAISE EXCEPTION 'no_check_ins_supplied'; END IF;

  SELECT * INTO ci FROM church.kids_check_ins k
   WHERE k.id = ANY(_ids) AND k.organization_id = a.organization_id
   ORDER BY k.checked_in_at LIMIT 1;
  IF NOT FOUND THEN RETURN; END IF;   -- zero rows, like every other denial

  -- One service at a time (check_out_children requires one batch; a family
  -- checked in at the kiosk and at the desk has two, so here it is one
  -- SESSION instead).
  IF EXISTS (SELECT 1 FROM church.kids_check_ins k
              WHERE k.id = ANY(_ids) AND k.organization_id = a.organization_id
                AND k.kids_session_id <> ci.kids_session_id) THEN
    RAISE EXCEPTION 'check_ins_span_sessions';
  END IF;

  -- COPY check_out_children (20260322200100), C-7: only children still in a room.
  SELECT array_agg(k.id) INTO _live FROM church.kids_check_ins k
   WHERE k.id = ANY(_ids) AND k.organization_id = a.organization_id
     AND k.status = 'checked_in';
  IF _live IS NULL THEN RETURN; END IF;

  -- The room scope (20260322442400): a teacher releases only from their room.
  _scope := church.kids_actor_room_scope(a, ci.kids_session_id);
  IF _scope IS NOT NULL AND EXISTS (
       SELECT 1 FROM church.kids_check_ins k
        WHERE k.id = ANY(_live) AND NOT (k.room_id = ANY(_scope))) THEN
    RAISE EXCEPTION 'not_your_classroom' USING ERRCODE = '42501';
  END IF;

  -- The pass: live, this branch. Dead or unknown = an audited denial.
  p := church.kids_pass_lookup(_token);
  IF p.id IS NULL OR p.revoked_at IS NOT NULL OR p.organization_id <> a.organization_id THEN
    PERFORM church.kids_pass_log(a.organization_id, 'pass_refused', 'denied',
      CASE WHEN p.organization_id = a.organization_id THEN p.id END, NULL, a.actor_name, 'release',
      a.station_id, jsonb_build_object('reason', CASE WHEN p.id IS NULL THEN 'unknown' ELSE 'revoked' END,
                                       'step', 'release'));
    INSERT INTO church.check_in_audit
      (organization_id, action, outcome, check_in_id, batch_id, kids_session_id,
       child_person_id, station_id, volunteer_id, actor_auth_user_id, actor_name, detail)
    SELECT a.organization_id, 'code_failed', 'denied', k.id, k.batch_id, k.kids_session_id,
           k.child_person_id, a.station_id, a.volunteer_id, auth.uid(), a.actor_name,
           jsonb_build_object('method', 'parent_pass', 'reason', 'pass not valid')
      FROM church.kids_check_ins k WHERE k.id = ANY(_live);
    RETURN;
  END IF;
  _holder := church.kids_pass_name(p.person_id);

  -- COPY check_out_children (20260322200100), C-1: a person named in a live
  -- order for any of these children. The absolute bar.
  IF EXISTS (SELECT 1 FROM church.kids_check_ins k
              WHERE k.id = ANY(_live)
                AND church.restriction_names_person(k.child_person_id, p.person_id, _holder)) THEN
    INSERT INTO church.check_in_audit
      (organization_id, action, outcome, check_in_id, batch_id, kids_session_id,
       child_person_id, station_id, volunteer_id, actor_auth_user_id,
       actor_name, detail)
    SELECT a.organization_id, 'restricted_pickup_attempt', 'denied', k.id,
           k.batch_id, k.kids_session_id, k.child_person_id, a.station_id,
           a.volunteer_id, auth.uid(), a.actor_name,
           jsonb_build_object(
             'reason', 'collector is named in a protective order',
             'attempted_person_id', p.person_id,
             'attempted_name', _holder,
             'method', 'parent_pass', 'pass_id', p.id)
    FROM church.kids_check_ins k
    WHERE k.id = ANY(_live)
      AND church.restriction_names_person(k.child_person_id, p.person_id, _holder);
    RETURN;
  END IF;

  -- Every child to an approved collector (see the head of this file). The
  -- audit row is check_out_children's 'restricted_pickup_attempt' shape for a
  -- restricted child, and a denied 'check_out' for the rest.
  IF EXISTS (SELECT 1 FROM church.kids_check_ins k
              WHERE k.id = ANY(_live)
                AND NOT church.is_approved_collector(k.child_person_id, p.person_id, _holder)) THEN
    INSERT INTO church.check_in_audit
      (organization_id, action, outcome, check_in_id, batch_id, kids_session_id,
       child_person_id, station_id, volunteer_id, actor_auth_user_id, actor_name, detail)
    SELECT a.organization_id,
           CASE WHEN church.child_has_active_restriction(k.child_person_id)
                THEN 'restricted_pickup_attempt' ELSE 'check_out' END,
           'denied', k.id, k.batch_id, k.kids_session_id, k.child_person_id,
           a.station_id, a.volunteer_id, auth.uid(), a.actor_name,
           jsonb_build_object('reason', 'collector is not on the approved list',
                              'attempted_person_id', p.person_id, 'attempted_name', _holder,
                              'method', 'parent_pass', 'pass_id', p.id,
                              'override_available', false)
      FROM church.kids_check_ins k
     WHERE k.id = ANY(_live)
       AND NOT church.is_approved_collector(k.child_person_id, p.person_id, _holder);
    RETURN;
  END IF;

  -- ONE statement for the whole household: one pickup-confirmation text.
  -- The SET list is check_out_children's, with the pass holder as collector.
  WITH done AS (
    UPDATE church.kids_check_ins k
       SET status = 'checked_out',
           checked_out_at = now(),
           checked_out_by_station_id = a.station_id,
           checked_out_by_volunteer_id = a.volunteer_id,
           checked_out_by_name = a.actor_name,
           picked_up_by_person_id = p.person_id,
           picked_up_by_name = _holder,
           checkout_method = 'parent_pass'
     WHERE k.id = ANY(_live)
       AND k.organization_id = a.organization_id
       AND k.kids_session_id = ci.kids_session_id
       AND k.status = 'checked_in'
    RETURNING k.id)
  SELECT array_agg(d.id) INTO _released FROM done d;

  IF _released IS NULL THEN RETURN; END IF;

  -- COPY check_out_children (20260322200100): one audit row per child that
  -- actually left, and the late-collection record.
  INSERT INTO church.check_in_audit
    (organization_id, action, check_in_id, batch_id, kids_session_id,
     child_person_id, station_id, volunteer_id, actor_auth_user_id,
     actor_name, detail)
  SELECT a.organization_id, 'check_out', c.id, c.batch_id, c.kids_session_id, c.child_person_id,
         a.station_id, a.volunteer_id, auth.uid(), a.actor_name,
         jsonb_build_object('method', 'parent_pass',
                            'picked_up_by', _holder,
                            'picked_up_by_person_id', p.person_id,
                            'pass_id', p.id)
    FROM church.kids_check_ins c WHERE c.id = ANY(_released);

  FOREACH _id IN ARRAY _released LOOP
    PERFORM church.kids_record_late_pickup(_id, 'checkout');
  END LOOP;

  -- COPY check_out_children (20260322200100): the family's pickup code is
  -- spent once nobody in its batch is still in a room. Here per batch, as a
  -- household may have more than one this morning.
  UPDATE church.kids_check_in_secrets s
     SET consumed_at = now()
   WHERE s.batch_id IN (SELECT c.batch_id FROM church.kids_check_ins c WHERE c.id = ANY(_released))
     AND s.consumed_at IS NULL
     AND NOT EXISTS (SELECT 1 FROM church.kids_check_ins c
                     WHERE c.batch_id = s.batch_id AND c.status = 'checked_in');

  UPDATE church.kids_pickup_passes SET last_used_at = now(), use_count = use_count + 1
   WHERE id = p.id;
  PERFORM church.kids_pass_log(a.organization_id, 'pass_used', 'success', p.id, p.person_id,
    a.actor_name, 'release', a.station_id,
    jsonb_build_object('step', 'release', 'children', cardinality(_released)));

  RETURN QUERY
  SELECT c.id, c.label_child_name, c.checked_out_at
    FROM church.kids_check_ins c WHERE c.id = ANY(_released)
   ORDER BY c.tag_number;
END;
$$;
GRANT EXECUTE ON FUNCTION church.release_by_pass(TEXT, UUID[], TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
