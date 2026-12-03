-- Consent: asked of, and counted over, member and regular-attendee families,
-- and children under 18.
--
-- Mulu, 3 Dec 2026:
--   * Requests and reminders go only to MEMBER and REGULAR ATTENDEE
--     households. Visitor households and households with no status recorded
--     get none.
--   * Coverage counts only children under 18 who live in such a household.
--   * Under 18 by birth year and month (no day is on file). A child with no
--     birth year is still counted (they are marked as a child); the report
--     makes them findable so the office can fix them.
-- The Families list gains the household's status, its parents, and each
-- child's age and grade, for the report's Membership and Age filters and the
-- link to the household in People. Families with no status stay on the list
-- (shown as "No status") but are not counted.
--
-- THE HOUSEHOLD RULE IS THE ONE PEOPLE SHOWS. A household's status is the
-- strongest membership status among its current members, exactly as
-- church.directory_families computes the Status column on People ›
-- Households: member > regular_attendee > visitor > not_recorded. Never
-- inferred from attendance.
--
-- A CHILD is counted when they are under 18 and live in at least one counted
-- household. Every counted child therefore sits in a household the list shows
-- as Member or Regular attendee. (A child of a Member mother and a Visitor
-- father is counted, and asked for through the mother's household; the
-- father's Visitor household is not written to. Either parent's signature
-- covers the child, as before.)
--
-- Children 18 and over are left off the Families list and out of the
-- reminder's names; a household whose only children are 18 or over is not
-- on the list and is not written to.
--
-- What does NOT change: the check-in gate (kids_consent_gate) still applies to
-- every child checked in, and a family can still sign at the desk or in My
-- Church whatever its status. The re-sign reminders, which go to families who
-- already signed, are unchanged.
--
-- The two helpers are not callable by clients; the functions below use them
-- as their owner.

-- directory_families' Status column, for one household.
CREATE OR REPLACE FUNCTION church.kids_household_family_status(_household_id UUID)
RETURNS TEXT
LANGUAGE sql
STABLE
SET search_path = church, public, extensions
AS $$
  SELECT CASE
           WHEN 'member' = ANY (m.codes) THEN 'member'
           WHEN 'regular_attendee' = ANY (m.codes) THEN 'regular_attendee'
           WHEN 'visitor' = ANY (m.codes) THEN 'visitor'
           ELSE 'not_recorded'
         END
  FROM (
    SELECT coalesce(array_agg(ms.code) FILTER (WHERE ms.code IS NOT NULL), '{}') AS codes
    FROM church.household_members hm
    JOIN church.people p ON p.id = hm.person_id
    LEFT JOIN church.membership_statuses ms ON ms.id = p.membership_status_id
    WHERE hm.household_id = _household_id AND hm.end_date IS NULL
      AND p.merged_into_person_id IS NULL
  ) m;
$$;

REVOKE ALL ON FUNCTION church.kids_household_family_status(UUID) FROM PUBLIC, anon, authenticated;

-- Under 18 on today's date, from birth year and month. In the birth month the
-- birthday counts as had (the day is not on file). With no month, the year
-- difference. With no year: true; the child is counted until the office adds
-- one.
CREATE OR REPLACE FUNCTION church.kids_consent_under_18(_birth_year INTEGER, _birth_month INTEGER)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = church, public, extensions
AS $$
  SELECT _birth_year IS NULL
      OR (extract(year FROM current_date)::INTEGER - _birth_year
          - CASE WHEN _birth_month BETWEEN 1 AND 12
                  AND extract(month FROM current_date)::INTEGER < _birth_month
                 THEN 1 ELSE 0 END) < 18;
$$;

REVOKE ALL ON FUNCTION church.kids_consent_under_18(INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;


-- 1. Coverage: children under 18 in member or regular-attendee households,
--    and those households. Same signature, so the grants stay.
CREATE OR REPLACE FUNCTION church.kids_consent_coverage(_organization_id uuid)
 RETURNS TABLE(children_total integer, children_covered integer, children_uncovered integer, children_no_household integer, households_total integer, households_signed integer, signatures_unreviewed integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'church', 'public', 'extensions'
AS $function$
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
      AND church.kids_consent_under_18(p.birth_year, p.birth_month)
      AND EXISTS (SELECT 1 FROM church.household_members mh
                   WHERE mh.person_id = p.id AND mh.end_date IS NULL
                     AND church.kids_household_family_status(mh.household_id)
                         IN ('member', 'regular_attendee'))
  ),
  scored AS (
    SELECT k.id, (church.child_consent_state(k.id)).state AS state FROM kids k
  ),
  homes AS (
    SELECT DISTINCT hm.household_id
    FROM church.household_members hm JOIN kids k ON k.id = hm.person_id
    WHERE hm.end_date IS NULL
      AND church.kids_household_family_status(hm.household_id) IN ('member', 'regular_attendee')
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
        AND s.revoked_at IS NULL AND s.reviewed_at IS NULL);
END;
$function$;


-- 2. The Families list: every family with a child under 18, whatever its
--    status (the report filters), now with its membership status, its
--    parents, and each child's age and grade.
--    New columns change the return type, so drop and create, and grant as
--    20260322370000 did.
DROP FUNCTION church.kids_consent_roster(uuid);

CREATE FUNCTION church.kids_consent_roster(_organization_id uuid)
 RETURNS TABLE(household_id uuid, household_name text, children jsonb, status text, resign_due_by date, signature_id uuid, signed_at timestamp with time zone, signed_by text, source text, has_pdf boolean, can_open boolean, emailable_adults integer, last_check_in date, last_reminded_at timestamp with time zone, family_status text, adults jsonb)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'church', 'public'
AS $function$
BEGIN
  IF NOT church.has_permission_in_org(
           _organization_id,
           ARRAY['kids_admin','kids_leader','leadership_viewer']::church.module_permission[]) THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH kids AS (
    SELECT hm.household_id, p.id,
           coalesce(p.preferred_name, p.first_name) || ' ' || p.last_name AS name,
           p.birth_year, p.birth_month, g.display_name AS grade, g.sort_order AS grade_order
    FROM church.people p
    JOIN church.household_members hm ON hm.person_id = p.id AND hm.end_date IS NULL
    LEFT JOIN church.school_grades g ON g.id = p.school_grade_id
    WHERE p.organization_id = _organization_id
      AND p.is_child AND p.is_active AND p.merged_into_person_id IS NULL
      AND church.kids_consent_under_18(p.birth_year, p.birth_month)
  ),
  scored AS (
    SELECT k.*, st.state, st.resign_due_by
    FROM kids k
    CROSS JOIN LATERAL church.child_consent_state(k.id, k.household_id) st
  ),
  homes AS (
    SELECT s.household_id,
           jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'state', s.state,
                                        'birth_year', s.birth_year, 'birth_month', s.birth_month,
                                        'grade', s.grade, 'grade_order', s.grade_order)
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
         (SELECT max(r.sent_at) FROM church.kids_consent_reminders r WHERE r.household_id = h.id),
         church.kids_household_family_status(h.id),
         coalesce((
           SELECT jsonb_agg(jsonb_build_object(
                    'id', a.id,
                    'name', coalesce(a.preferred_name, a.first_name) || ' ' || a.last_name)
                  ORDER BY am.is_primary_contact DESC NULLS LAST, a.first_name)
           FROM church.household_members am
           JOIN church.people a ON a.id = am.person_id
           WHERE am.household_id = h.id AND am.end_date IS NULL
             AND NOT a.is_child AND a.is_active AND a.merged_into_person_id IS NULL
         ), '[]'::jsonb)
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
$function$;

REVOKE ALL ON FUNCTION church.kids_consent_roster(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION church.kids_consent_roster(UUID) TO authenticated;


-- 3. Requests and reminders: member and regular-attendee households only,
--    naming only their children under 18, for the Thursday sweep AND for the
--    Remind buttons (any other household named by id is skipped, and counts
--    as nothing sent). Otherwise as 20260322400000.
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
        AND church.kids_consent_under_18(c.birth_year, c.birth_month)
        AND st.state NOT IN ('covered', 'covered_elsewhere')
    ) x ON true
    WHERE hh.organization_id = _organization_id
      AND church.kids_household_family_status(hh.id) IN ('member', 'regular_attendee')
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
