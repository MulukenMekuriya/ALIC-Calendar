-- NEGATIVE CONTROL ONLY: church.kids_consent_coverage exactly as production ran it before
-- 20260322441750 (pg_get_functiondef, 3 Dec 2026). See run-local.sh --negative-coverage.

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
        AND s.revoked_at IS NULL AND s.reviewed_at IS NULL);
END;
$function$
;
