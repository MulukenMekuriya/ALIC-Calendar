-- Children Ministry is nursery through GRADE 8 (Mulu, 2 Dec 2026).
--
-- NOT APPLIED. Validated only against a throwaway local Postgres
-- (supabase/tests/local/children_sms). Branch feature/children-sms.
--
-- BEFORE: the consent coverage card, the consent roster (and its Remind
-- button), the weekly reminders and the "households signed" count all took
-- every active is_child person: Grades 9 to 12 (Youth Ministry) and adults
-- still flagged as children were counted, listed and written to.
--
-- NOW one rule, church.kids_ministry_fit, says where a child stands, using the
-- SAME test check-in already uses to keep high-schoolers off the desk list
-- (church.kids_is_past_eighth_grade, 20260322390000):
--   'in'           a recorded grade of 8 or under; or, with no grade, under 14
--                  on 1 September of this school year by birth year + month
--   'out'          Grade 9 and up; or, with no grade, 14 or older by age
--   'needs_grade'  no grade AND no birth month: not counted, not reminded,
--                  but not silently dropped either: counted on the card
--                  (children_needs_grade) and listed for the office to fix
--                  (church.kids_needs_grade_list)
--
-- UNCHANGED: check-in itself (the desk can still check in anyone, and its
-- lists keep their own rule), Youth and People counts.
--
-- The three replaced functions are generated from their latest definitions
-- (20260322210100, 20260322370000, 20260322400000); the only changes are the
-- lines marked 442600.

CREATE OR REPLACE FUNCTION church.kids_ministry_fit(
  _organization_id UUID, _school_grade_id UUID,
  _birth_year SMALLINT, _birth_month SMALLINT)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT CASE
    WHEN _school_grade_id IS NULL
         AND church.age_in_months(_birth_year, _birth_month, current_date) IS NULL
      THEN 'needs_grade'
    WHEN church.kids_is_past_eighth_grade(_organization_id, _school_grade_id,
                                          _birth_year, _birth_month)
      THEN 'out'
    ELSE 'in'
  END
$$;
REVOKE ALL ON FUNCTION church.kids_ministry_fit(UUID, UUID, SMALLINT, SMALLINT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION church.kids_ministry_fit(UUID, UUID, SMALLINT, SMALLINT) TO authenticated;

-- The children the office needs to give a grade (or a birth month) to.
CREATE OR REPLACE FUNCTION church.kids_needs_grade_list(_organization_id UUID)
RETURNS TABLE (person_id UUID, child_name TEXT, household_id UUID, household_name TEXT,
               last_check_in DATE)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
BEGIN
  IF NOT church.has_permission_in_org(
           _organization_id,
           ARRAY['kids_admin','kids_leader','leadership_viewer']::church.module_permission[]) THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT p.id, coalesce(p.preferred_name, p.first_name) || ' ' || p.last_name,
         hm.household_id, h.name,
         (SELECT max(ci.checked_in_at)::DATE FROM church.kids_check_ins ci
           WHERE ci.child_person_id = p.id)
    FROM church.people p
    LEFT JOIN church.household_members hm ON hm.person_id = p.id AND hm.end_date IS NULL
    LEFT JOIN church.households h ON h.id = hm.household_id
   WHERE p.organization_id = _organization_id
     AND p.is_child AND p.is_active AND p.merged_into_person_id IS NULL
     AND church.kids_ministry_fit(p.organization_id, p.school_grade_id,
                                  p.birth_year, p.birth_month) = 'needs_grade'
   ORDER BY p.last_name, p.first_name;
END;
$$;
REVOKE ALL ON FUNCTION church.kids_needs_grade_list(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION church.kids_needs_grade_list(UUID) TO authenticated;

-- A new output column is a new return type: drop and recreate.
DROP FUNCTION IF EXISTS church.kids_consent_coverage(UUID);

CREATE FUNCTION church.kids_consent_coverage(_organization_id UUID)
RETURNS TABLE (
  children_total       INTEGER,
  children_covered     INTEGER,
  children_uncovered   INTEGER,
  children_no_household INTEGER,
  households_total     INTEGER,
  households_signed    INTEGER,
  signatures_unreviewed INTEGER,
  -- 442600: no grade and no birth month, so neither in nor out
  children_needs_grade INTEGER
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
BEGIN
  IF NOT church.has_permission_in_org(
           _organization_id,
           ARRAY['kids_admin','kids_leader','leadership_viewer']::church.module_permission[]) THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH kids AS (
    SELECT p.id
    FROM church.people p
    WHERE p.organization_id = _organization_id
      AND p.is_child AND p.is_active AND p.merged_into_person_id IS NULL
      AND church.kids_ministry_fit(p.organization_id, p.school_grade_id, p.birth_year, p.birth_month) = 'in'                 -- 442600
  ),
  scored AS (
    SELECT k.id, (church.child_consent_state(k.id)).state AS state FROM kids k
  ),
  homes AS (
    SELECT DISTINCT hm.household_id
    FROM church.household_members hm JOIN kids k ON k.id = hm.person_id
    WHERE hm.end_date IS NULL
  )
  SELECT
    (SELECT count(*)::INTEGER FROM scored),
    (SELECT count(*)::INTEGER FROM scored WHERE state IN ('covered','covered_elsewhere')),
    (SELECT count(*)::INTEGER FROM scored WHERE state NOT IN ('covered','covered_elsewhere')),
    (SELECT count(*)::INTEGER FROM scored WHERE state = 'no_household'),
    (SELECT count(*)::INTEGER FROM homes),
    (SELECT count(DISTINCT s.household_id)::INTEGER
       FROM church.consent_signatures s
      WHERE s.organization_id = _organization_id
        AND s.revoked_at IS NULL
        AND s.household_id IN (SELECT household_id FROM homes)),
    (SELECT count(*)::INTEGER FROM church.consent_signatures s
      WHERE s.organization_id = _organization_id
        AND s.revoked_at IS NULL AND s.reviewed_at IS NULL),
    (SELECT count(*)::INTEGER FROM church.people p                   -- 442600
      WHERE p.organization_id = _organization_id
        AND p.is_child AND p.is_active AND p.merged_into_person_id IS NULL
        AND church.kids_ministry_fit(p.organization_id, p.school_grade_id,
                                     p.birth_year, p.birth_month) = 'needs_grade');
END;
$$;
GRANT EXECUTE ON FUNCTION church.kids_consent_coverage(UUID) TO authenticated;

CREATE OR REPLACE FUNCTION church.kids_consent_roster(_organization_id UUID)
RETURNS TABLE (
  household_id UUID,
  household_name TEXT,
  children JSONB,
  status TEXT,
  resign_due_by DATE,
  signature_id UUID,
  signed_at TIMESTAMPTZ,
  signed_by TEXT,
  source TEXT,
  has_pdf BOOLEAN,
  can_open BOOLEAN,
  emailable_adults INTEGER,
  last_check_in DATE,
  last_reminded_at TIMESTAMPTZ
)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
BEGIN
  IF NOT church.has_permission_in_org(
           _organization_id,
           ARRAY['kids_admin','kids_leader','leadership_viewer']::church.module_permission[]) THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH kids AS (
    SELECT hm.household_id, p.id,
           coalesce(p.preferred_name, p.first_name) || ' ' || p.last_name AS name
    FROM church.people p
    JOIN church.household_members hm ON hm.person_id = p.id AND hm.end_date IS NULL
    WHERE p.organization_id = _organization_id
      AND p.is_child AND p.is_active AND p.merged_into_person_id IS NULL
      AND church.kids_ministry_fit(p.organization_id, p.school_grade_id, p.birth_year, p.birth_month) = 'in'                 -- 442600
  ),
  scored AS (
    SELECT k.household_id, k.id, k.name, st.state, st.resign_due_by
    FROM kids k
    CROSS JOIN LATERAL church.child_consent_state(k.id, k.household_id) st
  ),
  homes AS (
    SELECT s.household_id,
           jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'state', s.state)
                     ORDER BY s.name) AS children,
           count(*) AS total,
           count(*) FILTER (WHERE s.state IN ('covered', 'covered_elsewhere')) AS covered,
           count(*) FILTER (WHERE s.state = 'consent_out_of_date') AS stale,
           min(s.resign_due_by) FILTER (WHERE s.resign_due_by >= current_date) AS due
    FROM scored s
    GROUP BY s.household_id
  )
  SELECT h.id, coalesce(h.name, 'Unnamed household'), homes.children,
         CASE WHEN homes.stale > 0 THEN 'out_of_date'
              WHEN homes.covered = homes.total AND homes.due IS NOT NULL THEN 'resign_due'
              WHEN homes.covered = homes.total THEN 'signed'
              WHEN homes.covered > 0 THEN 'partly'
              ELSE 'not_signed' END,
         homes.due,
         sig.id, sig.signed_at, sig.signer_printed_name, sig.source,
         sig.pdf_storage_path IS NOT NULL,
         CASE WHEN sig.id IS NULL THEN false ELSE church.can_read_consent_pdf(sig.id) END,
         (SELECT count(*)::INTEGER
            FROM church.household_members am
            JOIN church.people a ON a.id = am.person_id
           WHERE am.household_id = h.id AND am.end_date IS NULL
             AND NOT a.is_child AND a.is_active
             AND a.notify_by_email AND a.email IS NOT NULL AND btrim(a.email) <> ''),
         (SELECT max(ci.checked_in_at)::DATE
            FROM church.kids_check_ins ci
           WHERE ci.child_person_id IN (SELECT k2.id FROM kids k2 WHERE k2.household_id = h.id)),
         (SELECT max(r.sent_at) FROM church.kids_consent_reminders r WHERE r.household_id = h.id)
  FROM homes
  JOIN church.households h ON h.id = homes.household_id
  LEFT JOIN LATERAL (
    SELECT s.id, s.signed_at, s.signer_printed_name, s.source, s.pdf_storage_path
    FROM church.consent_signatures s
    WHERE s.household_id = h.id AND s.revoked_at IS NULL
    ORDER BY s.signed_at DESC
    LIMIT 1
  ) sig ON true
  ORDER BY coalesce(h.name, '');
END;
$$;

CREATE OR REPLACE FUNCTION church.kids_queue_consent_reminders(_organization_id uuid, _household_ids uuid[], _manual boolean, _actor uuid, _actor_name text, OUT households integer, OUT emails integer)
 RETURNS record
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'church', 'public', 'extensions'
AS $function$
DECLARE
  h RECORD;
  _names TEXT[];
  _stale_only BOOLEAN;
  _who TEXT;
  _deadline DATE;
  _body TEXT;
  _subject TEXT;
  _n INTEGER;
  _link CONSTANT TEXT := 'https://alic.org/my?tab=children&consent=1';
BEGIN
  households := 0;
  emails := 0;

  SELECT p.enforce_from INTO _deadline
  FROM church.kids_consent_policy p
  WHERE p.organization_id = _organization_id
    AND p.mode = 'block' AND p.enforce_from > current_date;

  FOR h IN
    SELECT hh.id, array_agg(x.first ORDER BY x.first) AS names,
           bool_and(x.state = 'consent_out_of_date') AS stale_only,
           (array_agg(x.id))[1] AS first_child
    FROM church.households hh
    JOIN LATERAL (
      SELECT c.id, coalesce(c.preferred_name, c.first_name) AS first, st.state
      FROM church.household_members cm
      JOIN church.people c ON c.id = cm.person_id
      CROSS JOIN LATERAL church.child_consent_state(c.id, hh.id) st
      WHERE cm.household_id = hh.id AND cm.end_date IS NULL
        AND c.is_child AND c.is_active AND c.merged_into_person_id IS NULL
        AND church.kids_ministry_fit(c.organization_id, c.school_grade_id,
                                     c.birth_year, c.birth_month) = 'in'   -- 442600
        AND st.state NOT IN ('covered', 'covered_elsewhere')
    ) x ON true
    WHERE hh.organization_id = _organization_id
      AND (CASE WHEN _household_ids IS NULL THEN
             EXISTS (SELECT 1 FROM church.kids_check_ins ci
                     JOIN church.household_members km
                       ON km.person_id = ci.child_person_id AND km.end_date IS NULL
                     WHERE km.household_id = hh.id
                       AND ci.checked_in_at > now() - interval '8 weeks')
           ELSE hh.id = ANY(_household_ids) END)
      AND NOT EXISTS (
        SELECT 1 FROM church.kids_consent_reminders r
        WHERE r.household_id = hh.id
          AND r.sent_at > now() - CASE WHEN _manual THEN interval '1 hour'
                                       ELSE interval '6 days' END)
    GROUP BY hh.id
  LOOP
    _who := church.kids_join_names(h.names);
    _subject := 'Consent form for ' || _who;
    _body :=
      CASE WHEN h.stale_only THEN
        'The consent and medical form we hold for ' || _who
        || ' was signed before their medical information was updated, so it needs '
        || 'filling in once more.'
      ELSE
        'We ask every family to fill in a short consent and medical form before '
        || 'the children go to their classrooms, and we don''t yet have one for '
        || _who || '.'
      END
      || E'\n\n'
      || 'It takes about five minutes, and you can do it now in My Church:'
      || E'\n\n' || _link || E'\n\n'
      || 'If you would rather fill it in with somebody, or can''t sign in, any of '
      || 'the Children''s Ministry team will gladly help you at the check-in desk '
      || 'on Sunday.'
      || CASE WHEN _deadline IS NOT NULL THEN
           E'\n\n' || 'From Sunday ' || to_char(_deadline, 'FMDD FMMonth')
           || ', we''ll need the form before children can go to a classroom.'
         ELSE '' END;

    INSERT INTO church.notification_log (
      organization_id, kind, channel, recipient_person_id, recipient_name,
      recipient_email, child_person_id, subject, body, sent_by_name, sent_by_auth_user)
    SELECT _organization_id, 'kids_consent_requested', 'email', a.id,
           coalesce(a.preferred_name, a.first_name) || ' ' || a.last_name,
           a.email, h.first_child, _subject, _body, _actor_name, _actor
    FROM church.household_members am
    JOIN church.people a ON a.id = am.person_id
    WHERE am.household_id = h.id AND am.end_date IS NULL
      AND NOT a.is_child AND a.is_active
      AND a.notify_by_email AND a.email IS NOT NULL AND btrim(a.email) <> '';
    GET DIAGNOSTICS _n = ROW_COUNT;

    -- Nobody to write to: nothing sent, so nothing recorded.
    CONTINUE WHEN _n = 0;

    INSERT INTO church.kids_consent_reminders
      (organization_id, household_id, sent_by, sent_by_name, manual, emails)
    VALUES (_organization_id, h.id, _actor, _actor_name, _manual, _n);

    households := households + 1;
    emails := emails + _n;
  END LOOP;
END;
$function$;

NOTIFY pgrst, 'reload schema';
