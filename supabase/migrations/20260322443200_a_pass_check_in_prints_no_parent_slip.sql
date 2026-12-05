-- A family checked in by scanning their QR pass gets NO parent pickup slip
-- (Mulu, 5 Dec 2026). Only the children's name labels print: the pass is what
-- releases the children, and the pickup-code text still goes out as the
-- fallback. A phone-number check-in prints the parent slip as before.
-- The same holds for a reprint: a batch checked in by a pass reprints the
-- children's labels only.
--
-- LOCAL ONLY so far (applied to the local preview). Not on production.
--
-- The printing is decided in the browser (labelPrintService). What the
-- database adds is the one fact a reprint later cannot know otherwise: which
-- batches a pass made.

ALTER TABLE church.kids_check_in_batches
  ADD COLUMN IF NOT EXISTS checked_in_by_pass_id UUID
  REFERENCES church.kids_pickup_passes(id) ON DELETE SET NULL;
COMMENT ON COLUMN church.kids_check_in_batches.checked_in_by_pass_id IS
  'Set when the batch was made by scanning a parent''s pass at the kiosk: no parent slip prints for it (20260322443200).';

-- Unchanged from 20260322442900 except the block marked 443200.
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

  -- 443200: mark the batch this call just made as checked in by a pass, so
  -- the kiosk and a later reprint print the children's labels only. A batch
  -- made in THIS transaction has created_at = now() (transaction time); a
  -- child already in from an earlier batch was refused and has no new one.
  UPDATE church.kids_check_in_batches b SET checked_in_by_pass_id = p.id
   WHERE b.kids_session_id = _kids_session_id
     AND b.created_at = now()
     AND b.id IN (SELECT ci.batch_id FROM church.kids_check_ins ci
                   WHERE ci.kids_session_id = _kids_session_id
                     AND ci.child_person_id = ANY(_child_person_ids));

  UPDATE church.kids_pickup_passes SET last_used_at = now() WHERE id = p.id;
  PERFORM church.kids_pass_log(a.organization_id, 'pass_used', 'success', p.id, p.person_id,
    a.actor_name, 'kiosk', _st, jsonb_build_object('step', 'check_in', 'rows', _n));
END;
$$;

-- For a reprint: was this batch checked in by a pass? Anyone who may check
-- children in for that branch (the kiosk and desk logins) may ask.
CREATE OR REPLACE FUNCTION church.kids_batch_checked_in_by_pass(_batch_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
DECLARE a church.resolved_actor;
BEGIN
  a := church.resolve_actor(NULL);
  IF NOT a.can_check_in THEN RAISE EXCEPTION 'not_permitted_to_check_in' USING ERRCODE = '42501'; END IF;
  RETURN coalesce((SELECT b.checked_in_by_pass_id IS NOT NULL FROM church.kids_check_in_batches b
                    WHERE b.id = _batch_id AND b.organization_id = a.organization_id), false);
END;
$$;
REVOKE ALL ON FUNCTION church.kids_batch_checked_in_by_pass(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION church.kids_batch_checked_in_by_pass(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
