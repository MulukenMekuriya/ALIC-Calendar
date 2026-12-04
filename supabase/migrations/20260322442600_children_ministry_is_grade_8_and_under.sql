-- RELEASE 4 Dec 2026: TRIMMED. This migration now only adds two helpers,
-- church.kids_ministry_fit and church.kids_needs_grade_list. It does NOT replace
-- kids_consent_coverage, kids_consent_roster or kids_queue_consent_reminders:
-- the consent rule on production (20260322441750: children under 18 in a
-- member or regular-attendee household; no birth date still counts) is Mulu's
-- later decision and wins over the Grade-8 rule below (Mulu, 4 Dec 2026).
-- The original comment follows for history.
--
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


NOTIFY pgrst, 'reload schema';
