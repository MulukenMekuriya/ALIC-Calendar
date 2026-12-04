-- Minimal stand-in for the production schema, ONLY the objects that
-- 20260322441800 / 20260322441900 touch, copied from the real migrations
-- (20260320000200, 000300, 000400, 000500, 000600, 20251130000000,
-- 20260320000900, 20260322020000, 20260322060000, 20260322080000).
-- Runs in a throwaway local postgres:15. Never point this at production.

CREATE EXTENSION IF NOT EXISTS btree_gist;

DO $r$ BEGIN
  CREATE ROLE authenticated NOLOGIN;
  CREATE ROLE anon NOLOGIN;
  CREATE ROLE service_role NOLOGIN BYPASSRLS;
EXCEPTION WHEN duplicate_object THEN NULL; END $r$;

CREATE SCHEMA auth;
CREATE TABLE auth.users (id UUID PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::UUID $$;

CREATE TABLE public.organizations (id UUID PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE public.profiles (id UUID PRIMARY KEY REFERENCES auth.users(id),
  full_name TEXT, email TEXT);
CREATE TABLE public.rooms (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID, name TEXT,
  CONSTRAINT uq_rooms_id_org UNIQUE (id, organization_id));
CREATE TABLE public.user_organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id),
  organization_id UUID NOT NULL REFERENCES public.organizations(id),
  role TEXT NOT NULL,
  UNIQUE (user_id, organization_id));

CREATE SCHEMA budget;
CREATE TABLE budget.ministries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  leader_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  is_serving_ministry BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (organization_id, name),
  CONSTRAINT uq_ministries_id_org UNIQUE (id, organization_id));

CREATE SCHEMA church;
CREATE TYPE church.module_permission AS ENUM (
  'members_admin', 'members_viewer', 'members_import',
  'kids_admin', 'kids_volunteer', 'leadership_viewer',
  'giving_admin', 'giving_viewer', 'kids_leader');

CREATE TABLE church.module_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  permission church.module_permission NOT NULL,
  UNIQUE (user_id, organization_id, permission));

CREATE FUNCTION church.my_admin_orgs() RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = church, public AS $$
  SELECT organization_id FROM public.user_organizations
  WHERE user_id = auth.uid() AND role = 'admin' $$;
CREATE FUNCTION church.my_orgs_with_any(_permissions church.module_permission[])
RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER SET search_path = church, public AS $$
  SELECT * FROM church.my_admin_orgs()
  UNION
  SELECT organization_id FROM church.module_grants
  WHERE user_id = auth.uid() AND permission = ANY(_permissions) $$;
CREATE FUNCTION church.has_permission_in_org(_organization_id UUID, _permissions church.module_permission[])
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = church, public AS $$
  SELECT EXISTS (SELECT 1 FROM church.my_orgs_with_any(_permissions) AS o
                 WHERE o = _organization_id) $$;
CREATE FUNCTION church.update_updated_at_column() RETURNS TRIGGER LANGUAGE plpgsql AS
$$ BEGIN NEW.updated_at = now(); RETURN NEW; END $$;

CREATE TABLE church.people (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id),
  profile_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  first_name TEXT NOT NULL,
  middle_name TEXT, last_name TEXT NOT NULL, preferred_name TEXT, amharic_name TEXT,
  birth_year SMALLINT, birth_month SMALLINT, gender TEXT, marital_status TEXT,
  email TEXT, phone TEXT, membership_status_id UUID, member_since DATE,
  accepted_lord_year SMALLINT, accepted_lord_month SMALLINT,
  accepted_lord_is_approximate BOOLEAN NOT NULL DEFAULT false,
  notes TEXT, inactive_reason TEXT, member_number TEXT, school_grade_id UUID,
  is_child BOOLEAN NOT NULL DEFAULT false,
  is_active BOOLEAN NOT NULL DEFAULT true,
  merged_into_person_id UUID REFERENCES church.people(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_people_id_org UNIQUE (id, organization_id));

CREATE TABLE church.households (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id),
  name TEXT NOT NULL,
  address_line1 TEXT, address_line2 TEXT, city TEXT, state TEXT, postal_code TEXT,
  primary_phone TEXT, notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_households_id_org UNIQUE (id, organization_id));

CREATE TABLE church.household_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id),
  household_id UUID NOT NULL,
  person_id UUID NOT NULL,
  household_role TEXT NOT NULL DEFAULT 'adult',
  is_primary_contact BOOLEAN NOT NULL DEFAULT false,
  is_primary_household BOOLEAN NOT NULL DEFAULT true,
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date DATE,
  FOREIGN KEY (household_id, organization_id) REFERENCES church.households(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (person_id, organization_id) REFERENCES church.people(id, organization_id) ON DELETE CASCADE);

CREATE TABLE church.ministry_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id),
  code TEXT NOT NULL, display_name TEXT NOT NULL,
  is_leadership_role BOOLEAN NOT NULL DEFAULT false,
  is_serving_role BOOLEAN NOT NULL DEFAULT true, sort_order INTEGER,
  UNIQUE (organization_id, code));

CREATE TABLE church.group_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id),
  code TEXT NOT NULL, display_name TEXT NOT NULL, sort_order INTEGER,
  UNIQUE (organization_id, code));

CREATE TABLE church.groups (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id),
  name TEXT NOT NULL,
  group_type_id UUID NOT NULL REFERENCES church.group_types(id),
  ministry_id UUID,
  meeting_day TEXT, meeting_time TIME, location TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_groups_id_org UNIQUE (id, organization_id),
  CONSTRAINT uq_groups_org_name UNIQUE (organization_id, name),
  CONSTRAINT fk_groups_ministry FOREIGN KEY (ministry_id, organization_id)
    REFERENCES budget.ministries(id, organization_id) ON DELETE SET NULL);

CREATE TABLE church.group_memberships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id),
  group_id UUID NOT NULL,
  person_id UUID NOT NULL,
  role_id UUID NOT NULL REFERENCES church.ministry_roles(id),
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date DATE,
  FOREIGN KEY (group_id, organization_id) REFERENCES church.groups(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (person_id, organization_id) REFERENCES church.people(id, organization_id) ON DELETE CASCADE);

CREATE TABLE church.ministry_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id),
  person_id UUID NOT NULL,
  ministry_id UUID NOT NULL,
  ministry_role_id UUID NOT NULL REFERENCES church.ministry_roles(id),
  start_date DATE NOT NULL DEFAULT CURRENT_DATE,
  end_date DATE,
  FOREIGN KEY (person_id, organization_id) REFERENCES church.people(id, organization_id) ON DELETE CASCADE,
  FOREIGN KEY (ministry_id, organization_id) REFERENCES budget.ministries(id, organization_id) ON DELETE RESTRICT);

-- ---- what the member-edit functions use (20260322020000 / 080000 / 170000) ----
CREATE TABLE church.membership_statuses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id));

CREATE TABLE church.people_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  person_id UUID NOT NULL REFERENCES church.people(id) ON DELETE CASCADE,
  action TEXT NOT NULL, field_name TEXT, old_value TEXT, new_value TEXT,
  actor_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  actor_name TEXT NOT NULL, notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now());
ALTER TABLE church.people_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authorized users can view people history"
  ON church.people_history FOR SELECT TO authenticated
  USING (organization_id IN (SELECT * FROM church.my_orgs_with_any(
    ARRAY['members_admin','members_viewer','leadership_viewer']::church.module_permission[])));

CREATE TABLE church.relationship_types (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id),
  code TEXT NOT NULL, UNIQUE (organization_id, code));
CREATE TABLE church.person_relationships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL, person_id UUID NOT NULL,
  related_person_id UUID NOT NULL, relationship_type_id UUID,
  UNIQUE (person_id, related_person_id, relationship_type_id));
CREATE TABLE church.kids_pickup_authorizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL, child_person_id UUID NOT NULL,
  authorized_person_id UUID NOT NULL, relationship_note TEXT,
  created_by UUID, created_by_name TEXT,
  UNIQUE (child_person_id, authorized_person_id));

-- Exact copy (20260322020000).
CREATE FUNCTION church.person_field_diff(_before church.people, _after church.people, _patch JSONB)
RETURNS TABLE (field TEXT, old_value TEXT, new_value TEXT)
LANGUAGE sql IMMUTABLE SET search_path = church, public AS $$
  SELECT k, to_jsonb(_before) ->> k, to_jsonb(_after) ->> k
    FROM jsonb_object_keys(_patch) AS k
   WHERE (to_jsonb(_before) ->> k) IS DISTINCT FROM (to_jsonb(_after) ->> k); $$;

-- Exact copy (20260322080000).
CREATE FUNCTION church.i_am_an_adult_of(_household_id UUID)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = church, public AS $$
  SELECT EXISTS (
    SELECT 1 FROM church.household_members hm
    JOIN church.people p ON p.id = hm.person_id
    WHERE hm.household_id = _household_id AND hm.end_date IS NULL
      AND p.profile_id = auth.uid() AND p.merged_into_person_id IS NULL
      AND NOT p.is_child) $$;

-- STUBS (not copies): the real ones validate and fill many more columns.
-- add_child_to_household's gate is what is under test, not these.
CREATE FUNCTION church.insert_person_from_json(_organization_id UUID, _p JSONB, _is_child BOOLEAN, _actor_name TEXT)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER SET search_path = church, public AS $$
DECLARE _id UUID;
BEGIN
  INSERT INTO church.people (organization_id, first_name, last_name, is_child)
  VALUES (_organization_id, btrim(_p->>'first_name'), _p->>'last_name', _is_child)
  RETURNING id INTO _id;
  INSERT INTO church.people_history (organization_id, person_id, action, actor_id, actor_name)
  VALUES (_organization_id, _id, 'created', auth.uid(), _actor_name);
  RETURN _id;
END $$;
CREATE TABLE church.stub_sensitive_calls (person_id UUID, payload JSONB);
CREATE FUNCTION church.set_child_sensitive_from_json(_person_id UUID, _organization_id UUID, _child JSONB, _actor TEXT)
RETURNS VOID LANGUAGE sql SECURITY DEFINER SET search_path = church, public AS $$
  INSERT INTO church.stub_sensitive_calls VALUES (_person_id, _child) $$;

-- STUB of church.find_duplicate_person (20260320001300): the real one has four
-- tiers (email, phone+surname, name+birthday, fuzzy name). Email and exact
-- name are enough to test that care_add_person refuses on a match.
CREATE FUNCTION church.find_duplicate_person(_organization_id UUID, _first_name TEXT, _last_name TEXT,
  _email TEXT, _phone TEXT, _birth_year SMALLINT, _birth_month SMALLINT)
RETURNS TABLE (person_id UUID, tier INTEGER, reason TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = church, public AS $$
  SELECT p.id, 1, 'Same email address' FROM church.people p
   WHERE p.organization_id = _organization_id AND p.merged_into_person_id IS NULL
     AND coalesce(btrim(_email), '') <> '' AND lower(p.email) = lower(btrim(_email))
  UNION ALL
  SELECT p.id, 4, 'Similar name — needs review' FROM church.people p
   WHERE p.organization_id = _organization_id AND p.merged_into_person_id IS NULL
     AND lower(p.first_name || ' ' || p.last_name) = lower(btrim(_first_name) || ' ' || btrim(_last_name))
  ORDER BY 2 LIMIT 1 $$;

-- The medical and pickup tables care teams must NEVER read. Production keeps
-- them to kids / members admins; that is all the tests need to check: that the
-- My Ministry migrations open nothing here.
CREATE TABLE church.person_sensitive (person_id UUID PRIMARY KEY, organization_id UUID NOT NULL, allergies TEXT);
CREATE TABLE church.person_emergency_contacts (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL, person_id UUID NOT NULL, name TEXT);
CREATE TABLE church.kids_pickup_restrictions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL, child_person_id UUID NOT NULL, note TEXT);
DO $s$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['person_sensitive','person_emergency_contacts',
                           'kids_pickup_authorizations','kids_pickup_restrictions'] LOOP
    EXECUTE format('ALTER TABLE church.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY "kids and members admins" ON church.%I FOR SELECT TO authenticated
      USING (organization_id IN (SELECT * FROM church.my_orgs_with_any(
        ARRAY[''kids_admin'',''members_admin'']::church.module_permission[])))', t);
  END LOOP;
END $s$;

-- The production policies these tables carry today (read: members_* /
-- kids_admin / leadership_viewer; write: members_admin), as in 000400/000600.
DO $rls$
DECLARE t TEXT;
  rp TEXT := 'ARRAY[''members_admin'',''members_viewer'',''members_import'',''kids_admin'',''leadership_viewer'']::church.module_permission[]';
  wp TEXT := 'ARRAY[''members_admin'']::church.module_permission[]';
BEGIN
  FOREACH t IN ARRAY ARRAY['people','households','household_members','groups',
                           'group_memberships','ministry_assignments'] LOOP
    EXECUTE format('ALTER TABLE church.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY "read %s" ON church.%I FOR SELECT TO authenticated
      USING (organization_id IN (SELECT * FROM church.my_orgs_with_any(%s)))', t, t, rp);
    EXECUTE format('CREATE POLICY "write %s" ON church.%I FOR ALL TO authenticated
      USING (organization_id IN (SELECT * FROM church.my_orgs_with_any(%s)))
      WITH CHECK (organization_id IN (SELECT * FROM church.my_orgs_with_any(%s)))', t, t, wp, wp);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['ministry_roles','group_types'] LOOP
    EXECUTE format('ALTER TABLE church.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY "read %s" ON church.%I FOR SELECT TO authenticated USING (true)', t, t);
  END LOOP;
END $rls$;

-- COPY (20260320001100): the self-service policy on church.groups that reads
-- group_memberships. Without it the harness could not see the groups <->
-- group_memberships policy loop the preview found on 2 Dec.
CREATE FUNCTION church.my_person_ids() RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = church, public AS $$
  SELECT id FROM church.people WHERE profile_id = auth.uid() AND merged_into_person_id IS NULL $$;
CREATE POLICY "Org members can view groups they belong to"
  ON church.groups FOR SELECT TO authenticated
  USING (
    id IN (
      SELECT gm.group_id FROM church.group_memberships gm
      WHERE gm.person_id IN (SELECT * FROM church.my_person_ids())
        AND gm.end_date IS NULL
    )
  );

GRANT USAGE ON SCHEMA auth, public, budget, church TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA church TO authenticated, service_role;
GRANT SELECT ON budget.ministries, public.rooms TO authenticated;
GRANT SELECT ON public.organizations, public.user_organizations TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA church, auth TO authenticated;
