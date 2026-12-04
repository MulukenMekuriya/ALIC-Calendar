-- My Ministry, part 2: Youth, True Vine, SMT, Impact, and "find before you add".
--
-- NOT APPLIED. Validated only against a throwaway local Postgres
-- (supabase/tests/local/my_ministry). Needs Mulu's approval before production.
-- Runs after 20260322441800 (grant) and 20260322441900 (care types, home
-- cells, visitation). Added 2 Dec 2026 at church leadership's request so the
-- data model does not need reworking later; the screens come later, in the
-- order SMT, Youth, True Vine. Children Ministry is NOT here: it keeps its own
-- module.
--
-- ONE PERSON = ONE RECORD. Nothing below copies a person. Every ministry table
-- points at church.people(id). A child listed under their parents' household
-- who later joins Youth or True Vine is the SAME row: the roster row below
-- links to it. New people are only created through church.care_add_person,
-- which searches the directory first (church.find_duplicate_person, the same
-- matcher the import and Data health use) and refuses on a match unless the
-- team member confirms it is a different person.
--
-- WHO MAY DO WHAT. Same rule as 441900: the ministry's team (any role, members
-- = leaders) and the branch's admins. Youth, True Vine and SMT are scoped to
-- THEIR ministry (a branch could have two youth ministries), not branch-wide.
--
-- TRUE VINE AND A FUTURE BRANCH. Every row here carries organization_id AND
-- ministry_id, and every foreign key to people / groups / ministries is
-- composite (id, organization_id) and DEFERRABLE. See MY_MINISTRY_NOTES.md,
-- "True Vine becoming a branch", for the move this makes possible.

-- ---------------------------------------------------------------------------
-- 1. Reference data: group types for classes, a Teacher role
-- ---------------------------------------------------------------------------
INSERT INTO church.group_types (organization_id, code, display_name, sort_order)
SELECT o.id, v.code, v.display_name, v.sort_order
FROM public.organizations o
CROSS JOIN (VALUES
  ('youth_class',        'Youth Class',        40),
  ('discipleship_class', 'Discipleship Class', 50),
  ('salvation_class',    'Salvation Class',    60),
  ('true_vine_group',    'True Vine Group',    70)
) AS v(code, display_name, sort_order)
ON CONFLICT (organization_id, code) DO NOTHING;

-- A class's teachers are its group_memberships with this role; students have
-- the plain 'member' role. Reassigning a teacher = ending one membership and
-- adding another, so who taught when is kept.
INSERT INTO church.ministry_roles
  (organization_id, code, display_name, is_leadership_role, is_serving_role, sort_order)
SELECT o.id, 'teacher', 'Teacher', true, true, 35
FROM public.organizations o
ON CONFLICT (organization_id, code) DO NOTHING;

-- Classroom: the existing Rooms (public.rooms, the same rooms the calendar
-- books). SET NULL (room_id) only, so organization_id is left alone.
ALTER TABLE church.groups ADD COLUMN IF NOT EXISTS room_id UUID;
ALTER TABLE church.groups DROP CONSTRAINT IF EXISTS fk_groups_room;
ALTER TABLE church.groups
  ADD CONSTRAINT fk_groups_room
  FOREIGN KEY (room_id, organization_id)
  REFERENCES public.rooms(id, organization_id)
  ON DELETE SET NULL (room_id);
COMMENT ON COLUMN church.groups.room_id IS
  'Classroom, from Rooms. Used by Youth classes; any group may set it.';

-- ---------------------------------------------------------------------------
-- 2. Helpers
-- ---------------------------------------------------------------------------
-- On this ministry's team (any role), or an admin of its branch.
CREATE OR REPLACE FUNCTION church.on_ministry_team(_ministry_id UUID, _organization_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT EXISTS (SELECT 1 FROM budget.ministries m
                  WHERE m.id = _ministry_id AND m.organization_id = _organization_id
                    AND (m.id IN (SELECT church.my_care_ministries(NULL))
                         OR m.organization_id IN (SELECT * FROM church.my_admin_orgs())))
$$;

CREATE OR REPLACE FUNCTION church.ministry_care_type(_ministry_id UUID)
RETURNS TEXT
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$ SELECT care_type FROM budget.ministries WHERE id = _ministry_id $$;

GRANT EXECUTE ON FUNCTION church.on_ministry_team(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION church.ministry_care_type(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Ministry rosters: the people a ministry SERVES (Youth, True Vine)
-- ---------------------------------------------------------------------------
-- Not the team. The team is church.ministry_assignments (who serves); this is
-- who belongs: the youth of the Youth ministry, the young adults of True Vine.
-- One row per person per ministry; leaving sets left_on, rejoining clears it.
CREATE TABLE church.ministry_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  ministry_id UUID NOT NULL,
  person_id UUID NOT NULL,
  -- True Vine tracks people like a congregation does; Youth uses
  -- active / inactive mostly. One list, so both report the same way.
  status TEXT NOT NULL DEFAULT 'regular',
  joined_on DATE NOT NULL DEFAULT CURRENT_DATE,
  left_on DATE,
  notes TEXT,
  created_by UUID DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_ministry_members_person UNIQUE (ministry_id, person_id),
  CONSTRAINT uq_ministry_members_id_org UNIQUE (id, organization_id),
  CONSTRAINT fk_ministry_members_ministry FOREIGN KEY (ministry_id, organization_id)
    REFERENCES budget.ministries(id, organization_id) ON DELETE RESTRICT
    DEFERRABLE INITIALLY IMMEDIATE,
  CONSTRAINT fk_ministry_members_person FOREIGN KEY (person_id, organization_id)
    REFERENCES church.people(id, organization_id) ON DELETE CASCADE
    DEFERRABLE INITIALLY IMMEDIATE,
  CONSTRAINT chk_ministry_members_status
    CHECK (status IN ('member', 'regular', 'visitor', 'inactive')),
  CONSTRAINT chk_ministry_members_dates CHECK (left_on IS NULL OR left_on >= joined_on)
);
CREATE INDEX idx_ministry_members_ministry ON church.ministry_members(ministry_id)
  WHERE left_on IS NULL;
CREATE INDEX idx_ministry_members_person ON church.ministry_members(person_id);

-- Only Youth and True Vine keep a roster.
CREATE OR REPLACE FUNCTION church.ministry_members_kind_check()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = church, public AS $$
BEGIN
  IF church.ministry_care_type(NEW.ministry_id) IS DISTINCT FROM 'youth'
     AND church.ministry_care_type(NEW.ministry_id) IS DISTINCT FROM 'true_vine' THEN
    RAISE EXCEPTION 'roster_is_for_youth_or_true_vine' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ministry_members_kind_check
  BEFORE INSERT OR UPDATE OF ministry_id ON church.ministry_members
  FOR EACH ROW EXECUTE FUNCTION church.ministry_members_kind_check();

-- ---------------------------------------------------------------------------
-- 4. SMT: servant / ministry training
-- ---------------------------------------------------------------------------
CREATE TABLE church.smt_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  ministry_id UUID NOT NULL,
  batch_number INTEGER NOT NULL,
  name TEXT,
  starts_on DATE,
  ends_on DATE,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_smt_batches_number UNIQUE (ministry_id, batch_number),
  CONSTRAINT uq_smt_batches_id_org UNIQUE (id, organization_id),
  CONSTRAINT fk_smt_batches_ministry FOREIGN KEY (ministry_id, organization_id)
    REFERENCES budget.ministries(id, organization_id) ON DELETE RESTRICT
    DEFERRABLE INITIALLY IMMEDIATE,
  CONSTRAINT chk_smt_batches_number CHECK (batch_number > 0),
  CONSTRAINT chk_smt_batches_dates CHECK (ends_on IS NULL OR starts_on IS NULL OR ends_on >= starts_on)
);

-- A participant's CURRENT service status. History is church.smt_follow_ups.
CREATE TABLE church.smt_participants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  batch_id UUID NOT NULL,
  person_id UUID NOT NULL,
  preferred_ministry_id UUID,
  -- serving: in a ministry of this church (serving_ministry_id says which).
  -- serving_elsewhere: serving, but not here (serving_elsewhere says where).
  -- not_yet: not serving yet.
  service_status TEXT NOT NULL DEFAULT 'not_yet',
  serving_ministry_id UUID,
  serving_elsewhere TEXT,
  status_as_of DATE NOT NULL DEFAULT CURRENT_DATE,
  completed BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_smt_participants_person UNIQUE (batch_id, person_id),
  CONSTRAINT uq_smt_participants_id_org UNIQUE (id, organization_id),
  CONSTRAINT fk_smt_participants_batch FOREIGN KEY (batch_id, organization_id)
    REFERENCES church.smt_batches(id, organization_id) ON DELETE CASCADE
    DEFERRABLE INITIALLY IMMEDIATE,
  CONSTRAINT fk_smt_participants_person FOREIGN KEY (person_id, organization_id)
    REFERENCES church.people(id, organization_id) ON DELETE CASCADE
    DEFERRABLE INITIALLY IMMEDIATE,
  CONSTRAINT fk_smt_participants_preferred FOREIGN KEY (preferred_ministry_id, organization_id)
    REFERENCES budget.ministries(id, organization_id) ON DELETE SET NULL (preferred_ministry_id)
    DEFERRABLE INITIALLY IMMEDIATE,
  CONSTRAINT fk_smt_participants_serving FOREIGN KEY (serving_ministry_id, organization_id)
    REFERENCES budget.ministries(id, organization_id) ON DELETE SET NULL (serving_ministry_id)
    DEFERRABLE INITIALLY IMMEDIATE,
  CONSTRAINT chk_smt_participants_status
    CHECK (service_status IN ('serving', 'not_yet', 'serving_elsewhere')),
  CONSTRAINT chk_smt_participants_where CHECK (
    (service_status = 'serving' AND serving_ministry_id IS NOT NULL)
    OR (service_status = 'serving_elsewhere' AND coalesce(btrim(serving_elsewhere), '') <> '')
    OR (service_status = 'not_yet'))
);
CREATE INDEX idx_smt_participants_person ON church.smt_participants(person_id);

-- Periodic check-ins by SMT leaders. Each row keeps the status it found, so
-- the history reads "Mar: not yet; Jun: serving in Choir".
CREATE TABLE church.smt_follow_ups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  participant_id UUID NOT NULL,
  followed_up_on DATE NOT NULL DEFAULT CURRENT_DATE,
  service_status TEXT NOT NULL,
  serving_ministry_id UUID,
  serving_elsewhere TEXT,
  notes TEXT,
  next_follow_up_on DATE,
  created_by UUID NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
  created_by_name TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT fk_smt_follow_ups_participant FOREIGN KEY (participant_id, organization_id)
    REFERENCES church.smt_participants(id, organization_id) ON DELETE CASCADE
    DEFERRABLE INITIALLY IMMEDIATE,
  CONSTRAINT fk_smt_follow_ups_serving FOREIGN KEY (serving_ministry_id, organization_id)
    REFERENCES budget.ministries(id, organization_id) ON DELETE SET NULL (serving_ministry_id)
    DEFERRABLE INITIALLY IMMEDIATE,
  CONSTRAINT chk_smt_follow_ups_status
    CHECK (service_status IN ('serving', 'not_yet', 'serving_elsewhere'))
);
CREATE INDEX idx_smt_follow_ups_participant
  ON church.smt_follow_ups(participant_id, followed_up_on DESC);

DO $t$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['ministry_members', 'smt_batches', 'smt_participants'] LOOP
    EXECUTE format(
      'CREATE TRIGGER update_church_%s_updated_at
         BEFORE UPDATE ON church.%I
         FOR EACH ROW EXECUTE FUNCTION church.update_updated_at_column()', t, t);
  END LOOP;
END
$t$;

-- Record a follow-up and move the participant's current status with it, in
-- one call. SECURITY INVOKER: RLS decides.
CREATE OR REPLACE FUNCTION church.smt_record_follow_up(_payload JSONB)
RETURNS UUID
LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path = church, public
AS $$
DECLARE
  _p church.smt_participants%ROWTYPE;
  _id UUID;
  _on DATE := coalesce(nullif(_payload->>'followed_up_on', '')::DATE, CURRENT_DATE);
BEGIN
  SELECT * INTO _p FROM church.smt_participants
   WHERE id = (_payload->>'participant_id')::UUID;
  IF NOT FOUND THEN RAISE EXCEPTION 'participant_not_found'; END IF;

  INSERT INTO church.smt_follow_ups (
    organization_id, participant_id, followed_up_on, service_status,
    serving_ministry_id, serving_elsewhere, notes, next_follow_up_on, created_by_name)
  VALUES (
    _p.organization_id, _p.id, _on, _payload->>'service_status',
    nullif(_payload->>'serving_ministry_id', '')::UUID,
    nullif(btrim(_payload->>'serving_elsewhere'), ''),
    nullif(btrim(_payload->>'notes'), ''),
    nullif(_payload->>'next_follow_up_on', '')::DATE,
    _payload->>'created_by_name')
  RETURNING id INTO _id;

  -- An older follow-up entered late does not overwrite a newer status.
  UPDATE church.smt_participants SET
    service_status = _payload->>'service_status',
    serving_ministry_id = nullif(_payload->>'serving_ministry_id', '')::UUID,
    serving_elsewhere = nullif(btrim(_payload->>'serving_elsewhere'), ''),
    status_as_of = _on
  WHERE id = _p.id AND status_as_of <= _on;

  RETURN _id;
END;
$$;
GRANT EXECUTE ON FUNCTION church.smt_record_follow_up(JSONB) TO authenticated;

-- The report: % of each batch now serving, and where.
-- serving_here = in one of this church's ministries; serving_any adds those
-- serving elsewhere. assigned_now cross-checks against the real team lists
-- (ministry_assignments), so a stale status shows up.
CREATE VIEW church.smt_batch_report
WITH (security_invoker = true) AS
SELECT
  b.id AS batch_id, b.organization_id, b.ministry_id, b.batch_number, b.name,
  b.starts_on, b.ends_on,
  count(p.id) AS participants,
  count(p.id) FILTER (WHERE p.service_status = 'serving') AS serving_here,
  count(p.id) FILTER (WHERE p.service_status = 'serving_elsewhere') AS serving_elsewhere,
  count(p.id) FILTER (WHERE p.service_status = 'not_yet') AS not_yet,
  CASE WHEN count(p.id) = 0 THEN NULL ELSE
    round(100.0 * count(p.id) FILTER (WHERE p.service_status = 'serving') / count(p.id), 1) END
    AS pct_serving_here,
  CASE WHEN count(p.id) = 0 THEN NULL ELSE
    round(100.0 * count(p.id) FILTER (WHERE p.service_status <> 'not_yet') / count(p.id), 1) END
    AS pct_serving_any,
  count(p.id) FILTER (WHERE EXISTS (
    SELECT 1 FROM church.ministry_assignments a
     WHERE a.person_id = p.person_id
       AND a.start_date <= CURRENT_DATE
       AND (a.end_date IS NULL OR a.end_date >= CURRENT_DATE))) AS assigned_now
FROM church.smt_batches b
LEFT JOIN church.smt_participants p ON p.batch_id = b.id
GROUP BY b.id;

CREATE VIEW church.smt_serving_where
WITH (security_invoker = true) AS
SELECT p.batch_id, p.organization_id, p.service_status,
       p.serving_ministry_id, m.name AS ministry_name, p.serving_elsewhere,
       count(*) AS people
FROM church.smt_participants p
LEFT JOIN budget.ministries m ON m.id = p.serving_ministry_id
WHERE p.service_status <> 'not_yet'
GROUP BY p.batch_id, p.organization_id, p.service_status,
         p.serving_ministry_id, m.name, p.serving_elsewhere;

-- ---------------------------------------------------------------------------
-- 5. Row-level security
-- ---------------------------------------------------------------------------
ALTER TABLE church.ministry_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE church.smt_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE church.smt_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE church.smt_follow_ups ENABLE ROW LEVEL SECURITY;

-- Roster: the ministry's own team and admins; no hard delete for teams
-- (set left_on), admins may delete a mistaken row.
CREATE POLICY "Team can view its roster" ON church.ministry_members
  FOR SELECT TO authenticated USING (church.on_ministry_team(ministry_id, organization_id));
CREATE POLICY "Team can add to its roster" ON church.ministry_members
  FOR INSERT TO authenticated WITH CHECK (church.on_ministry_team(ministry_id, organization_id));
CREATE POLICY "Team can edit its roster" ON church.ministry_members
  FOR UPDATE TO authenticated
  USING (church.on_ministry_team(ministry_id, organization_id))
  WITH CHECK (church.on_ministry_team(ministry_id, organization_id));
CREATE POLICY "Admins can delete roster rows" ON church.ministry_members
  FOR DELETE TO authenticated
  USING (organization_id IN (SELECT * FROM church.my_admin_orgs()));

-- SMT: an SMT ministry's team and admins.
CREATE POLICY "SMT team can view batches" ON church.smt_batches
  FOR SELECT TO authenticated USING (church.on_ministry_team(ministry_id, organization_id));
CREATE POLICY "SMT team can add batches" ON church.smt_batches
  FOR INSERT TO authenticated
  WITH CHECK (church.on_ministry_team(ministry_id, organization_id)
              AND church.ministry_care_type(ministry_id) = 'smt');
CREATE POLICY "SMT team can edit batches" ON church.smt_batches
  FOR UPDATE TO authenticated
  USING (church.on_ministry_team(ministry_id, organization_id))
  WITH CHECK (church.on_ministry_team(ministry_id, organization_id)
              AND church.ministry_care_type(ministry_id) = 'smt');
CREATE POLICY "Admins can delete batches" ON church.smt_batches
  FOR DELETE TO authenticated
  USING (organization_id IN (SELECT * FROM church.my_admin_orgs()));

CREATE POLICY "SMT team can manage participants" ON church.smt_participants
  FOR ALL TO authenticated
  USING (batch_id IN (SELECT b.id FROM church.smt_batches b
                       WHERE church.on_ministry_team(b.ministry_id, b.organization_id)))
  WITH CHECK (batch_id IN (SELECT b.id FROM church.smt_batches b
                       WHERE church.on_ministry_team(b.ministry_id, b.organization_id)));

-- Follow-ups are history: added and read by the team, never edited by them;
-- the writer may fix their own, admins may delete.
CREATE POLICY "SMT team can view follow-ups" ON church.smt_follow_ups
  FOR SELECT TO authenticated
  USING (participant_id IN (SELECT p.id FROM church.smt_participants p));
CREATE POLICY "SMT team can add follow-ups" ON church.smt_follow_ups
  FOR INSERT TO authenticated
  WITH CHECK (created_by = auth.uid()
              AND participant_id IN (SELECT p.id FROM church.smt_participants p));
CREATE POLICY "Writer can fix a follow-up" ON church.smt_follow_ups
  FOR UPDATE TO authenticated
  USING (created_by = auth.uid()) WITH CHECK (created_by = auth.uid());
CREATE POLICY "Admins can delete follow-ups" ON church.smt_follow_ups
  FOR DELETE TO authenticated
  USING (organization_id IN (SELECT * FROM church.my_admin_orgs()));

GRANT SELECT, INSERT, UPDATE, DELETE ON
  church.ministry_members, church.smt_batches, church.smt_participants, church.smt_follow_ups
  TO authenticated, service_role;
GRANT SELECT ON church.smt_batch_report, church.smt_serving_where TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 6. Find before you add: one person, one record
-- ---------------------------------------------------------------------------
-- Every "add someone" in My Ministry searches the directory first (the screen
-- does a name / phone / email / household search; RLS lets care teams read
-- their branch's directory). Only when nothing fits does it call this, which
-- checks AGAIN with the import's matcher, church.find_duplicate_person, and
-- refuses on a match unless the caller says they looked and it is someone
-- else (_confirmed_new). Merges stay in Data health > Duplicates.
--
-- Adults and youth only: is_child is never set here. A child goes through
-- church.add_child_to_household, under their family.
CREATE OR REPLACE FUNCTION church.care_add_person(
  _organization_id UUID,
  _person JSONB,
  _confirmed_new BOOLEAN DEFAULT false
)
RETURNS UUID
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  _bad TEXT[];
  _match RECORD;
  _id UUID;
  _actor TEXT;
  _allowed TEXT[] := ARRAY['first_name', 'middle_name', 'last_name', 'preferred_name',
    'amharic_name', 'email', 'phone', 'birth_year', 'birth_month', 'gender'];
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000';
  END IF;
  IF NOT (_organization_id IN (SELECT church.my_care_orgs())
          OR _organization_id IN (SELECT * FROM church.my_admin_orgs())) THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;

  SELECT array_agg(k) INTO _bad FROM jsonb_object_keys(_person) k WHERE NOT k = ANY(_allowed);
  IF _bad IS NOT NULL THEN
    RAISE EXCEPTION 'unknown_field: %', array_to_string(_bad, ', ');
  END IF;
  IF coalesce(btrim(_person->>'first_name'), '') = '' THEN RAISE EXCEPTION 'first_name_required'; END IF;
  IF coalesce(btrim(_person->>'last_name'), '') = '' THEN RAISE EXCEPTION 'last_name_required'; END IF;
  IF coalesce(btrim(_person->>'email'), '') <> ''
     AND btrim(_person->>'email') !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' THEN
    RAISE EXCEPTION 'invalid_email';
  END IF;

  IF NOT _confirmed_new THEN
    SELECT * INTO _match FROM church.find_duplicate_person(
      _organization_id, _person->>'first_name', _person->>'last_name',
      _person->>'email', _person->>'phone',
      nullif(_person->>'birth_year', '')::SMALLINT, nullif(_person->>'birth_month', '')::SMALLINT)
    LIMIT 1;
    IF _match.person_id IS NOT NULL THEN
      RAISE EXCEPTION 'possible_duplicate'
        USING ERRCODE = 'P0001', DETAIL = _match.person_id::TEXT, HINT = _match.reason;
    END IF;
  END IF;

  _actor := coalesce((SELECT full_name FROM public.profiles WHERE id = auth.uid()), 'Unknown');
  _id := church.insert_person_from_json(_organization_id, _person, false, _actor);

  INSERT INTO church.people_history (organization_id, person_id, action, actor_id, actor_name, notes)
  VALUES (_organization_id, _id, 'care_created', auth.uid(), _actor,
          CASE WHEN _confirmed_new
               THEN 'Added by a ministry team, who confirmed a similar directory entry is someone else'
               ELSE 'Added by a ministry team after a directory search found no match' END);
  RETURN _id;
END;
$$;
REVOKE ALL ON FUNCTION church.care_add_person(UUID, JSONB, BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION church.care_add_person(UUID, JSONB, BOOLEAN) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. Impact: a small summary per ministry, for its leaders
-- ---------------------------------------------------------------------------
-- SECURITY INVOKER: every number is counted through the caller's own RLS, so
-- nobody learns a count they could not have listed themselves.
CREATE OR REPLACE FUNCTION church.ministry_impact(_ministry_id UUID, _coverage_months INTEGER DEFAULT 12)
RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY INVOKER
SET search_path = church, public
AS $$
DECLARE
  m budget.ministries%ROWTYPE;
  _month_start DATE := date_trunc('month', CURRENT_DATE)::DATE;
  _out JSONB;
BEGIN
  SELECT * INTO m FROM budget.ministries WHERE id = _ministry_id;
  IF NOT FOUND OR m.care_type IS NULL THEN RETURN NULL; END IF;

  IF m.care_type = 'visitation' THEN
    SELECT jsonb_build_object(
      'visits_this_month', (SELECT count(*) FROM church.visits v
                             WHERE v.ministry_id = m.id AND v.visited_on >= _month_start),
      'people_in_scope', count(*),
      'visited_recently', count(*) FILTER (
         WHERE c.last_visited_on >= CURRENT_DATE - make_interval(months => _coverage_months)),
      'coverage_pct', CASE WHEN count(*) = 0 THEN NULL ELSE round(100.0 * count(*) FILTER (
         WHERE c.last_visited_on >= CURRENT_DATE - make_interval(months => _coverage_months)) / count(*), 1) END,
      'coverage_months', _coverage_months,
      'follow_ups_due', (SELECT count(*) FROM church.visits v
                          WHERE v.organization_id = m.organization_id AND v.follow_up_needed
                            AND v.follow_up_done_at IS NULL AND v.follow_up_on <= CURRENT_DATE),
      'open_assignments', (SELECT count(*) FROM church.visit_assignment_status s
                            WHERE s.ministry_id = m.id AND s.status NOT IN ('visited', 'cancelled')),
      'overdue_assignments', (SELECT count(*) FROM church.visit_assignment_status s
                               WHERE s.ministry_id = m.id AND s.status = 'overdue'))
    INTO _out
    FROM church.visitation_coverage c
    WHERE c.organization_id = m.organization_id;

  ELSIF m.care_type IN ('home_cell', 'youth', 'true_vine') THEN
    WITH g AS (
      SELECT g.id, g.name, t.code AS type,
             (SELECT count(*) FROM church.group_memberships gm
               JOIN church.ministry_roles r ON r.id = gm.role_id
              WHERE gm.group_id = g.id AND gm.end_date IS NULL AND r.code <> 'teacher') AS members,
             (SELECT count(*) FROM church.group_memberships gm
               JOIN church.ministry_roles r ON r.id = gm.role_id
              WHERE gm.group_id = g.id AND gm.end_date IS NULL AND r.code = 'teacher') AS teachers
        FROM church.groups g JOIN church.group_types t ON t.id = g.group_type_id
       WHERE g.is_active AND g.organization_id = m.organization_id
         AND CASE WHEN m.care_type = 'home_cell'
                  THEN church.is_care_group_type(g.group_type_id, 'home_cell')
                  ELSE g.ministry_id = m.id END)
    SELECT jsonb_build_object(
      'groups', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'name', name, 'type', type,
                                  'members', members, 'teachers', teachers) ORDER BY name) FROM g), '[]'),
      'people_in_groups', (SELECT count(DISTINCT gm.person_id) FROM church.group_memberships gm
                            WHERE gm.end_date IS NULL AND gm.group_id IN (SELECT id FROM g)))
    INTO _out;

    IF m.care_type = 'home_cell' THEN
      _out := _out || jsonb_build_object('adults_not_in_any_group', (
        SELECT count(*) FROM church.people p
         WHERE p.organization_id = m.organization_id AND p.is_active
           AND p.merged_into_person_id IS NULL AND NOT p.is_child
           AND NOT EXISTS (
             SELECT 1 FROM church.group_memberships gm JOIN church.groups g2 ON g2.id = gm.group_id
              WHERE gm.person_id = p.id AND gm.end_date IS NULL AND g2.is_active
                AND church.is_care_group_type(g2.group_type_id, 'home_cell'))));
    ELSE
      _out := _out || jsonb_build_object(
        'headcount', (SELECT count(*) FROM church.ministry_members mm
                       WHERE mm.ministry_id = m.id AND mm.left_on IS NULL AND mm.status <> 'inactive'),
        'by_status', coalesce((SELECT jsonb_object_agg(s.status, s.n) FROM (
                       SELECT mm.status, count(*) AS n FROM church.ministry_members mm
                        WHERE mm.ministry_id = m.id AND mm.left_on IS NULL GROUP BY mm.status) s), '{}'),
        'joined_this_month', (SELECT count(*) FROM church.ministry_members mm
                       WHERE mm.ministry_id = m.id AND mm.left_on IS NULL
                         AND mm.status <> 'inactive' AND mm.joined_on >= _month_start),
        'not_in_any_group', (SELECT count(*) FROM church.ministry_members mm
                       WHERE mm.ministry_id = m.id AND mm.left_on IS NULL AND mm.status <> 'inactive'
                         AND NOT EXISTS (
                           SELECT 1 FROM church.group_memberships gm JOIN church.groups g2 ON g2.id = gm.group_id
                            WHERE gm.person_id = mm.person_id AND gm.end_date IS NULL AND g2.is_active
                              AND g2.ministry_id = m.id)));
    END IF;

  ELSIF m.care_type = 'smt' THEN
    SELECT jsonb_build_object(
      'batches', coalesce(jsonb_agg(jsonb_build_object(
                   'batch_number', r.batch_number, 'participants', r.participants,
                   'pct_serving_here', r.pct_serving_here, 'pct_serving_any', r.pct_serving_any)
                   ORDER BY r.batch_number), '[]'),
      'participants', coalesce(sum(r.participants), 0),
      'pct_serving_any', CASE WHEN coalesce(sum(r.participants), 0) = 0 THEN NULL
        ELSE round(100.0 * sum(r.serving_here + r.serving_elsewhere) / sum(r.participants), 1) END)
    INTO _out
    FROM church.smt_batch_report r WHERE r.ministry_id = m.id;
  END IF;

  RETURN jsonb_build_object('ministry_id', m.id, 'name', m.name, 'care_type', m.care_type)
         || coalesce(_out, '{}');
END;
$$;
GRANT EXECUTE ON FUNCTION church.ministry_impact(UUID, INTEGER) TO authenticated;

NOTIFY pgrst, 'reload schema';
