-- =====================================================
-- A personal QR pass for every adult who brings or collects a child
-- =====================================================
--
-- Pilot: 1-2 classrooms, Sunday 13 Dec 2026. Mulu approved the goal: make
-- check-in and pick-up very easy for teachers.
--
-- WHAT THE QR HOLDS. A secure random token, never a phone number and never a
-- person id: 'ALICPASS1.' followed by 24 random bytes from gen_random_bytes
-- (192 bits), base64url. Lookups are ONLY by sha256(token): the unique index
-- is on token_hash, and no function takes a pass id or a person id where a
-- token is expected.
--
-- SEEING IT AGAIN. A parent has to be able to open My Church and show the pass
-- again on Sunday, so the raw token is KEPT beside its hash - the same pattern
-- as kids_check_in_secrets.pickup_token since 20260322340500 - in a table no
-- role but the definer functions below can read (REVOKE ALL, RLS on, no
-- policies). Only three doors hand it out: its owner (my_pickup_pass), a
-- household adult for the household's authorised pickup people
-- (household_pickup_pass), and the office when it reissues one. When a pass is
-- revoked or reissued, its raw token is wiped (token := NULL) and only the
-- hash stays, so a dead pass cannot be shown again by anyone.
--
-- ONE LIVE PASS PER PERSON (a partial unique index). Reissuing revokes the old
-- row in the same statement block, so the old token dies at once: every scan
-- looks the hash up with revoked_at IS NULL.
--
-- EVERY ISSUE, REISSUE, REVOKE AND USE IS LOGGED in church.check_in_audit,
-- the existing append-only kids log: who (actor_auth_user_id, actor_name),
-- when (created_at), where (station_id, detail.where = my_church | household
-- | office | kiosk | release), and which pass (detail.pass_id, never the token).
--
-- New migration only. Nothing here changes check-in or check-out; the scan
-- paths are 20260322442900 and 20260322443000.

CREATE TABLE IF NOT EXISTS church.kids_pickup_passes (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  person_id        UUID NOT NULL,
  -- household_adult: an adult member of a household. pickup_person: someone
  -- on kids_pickup_authorizations who is not (a grandmother, a family friend).
  kind             TEXT NOT NULL,
  token_hash       BYTEA NOT NULL,
  -- The raw token, so its owner can see it again. NULL once revoked.
  token            TEXT,
  issued_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  issued_by        UUID,
  issued_by_name   TEXT NOT NULL,
  issued_via       TEXT NOT NULL,
  revoked_at       TIMESTAMPTZ,
  revoked_by       UUID,
  revoked_by_name  TEXT,
  revoked_reason   TEXT,
  last_used_at     TIMESTAMPTZ,
  use_count        INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT chk_kids_pass_kind CHECK (kind IN ('household_adult', 'pickup_person')),
  CONSTRAINT chk_kids_pass_via CHECK (issued_via IN ('my_church', 'household', 'office')),
  -- A live pass has its token; a dead one never does.
  CONSTRAINT chk_kids_pass_token_lives_with_pass
    CHECK ((revoked_at IS NULL) = (token IS NOT NULL)),
  CONSTRAINT chk_kids_pass_hash_len CHECK (octet_length(token_hash) = 32)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_kids_pass_token_hash
  ON church.kids_pickup_passes (token_hash);
CREATE UNIQUE INDEX IF NOT EXISTS uq_kids_pass_one_live_per_person
  ON church.kids_pickup_passes (person_id) WHERE revoked_at IS NULL;

REVOKE ALL ON church.kids_pickup_passes FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON church.kids_pickup_passes TO service_role;
ALTER TABLE church.kids_pickup_passes ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE church.kids_pickup_passes IS
  'Personal QR passes for check-in and pick-up (20260322442800). Looked up only '
  'by sha256(token). The raw token is kept for its owner to see again and wiped '
  'on revoke. Read only through SECURITY DEFINER functions.';

-- The kids log learns the five pass events.
ALTER TABLE church.check_in_audit DROP CONSTRAINT IF EXISTS chk_check_in_audit_action;
ALTER TABLE church.check_in_audit ADD CONSTRAINT chk_check_in_audit_action
  CHECK (action = ANY (ARRAY[
    'check_in', 'check_out', 'transfer', 'code_failed', 'override',
    'sensitive_viewed', 'restricted_pickup_attempt', 'restricted_pickup_override',
    'pin_failed', 'auto_expired', 'label_reprint', 'shift_opened', 'shift_closed',
    'visitor_registered',
    'late_pickup_recorded', 'late_pickup_notified', 'late_pickup_dismissed',
    'hold_raised', 'hold_lifted', 'hold_settled', 'check_in_held',
    'incident_raised', 'incident_noted', 'incident_severity_changed',
    'incident_reviewed', 'incident_signed_off', 'incident_declined',
    'incident_external_report', 'incident_sent',
    'consent_signed', 'consent_revoked', 'consent_child_withdrawn',
    'consent_reviewed', 'medical_updated', 'consent_exception',
    'kiosk_search_miss', 'records_purged', 'legal_hold_changed',
    'access_log_read',
    -- new at 20260322442800
    'pass_issued', 'pass_reissued', 'pass_revoked', 'pass_used', 'pass_refused']));

-- ---------------------------------------------------------------------------
-- Internals (no grants)
-- ---------------------------------------------------------------------------

-- 'ALICPASS1.' + 32 base64url characters (24 random bytes = 192 bits).
CREATE OR REPLACE FUNCTION church.kids_pass_new_token()
RETURNS TEXT
LANGUAGE sql VOLATILE
SET search_path = church, public, extensions
AS $$
  SELECT 'ALICPASS1.' || translate(encode(gen_random_bytes(24), 'base64'), '+/', '-_')
$$;
REVOKE ALL ON FUNCTION church.kids_pass_new_token() FROM PUBLIC, anon, authenticated;

-- What a scanner hands in, as the hash it is stored under. Whitespace and a
-- trailing newline from a keyboard-wedge scanner are trimmed; nothing else is
-- forgiven.
CREATE OR REPLACE FUNCTION church.kids_pass_hash(_token TEXT)
RETURNS BYTEA
LANGUAGE sql IMMUTABLE
SET search_path = church, public, extensions
AS $$
  SELECT digest(btrim(coalesce(_token, ''), E' \t\r\n'), 'sha256')
$$;
REVOKE ALL ON FUNCTION church.kids_pass_hash(TEXT) FROM PUBLIC, anon, authenticated;

-- The pass a token names, live or dead, by hash only. NULL id = unknown.
CREATE OR REPLACE FUNCTION church.kids_pass_lookup(_token TEXT)
RETURNS church.kids_pickup_passes
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
  SELECT p.* FROM church.kids_pickup_passes p
   WHERE p.token_hash = church.kids_pass_hash(_token)
     AND length(btrim(coalesce(_token, ''))) >= 20
$$;
REVOKE ALL ON FUNCTION church.kids_pass_lookup(TEXT) FROM PUBLIC, anon, authenticated;

-- Is this person an active adult member of a household?
CREATE OR REPLACE FUNCTION church.kids_pass_is_household_adult(_person_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM church.household_members hm
    JOIN church.people p ON p.id = hm.person_id
   WHERE hm.person_id = _person_id AND hm.end_date IS NULL
     AND NOT p.is_child AND p.is_active AND p.merged_into_person_id IS NULL)
$$;
REVOKE ALL ON FUNCTION church.kids_pass_is_household_adult(UUID) FROM PUBLIC, anon, authenticated;

-- The Children Ministry children (Grade 8 and under, or needing a grade) a
-- pass holder brings or collects:
--   household   the children of the holder's own household(s);
--   authorized  children for whom the holder is on a live
--               kids_pickup_authorizations row.
-- 'out' children (Grade 9 and up) are never listed: the same helper as the
-- consent list, church.kids_ministry_fit (20260322442600).
CREATE OR REPLACE FUNCTION church.kids_pass_children(_person_id UUID)
RETURNS TABLE (child_person_id UUID, relation TEXT, household_id UUID, fit TEXT)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  WITH linked AS (
    SELECT hm_child.person_id AS child_id, 'household'::TEXT AS relation,
           hm_child.household_id
      FROM church.household_members hm_adult
      JOIN church.household_members hm_child
        ON hm_child.household_id = hm_adult.household_id AND hm_child.end_date IS NULL
     WHERE hm_adult.person_id = _person_id AND hm_adult.end_date IS NULL
       AND church.kids_pass_is_household_adult(_person_id)
    UNION
    SELECT pa.child_person_id, 'authorized',
           (SELECT hm.household_id FROM church.household_members hm
             WHERE hm.person_id = pa.child_person_id AND hm.end_date IS NULL LIMIT 1)
      FROM church.kids_pickup_authorizations pa
     WHERE pa.authorized_person_id = _person_id
       AND pa.lifted_at IS NULL
       AND pa.effective_from <= CURRENT_DATE
       AND (pa.effective_to IS NULL OR pa.effective_to >= CURRENT_DATE)
  )
  SELECT DISTINCT ON (c.id) c.id, l.relation, l.household_id,
         church.kids_ministry_fit(c.organization_id, c.school_grade_id, c.birth_year, c.birth_month)
    FROM linked l
    JOIN church.people c ON c.id = l.child_id
   WHERE c.is_child AND c.is_active AND c.merged_into_person_id IS NULL
     AND church.kids_ministry_fit(c.organization_id, c.school_grade_id, c.birth_year, c.birth_month) <> 'out'
   ORDER BY c.id, (l.relation = 'household') DESC
$$;
REVOKE ALL ON FUNCTION church.kids_pass_children(UUID) FROM PUBLIC, anon, authenticated;

-- One log row for a pass event.
CREATE OR REPLACE FUNCTION church.kids_pass_log(
  _organization_id UUID, _action TEXT, _outcome TEXT, _pass_id UUID, _person_id UUID,
  _actor_name TEXT, _where TEXT, _station_id UUID DEFAULT NULL, _extra JSONB DEFAULT '{}'::jsonb)
RETURNS VOID
LANGUAGE sql VOLATILE SECURITY DEFINER
SET search_path = church, public
AS $$
  INSERT INTO church.check_in_audit (organization_id, action, outcome, station_id,
    actor_auth_user_id, actor_name, detail)
  VALUES (_organization_id, _action, _outcome, _station_id, auth.uid(),
          coalesce(_actor_name, 'Unknown'),
          jsonb_build_object('pass_id', _pass_id, 'pass_person_id', _person_id, 'where', _where)
            || coalesce(_extra, '{}'::jsonb))
$$;
REVOKE ALL ON FUNCTION church.kids_pass_log(UUID, TEXT, TEXT, UUID, UUID, TEXT, TEXT, UUID, JSONB)
  FROM PUBLIC, anon, authenticated;

-- Issue a pass to a person, revoking any live one first (a reissue). Returns
-- the new raw token. The caller has already decided they may.
CREATE OR REPLACE FUNCTION church.kids_pass_issue(
  _person_id UUID, _via TEXT, _actor_name TEXT)
RETURNS TEXT
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  _org UUID; _old UUID; _token TEXT; _new UUID; _kind TEXT;
BEGIN
  SELECT organization_id INTO _org FROM church.people
   WHERE id = _person_id AND NOT is_child AND is_active AND merged_into_person_id IS NULL;
  IF _org IS NULL THEN RAISE EXCEPTION 'pass_person_not_found'; END IF;

  _kind := CASE WHEN church.kids_pass_is_household_adult(_person_id)
                THEN 'household_adult' ELSE 'pickup_person' END;

  UPDATE church.kids_pickup_passes
     SET revoked_at = now(), revoked_by = auth.uid(), revoked_by_name = _actor_name,
         revoked_reason = 'reissued', token = NULL
   WHERE person_id = _person_id AND revoked_at IS NULL
  RETURNING id INTO _old;

  _token := church.kids_pass_new_token();
  INSERT INTO church.kids_pickup_passes (organization_id, person_id, kind, token_hash, token,
    issued_by, issued_by_name, issued_via)
  VALUES (_org, _person_id, _kind, church.kids_pass_hash(_token), _token,
          auth.uid(), _actor_name, _via)
  RETURNING id INTO _new;

  PERFORM church.kids_pass_log(_org, CASE WHEN _old IS NULL THEN 'pass_issued' ELSE 'pass_reissued' END,
    'success', _new, _person_id, _actor_name, _via, NULL,
    jsonb_build_object('kind', _kind, 'replaced_pass_id', _old));
  RETURN _token;
END;
$$;
REVOKE ALL ON FUNCTION church.kids_pass_issue(UUID, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION church.kids_pass_revoke(
  _person_id UUID, _via TEXT, _actor_name TEXT, _reason TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE _id UUID; _org UUID;
BEGIN
  UPDATE church.kids_pickup_passes
     SET revoked_at = now(), revoked_by = auth.uid(), revoked_by_name = _actor_name,
         revoked_reason = coalesce(nullif(btrim(_reason), ''), 'revoked'), token = NULL
   WHERE person_id = _person_id AND revoked_at IS NULL
  RETURNING id, organization_id INTO _id, _org;
  IF _id IS NULL THEN RETURN false; END IF;
  PERFORM church.kids_pass_log(_org, 'pass_revoked', 'success', _id, _person_id, _actor_name,
    _via, NULL, jsonb_build_object('reason', _reason));
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION church.kids_pass_revoke(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- The signed-in member's own person row (My Church).
CREATE OR REPLACE FUNCTION church.kids_pass_me()
RETURNS church.people
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT p.* FROM church.people p
   WHERE p.profile_id = auth.uid() AND auth.uid() IS NOT NULL
     AND NOT p.is_child AND p.is_active AND p.merged_into_person_id IS NULL
   ORDER BY p.updated_at DESC
   LIMIT 1
$$;
REVOKE ALL ON FUNCTION church.kids_pass_me() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION church.kids_pass_name(_person_id UUID)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT coalesce(p.preferred_name, p.first_name) || ' ' || p.last_name
    FROM church.people p WHERE p.id = _person_id
$$;
REVOKE ALL ON FUNCTION church.kids_pass_name(UUID) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- My Church > My household: my own pass
-- ---------------------------------------------------------------------------
-- Every adult in a household gets one. The first time they open it, it is
-- issued (logged as pass_issued, where my_church). _reissue = true gets a new
-- one ("I lost my phone"): the old token dies in the same transaction.
CREATE OR REPLACE FUNCTION church.my_pickup_pass(_reissue BOOLEAN DEFAULT false)
RETURNS TABLE (pass_id UUID, person_id UUID, holder_name TEXT, token TEXT,
               issued_at TIMESTAMPTZ, kind TEXT, children TEXT[])
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE me church.people%ROWTYPE; _name TEXT;
BEGIN
  me := church.kids_pass_me();
  IF me.id IS NULL THEN RAISE EXCEPTION 'not_linked' USING ERRCODE = '42501'; END IF;
  IF NOT church.kids_pass_is_household_adult(me.id) THEN
    RAISE EXCEPTION 'no_household' USING ERRCODE = '42501';
  END IF;
  _name := church.kids_pass_name(me.id);

  IF _reissue OR NOT EXISTS (SELECT 1 FROM church.kids_pickup_passes k
                              WHERE k.person_id = me.id AND k.revoked_at IS NULL) THEN
    PERFORM church.kids_pass_issue(me.id, 'my_church', _name);
  END IF;

  RETURN QUERY
  SELECT k.id, k.person_id, _name, k.token, k.issued_at, k.kind,
         ARRAY(SELECT coalesce(c.preferred_name, c.first_name)
                 FROM church.kids_pass_children(me.id) x
                 JOIN church.people c ON c.id = x.child_person_id
                ORDER BY c.birth_year DESC NULLS LAST, c.first_name)
    FROM church.kids_pickup_passes k
   WHERE k.person_id = me.id AND k.revoked_at IS NULL;
END;
$$;
GRANT EXECUTE ON FUNCTION church.my_pickup_pass(BOOLEAN) TO authenticated;

-- ---------------------------------------------------------------------------
-- My Church > My household: the household's authorised pickup people
-- ---------------------------------------------------------------------------
-- The people on kids_pickup_authorizations for the caller's household's
-- children. Listed with whether they hold a live pass; the token itself only
-- through household_pickup_pass below, which logs it.
CREATE OR REPLACE FUNCTION church.my_household_pickup_people()
RETURNS TABLE (person_id UUID, display_name TEXT, children TEXT[], has_pass BOOLEAN,
               issued_at TIMESTAMPTZ, last_used_at TIMESTAMPTZ)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE me church.people%ROWTYPE;
BEGIN
  me := church.kids_pass_me();
  IF me.id IS NULL OR NOT church.kids_pass_is_household_adult(me.id) THEN
    RAISE EXCEPTION 'not_linked' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT a.authorized_person_id,
         church.kids_pass_name(a.authorized_person_id),
         array_agg(DISTINCT coalesce(c.preferred_name, c.first_name)),
         bool_or(k.id IS NOT NULL), max(k.issued_at), max(k.last_used_at)
    FROM church.kids_pass_children(me.id) x
    JOIN church.kids_pickup_authorizations a
      ON a.child_person_id = x.child_person_id AND a.lifted_at IS NULL
     AND a.effective_from <= CURRENT_DATE
     AND (a.effective_to IS NULL OR a.effective_to >= CURRENT_DATE)
    JOIN church.people c ON c.id = x.child_person_id
    JOIN church.people ap ON ap.id = a.authorized_person_id AND ap.is_active AND NOT ap.is_child
    LEFT JOIN church.kids_pickup_passes k
      ON k.person_id = a.authorized_person_id AND k.revoked_at IS NULL
   WHERE x.relation = 'household'
     AND a.authorized_person_id <> me.id
     AND NOT church.restriction_names_person(x.child_person_id, a.authorized_person_id, NULL)
   GROUP BY a.authorized_person_id
   ORDER BY 2;
END;
$$;
GRANT EXECUTE ON FUNCTION church.my_household_pickup_people() TO authenticated;

-- Is the caller a household adult of a child this person is authorised for?
CREATE OR REPLACE FUNCTION church.kids_pass_household_may_manage(_pickup_person_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM church.kids_pass_children((church.kids_pass_me()).id) x
      JOIN church.kids_pickup_authorizations a
        ON a.child_person_id = x.child_person_id AND a.authorized_person_id = _pickup_person_id
       AND a.lifted_at IS NULL AND a.effective_from <= CURRENT_DATE
       AND (a.effective_to IS NULL OR a.effective_to >= CURRENT_DATE)
     WHERE x.relation = 'household'
       AND NOT church.restriction_names_person(x.child_person_id, _pickup_person_id, NULL))
$$;
REVOKE ALL ON FUNCTION church.kids_pass_household_may_manage(UUID) FROM PUBLIC, anon, authenticated;

-- Show (issuing it the first time) or reissue an authorised pickup person's
-- pass, to share or print. Logged every time it is handed out.
CREATE OR REPLACE FUNCTION church.household_pickup_pass(_person_id UUID, _reissue BOOLEAN DEFAULT false)
RETURNS TABLE (pass_id UUID, person_id UUID, holder_name TEXT, token TEXT,
               issued_at TIMESTAMPTZ, kind TEXT)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE me church.people%ROWTYPE; _actor TEXT;
BEGIN
  me := church.kids_pass_me();
  IF me.id IS NULL OR NOT church.kids_pass_household_may_manage(_person_id) THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;
  _actor := church.kids_pass_name(me.id);
  IF _reissue OR NOT EXISTS (SELECT 1 FROM church.kids_pickup_passes k
                              WHERE k.person_id = _person_id AND k.revoked_at IS NULL) THEN
    PERFORM church.kids_pass_issue(_person_id, 'household', _actor);
  ELSE
    PERFORM church.kids_pass_log(me.organization_id, 'sensitive_viewed', 'success',
      (SELECT k.id FROM church.kids_pickup_passes k WHERE k.person_id = _person_id AND k.revoked_at IS NULL),
      _person_id, _actor, 'household', NULL, jsonb_build_object('record', 'pickup_pass'));
  END IF;
  RETURN QUERY
  SELECT k.id, k.person_id, church.kids_pass_name(k.person_id), k.token, k.issued_at, k.kind
    FROM church.kids_pickup_passes k
   WHERE k.person_id = _person_id AND k.revoked_at IS NULL;
END;
$$;
GRANT EXECUTE ON FUNCTION church.household_pickup_pass(UUID, BOOLEAN) TO authenticated;

CREATE OR REPLACE FUNCTION church.household_revoke_pickup_pass(_person_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE me church.people%ROWTYPE;
BEGIN
  me := church.kids_pass_me();
  IF me.id IS NULL OR NOT church.kids_pass_household_may_manage(_person_id) THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;
  RETURN church.kids_pass_revoke(_person_id, 'household', church.kids_pass_name(me.id),
                                 'revoked by the household');
END;
$$;
GRANT EXECUTE ON FUNCTION church.household_revoke_pickup_pass(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- The office: status, reissue, revoke
-- ---------------------------------------------------------------------------
-- members_admin or kids_admin in the person's branch: the same line as the
-- pickup permissions (church.end_pickup_permission).
CREATE OR REPLACE FUNCTION church.kids_pass_assert_office(_person_id UUID)
RETURNS UUID
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
DECLARE _org UUID;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  SELECT organization_id INTO _org FROM church.people WHERE id = _person_id;
  IF _org IS NULL THEN RAISE EXCEPTION 'person_not_found'; END IF;
  IF NOT church.has_permission_in_org(_org,
       ARRAY['members_admin', 'kids_admin']::church.module_permission[]) THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;
  RETURN _org;
END;
$$;
REVOKE ALL ON FUNCTION church.kids_pass_assert_office(UUID) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION church.office_pickup_pass_status(_person_id UUID)
RETURNS TABLE (has_pass BOOLEAN, pass_id UUID, kind TEXT, issued_at TIMESTAMPTZ,
               issued_by_name TEXT, issued_via TEXT, last_used_at TIMESTAMPTZ, use_count INTEGER,
               last_revoked_at TIMESTAMPTZ, last_revoked_by_name TEXT, last_revoked_reason TEXT,
               eligible BOOLEAN)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
BEGIN
  PERFORM church.kids_pass_assert_office(_person_id);
  RETURN QUERY
  SELECT live.id IS NOT NULL, live.id, live.kind, live.issued_at, live.issued_by_name,
         live.issued_via, live.last_used_at, coalesce(live.use_count, 0),
         dead.revoked_at, dead.revoked_by_name, dead.revoked_reason,
         (church.kids_pass_is_household_adult(_person_id)
          OR EXISTS (SELECT 1 FROM church.kids_pass_children(_person_id)))
    FROM (SELECT 1) one
    LEFT JOIN church.kids_pickup_passes live ON live.person_id = _person_id AND live.revoked_at IS NULL
    LEFT JOIN LATERAL (SELECT * FROM church.kids_pickup_passes d
                        WHERE d.person_id = _person_id AND d.revoked_at IS NOT NULL
                        ORDER BY d.revoked_at DESC LIMIT 1) dead ON true;
END;
$$;
GRANT EXECUTE ON FUNCTION church.office_pickup_pass_status(UUID) TO authenticated;

-- Reissue (or issue a first) pass and hand back the new token, so the office
-- can print it for the person standing there. The old one dies at once.
CREATE OR REPLACE FUNCTION church.office_reissue_pickup_pass(_person_id UUID)
RETURNS TABLE (pass_id UUID, person_id UUID, holder_name TEXT, token TEXT,
               issued_at TIMESTAMPTZ, kind TEXT)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE _actor TEXT;
BEGIN
  PERFORM church.kids_pass_assert_office(_person_id);
  IF NOT (church.kids_pass_is_household_adult(_person_id)
          OR EXISTS (SELECT 1 FROM church.kids_pass_children(_person_id))) THEN
    RAISE EXCEPTION 'not_eligible_for_a_pass'
      USING HINT = 'Only an adult in a household, or someone on a child''s pickup list, gets a pass.';
  END IF;
  _actor := coalesce((SELECT full_name FROM public.profiles WHERE id = auth.uid()), 'Office');
  PERFORM church.kids_pass_issue(_person_id, 'office', _actor);
  RETURN QUERY
  SELECT k.id, k.person_id, church.kids_pass_name(k.person_id), k.token, k.issued_at, k.kind
    FROM church.kids_pickup_passes k
   WHERE k.person_id = _person_id AND k.revoked_at IS NULL;
END;
$$;
GRANT EXECUTE ON FUNCTION church.office_reissue_pickup_pass(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION church.office_revoke_pickup_pass(_person_id UUID, _reason TEXT DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
BEGIN
  PERFORM church.kids_pass_assert_office(_person_id);
  RETURN church.kids_pass_revoke(_person_id, 'office',
    coalesce((SELECT full_name FROM public.profiles WHERE id = auth.uid()), 'Office'),
    coalesce(nullif(btrim(_reason), ''), 'revoked by the office'));
END;
$$;
GRANT EXECUTE ON FUNCTION church.office_revoke_pickup_pass(UUID, TEXT) TO authenticated;

NOTIFY pgrst, 'reload schema';
