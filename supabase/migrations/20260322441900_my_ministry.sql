-- My Ministry v1: Home cell / Bible study, and Visitation.
--
-- NOT APPLIED. Validated only against a throwaway local Postgres
-- (supabase/tests/local/my_ministry). Needs Mulu's approval before production.
--
-- Mulu's review, 2 Dec 2026: all eight questions answered and built in here.
-- Same day, church leadership added Youth, True Vine and SMT; their tables are
-- in 20260322442000. care_type below already accepts all five.
--
-- WHO IS ON A TEAM. Nothing new: a person serves in a ministry through
-- church.ministry_assignments (person -> budget.ministries, with a role and
-- dated start/end). What is new is a TAG on the ministry saying which kind of
-- care it does, so the app never has to guess from a ministry's name:
--
--   budget.ministries.care_type = 'home_cell' | 'visitation' | NULL
--
-- Mulu's decision: team MEMBERS have the same rights as team LEADERS, so the
-- role on the assignment does not matter here, only that it is current.
-- Organization admins count as on every team in their branch.
--
-- PRAYER REQUESTS (Mulu's decision): visible to the visitation team, pastors
-- and whoever wrote them; one marked private is pastors + its writer only.
-- "Pastor" is the pastoral_care module grant (20260322441800). It is NOT
-- implied by being an admin (Mulu, 2 Dec: an admin sees private requests only
-- if they also hold Pastoral care). Pastors get the Visitation workspace of
-- their branch even when they are on no visitation team.
--
-- HOME CELLS reuse church.groups / church.group_memberships (already holding
-- "Your groups" on My details). A group belongs to a care ministry through
-- the existing groups.ministry_id; the team manages the groups of their own
-- ministry. Two columns are added: the host, and nothing else. groups.location
-- is the address.

-- ---------------------------------------------------------------------------
-- 1. Tag a ministry with the kind of care it does
-- ---------------------------------------------------------------------------
ALTER TABLE budget.ministries
  ADD COLUMN IF NOT EXISTS care_type TEXT;

ALTER TABLE budget.ministries
  DROP CONSTRAINT IF EXISTS chk_ministries_care_type;
ALTER TABLE budget.ministries
  ADD CONSTRAINT chk_ministries_care_type
  CHECK (care_type IS NULL OR care_type IN
         ('home_cell', 'visitation', 'youth', 'true_vine', 'smt'));

COMMENT ON COLUMN budget.ministries.care_type IS
  'Set by an admin on Administration > Ministries. home_cell, visitation, '
  'youth, true_vine or smt gives the ministry''s current members the My '
  'Ministry workspace. Children Ministry is NOT a care type: it keeps its own '
  'module.';

-- ---------------------------------------------------------------------------
-- 2. Who am I, for this purpose
-- ---------------------------------------------------------------------------

-- The care ministries of a given type I currently serve in (any role).
-- NULL = every care type.
CREATE OR REPLACE FUNCTION church.my_care_ministries(_care_type TEXT)
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT DISTINCT m.id
  FROM church.people p
  JOIN church.ministry_assignments a
    ON a.person_id = p.id AND a.organization_id = p.organization_id
  JOIN budget.ministries m
    ON m.id = a.ministry_id AND m.organization_id = a.organization_id
  WHERE p.profile_id = auth.uid()
    AND p.merged_into_person_id IS NULL
    AND p.is_active
    AND a.start_date <= CURRENT_DATE
    AND (a.end_date IS NULL OR a.end_date >= CURRENT_DATE)
    AND m.is_active
    AND m.care_type IS NOT NULL
    AND (_care_type IS NULL OR m.care_type = _care_type)
$$;

-- On that kind of team in this branch, or an admin of the branch.
CREATE OR REPLACE FUNCTION church.is_care_team(_organization_id UUID, _care_type TEXT)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT EXISTS (SELECT 1 FROM church.my_admin_orgs() o WHERE o = _organization_id)
      OR EXISTS (
           SELECT 1 FROM budget.ministries m
           WHERE m.organization_id = _organization_id
             AND m.id IN (SELECT church.my_care_ministries(_care_type)))
$$;

-- Holds the pastoral_care grant in this branch. Deliberately NOT has_permission_in_org,
-- which treats every admin as holding every grant.
CREATE OR REPLACE FUNCTION church.is_pastor(_organization_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM church.module_grants g
    WHERE g.user_id = auth.uid()
      AND g.organization_id = _organization_id
      AND g.permission = 'pastoral_care')
$$;

-- Branches where I am on any care team or a pastor: these may read the
-- directory (people, households) so they can build rosters and visit lists.
CREATE OR REPLACE FUNCTION church.my_care_orgs()
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT m.organization_id FROM budget.ministries m
   WHERE m.id IN (SELECT church.my_care_ministries(NULL))
  UNION
  SELECT g.organization_id FROM church.module_grants g
   WHERE g.user_id = auth.uid() AND g.permission = 'pastoral_care'
$$;

-- What the My Ministry nav item needs: every care ministry I can open.
-- Admins get every tagged ministry in their branches. Pastors (Mulu, 2 Dec)
-- get every Visitation ministry in their branch, team or not.
CREATE OR REPLACE FUNCTION church.my_care_workspaces()
RETURNS TABLE (ministry_id UUID, organization_id UUID, name TEXT, care_type TEXT)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT m.id, m.organization_id, m.name, m.care_type
  FROM budget.ministries m
  WHERE m.is_active AND m.care_type IS NOT NULL
    AND (m.id IN (SELECT church.my_care_ministries(m.care_type))
         OR m.organization_id IN (SELECT * FROM church.my_admin_orgs())
         OR (m.care_type = 'visitation'
             AND EXISTS (SELECT 1 FROM church.module_grants g
                          WHERE g.user_id = auth.uid()
                            AND g.organization_id = m.organization_id
                            AND g.permission = 'pastoral_care')))
  ORDER BY m.care_type, m.name
$$;

CREATE OR REPLACE FUNCTION church.is_care_ministry(
  _ministry_id UUID, _organization_id UUID, _care_type TEXT)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT EXISTS (SELECT 1 FROM budget.ministries m
                  WHERE m.id = _ministry_id
                    AND m.organization_id = _organization_id
                    AND m.care_type = _care_type)
$$;

-- Which group types each care type runs. Youth classes and True Vine groups
-- are seeded in 20260322442000.
CREATE OR REPLACE FUNCTION church.is_care_group_type(_group_type_id UUID, _care_type TEXT)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM church.group_types t
     WHERE t.id = _group_type_id
       AND t.code = ANY (CASE _care_type
             WHEN 'home_cell' THEN ARRAY['home_cell', 'bible_study']
             WHEN 'youth'     THEN ARRAY['youth_class', 'discipleship_class', 'salvation_class']
             WHEN 'true_vine' THEN ARRAY['true_vine_group', 'bible_study']
             ELSE ARRAY[]::TEXT[] END))
$$;

-- May I create / edit / archive this group, and manage its roster? Only the
-- team of the ministry it belongs to (any role), and only its kind of group.
CREATE OR REPLACE FUNCTION church.can_manage_group(_ministry_id UUID, _group_type_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM budget.ministries m
     WHERE m.id = _ministry_id
       AND m.id IN (SELECT church.my_care_ministries(NULL))
       AND church.is_care_group_type(_group_type_id, m.care_type))
$$;

-- Branches whose home cells and Bible studies I may LOOK at (Mulu, 2 Dec:
-- a home-cell team sees every such group in its branch, not only its own).
CREATE OR REPLACE FUNCTION church.my_home_cell_orgs()
RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT m.organization_id FROM budget.ministries m
   WHERE m.id IN (SELECT church.my_care_ministries('home_cell'))
$$;

GRANT EXECUTE ON FUNCTION church.my_care_ministries(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION church.is_care_team(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION church.is_pastor(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION church.my_care_orgs() TO authenticated;
GRANT EXECUTE ON FUNCTION church.my_care_workspaces() TO authenticated;
GRANT EXECUTE ON FUNCTION church.is_care_ministry(UUID, UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION church.is_care_group_type(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION church.can_manage_group(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION church.my_home_cell_orgs() TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Care teams may read the directory of their branch
-- ---------------------------------------------------------------------------
-- APPROVED (Mulu, 2 Dec, Q3): care teams may look people up in their own
-- branch's directory: name, contact, household. NEVER medical or pickup data,
-- which live in their own tables (person_sensitive, person_emergency_contacts,
-- kids_pickup_authorizations, kids_pickup_restrictions) and are NOT opened
-- here; the tests check that they stay closed.
-- Visitation scope (Q5, approved): every registered person in the branch.
CREATE POLICY "Care teams can view people"
  ON church.people FOR SELECT TO authenticated
  USING (organization_id IN (SELECT * FROM church.my_care_orgs()));
CREATE POLICY "Care teams can view households"
  ON church.households FOR SELECT TO authenticated
  USING (organization_id IN (SELECT * FROM church.my_care_orgs()));
CREATE POLICY "Care teams can view household members"
  ON church.household_members FOR SELECT TO authenticated
  USING (organization_id IN (SELECT * FROM church.my_care_orgs()));
CREATE POLICY "Care teams can view their ministry assignments"
  ON church.ministry_assignments FOR SELECT TO authenticated
  USING (organization_id IN (SELECT * FROM church.my_care_orgs()));

-- ---------------------------------------------------------------------------
-- 4. Home cells: the existing groups, managed by their ministry's team
-- ---------------------------------------------------------------------------
ALTER TABLE church.groups
  ADD COLUMN IF NOT EXISTS host_person_id UUID;
ALTER TABLE church.groups
  DROP CONSTRAINT IF EXISTS fk_groups_host;
-- SET NULL (host_person_id) only: a plain composite SET NULL would also null
-- organization_id, which is NOT NULL.
ALTER TABLE church.groups
  ADD CONSTRAINT fk_groups_host
  FOREIGN KEY (host_person_id, organization_id)
  REFERENCES church.people(id, organization_id)
  ON DELETE SET NULL (host_person_id);

COMMENT ON COLUMN church.groups.host_person_id IS
  'Whose home it meets in. The address is groups.location.';

-- READ: the groups of my own care ministries (home cell, youth, True Vine),
-- plus, for home-cell teams, every home cell / Bible study in the branch.
CREATE POLICY "Care teams can view groups"
  ON church.groups FOR SELECT TO authenticated
  USING (ministry_id IN (SELECT church.my_care_ministries(NULL))
         OR (organization_id IN (SELECT church.my_home_cell_orgs())
             AND church.is_care_group_type(group_type_id, 'home_cell')));

-- WRITE: only the groups of my own ministry, of my ministry's kind.
CREATE POLICY "Care teams can add groups"
  ON church.groups FOR INSERT TO authenticated
  WITH CHECK (church.can_manage_group(ministry_id, group_type_id));

-- Archive = is_active false. No DELETE policy: a group's history stays.
CREATE POLICY "Care teams can edit their groups"
  ON church.groups FOR UPDATE TO authenticated
  USING (church.can_manage_group(ministry_id, group_type_id))
  WITH CHECK (church.can_manage_group(ministry_id, group_type_id));

-- The roster rules look the group up in SECURITY DEFINER helpers, NOT in a
-- subquery on church.groups. church.groups already has "Org members can view
-- groups they belong to" (20260320001100), which reads group_memberships; a
-- roster policy that read church.groups back through RLS made every read of
-- groups fail with 42P17 "infinite recursion detected in policy for relation
-- groups" (found in the local preview, 2 Dec). Same rules, no loop.
CREATE OR REPLACE FUNCTION church.care_can_view_group_roster(_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM church.groups g
     WHERE g.id = _group_id
       AND (g.ministry_id IN (SELECT church.my_care_ministries(NULL))
            OR (g.organization_id IN (SELECT church.my_home_cell_orgs())
                AND church.is_care_group_type(g.group_type_id, 'home_cell'))))
$$;

CREATE OR REPLACE FUNCTION church.care_can_manage_group_roster(_group_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM church.groups g
     WHERE g.id = _group_id
       AND church.can_manage_group(g.ministry_id, g.group_type_id))
$$;
REVOKE ALL ON FUNCTION church.care_can_view_group_roster(UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION church.care_can_manage_group_roster(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION church.care_can_view_group_roster(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION church.care_can_manage_group_roster(UUID) TO authenticated;

CREATE POLICY "Care teams can view rosters"
  ON church.group_memberships FOR SELECT TO authenticated
  USING (church.care_can_view_group_roster(group_id));

CREATE POLICY "Care teams can manage their rosters"
  ON church.group_memberships FOR ALL TO authenticated
  USING (church.care_can_manage_group_roster(group_id))
  WITH CHECK (church.care_can_manage_group_roster(group_id));

-- ---------------------------------------------------------------------------
-- 5. Visitation
-- ---------------------------------------------------------------------------
CREATE TABLE church.visits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  ministry_id UUID NOT NULL,
  person_id UUID,
  household_id UUID,
  visited_on DATE NOT NULL,
  visit_type TEXT NOT NULL,
  notes TEXT,
  follow_up_needed BOOLEAN NOT NULL DEFAULT false,
  follow_up_on DATE,
  follow_up_done_at TIMESTAMPTZ,
  created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_visits_id_org UNIQUE (id, organization_id),
  CONSTRAINT fk_visits_ministry FOREIGN KEY (ministry_id, organization_id)
    REFERENCES budget.ministries(id, organization_id) ON DELETE RESTRICT,
  CONSTRAINT fk_visits_person FOREIGN KEY (person_id, organization_id)
    REFERENCES church.people(id, organization_id) ON DELETE CASCADE,
  CONSTRAINT fk_visits_household FOREIGN KEY (household_id, organization_id)
    REFERENCES church.households(id, organization_id) ON DELETE CASCADE,
  CONSTRAINT chk_visits_target CHECK (person_id IS NOT NULL OR household_id IS NOT NULL),
  CONSTRAINT chk_visits_type CHECK (visit_type IN ('home', 'hospital', 'phone', 'other')),
  CONSTRAINT chk_visits_follow_up CHECK (follow_up_on IS NULL OR follow_up_needed)
);

CREATE TABLE church.visit_visitors (
  visit_id UUID NOT NULL,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  person_id UUID NOT NULL,
  PRIMARY KEY (visit_id, person_id),
  CONSTRAINT fk_visit_visitors_visit FOREIGN KEY (visit_id, organization_id)
    REFERENCES church.visits(id, organization_id) ON DELETE CASCADE,
  CONSTRAINT fk_visit_visitors_person FOREIGN KEY (person_id, organization_id)
    REFERENCES church.people(id, organization_id) ON DELETE CASCADE
);

-- Separate from visits so a private request can be hidden row by row.
CREATE TABLE church.prayer_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  visit_id UUID,
  person_id UUID,
  household_id UUID,
  request TEXT NOT NULL,
  is_private BOOLEAN NOT NULL DEFAULT false,
  answered_at TIMESTAMPTZ,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_prayer_requests_visit FOREIGN KEY (visit_id, organization_id)
    REFERENCES church.visits(id, organization_id) ON DELETE CASCADE,
  CONSTRAINT fk_prayer_requests_person FOREIGN KEY (person_id, organization_id)
    REFERENCES church.people(id, organization_id) ON DELETE CASCADE,
  CONSTRAINT fk_prayer_requests_household FOREIGN KEY (household_id, organization_id)
    REFERENCES church.households(id, organization_id) ON DELETE CASCADE,
  CONSTRAINT chk_prayer_requests_target
    CHECK (visit_id IS NOT NULL OR person_id IS NOT NULL OR household_id IS NOT NULL),
  CONSTRAINT chk_prayer_requests_text CHECK (btrim(request) <> '')
);

-- Who should visit whom, and by when. Status is DERIVED (see the view below),
-- never stored, so "overdue" cannot go stale.
CREATE TABLE church.visit_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  ministry_id UUID NOT NULL,
  person_id UUID,
  household_id UUID,
  -- on: a single day. between: window_start..window_end.
  -- week / month: the calendar week / month containing window_start.
  window_kind TEXT NOT NULL DEFAULT 'between',
  window_start DATE NOT NULL,
  window_end DATE NOT NULL,
  scheduled_on DATE,
  note TEXT,
  visit_id UUID,
  cancelled_at TIMESTAMPTZ,
  cancelled_reason TEXT,
  created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_visit_assignments_id_org UNIQUE (id, organization_id),
  CONSTRAINT fk_visit_assignments_ministry FOREIGN KEY (ministry_id, organization_id)
    REFERENCES budget.ministries(id, organization_id) ON DELETE RESTRICT,
  CONSTRAINT fk_visit_assignments_person FOREIGN KEY (person_id, organization_id)
    REFERENCES church.people(id, organization_id) ON DELETE CASCADE,
  CONSTRAINT fk_visit_assignments_household FOREIGN KEY (household_id, organization_id)
    REFERENCES church.households(id, organization_id) ON DELETE CASCADE,
  CONSTRAINT fk_visit_assignments_visit FOREIGN KEY (visit_id, organization_id)
    REFERENCES church.visits(id, organization_id) ON DELETE SET NULL (visit_id),
  CONSTRAINT chk_visit_assignments_target CHECK (person_id IS NOT NULL OR household_id IS NOT NULL),
  CONSTRAINT chk_visit_assignments_kind CHECK (window_kind IN ('on', 'between', 'week', 'month')),
  CONSTRAINT chk_visit_assignments_window CHECK (window_end >= window_start),
  CONSTRAINT chk_visit_assignments_on CHECK (window_kind <> 'on' OR window_end = window_start)
);

CREATE TABLE church.visit_assignment_visitors (
  assignment_id UUID NOT NULL,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  person_id UUID NOT NULL,
  PRIMARY KEY (assignment_id, person_id),
  CONSTRAINT fk_vav_assignment FOREIGN KEY (assignment_id, organization_id)
    REFERENCES church.visit_assignments(id, organization_id) ON DELETE CASCADE,
  CONSTRAINT fk_vav_person FOREIGN KEY (person_id, organization_id)
    REFERENCES church.people(id, organization_id) ON DELETE CASCADE
);

CREATE INDEX idx_visits_org_date ON church.visits(organization_id, visited_on DESC);
CREATE INDEX idx_visits_person ON church.visits(person_id) WHERE person_id IS NOT NULL;
CREATE INDEX idx_visits_household ON church.visits(household_id) WHERE household_id IS NOT NULL;
CREATE INDEX idx_visits_follow_up ON church.visits(organization_id, follow_up_on)
  WHERE follow_up_needed AND follow_up_done_at IS NULL;
CREATE INDEX idx_visit_visitors_person ON church.visit_visitors(person_id);
CREATE INDEX idx_prayer_requests_visit ON church.prayer_requests(visit_id);
CREATE INDEX idx_visit_assignments_open ON church.visit_assignments(organization_id, window_end)
  WHERE visit_id IS NULL AND cancelled_at IS NULL;
CREATE INDEX idx_visit_assignments_household ON church.visit_assignments(household_id)
  WHERE household_id IS NOT NULL;
CREATE INDEX idx_visit_assignments_person ON church.visit_assignments(person_id)
  WHERE person_id IS NOT NULL;
CREATE INDEX idx_vav_person ON church.visit_assignment_visitors(person_id);

DO $t$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['visits', 'prayer_requests', 'visit_assignments'] LOOP
    EXECUTE format(
      'CREATE TRIGGER update_church_%s_updated_at
         BEFORE UPDATE ON church.%I
         FOR EACH ROW EXECUTE FUNCTION church.update_updated_at_column()', t, t);
  END LOOP;
END
$t$;

-- Status of an assignment, worked out at read time.
-- security_invoker: the caller's RLS on visit_assignments applies.
CREATE VIEW church.visit_assignment_status
WITH (security_invoker = true) AS
SELECT a.*,
  CASE
    WHEN a.cancelled_at IS NOT NULL THEN 'cancelled'
    WHEN a.visit_id IS NOT NULL THEN 'visited'
    WHEN a.window_end < CURRENT_DATE THEN 'overdue'
    WHEN a.scheduled_on IS NOT NULL THEN 'scheduled'
    WHEN EXISTS (SELECT 1 FROM church.visit_assignment_visitors v
                  WHERE v.assignment_id = a.id) THEN 'assigned'
    ELSE 'unassigned'
  END AS status
FROM church.visit_assignments a;

-- The coverage board (Mulu, 2 Dec): EVERYONE in scope, one row per person,
-- single people and families alike. A person carries their household (their
-- current primary one) so the board can show them under it; someone with no
-- household has nulls there and shows on their own.
--
-- Covered by: a visit to the person, or a visit to their household.
-- Open assignments: on the person, or on their household. More than one open
-- = the duplicate warning (warned, not blocked: Mulu, 2 Dec).
--
-- Scope (open question 5): every active, unmerged person in the branch,
-- children included (is_child is a column, so the board can hide them).
CREATE VIEW church.visitation_coverage
WITH (security_invoker = true) AS
SELECT
  p.id AS person_id,
  p.organization_id,
  p.first_name,
  p.last_name,
  p.is_child,
  p.membership_status_id,
  hh.household_id,
  hh.household_name,
  hh.city,
  hh.postal_code,
  lv.visit_id AS last_visit_id,
  lv.visited_on AS last_visited_on,
  lv.visit_type AS last_visit_type,
  lv.visited_by AS last_visited_by,
  oa.id AS open_assignment_id,
  oa.status AS open_assignment_status,
  oa.window_start AS open_window_start,
  oa.window_end AS open_window_end,
  (SELECT count(*) FROM church.visit_assignments a2
    WHERE a2.organization_id = p.organization_id
      AND a2.visit_id IS NULL AND a2.cancelled_at IS NULL
      AND (a2.person_id = p.id
           OR (hh.household_id IS NOT NULL AND a2.household_id = hh.household_id)))
    AS open_assignment_count
FROM church.people p
LEFT JOIN LATERAL (
  SELECT h.id AS household_id, h.name AS household_name, h.city, h.postal_code
  FROM church.household_members hm
  JOIN church.households h ON h.id = hm.household_id AND h.is_active
  WHERE hm.person_id = p.id AND hm.end_date IS NULL
  ORDER BY hm.is_primary_household DESC, hm.start_date DESC
  LIMIT 1
) hh ON true
LEFT JOIN LATERAL (
  SELECT v.id AS visit_id, v.visited_on, v.visit_type,
         (SELECT string_agg(vp.first_name || ' ' || vp.last_name, ', '
                            ORDER BY vp.last_name, vp.first_name)
            FROM church.visit_visitors vv
            JOIN church.people vp ON vp.id = vv.person_id
           WHERE vv.visit_id = v.id) AS visited_by
  FROM church.visits v
  WHERE v.organization_id = p.organization_id
    AND (v.person_id = p.id
         OR (hh.household_id IS NOT NULL AND v.household_id = hh.household_id))
  ORDER BY v.visited_on DESC, v.created_at DESC
  LIMIT 1
) lv ON true
LEFT JOIN LATERAL (
  SELECT s.id, s.status, s.window_start, s.window_end
  FROM church.visit_assignment_status s
  WHERE s.organization_id = p.organization_id
    AND s.status NOT IN ('visited', 'cancelled')
    AND (s.person_id = p.id
         OR (hh.household_id IS NOT NULL AND s.household_id = hh.household_id))
  ORDER BY s.window_end
  LIMIT 1
) oa ON true
WHERE p.is_active AND p.merged_into_person_id IS NULL;

-- Log a visit in one call: the visit, who went, an optional prayer request,
-- and close the assignment it answers. SECURITY INVOKER, so RLS decides.
--
-- Closing: the assignment named in the payload, or, when none is named, every
-- open assignment for the same household / person in the same ministry. A
-- family that has been visited is covered, whoever was meant to go.
CREATE OR REPLACE FUNCTION church.log_visit(_payload JSONB)
RETURNS UUID
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = church, public
AS $$
DECLARE
  _visit church.visits%ROWTYPE;
  _visitor UUID;
  _assignment UUID := nullif(_payload->>'assignment_id', '')::UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;

  INSERT INTO church.visits (
    organization_id, ministry_id, person_id, household_id, visited_on,
    visit_type, notes, follow_up_needed, follow_up_on, created_by_name)
  VALUES (
    (_payload->>'organization_id')::UUID,
    (_payload->>'ministry_id')::UUID,
    nullif(_payload->>'person_id', '')::UUID,
    nullif(_payload->>'household_id', '')::UUID,
    coalesce((_payload->>'visited_on')::DATE, CURRENT_DATE),
    _payload->>'visit_type',
    nullif(btrim(_payload->>'notes'), ''),
    coalesce((_payload->>'follow_up_needed')::BOOLEAN, false),
    nullif(_payload->>'follow_up_on', '')::DATE,
    _payload->>'created_by_name')
  RETURNING * INTO _visit;

  FOR _visitor IN
    SELECT (jsonb_array_elements_text(coalesce(_payload->'visitor_ids', '[]'::jsonb)))::UUID
  LOOP
    INSERT INTO church.visit_visitors (visit_id, organization_id, person_id)
    VALUES (_visit.id, _visit.organization_id, _visitor)
    ON CONFLICT DO NOTHING;
  END LOOP;

  IF coalesce(btrim(_payload->>'prayer_request'), '') <> '' THEN
    INSERT INTO church.prayer_requests (
      organization_id, visit_id, person_id, household_id, request, is_private,
      created_by_name)
    VALUES (
      _visit.organization_id, _visit.id, _visit.person_id, _visit.household_id,
      btrim(_payload->>'prayer_request'),
      coalesce((_payload->>'prayer_private')::BOOLEAN, false),
      _payload->>'created_by_name');
  END IF;

  UPDATE church.visit_assignments a
     SET visit_id = _visit.id
   WHERE a.organization_id = _visit.organization_id
     AND a.visit_id IS NULL AND a.cancelled_at IS NULL
     AND (a.id = _assignment
          OR (_assignment IS NULL
              AND a.ministry_id = _visit.ministry_id
              AND ((_visit.household_id IS NOT NULL AND a.household_id = _visit.household_id)
                   OR (_visit.person_id IS NOT NULL AND a.person_id = _visit.person_id))));

  RETURN _visit.id;
END;
$$;
GRANT EXECUTE ON FUNCTION church.log_visit(JSONB) TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Row-level security for visitation
-- ---------------------------------------------------------------------------
-- Visits, who went, and assignments: the visitation team (members = leaders),
-- admins (through is_care_team) and pastors. Visit notes live on the visit
-- row, so they follow the same rule. Deleting is for admins; everyone else
-- cancels an assignment or edits a visit.
ALTER TABLE church.visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE church.visit_visitors ENABLE ROW LEVEL SECURITY;
ALTER TABLE church.prayer_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE church.visit_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE church.visit_assignment_visitors ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Visitation can view visits" ON church.visits
  FOR SELECT TO authenticated
  USING (church.is_care_team(organization_id, 'visitation')
         OR church.is_pastor(organization_id)
         OR created_by = auth.uid());
CREATE POLICY "Visitation can log visits" ON church.visits
  FOR INSERT TO authenticated
  WITH CHECK ((church.is_care_team(organization_id, 'visitation')
               OR church.is_pastor(organization_id))
              AND church.is_care_ministry(ministry_id, organization_id, 'visitation')
              AND created_by = auth.uid());
CREATE POLICY "Visitation can edit visits" ON church.visits
  FOR UPDATE TO authenticated
  USING (church.is_care_team(organization_id, 'visitation')
         OR church.is_pastor(organization_id))
  WITH CHECK ((church.is_care_team(organization_id, 'visitation')
               OR church.is_pastor(organization_id))
              AND church.is_care_ministry(ministry_id, organization_id, 'visitation'));
CREATE POLICY "Admins can delete visits" ON church.visits
  FOR DELETE TO authenticated
  USING (organization_id IN (SELECT * FROM church.my_admin_orgs()));

CREATE POLICY "Visitation can manage who went" ON church.visit_visitors
  FOR ALL TO authenticated
  USING (church.is_care_team(organization_id, 'visitation')
         OR church.is_pastor(organization_id))
  WITH CHECK (church.is_care_team(organization_id, 'visitation')
              OR church.is_pastor(organization_id));

CREATE POLICY "Visitation can view assignments" ON church.visit_assignments
  FOR SELECT TO authenticated
  USING (church.is_care_team(organization_id, 'visitation')
         OR church.is_pastor(organization_id));
CREATE POLICY "Visitation can add assignments" ON church.visit_assignments
  FOR INSERT TO authenticated
  WITH CHECK ((church.is_care_team(organization_id, 'visitation')
               OR church.is_pastor(organization_id))
              AND church.is_care_ministry(ministry_id, organization_id, 'visitation'));
CREATE POLICY "Visitation can edit assignments" ON church.visit_assignments
  FOR UPDATE TO authenticated
  USING (church.is_care_team(organization_id, 'visitation')
         OR church.is_pastor(organization_id))
  WITH CHECK ((church.is_care_team(organization_id, 'visitation')
               OR church.is_pastor(organization_id))
              AND church.is_care_ministry(ministry_id, organization_id, 'visitation'));
CREATE POLICY "Admins can delete assignments" ON church.visit_assignments
  FOR DELETE TO authenticated
  USING (organization_id IN (SELECT * FROM church.my_admin_orgs()));

CREATE POLICY "Visitation can manage assigned visitors" ON church.visit_assignment_visitors
  FOR ALL TO authenticated
  USING (church.is_care_team(organization_id, 'visitation')
         OR church.is_pastor(organization_id))
  WITH CHECK (church.is_care_team(organization_id, 'visitation')
              OR church.is_pastor(organization_id));

-- Prayer requests (Mulu's rule): the writer always; pastors always; the
-- visitation team (and admins) unless it is marked private.
CREATE POLICY "Prayer requests are seen by those allowed" ON church.prayer_requests
  FOR SELECT TO authenticated
  USING (created_by = auth.uid()
         OR church.is_pastor(organization_id)
         OR (NOT is_private AND church.is_care_team(organization_id, 'visitation')));
CREATE POLICY "Visitation and pastors can write prayer requests" ON church.prayer_requests
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid()
              AND (church.is_care_team(organization_id, 'visitation')
                   OR church.is_pastor(organization_id)));
-- Only the writer or a pastor may edit, and the writer stays the writer.
CREATE POLICY "Writer or pastor can edit a prayer request" ON church.prayer_requests
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid() OR church.is_pastor(organization_id))
  WITH CHECK (created_by = auth.uid() OR church.is_pastor(organization_id));
CREATE POLICY "Writer or pastor can delete a prayer request" ON church.prayer_requests
  FOR DELETE TO authenticated
  USING (created_by = auth.uid() OR church.is_pastor(organization_id));

-- A prayer request's writer can never be changed (a pastor editing it must
-- not be able to move it to someone else's name, or take it over).
CREATE OR REPLACE FUNCTION church.prayer_request_keeps_its_writer()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.created_by IS DISTINCT FROM OLD.created_by THEN
    RAISE EXCEPTION 'prayer_request_writer_is_fixed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER prayer_request_keeps_its_writer
  BEFORE UPDATE ON church.prayer_requests
  FOR EACH ROW EXECUTE FUNCTION church.prayer_request_keeps_its_writer();

GRANT SELECT, INSERT, UPDATE, DELETE ON
  church.visits, church.visit_visitors, church.prayer_requests,
  church.visit_assignments, church.visit_assignment_visitors
  TO authenticated, service_role;
GRANT SELECT ON church.visit_assignment_status, church.visitation_coverage
  TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 7. The visitation team keeps the directory up to date (Mulu, 2 Dec, Q8)
-- ---------------------------------------------------------------------------
-- The visitation team is also cleaning up the member database, so edits go
-- through the SAME functions the member forms already use (same validation,
-- same fields), with the gate widened, and every change is kept:
--
--   people     church.update_person_details  -> people_history, one row per
--              field (who, when, old, new), action 'visitation_update'.
--              Member-editable fields only; archiving, is_child, member
--              number and school grade still need members_admin.
--   household  church.update_my_household (name, address, phone) -> NEW
--              church.household_history, written by a trigger so every path
--              that changes a household is recorded, not just this one.
--   children   church.add_child_to_household, everything registration does,
--              except medical details (the family's or the office's to give).
--
-- NOT included: moving people between households. A household's adults may
-- collect its children at the check-in desk, so that stays with the office.
--
-- The three functions below are generated from their current definitions
-- (20260322020000, 20260322080000, 20260322170000); the only changes are the
-- permission check and the history wording, marked "My Ministry".

-- Visitation team (members = leaders) or pastor in this branch. Admins are in
-- is_care_team already.
CREATE OR REPLACE FUNCTION church.can_care_edit(_organization_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT church.is_care_team(_organization_id, 'visitation')
      OR church.is_pastor(_organization_id)
$$;
GRANT EXECUTE ON FUNCTION church.can_care_edit(UUID) TO authenticated;

CREATE TABLE church.household_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  household_id UUID NOT NULL REFERENCES church.households(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  field_name TEXT,
  old_value TEXT,
  new_value TEXT,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_household_history_household
  ON church.household_history(household_id, created_at DESC);

-- One row per changed column, whoever changed it and however.
CREATE OR REPLACE FUNCTION church.record_household_change()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = church, public
AS $$
DECLARE
  _actor TEXT := coalesce(
    (SELECT full_name FROM public.profiles WHERE id = auth.uid()),
    (SELECT email FROM public.profiles WHERE id = auth.uid()),
    CASE WHEN auth.uid() IS NULL THEN 'System' ELSE 'Unknown' END);
BEGIN
  INSERT INTO church.household_history (
    organization_id, household_id, action, field_name, old_value, new_value,
    actor_id, actor_name, notes)
  SELECT NEW.organization_id, NEW.id, 'update', k,
         to_jsonb(OLD) ->> k, to_jsonb(NEW) ->> k,
         auth.uid(), _actor,
         NULLIF(current_setting('church.edit_source', true), '')
    FROM jsonb_object_keys(to_jsonb(NEW)) AS k
   WHERE k NOT IN ('updated_at', 'created_at')
     AND (to_jsonb(OLD) ->> k) IS DISTINCT FROM (to_jsonb(NEW) ->> k);
  RETURN NEW;
END;
$$;
CREATE TRIGGER record_household_change
  AFTER UPDATE ON church.households
  FOR EACH ROW EXECUTE FUNCTION church.record_household_change();

ALTER TABLE church.household_history ENABLE ROW LEVEL SECURITY;
-- Same readers as people_history (20260322060000), plus whoever may now edit:
-- the visitation team and pastors, so they can see what has been changed.
CREATE POLICY "Authorized users can view household history"
  ON church.household_history FOR SELECT TO authenticated
  USING (organization_id IN (SELECT * FROM church.my_orgs_with_any(
           ARRAY['members_admin','members_viewer','leadership_viewer']::church.module_permission[]))
         OR church.can_care_edit(organization_id));
-- Written only by the trigger; nobody inserts, edits or deletes it directly.
GRANT SELECT ON church.household_history TO authenticated;
GRANT ALL ON church.household_history TO service_role;

-- The visitation team and pastors may read people_history too, to see what
-- they and others have changed while cleaning up.
CREATE POLICY "Visitation can view people history"
  ON church.people_history FOR SELECT TO authenticated
  USING (church.can_care_edit(organization_id));

CREATE OR REPLACE FUNCTION church.update_person_details(
  _person_id UUID,
  _patch     JSONB
)
RETURNS church.people
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  p        church.people%ROWTYPE;
  _before  church.people%ROWTYPE;
  _is_self BOOLEAN;
  _is_admin BOOLEAN;
  _is_care BOOLEAN;
  _actor   TEXT;
  _bad     TEXT[];

  -- Everything a member may set on their own record.
  _open TEXT[] := ARRAY[
    'first_name', 'middle_name', 'last_name', 'preferred_name', 'amharic_name',
    'birth_year', 'birth_month', 'gender', 'marital_status',
    'email', 'phone', 'membership_status_id', 'member_since',
    'accepted_lord_year', 'accepted_lord_month', 'accepted_lord_is_approximate',
    'notes'];
  -- Everything that additionally requires the members module.
  _admin_only TEXT[] := ARRAY[
    'is_active', 'inactive_reason', 'is_child', 'member_number',
    'school_grade_id'];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO _before FROM church.people
   WHERE id = _person_id AND merged_into_person_id IS NULL;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'person_not_found';
  END IF;

  -- coalesce, NOT a bare comparison. Most member records have no profile_id at
  -- all — 40 of the imported 582, and every child — so `profile_id = auth.uid()`
  -- evaluates to NULL rather than false, and `IF NOT (NULL OR false)` is NULL,
  -- which does not fire. Without this, any signed-in member could edit any
  -- person who has no login. Caught by the permission test, not by reading.
  _is_self  := coalesce(_before.profile_id = auth.uid(), false);
  _is_admin := coalesce(church.has_permission_in_org(
                 _before.organization_id,
                 ARRAY['members_admin', 'members_import']::church.module_permission[]), false);

  -- My Ministry: the visitation team and pastors may edit anyone in their
  -- branch, the member-editable fields only (the _admin_only list below still
  -- needs members_admin). Every change is written to people_history.
  _is_care  := coalesce(church.can_care_edit(_before.organization_id), false);

  IF NOT (_is_self OR _is_admin OR _is_care) THEN
    RAISE EXCEPTION 'not_your_record' USING ERRCODE = '42501';
  END IF;

  -- Refuse the whole patch rather than silently dropping the parts the caller
  -- may not set. A form that quietly discards half its fields teaches people
  -- the save button lies.
  SELECT array_agg(k) INTO _bad
    FROM jsonb_object_keys(_patch) AS k
   WHERE NOT (k = ANY(_open) OR (k = ANY(_admin_only) AND _is_admin));
  IF _bad IS NOT NULL THEN
    IF EXISTS (SELECT 1 FROM unnest(_bad) b WHERE b = ANY(_admin_only)) THEN
      RAISE EXCEPTION 'requires_members_admin: %', array_to_string(_bad, ', ')
        USING ERRCODE = '42501';
    END IF;
    RAISE EXCEPTION 'unknown_field: %', array_to_string(_bad, ', ');
  END IF;

  -- ---------------------------------------------------------------- validate
  IF _patch ? 'email' AND coalesce(btrim(_patch->>'email'), '') <> ''
     AND btrim(_patch->>'email') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'invalid_email';
  END IF;

  IF _patch ? 'first_name' AND coalesce(btrim(_patch->>'first_name'), '') = '' THEN
    RAISE EXCEPTION 'first_name_required';
  END IF;
  IF _patch ? 'last_name' AND coalesce(btrim(_patch->>'last_name'), '') = '' THEN
    RAISE EXCEPTION 'last_name_required';
  END IF;

  IF _patch ? 'membership_status_id'
     AND NULLIF(btrim(coalesce(_patch->>'membership_status_id', '')), '') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1 FROM church.membership_statuses ms
        WHERE ms.id = (_patch->>'membership_status_id')::UUID
          AND ms.organization_id = _before.organization_id) THEN
    RAISE EXCEPTION 'status_belongs_to_another_branch';
  END IF;

  -- ------------------------------------------------------------------- apply
  -- COALESCE on the jsonb operator, not on the column: `_patch ? key` is what
  -- decides whether a field is touched, so an explicit null clears and an
  -- absent key does not.
  UPDATE church.people SET
    first_name = CASE WHEN _patch ? 'first_name'
                      THEN btrim(_patch->>'first_name') ELSE first_name END,
    middle_name = CASE WHEN _patch ? 'middle_name'
                      THEN NULLIF(btrim(coalesce(_patch->>'middle_name','')),'') ELSE middle_name END,
    last_name = CASE WHEN _patch ? 'last_name'
                      THEN btrim(_patch->>'last_name') ELSE last_name END,
    preferred_name = CASE WHEN _patch ? 'preferred_name'
                      THEN NULLIF(btrim(coalesce(_patch->>'preferred_name','')),'') ELSE preferred_name END,
    amharic_name = CASE WHEN _patch ? 'amharic_name'
                      THEN NULLIF(btrim(coalesce(_patch->>'amharic_name','')),'') ELSE amharic_name END,
    birth_year = CASE WHEN _patch ? 'birth_year'
                      THEN NULLIF(_patch->>'birth_year','')::SMALLINT ELSE birth_year END,
    birth_month = CASE WHEN _patch ? 'birth_month'
                      THEN NULLIF(_patch->>'birth_month','')::SMALLINT ELSE birth_month END,
    gender = CASE WHEN _patch ? 'gender'
                      THEN NULLIF(btrim(coalesce(_patch->>'gender','')),'') ELSE gender END,
    marital_status = CASE WHEN _patch ? 'marital_status'
                      THEN NULLIF(btrim(coalesce(_patch->>'marital_status','')),'') ELSE marital_status END,
    email = CASE WHEN _patch ? 'email'
                      THEN NULLIF(btrim(coalesce(_patch->>'email','')),'') ELSE email END,
    phone = CASE WHEN _patch ? 'phone'
                      THEN NULLIF(btrim(coalesce(_patch->>'phone','')),'') ELSE phone END,
    membership_status_id = CASE WHEN _patch ? 'membership_status_id'
                      THEN NULLIF(_patch->>'membership_status_id','')::UUID ELSE membership_status_id END,
    member_since = CASE WHEN _patch ? 'member_since'
                      THEN NULLIF(_patch->>'member_since','')::DATE ELSE member_since END,
    accepted_lord_year = CASE WHEN _patch ? 'accepted_lord_year'
                      THEN NULLIF(_patch->>'accepted_lord_year','')::SMALLINT ELSE accepted_lord_year END,
    accepted_lord_month = CASE WHEN _patch ? 'accepted_lord_month'
                      THEN NULLIF(_patch->>'accepted_lord_month','')::SMALLINT ELSE accepted_lord_month END,
    accepted_lord_is_approximate = CASE WHEN _patch ? 'accepted_lord_is_approximate'
                      THEN coalesce((_patch->>'accepted_lord_is_approximate')::BOOLEAN, false)
                      ELSE accepted_lord_is_approximate END,
    notes = CASE WHEN _patch ? 'notes'
                      THEN NULLIF(btrim(coalesce(_patch->>'notes','')),'') ELSE notes END,
    -- admin-only from here
    is_active = CASE WHEN _patch ? 'is_active'
                      THEN coalesce((_patch->>'is_active')::BOOLEAN, true) ELSE is_active END,
    inactive_reason = CASE WHEN _patch ? 'inactive_reason'
                      THEN NULLIF(btrim(coalesce(_patch->>'inactive_reason','')),'') ELSE inactive_reason END,
    is_child = CASE WHEN _patch ? 'is_child'
                      THEN coalesce((_patch->>'is_child')::BOOLEAN, false) ELSE is_child END,
    member_number = CASE WHEN _patch ? 'member_number'
                      THEN NULLIF(btrim(coalesce(_patch->>'member_number','')),'') ELSE member_number END,
    school_grade_id = CASE WHEN _patch ? 'school_grade_id'
                      THEN NULLIF(_patch->>'school_grade_id','')::UUID ELSE school_grade_id END,
    updated_at = now()
  WHERE id = _person_id
  RETURNING * INTO p;

  -- ----------------------------------------------------------------- history
  -- One row per field that actually changed, so the office can see what moved
  -- rather than "somebody saved this record".
  _actor := coalesce(
    (SELECT full_name FROM public.profiles WHERE id = auth.uid()),
    (SELECT email FROM public.profiles WHERE id = auth.uid()),
    'Unknown');

  INSERT INTO church.people_history (
    organization_id, person_id, action, field_name, old_value, new_value,
    actor_id, actor_name, notes)
  SELECT p.organization_id, p.id,
         CASE WHEN _is_admin THEN 'admin_update'
              WHEN _is_self  THEN 'self_update'
              ELSE 'visitation_update' END,
         d.field, d.old_value, d.new_value,
         auth.uid(), _actor,
         CASE WHEN _is_admin THEN 'Updated by an administrator'
              WHEN _is_self  THEN 'Updated by the member on their own record'
              ELSE 'Updated by the visitation team' END
    FROM church.person_field_diff(_before, p, _patch) d
   WHERE d.old_value IS DISTINCT FROM d.new_value;

  RETURN p;
END;
$$;


CREATE OR REPLACE FUNCTION church.update_my_household(
  _household_id UUID,
  _patch JSONB
)
RETURNS church.households
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public
AS $$
DECLARE
  h church.households%ROWTYPE;
  _bad TEXT[];
  _allowed TEXT[] := ARRAY[
    'name', 'address_line1', 'address_line2',
    'city', 'state', 'postal_code', 'primary_phone'];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO h FROM church.households WHERE id = _household_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'household_not_found';
  END IF;

  -- The office keeps its existing path through RLS; this is the member one.
  -- My Ministry adds the visitation team and pastors of the branch.
  IF church.has_permission_in_org(
       h.organization_id, ARRAY['members_admin']::church.module_permission[]) THEN
    PERFORM set_config('church.edit_source', 'Updated by an administrator', true);
  ELSIF church.i_am_an_adult_of(_household_id) THEN
    PERFORM set_config('church.edit_source', 'Updated by an adult of the household', true);
  ELSIF church.can_care_edit(h.organization_id) THEN
    PERFORM set_config('church.edit_source', 'Updated by the visitation team', true);
  ELSE
    RAISE EXCEPTION 'not_your_household' USING ERRCODE = '42501';
  END IF;

  SELECT array_agg(k) INTO _bad
    FROM jsonb_object_keys(_patch) AS k
   WHERE NOT (k = ANY(_allowed));
  IF _bad IS NOT NULL THEN
    RAISE EXCEPTION 'unknown_field: %', array_to_string(_bad, ', ');
  END IF;

  IF _patch ? 'name' AND coalesce(btrim(_patch->>'name'), '') = '' THEN
    RAISE EXCEPTION 'household_name_required';
  END IF;

  UPDATE church.households SET
    name = CASE WHEN _patch ? 'name'
                THEN btrim(_patch->>'name') ELSE name END,
    address_line1 = CASE WHEN _patch ? 'address_line1'
                THEN NULLIF(btrim(coalesce(_patch->>'address_line1','')),'') ELSE address_line1 END,
    address_line2 = CASE WHEN _patch ? 'address_line2'
                THEN NULLIF(btrim(coalesce(_patch->>'address_line2','')),'') ELSE address_line2 END,
    city = CASE WHEN _patch ? 'city'
                THEN NULLIF(btrim(coalesce(_patch->>'city','')),'') ELSE city END,
    state = CASE WHEN _patch ? 'state'
                THEN NULLIF(btrim(coalesce(_patch->>'state','')),'') ELSE state END,
    postal_code = CASE WHEN _patch ? 'postal_code'
                THEN NULLIF(btrim(coalesce(_patch->>'postal_code','')),'') ELSE postal_code END,
    primary_phone = CASE WHEN _patch ? 'primary_phone'
                THEN NULLIF(btrim(coalesce(_patch->>'primary_phone','')),'') ELSE primary_phone END,
    updated_at = now()
  WHERE id = _household_id
  RETURNING * INTO h;

  RETURN h;
END;
$$;


CREATE OR REPLACE FUNCTION church.add_child_to_household(
  _household_id UUID,
  _child JSONB
)
RETURNS UUID
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  _org UUID;
  _actor TEXT;
  _child_id UUID;
  _parent_type UUID;
  _adult RECORD;
  _surname TEXT;
  _adults INTEGER := 0;
  _care_only BOOLEAN := false;
BEGIN
  SELECT h.organization_id INTO _org
  FROM church.households h WHERE h.id = _household_id;
  IF _org IS NULL THEN RAISE EXCEPTION 'household_not_found'; END IF;

  IF NOT (church.has_permission_in_org(
            _org, ARRAY['members_admin']::church.module_permission[])
          OR church.i_am_an_adult_of(_household_id)) THEN
    -- My Ministry: the visitation team and pastors may add a child to a
    -- family, but not the child's medical details. Those are the family's to
    -- give (and sign for), or the office's.
    IF NOT church.can_care_edit(_org) THEN
      RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
    END IF;
    _care_only := true;
    IF _child ?| ARRAY['allergies', 'allergy_severity', 'allergy_label_short',
                       'medications', 'special_needs', 'medical_notes'] THEN
      RAISE EXCEPTION 'medical_details_are_for_the_family_or_the_office'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  IF coalesce(btrim(_child->>'first_name'), '') = '' THEN
    RAISE EXCEPTION 'first_name_required';
  END IF;

  _actor := coalesce(
    (SELECT full_name FROM public.profiles WHERE id = auth.uid()), 'Administrator');

  SELECT id INTO _parent_type FROM church.relationship_types
   WHERE organization_id = _org AND code = 'parent';

  SELECT p.last_name INTO _surname
  FROM church.household_members hm
  JOIN church.people p ON p.id = hm.person_id
  WHERE hm.household_id = _household_id AND hm.end_date IS NULL
    AND NOT p.is_child
  ORDER BY hm.is_primary_contact DESC
  LIMIT 1;

  _child_id := church.insert_person_from_json(
    _org,
    _child || jsonb_build_object(
      'last_name',
      coalesce(NULLIF(btrim(coalesce(_child->>'last_name', '')), ''),
               _surname, 'Unknown')),
    true, _actor);

  PERFORM church.set_child_sensitive_from_json(_child_id, _org, _child, _actor);

  INSERT INTO church.household_members
    (organization_id, household_id, person_id, household_role, is_primary_household)
  VALUES (_org, _household_id, _child_id, 'child', true);

  FOR _adult IN
    SELECT p.id
    FROM church.household_members hm
    JOIN church.people p ON p.id = hm.person_id
    WHERE hm.household_id = _household_id
      AND hm.end_date IS NULL
      AND NOT p.is_child
      AND p.is_active
  LOOP
    _adults := _adults + 1;

    INSERT INTO church.person_relationships
      (organization_id, person_id, related_person_id, relationship_type_id)
    VALUES (_org, _adult.id, _child_id, _parent_type)
    ON CONFLICT (person_id, related_person_id, relationship_type_id) DO NOTHING;

    INSERT INTO church.kids_pickup_authorizations
      (organization_id, child_person_id, authorized_person_id,
       relationship_note, created_by, created_by_name)
    VALUES (_org, _child_id, _adult.id, 'Parent', auth.uid(), _actor)
    ON CONFLICT (child_person_id, authorized_person_id) DO NOTHING;
  END LOOP;

  -- THE ONE ADDITION. Written to the child's own history, which is where the
  -- office already looks to see how a record came to be the way it is.
  IF _adults = 0 THEN
    INSERT INTO church.people_history
      (organization_id, person_id, action, actor_id, actor_name, notes)
    VALUES (_org, _child_id, 'created', auth.uid(), _actor,
            'Added to a family with no adult on it, so no parent and nobody '
            'authorised to collect them was recorded. The check-in desk can '
            'find this child by their own name only.');
  END IF;

  IF _care_only THEN
    INSERT INTO church.people_history
      (organization_id, person_id, action, actor_id, actor_name, notes)
    VALUES (_org, _child_id, 'visitation_update', auth.uid(), _actor,
            'Added to this family by the visitation team.');
  END IF;

  RETURN _child_id;
END;
$$;


NOTIFY pgrst, 'reload schema';
