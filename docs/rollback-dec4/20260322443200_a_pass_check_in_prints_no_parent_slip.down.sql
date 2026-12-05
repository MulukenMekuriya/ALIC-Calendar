-- DOWN for 20260322443200_a_pass_check_in_prints_no_parent_slip
-- Generated 5 Dec 2026 from a snapshot of production taken BEFORE it was applied.
-- Run as one transaction:
--   supabase db query --remote --yes -f docs/rollback-dec4/20260322443200_a_pass_check_in_prints_no_parent_slip.down.sql
-- Run 443200's down before 443100's (newest first).
--
-- The kiosk pass check-in stops marking its batch. Revert the WEB app too, or
-- a reprint asks for a function that is gone (it then prints the parent slip,
-- which is the old behaviour anyway).

BEGIN;
-- church.kiosk_check_in_by_pass: exactly as production had it before 5 Dec
CREATE OR REPLACE FUNCTION church.kiosk_check_in_by_pass(_kids_session_id uuid, _token text, _child_person_ids uuid[], _room_ids uuid[] DEFAULT NULL::uuid[], _station_id uuid DEFAULT NULL::uuid, _client_batch_key text DEFAULT NULL::text, _allergy_confirmed uuid[] DEFAULT '{}'::uuid[])
 RETURNS TABLE(batch_id uuid, pickup_code text, pickup_token text, check_in_id uuid, child_person_id uuid, child_name text, room_id uuid, room_name text, tag_number integer, allergy_label text, has_restriction boolean, guardian_phone text, refused boolean, refusal_code text, refusal_message text, consent_state text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'church', 'public', 'extensions'
AS $function$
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
$function$;
REVOKE ALL ON FUNCTION church.kiosk_check_in_by_pass(_kids_session_id uuid, _token text, _child_person_ids uuid[], _room_ids uuid[], _station_id uuid, _client_batch_key text, _allergy_confirmed uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION church.kiosk_check_in_by_pass(_kids_session_id uuid, _token text, _child_person_ids uuid[], _room_ids uuid[], _station_id uuid, _client_batch_key text, _allergy_confirmed uuid[]) TO authenticated;
GRANT EXECUTE ON FUNCTION church.kiosk_check_in_by_pass(_kids_session_id uuid, _token text, _child_person_ids uuid[], _room_ids uuid[], _station_id uuid, _client_batch_key text, _allergy_confirmed uuid[]) TO service_role;
GRANT EXECUTE ON FUNCTION church.kiosk_check_in_by_pass(_kids_session_id uuid, _token text, _child_person_ids uuid[], _room_ids uuid[], _station_id uuid, _client_batch_key text, _allergy_confirmed uuid[]) TO postgres;
GRANT EXECUTE ON FUNCTION church.kiosk_check_in_by_pass(_kids_session_id uuid, _token text, _child_person_ids uuid[], _room_ids uuid[], _station_id uuid, _client_batch_key text, _allergy_confirmed uuid[]) TO PUBLIC;
DROP FUNCTION IF EXISTS church.kids_batch_checked_in_by_pass(UUID);
ALTER TABLE church.kids_check_in_batches DROP COLUMN IF EXISTS checked_in_by_pass_id;

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20260322443200';
NOTIFY pgrst, 'reload schema';
COMMIT;
