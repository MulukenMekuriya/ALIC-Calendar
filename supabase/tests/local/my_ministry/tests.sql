-- Permission tests for 20260322441900_my_ministry (local Postgres only).
-- Every block raises 'FAIL n: ...' on a broken rule; psql ON_ERROR_STOP ends the run.
-- All people, users and branches below are fictional.

-- =========================================================================
-- Fixtures (as the database owner, RLS not in play)
-- =========================================================================
INSERT INTO public.organizations VALUES
  ('00000000-0000-0000-0000-0000000000d1', 'Test Branch MD'),
  ('00000000-0000-0000-0000-0000000000d2', 'Test Branch VA');

-- users: 01 admin, 02 home-cell member, 03/04 visitation members, 05 pastor,
-- 06 outsider, 07 ex home-cell member, 08 VA visitation member, 09 members_viewer,
-- 10 admin who also holds pastoral_care (no person record),
-- 11 Youth team, 12 SMT team, 13 True Vine team
INSERT INTO auth.users SELECT ('10000000-0000-0000-0000-0000000000' || n)::UUID
  FROM unnest(ARRAY['01','02','03','04','05','06','07','08','09','10','11','12','13']) n;
INSERT INTO public.profiles (id, full_name) SELECT id, 'Test User ' || right(id::text, 2) FROM auth.users;
INSERT INTO public.user_organizations (user_id, organization_id, role) VALUES
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000d1', 'admin'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000d1', 'member'),
  ('10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000d1', 'member'),
  ('10000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-0000000000d1', 'member'),
  ('10000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000d1', 'member'),
  ('10000000-0000-0000-0000-000000000006', '00000000-0000-0000-0000-0000000000d1', 'member'),
  ('10000000-0000-0000-0000-000000000007', '00000000-0000-0000-0000-0000000000d1', 'member'),
  ('10000000-0000-0000-0000-000000000008', '00000000-0000-0000-0000-0000000000d2', 'member'),
  ('10000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-0000000000d1', 'member'),
  ('10000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-0000000000d1', 'admin'),
  ('10000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-0000000000d1', 'member'),
  ('10000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-0000000000d1', 'member'),
  ('10000000-0000-0000-0000-000000000013', '00000000-0000-0000-0000-0000000000d1', 'member');
INSERT INTO church.module_grants (user_id, organization_id, permission) VALUES
  ('10000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-0000000000d1', 'pastoral_care'),
  ('10000000-0000-0000-0000-000000000009', '00000000-0000-0000-0000-0000000000d1', 'members_viewer'),
  ('10000000-0000-0000-0000-000000000010', '00000000-0000-0000-0000-0000000000d1', 'pastoral_care');

-- people 2x: 01..09 are the users' own records (08 in VA); 11..14 directory people in MD; 21 in VA
INSERT INTO church.people (id, organization_id, profile_id, first_name, last_name) VALUES
  ('20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-0000000000d1','10000000-0000-0000-0000-000000000001','Sample','Admin'),
  ('20000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-0000000000d1','10000000-0000-0000-0000-000000000002','Sample','Cellmember'),
  ('20000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-0000000000d1','10000000-0000-0000-0000-000000000003','Sample','Visitorone'),
  ('20000000-0000-0000-0000-000000000004','00000000-0000-0000-0000-0000000000d1','10000000-0000-0000-0000-000000000004','Sample','Visitortwo'),
  ('20000000-0000-0000-0000-000000000005','00000000-0000-0000-0000-0000000000d1','10000000-0000-0000-0000-000000000005','Sample','Pastor'),
  ('20000000-0000-0000-0000-000000000006','00000000-0000-0000-0000-0000000000d1','10000000-0000-0000-0000-000000000006','Sample','Outsider'),
  ('20000000-0000-0000-0000-000000000007','00000000-0000-0000-0000-0000000000d1','10000000-0000-0000-0000-000000000007','Sample','Formercell'),
  ('20000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-0000000000d2','10000000-0000-0000-0000-000000000008','Sample','Vavisitor'),
  ('20000000-0000-0000-0000-000000000009','00000000-0000-0000-0000-0000000000d1','10000000-0000-0000-0000-000000000009','Sample','Viewer'),
  ('20000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-0000000000d1',NULL,'Demo','Personone'),
  ('20000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-0000000000d1',NULL,'Demo','Persontwo'),
  ('20000000-0000-0000-0000-000000000013','00000000-0000-0000-0000-0000000000d1',NULL,'Demo','Personthree'),
  ('20000000-0000-0000-0000-000000000014','00000000-0000-0000-0000-0000000000d1',NULL,'Demo','Personfour'),
  ('20000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-0000000000d2',NULL,'Demo','Vaperson'),
  ('20000000-0000-0000-0000-000000000015','00000000-0000-0000-0000-0000000000d1','10000000-0000-0000-0000-000000000011','Sample','Youthlead'),
  ('20000000-0000-0000-0000-000000000016','00000000-0000-0000-0000-0000000000d1','10000000-0000-0000-0000-000000000012','Sample','Smtlead'),
  ('20000000-0000-0000-0000-000000000017','00000000-0000-0000-0000-0000000000d1','10000000-0000-0000-0000-000000000013','Sample','Vinelead');
INSERT INTO church.person_sensitive VALUES
  ('20000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-0000000000d1','fictional allergy');
INSERT INTO church.person_emergency_contacts (organization_id, person_id, name) VALUES
  ('00000000-0000-0000-0000-0000000000d1','20000000-0000-0000-0000-000000000011','Fictional contact');
INSERT INTO church.kids_pickup_restrictions (organization_id, child_person_id, note) VALUES
  ('00000000-0000-0000-0000-0000000000d1','20000000-0000-0000-0000-000000000011','Fictional restriction');
INSERT INTO public.rooms (id, organization_id, name) VALUES
  ('80000000-0000-0000-0000-000000000081','00000000-0000-0000-0000-0000000000d1','Room 1');

INSERT INTO church.households (id, organization_id, name, city, postal_code) VALUES
  ('40000000-0000-0000-0000-000000000041','00000000-0000-0000-0000-0000000000d1','Household A','Silver Spring','20901'),
  ('40000000-0000-0000-0000-000000000042','00000000-0000-0000-0000-0000000000d1','Household B','Rockville','20850'),
  ('40000000-0000-0000-0000-000000000043','00000000-0000-0000-0000-0000000000d2','Household C','Alexandria','22301');
INSERT INTO church.household_members (organization_id, household_id, person_id) VALUES
  ('00000000-0000-0000-0000-0000000000d1','40000000-0000-0000-0000-000000000041','20000000-0000-0000-0000-000000000011'),
  ('00000000-0000-0000-0000-0000000000d1','40000000-0000-0000-0000-000000000041','20000000-0000-0000-0000-000000000012'),
  ('00000000-0000-0000-0000-0000000000d1','40000000-0000-0000-0000-000000000042','20000000-0000-0000-0000-000000000013'),
  ('00000000-0000-0000-0000-0000000000d2','40000000-0000-0000-0000-000000000043','20000000-0000-0000-0000-000000000021');

INSERT INTO budget.ministries (id, organization_id, name) VALUES
  ('30000000-0000-0000-0000-000000000031','00000000-0000-0000-0000-0000000000d1','Home Cells MD'),
  ('30000000-0000-0000-0000-000000000032','00000000-0000-0000-0000-0000000000d1','Visitation MD'),
  ('30000000-0000-0000-0000-000000000033','00000000-0000-0000-0000-0000000000d1','Choir MD'),
  ('30000000-0000-0000-0000-000000000034','00000000-0000-0000-0000-0000000000d2','Visitation VA'),
  ('30000000-0000-0000-0000-000000000035','00000000-0000-0000-0000-0000000000d1','Youth MD'),
  ('30000000-0000-0000-0000-000000000036','00000000-0000-0000-0000-0000000000d1','True Vine MD'),
  ('30000000-0000-0000-0000-000000000037','00000000-0000-0000-0000-0000000000d1','SMT MD');
UPDATE budget.ministries SET care_type = 'youth'     WHERE id = '30000000-0000-0000-0000-000000000035';
UPDATE budget.ministries SET care_type = 'true_vine' WHERE id = '30000000-0000-0000-0000-000000000036';
UPDATE budget.ministries SET care_type = 'smt'       WHERE id = '30000000-0000-0000-0000-000000000037';
UPDATE budget.ministries SET care_type = 'home_cell'  WHERE id = '30000000-0000-0000-0000-000000000031';
UPDATE budget.ministries SET care_type = 'visitation' WHERE id IN ('30000000-0000-0000-0000-000000000032','30000000-0000-0000-0000-000000000034');

INSERT INTO church.relationship_types (organization_id, code) VALUES
  ('00000000-0000-0000-0000-0000000000d1', 'parent');

INSERT INTO church.ministry_roles (id, organization_id, code, display_name) VALUES
  ('60000000-0000-0000-0000-000000000061','00000000-0000-0000-0000-0000000000d1','member','Member'),
  ('60000000-0000-0000-0000-000000000062','00000000-0000-0000-0000-0000000000d2','member','Member'),
  ('60000000-0000-0000-0000-000000000063','00000000-0000-0000-0000-0000000000d1','teacher','Teacher');
INSERT INTO church.group_types (id, organization_id, code, display_name) VALUES
  ('70000000-0000-0000-0000-000000000071','00000000-0000-0000-0000-0000000000d1','home_cell','Home Cell'),
  ('70000000-0000-0000-0000-000000000072','00000000-0000-0000-0000-0000000000d1','bible_study','Bible Study'),
  ('70000000-0000-0000-0000-000000000073','00000000-0000-0000-0000-0000000000d1','discipleship_group','Discipleship');
-- 442000 seeds these for every branch that exists when it runs; the test
-- branches are created afterwards, so add them here the same way.
INSERT INTO church.group_types (organization_id, code, display_name) VALUES
  ('00000000-0000-0000-0000-0000000000d1','youth_class','Youth Class'),
  ('00000000-0000-0000-0000-0000000000d1','discipleship_class','Discipleship Class'),
  ('00000000-0000-0000-0000-0000000000d1','salvation_class','Salvation Class'),
  ('00000000-0000-0000-0000-0000000000d1','true_vine_group','True Vine Group');

-- Team members serve with the plain "member" role: Mulu's rule is that the role does not matter.
INSERT INTO church.ministry_assignments (organization_id, person_id, ministry_id, ministry_role_id, start_date, end_date) VALUES
  ('00000000-0000-0000-0000-0000000000d1','20000000-0000-0000-0000-000000000002','30000000-0000-0000-0000-000000000031','60000000-0000-0000-0000-000000000061', DATE '2026-01-01', NULL),
  ('00000000-0000-0000-0000-0000000000d1','20000000-0000-0000-0000-000000000003','30000000-0000-0000-0000-000000000032','60000000-0000-0000-0000-000000000061', DATE '2026-01-01', NULL),
  ('00000000-0000-0000-0000-0000000000d1','20000000-0000-0000-0000-000000000004','30000000-0000-0000-0000-000000000032','60000000-0000-0000-0000-000000000061', DATE '2026-01-01', NULL),
  ('00000000-0000-0000-0000-0000000000d1','20000000-0000-0000-0000-000000000007','30000000-0000-0000-0000-000000000031','60000000-0000-0000-0000-000000000061', DATE '2025-01-01', DATE '2025-12-31'),
  ('00000000-0000-0000-0000-0000000000d1','20000000-0000-0000-0000-000000000006','30000000-0000-0000-0000-000000000033','60000000-0000-0000-0000-000000000061', DATE '2026-01-01', NULL),
  ('00000000-0000-0000-0000-0000000000d2','20000000-0000-0000-0000-000000000008','30000000-0000-0000-0000-000000000034','60000000-0000-0000-0000-000000000062', DATE '2026-01-01', NULL),
  ('00000000-0000-0000-0000-0000000000d1','20000000-0000-0000-0000-000000000015','30000000-0000-0000-0000-000000000035','60000000-0000-0000-0000-000000000061', DATE '2026-01-01', NULL),
  ('00000000-0000-0000-0000-0000000000d1','20000000-0000-0000-0000-000000000016','30000000-0000-0000-0000-000000000037','60000000-0000-0000-0000-000000000061', DATE '2026-01-01', NULL),
  ('00000000-0000-0000-0000-0000000000d1','20000000-0000-0000-0000-000000000017','30000000-0000-0000-0000-000000000036','60000000-0000-0000-0000-000000000061', DATE '2026-01-01', NULL);

INSERT INTO church.groups (id, organization_id, name, group_type_id, ministry_id) VALUES
  ('50000000-0000-0000-0000-000000000051','00000000-0000-0000-0000-0000000000d1','Cell North','70000000-0000-0000-0000-000000000071','30000000-0000-0000-0000-000000000031'),
  ('50000000-0000-0000-0000-000000000052','00000000-0000-0000-0000-0000000000d1','Legacy group','70000000-0000-0000-0000-000000000073',NULL),
  ('50000000-0000-0000-0000-000000000053','00000000-0000-0000-0000-0000000000d1','Cell South','70000000-0000-0000-0000-000000000071',NULL);
INSERT INTO church.group_memberships (organization_id, group_id, person_id, role_id) VALUES
  ('00000000-0000-0000-0000-0000000000d1','50000000-0000-0000-0000-000000000053','20000000-0000-0000-0000-000000000012','60000000-0000-0000-0000-000000000061');

-- =========================================================================
-- 1. Tagging
-- =========================================================================
DO $a$ BEGIN
  BEGIN
    UPDATE budget.ministries SET care_type = 'choir' WHERE id = '30000000-0000-0000-0000-000000000033';
    RAISE EXCEPTION 'FAIL 1: care_type accepted a value other than home_cell / visitation';
  EXCEPTION WHEN check_violation THEN NULL; END;
  RAISE NOTICE 'PASS 1 (care_type is one of the five care types only)';
END $a$;

-- =========================================================================
-- 2. Who gets the workspace (nav item + switcher)
-- =========================================================================
SET ROLE authenticated;
DO $a$
DECLARE _who TEXT; _want TEXT; _got TEXT;
BEGIN
  FOR _who, _want IN VALUES
    ('01', 'Home Cells MD,SMT MD,True Vine MD,Visitation MD,Youth MD'),  -- admin: every tagged ministry
    ('02', 'Home Cells MD'),                 -- home-cell member
    ('03', 'Visitation MD'),                 -- visitation member
    ('05', 'Visitation MD'),                 -- pastor on no team: Visitation of their branch (Q4)
    ('06', ''),                              -- serves in Choir only
    ('07', ''),                              -- assignment ended last year
    ('08', 'Visitation VA'),                 -- other branch
    ('09', ''),                              -- members_viewer grant is not a team
    ('10', 'Home Cells MD,SMT MD,True Vine MD,Visitation MD,Youth MD'),  -- admin + pastor: no duplicates
    ('11', 'Youth MD'), ('12', 'SMT MD'), ('13', 'True Vine MD')
  LOOP
    PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || _who, false);
    SELECT coalesce(string_agg(name, ',' ORDER BY name), '') INTO _got FROM church.my_care_workspaces();
    IF _got <> _want THEN
      RAISE EXCEPTION 'FAIL 2: user % should get [%], got [%]', _who, _want, _got;
    END IF;
  END LOOP;
  RAISE NOTICE 'PASS 2 (workspaces: admin, members of tagged ministries, pastors get Visitation, nobody else)';
END $a$;

-- =========================================================================
-- 3. Directory read for care teams, per branch
-- =========================================================================
DO $a$
DECLARE _n INT; _who TEXT;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false);
  SELECT count(*) INTO _n FROM church.people WHERE organization_id = '00000000-0000-0000-0000-0000000000d1';
  IF _n <> 15 THEN RAISE EXCEPTION 'FAIL 3a: home-cell member should read the 15 MD people, got %', _n; END IF;
  SELECT count(*) INTO _n FROM church.people WHERE organization_id = '00000000-0000-0000-0000-0000000000d2';
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 3b: home-cell member read % VA people', _n; END IF;

  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', false);
  SELECT count(*) INTO _n FROM church.people;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 3c: a choir member read % people', _n; END IF;

  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000007', false);
  SELECT count(*) INTO _n FROM church.households;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 3d: a former home-cell member read % households', _n; END IF;

  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000008', false);
  SELECT count(*) INTO _n FROM church.households;
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL 3e: VA visitation should read only its 1 household, got %', _n; END IF;
  -- never medical or pickup data (Mulu, Q3)
  FOR _who IN VALUES ('02'), ('03'), ('05'), ('11'), ('12'), ('13') LOOP
    PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || _who, false);
    SELECT (SELECT count(*) FROM church.person_sensitive) + (SELECT count(*) FROM church.person_emergency_contacts)
         + (SELECT count(*) FROM church.kids_pickup_authorizations) + (SELECT count(*) FROM church.kids_pickup_restrictions)
      INTO _n;
    IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 3f: care user % reads % medical / pickup rows', _who, _n; END IF;
  END LOOP;
  RAISE NOTICE 'PASS 3 (care teams read their own branch directory only, never medical or pickup)';
END $a$;

-- =========================================================================
-- 4. Home cell groups and rosters
-- =========================================================================
DO $a$
DECLARE _n INT;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false);
  SELECT count(*) INTO _n FROM church.groups;
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL 4a: home-cell member should see both home cells in the branch (not the discipleship group), saw %', _n; END IF;
  SELECT count(*) INTO _n FROM church.group_memberships WHERE group_id = '50000000-0000-0000-0000-000000000053';
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL 4j: home-cell member should see another group''s roster (filter by group)'; END IF;
  UPDATE church.groups SET name = 'Renamed' WHERE id = '50000000-0000-0000-0000-000000000053';
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 4k: edited a home cell outside their ministry (read only)'; END IF;
  BEGIN
    INSERT INTO church.group_memberships (organization_id, group_id, person_id, role_id)
    VALUES ('00000000-0000-0000-0000-0000000000d1', '50000000-0000-0000-0000-000000000053',
            '20000000-0000-0000-0000-000000000014', '60000000-0000-0000-0000-000000000061');
    RAISE EXCEPTION 'FAIL 4l: added someone to a home cell outside their ministry';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  INSERT INTO church.groups (organization_id, name, group_type_id, ministry_id, host_person_id, location, meeting_day)
  VALUES ('00000000-0000-0000-0000-0000000000d1', 'Bible Study East', '70000000-0000-0000-0000-000000000072',
          '30000000-0000-0000-0000-000000000031', '20000000-0000-0000-0000-000000000011', '1 Example St', 'friday');

  BEGIN
    INSERT INTO church.groups (organization_id, name, group_type_id, ministry_id)
    VALUES ('00000000-0000-0000-0000-0000000000d1', 'Choir group', '70000000-0000-0000-0000-000000000071', '30000000-0000-0000-0000-000000000033');
    RAISE EXCEPTION 'FAIL 4b: created a group under a ministry the user is not on';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    INSERT INTO church.groups (organization_id, name, group_type_id, ministry_id)
    VALUES ('00000000-0000-0000-0000-0000000000d1', 'Disc group', '70000000-0000-0000-0000-000000000073', '30000000-0000-0000-0000-000000000031');
    RAISE EXCEPTION 'FAIL 4c: created a non home-cell / bible-study group type';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  UPDATE church.groups SET is_active = false WHERE name = 'Bible Study East';
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL 4d: could not archive own group'; END IF;

  DELETE FROM church.groups WHERE id = '50000000-0000-0000-0000-000000000051';
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 4e: a team member deleted a group (archive only)'; END IF;

  UPDATE church.groups SET name = 'Hijacked' WHERE id = '50000000-0000-0000-0000-000000000052';
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 4f: edited a group outside their ministry'; END IF;

  BEGIN
    UPDATE church.groups SET ministry_id = '30000000-0000-0000-0000-000000000033'
     WHERE id = '50000000-0000-0000-0000-000000000051';
    RAISE EXCEPTION 'FAIL 4g: moved a group to a ministry the user is not on';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  INSERT INTO church.group_memberships (organization_id, group_id, person_id, role_id)
  VALUES ('00000000-0000-0000-0000-0000000000d1', '50000000-0000-0000-0000-000000000051',
          '20000000-0000-0000-0000-000000000013', '60000000-0000-0000-0000-000000000061');
  BEGIN
    INSERT INTO church.group_memberships (organization_id, group_id, person_id, role_id)
    VALUES ('00000000-0000-0000-0000-0000000000d1', '50000000-0000-0000-0000-000000000052',
            '20000000-0000-0000-0000-000000000013', '60000000-0000-0000-0000-000000000061');
    RAISE EXCEPTION 'FAIL 4h: added someone to a group outside their ministry';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', false);
  SELECT count(*) INTO _n FROM church.groups;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 4i: a visitation member sees % home-cell groups', _n; END IF;
  RAISE NOTICE 'PASS 4 (home cells: see every home cell / Bible study in the branch; manage own ministry''s only; archive not delete)';
END $a$;

-- =========================================================================
-- 5. Assignments: derived status, duplicates visible, reassignment
-- =========================================================================
DO $a$
DECLARE _a UUID; _b UUID; _s TEXT; _n INT;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', false);
  INSERT INTO church.visit_assignments (organization_id, ministry_id, household_id, window_kind, window_start, window_end)
  VALUES ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000032',
          '40000000-0000-0000-0000-000000000041', 'month', date_trunc('month', CURRENT_DATE)::DATE,
          (date_trunc('month', CURRENT_DATE) + interval '1 month - 1 day')::DATE)
  RETURNING id INTO _a;
  SELECT status INTO _s FROM church.visit_assignment_status WHERE id = _a;
  IF _s <> 'unassigned' THEN RAISE EXCEPTION 'FAIL 5a: new assignment is %, not unassigned', _s; END IF;

  INSERT INTO church.visit_assignment_visitors VALUES (_a, '00000000-0000-0000-0000-0000000000d1', '20000000-0000-0000-0000-000000000004');
  SELECT status INTO _s FROM church.visit_assignment_status WHERE id = _a;
  IF _s <> 'assigned' THEN RAISE EXCEPTION 'FAIL 5b: with a visitor it is %, not assigned', _s; END IF;

  -- reassign: swap the visitor
  DELETE FROM church.visit_assignment_visitors WHERE assignment_id = _a;
  INSERT INTO church.visit_assignment_visitors VALUES (_a, '00000000-0000-0000-0000-0000000000d1', '20000000-0000-0000-0000-000000000003');

  UPDATE church.visit_assignments SET scheduled_on = CURRENT_DATE + 1 WHERE id = _a;
  SELECT status INTO _s FROM church.visit_assignment_status WHERE id = _a;
  IF _s <> 'scheduled' THEN RAISE EXCEPTION 'FAIL 5c: with a date it is %, not scheduled', _s; END IF;

  -- a second, overlapping assignment for the same household: allowed, and visible as a duplicate
  INSERT INTO church.visit_assignments (organization_id, ministry_id, household_id, window_kind, window_start, window_end)
  VALUES ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000032',
          '40000000-0000-0000-0000-000000000041', 'between', CURRENT_DATE - 30, CURRENT_DATE - 1)
  RETURNING id INTO _b;
  SELECT status INTO _s FROM church.visit_assignment_status WHERE id = _b;
  IF _s <> 'overdue' THEN RAISE EXCEPTION 'FAIL 5d: past window is %, not overdue', _s; END IF;
  SELECT open_assignment_count INTO _n FROM church.visitation_coverage
   WHERE person_id = '20000000-0000-0000-0000-000000000011';
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL 5e: coverage should show 2 open assignments (duplicate), got %', _n; END IF;

  -- change the window
  UPDATE church.visit_assignments SET window_end = CURRENT_DATE + 7 WHERE id = _b;
  SELECT status INTO _s FROM church.visit_assignment_status WHERE id = _b;
  IF _s <> 'unassigned' THEN RAISE EXCEPTION 'FAIL 5f: moved window should no longer be overdue, is %', _s; END IF;

  UPDATE church.visit_assignments SET cancelled_at = now(), cancelled_reason = 'duplicate' WHERE id = _b;
  SELECT status INTO _s FROM church.visit_assignment_status WHERE id = _b;
  IF _s <> 'cancelled' THEN RAISE EXCEPTION 'FAIL 5g: cancelled is %', _s; END IF;

  BEGIN
    INSERT INTO church.visit_assignments (organization_id, ministry_id, household_id, window_kind, window_start, window_end)
    VALUES ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000031',
            '40000000-0000-0000-0000-000000000042', 'on', CURRENT_DATE, CURRENT_DATE);
    RAISE EXCEPTION 'FAIL 5h: an assignment was filed under a home-cell ministry';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  BEGIN
    INSERT INTO church.visit_assignments (organization_id, ministry_id, household_id, window_kind, window_start, window_end)
    VALUES ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000032',
            '40000000-0000-0000-0000-000000000042', 'on', CURRENT_DATE, CURRENT_DATE + 3);
    RAISE EXCEPTION 'FAIL 5i: an "on" window spanned several days';
  EXCEPTION WHEN check_violation THEN NULL; END;

  DELETE FROM church.visit_assignments WHERE id = _b;
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 5j: a team member hard-deleted an assignment'; END IF;
  RAISE NOTICE 'PASS 5 (assignment status derived; duplicates counted; reassign, re-window, cancel)';
END $a$;

-- =========================================================================
-- 6. Logging a visit closes the assignment; prayer requests and privacy
-- =========================================================================
DO $a$
DECLARE _a UUID; _v UUID; _v2 UUID; _s TEXT; _n INT;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', false);
  SELECT id INTO _a FROM church.visit_assignments
   WHERE household_id = '40000000-0000-0000-0000-000000000041' AND cancelled_at IS NULL;

  _v := church.log_visit(jsonb_build_object(
    'organization_id', '00000000-0000-0000-0000-0000000000d1',
    'ministry_id', '30000000-0000-0000-0000-000000000032',
    'household_id', '40000000-0000-0000-0000-000000000041',
    'visit_type', 'home', 'notes', 'Fictional note',
    'visitor_ids', jsonb_build_array('20000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000004'),
    'prayer_request', 'Private fictional request', 'prayer_private', true,
    'follow_up_needed', true, 'follow_up_on', CURRENT_DATE + 14,
    'assignment_id', _a));
  SELECT status INTO _s FROM church.visit_assignment_status WHERE id = _a;
  IF _s <> 'visited' THEN RAISE EXCEPTION 'FAIL 6a: logging the visit left the assignment %', _s; END IF;
  SELECT count(*) INTO _n FROM church.visit_visitors WHERE visit_id = _v;
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL 6b: expected 2 visitors on the visit, got %', _n; END IF;

  -- auto-close with no assignment named: same household, same ministry
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', false);
  INSERT INTO church.visit_assignments (organization_id, ministry_id, household_id, window_kind, window_start, window_end)
  VALUES ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000032',
          '40000000-0000-0000-0000-000000000042', 'week', CURRENT_DATE, CURRENT_DATE + 6)
  RETURNING id INTO _a;
  _v2 := church.log_visit(jsonb_build_object(
    'organization_id', '00000000-0000-0000-0000-0000000000d1',
    'ministry_id', '30000000-0000-0000-0000-000000000032',
    'household_id', '40000000-0000-0000-0000-000000000042',
    'visit_type', 'phone',
    'visitor_ids', jsonb_build_array('20000000-0000-0000-0000-000000000004'),
    'prayer_request', 'Shared fictional request'));
  SELECT status INTO _s FROM church.visit_assignment_status WHERE id = _a;
  IF _s <> 'visited' THEN RAISE EXCEPTION 'FAIL 6c: an open assignment for the visited household stayed %', _s; END IF;

  -- 04 (same team) cannot see 03's PRIVATE request, can see the shared one
  SELECT count(*) INTO _n FROM church.prayer_requests WHERE is_private;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 6d: a team member who did not write it sees a private request'; END IF;
  SELECT count(*) INTO _n FROM church.prayer_requests WHERE NOT is_private;
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL 6e: team member should see the 1 shared request, got %', _n; END IF;
  -- and cannot edit someone else's request
  UPDATE church.prayer_requests SET request = 'changed' WHERE created_by <> auth.uid();
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 6f: edited a prayer request someone else wrote'; END IF;

  -- the writer sees their own private request
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', false);
  SELECT count(*) INTO _n FROM church.prayer_requests WHERE is_private;
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL 6g: the writer cannot see their own private request'; END IF;

  -- the pastor sees both, may edit, may not change the writer
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', false);
  SELECT count(*) INTO _n FROM church.prayer_requests;
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL 6h: the pastor should see 2 requests, got %', _n; END IF;
  SELECT count(*) INTO _n FROM church.visits;
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL 6i: the pastor should see 2 visits, got %', _n; END IF;
  UPDATE church.prayer_requests SET answered_at = now() WHERE is_private;
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL 6j: the pastor could not mark a request answered'; END IF;
  BEGIN
    UPDATE church.prayer_requests SET created_by = auth.uid() WHERE is_private;
    RAISE EXCEPTION 'FAIL 6k: a prayer request''s writer was changed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- the admin (not a pastor) sees the shared request but not the private one
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', false);
  SELECT count(*) INTO _n FROM church.prayer_requests;
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL 6l: admin without pastoral_care should see 1 (shared) request, got %', _n; END IF;
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000010', false);
  SELECT count(*) INTO _n FROM church.prayer_requests;
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL 6p: admin WITH pastoral_care should see both requests, got %', _n; END IF;

  -- home-cell member, choir member, members_viewer, other branch: nothing
  FOR _s IN VALUES ('02'), ('06'), ('09'), ('08') LOOP
    PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || _s, false);
    SELECT (SELECT count(*) FROM church.visits) + (SELECT count(*) FROM church.prayer_requests)
         + (SELECT count(*) FROM church.visit_assignments) INTO _n;
    IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 6m: user % sees % visitation rows', _s, _n; END IF;
  END LOOP;

  -- a non-team member cannot log a visit, even through log_visit
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', false);
  BEGIN
    PERFORM church.log_visit(jsonb_build_object(
      'organization_id', '00000000-0000-0000-0000-0000000000d1',
      'ministry_id', '30000000-0000-0000-0000-000000000032',
      'household_id', '40000000-0000-0000-0000-000000000042', 'visit_type', 'home'));
    RAISE EXCEPTION 'FAIL 6n: a choir member logged a visit';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- VA visitation cannot log into MD
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000008', false);
  BEGIN
    PERFORM church.log_visit(jsonb_build_object(
      'organization_id', '00000000-0000-0000-0000-0000000000d1',
      'ministry_id', '30000000-0000-0000-0000-000000000032',
      'household_id', '40000000-0000-0000-0000-000000000042', 'visit_type', 'home'));
    RAISE EXCEPTION 'FAIL 6o: another branch''s visitation team logged a visit here';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RAISE NOTICE 'PASS 6 (log_visit closes assignments; prayer privacy; nobody else sees visitation)';
END $a$;

-- =========================================================================
-- 7. Coverage board: everyone, one row per person, under their household
-- =========================================================================
DO $a$
DECLARE _r RECORD; _n INT; _a UUID;
BEGIN
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', false);
  SELECT count(*) INTO _n FROM church.visitation_coverage;
  IF _n <> 15 THEN RAISE EXCEPTION 'FAIL 7a: MD board should list all 15 MD people, got %', _n; END IF;

  -- a household visit covers each of its members, and says who went
  SELECT * INTO _r FROM church.visitation_coverage WHERE person_id = '20000000-0000-0000-0000-000000000011';
  IF _r.household_id IS DISTINCT FROM '40000000-0000-0000-0000-000000000041'::UUID
     OR _r.last_visited_on IS DISTINCT FROM CURRENT_DATE
     OR _r.last_visited_by IS DISTINCT FROM 'Sample Visitorone, Sample Visitortwo'
     OR _r.open_assignment_id IS NOT NULL OR _r.open_assignment_count <> 0 THEN
    RAISE EXCEPTION 'FAIL 7b: person 11 should be under household A, visited today by both, nothing open: %', row_to_json(_r);
  END IF;

  -- someone with no household shows on their own
  SELECT * INTO _r FROM church.visitation_coverage WHERE person_id = '20000000-0000-0000-0000-000000000014';
  IF _r.person_id IS NULL OR _r.household_id IS NOT NULL OR _r.last_visit_id IS NOT NULL THEN
    RAISE EXCEPTION 'FAIL 7c: person 14 should be listed alone, never visited: %', row_to_json(_r);
  END IF;

  -- an assignment on a PERSON, then one on their HOUSEHOLD: the person is
  -- now doubly assigned (warning), the housemate singly.
  INSERT INTO church.visit_assignments (organization_id, ministry_id, person_id, window_kind, window_start, window_end)
  VALUES ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000032',
          '20000000-0000-0000-0000-000000000012', 'on', CURRENT_DATE + 2, CURRENT_DATE + 2);
  SELECT open_assignment_count INTO _n FROM church.visitation_coverage WHERE person_id = '20000000-0000-0000-0000-000000000012';
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL 7d: person 12 should have 1 open assignment, got %', _n; END IF;
  SELECT open_assignment_count INTO _n FROM church.visitation_coverage WHERE person_id = '20000000-0000-0000-0000-000000000011';
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 7e: a person-level assignment leaked to the housemate (%)', _n; END IF;
  INSERT INTO church.visit_assignments (organization_id, ministry_id, household_id, window_kind, window_start, window_end)
  VALUES ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000032',
          '40000000-0000-0000-0000-000000000041', 'week', CURRENT_DATE, CURRENT_DATE + 6);
  SELECT open_assignment_count INTO _n FROM church.visitation_coverage WHERE person_id = '20000000-0000-0000-0000-000000000012';
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL 7f: person 12 should show the duplicate (2 open), got %', _n; END IF;
  SELECT open_assignment_count INTO _n FROM church.visitation_coverage WHERE person_id = '20000000-0000-0000-0000-000000000011';
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL 7g: household assignment should show on person 11, got %', _n; END IF;

  -- a single person: assign, then visit them; the visit closes it on its own
  INSERT INTO church.visit_assignments (organization_id, ministry_id, person_id, window_kind, window_start, window_end)
  VALUES ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000032',
          '20000000-0000-0000-0000-000000000014', 'month', date_trunc('month', CURRENT_DATE)::DATE,
          (date_trunc('month', CURRENT_DATE) + interval '1 month - 1 day')::DATE)
  RETURNING id INTO _a;
  PERFORM church.log_visit(jsonb_build_object(
    'organization_id', '00000000-0000-0000-0000-0000000000d1',
    'ministry_id', '30000000-0000-0000-0000-000000000032',
    'person_id', '20000000-0000-0000-0000-000000000014', 'visit_type', 'hospital',
    'visitor_ids', jsonb_build_array('20000000-0000-0000-0000-000000000003')));
  SELECT * INTO _r FROM church.visitation_coverage WHERE person_id = '20000000-0000-0000-0000-000000000014';
  IF _r.last_visited_on IS DISTINCT FROM CURRENT_DATE OR _r.last_visited_by IS DISTINCT FROM 'Sample Visitorone'
     OR _r.last_visit_type IS DISTINCT FROM 'hospital' OR _r.open_assignment_count <> 0 THEN
    RAISE EXCEPTION 'FAIL 7h: person 14 should be visited today by Visitorone, nothing open: %', row_to_json(_r);
  END IF;

  -- the pastor sees the board; a home-cell member sees no visit data on it;
  -- a choir member sees nobody; the VA team sees only VA people
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', false);
  SELECT count(*) INTO _n FROM church.visitation_coverage WHERE last_visit_id IS NOT NULL;
  IF _n <> 4 THEN RAISE EXCEPTION 'FAIL 7i: pastor should see 4 visited people (A x2, B, 14), got %', _n; END IF;
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false);
  SELECT count(*) INTO _n FROM church.visitation_coverage
   WHERE last_visit_id IS NOT NULL OR open_assignment_count > 0;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 7j: a home-cell member sees visit data for % people', _n; END IF;
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', false);
  SELECT count(*) INTO _n FROM church.visitation_coverage;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 7k: a choir member sees % board rows', _n; END IF;
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000008', false);
  SELECT count(*) INTO _n FROM church.visitation_coverage;
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL 7l: VA team should see its 2 people, got %', _n; END IF;
  RAISE NOTICE 'PASS 7 (coverage board: everyone, under their household or alone; duplicates counted per person)';
END $a$;

-- =========================================================================
-- 8. The visitation team edits member records, and every change is kept
-- =========================================================================
DO $a$
DECLARE _n INT; _who TEXT; _child UUID; _calls INT;
BEGIN
  -- a visitation member fixes a name and a phone number
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', false);
  PERFORM church.update_person_details('20000000-0000-0000-0000-000000000011',
    jsonb_build_object('first_name', 'Demoedited', 'phone', '555-0101'));
  SELECT count(*) INTO _n FROM church.people_history
   WHERE person_id = '20000000-0000-0000-0000-000000000011' AND action = 'visitation_update'
     AND actor_id = auth.uid() AND actor_name = 'Test User 03'
     AND notes = 'Updated by the visitation team'
     AND field_name IN ('first_name', 'phone');
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL 8a: expected 2 history rows (first_name, phone) by user 03, got %', _n; END IF;

  -- not on the visitation team, or another branch's team: refused
  FOR _who IN VALUES ('02'), ('06'), ('07'), ('08'), ('09') LOOP
    PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || _who, false);
    BEGIN
      PERFORM church.update_person_details('20000000-0000-0000-0000-000000000011',
        jsonb_build_object('phone', '555-0199'));
      RAISE EXCEPTION 'FAIL 8b: user % edited a member record', _who;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;

  -- the office-only fields stay office-only; validation is unchanged
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', false);
  BEGIN
    PERFORM church.update_person_details('20000000-0000-0000-0000-000000000011',
      jsonb_build_object('is_active', false));
    RAISE EXCEPTION 'FAIL 8c: the visitation team archived a member';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    PERFORM church.update_person_details('20000000-0000-0000-0000-000000000011',
      jsonb_build_object('email', 'not-an-email'));
    RAISE EXCEPTION 'FAIL 8d: an invalid email was accepted';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'invalid_email' THEN RAISE; END IF;
  END;

  -- and there is no way round the function: no direct UPDATE on people
  UPDATE church.people SET phone = 'x' WHERE id = '20000000-0000-0000-0000-000000000012';
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 8e: the visitation team updated people directly'; END IF;

  -- a pastor on no team may edit too; the old self / admin labels still hold
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000005', false);
  PERFORM church.update_person_details('20000000-0000-0000-0000-000000000013',
    jsonb_build_object('preferred_name', 'Demo3'));
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', false);
  PERFORM church.update_person_details('20000000-0000-0000-0000-000000000006',
    jsonb_build_object('phone', '555-0106'));
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', false);
  PERFORM church.update_person_details('20000000-0000-0000-0000-000000000012',
    jsonb_build_object('phone', '555-0112'));
  SELECT count(*) INTO _n FROM church.people_history h WHERE
       (h.person_id = '20000000-0000-0000-0000-000000000013' AND h.action = 'visitation_update')
    OR (h.person_id = '20000000-0000-0000-0000-000000000006' AND h.action = 'self_update')
    OR (h.person_id = '20000000-0000-0000-0000-000000000012' AND h.action = 'admin_update');
  IF _n <> 3 THEN RAISE EXCEPTION 'FAIL 8f: pastor / self / admin history labels wrong (% of 3)', _n; END IF;

  -- household address: through the existing household form function, logged
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', false);
  PERFORM church.update_my_household('40000000-0000-0000-0000-000000000041',
    jsonb_build_object('address_line1', '2 Example Ave', 'city', 'Wheaton'));
  SELECT count(*) INTO _n FROM church.household_history
   WHERE household_id = '40000000-0000-0000-0000-000000000041'
     AND actor_id = auth.uid() AND notes = 'Updated by the visitation team'
     AND ((field_name = 'address_line1' AND old_value IS NULL AND new_value = '2 Example Ave')
       OR (field_name = 'city' AND old_value = 'Silver Spring' AND new_value = 'Wheaton'));
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL 8g: expected 2 household history rows with old/new, got %', _n; END IF;
  BEGIN
    PERFORM church.update_my_household('40000000-0000-0000-0000-000000000041',
      jsonb_build_object('notes', 'office note'));
    RAISE EXCEPTION 'FAIL 8h: the household office notes were editable';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'unknown_field%' THEN RAISE; END IF;
  END;
  FOR _who IN VALUES ('02'), ('06'), ('08') LOOP
    PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || _who, false);
    BEGIN
      PERFORM church.update_my_household('40000000-0000-0000-0000-000000000041',
        jsonb_build_object('city', 'Nowhere'));
      RAISE EXCEPTION 'FAIL 8i: user % edited a household', _who;
    EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  END LOOP;

  -- the history trigger catches every path, e.g. the office's direct update
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', false);
  UPDATE church.households SET postal_code = '20902' WHERE id = '40000000-0000-0000-0000-000000000041';
  SELECT count(*) INTO _n FROM church.household_history
   WHERE field_name = 'postal_code' AND actor_id = auth.uid() AND new_value = '20902';
  IF _n <> 1 THEN RAISE EXCEPTION 'FAIL 8j: a direct office edit was not logged'; END IF;

  -- who can read the edit history
  FOR _who, _n IN VALUES ('03', 1), ('05', 1), ('09', 1), ('02', 0), ('06', 0), ('08', 0) LOOP
    PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || _who, false);
    IF (SELECT count(*) > 0 FROM church.household_history)::INT <> _n
       OR (SELECT count(*) > 0 FROM church.people_history)::INT <> _n THEN
      RAISE EXCEPTION 'FAIL 8k: user % history visibility should be %', _who, _n;
    END IF;
  END LOOP;

  -- a child added to a family by the visitation team, without medical details
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', false);
  SELECT count(*) INTO _calls FROM church.stub_sensitive_calls;
  BEGIN
    PERFORM church.add_child_to_household('40000000-0000-0000-0000-000000000042',
      jsonb_build_object('first_name', 'Kidone', 'allergies', 'peanuts'));
    RAISE EXCEPTION 'FAIL 8l: the visitation team recorded a child''s allergies';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  _child := church.add_child_to_household('40000000-0000-0000-0000-000000000042',
    jsonb_build_object('first_name', 'Kidone'));
  IF NOT EXISTS (SELECT 1 FROM church.household_members
                  WHERE person_id = _child AND household_id = '40000000-0000-0000-0000-000000000042'
                    AND household_role = 'child')
     OR NOT EXISTS (SELECT 1 FROM church.people_history
                     WHERE person_id = _child AND action = 'visitation_update' AND actor_id = auth.uid())
     THEN
    RAISE EXCEPTION 'FAIL 8m: the child was not added like registration does, or not logged';
  END IF;
  IF (SELECT count(*) FROM church.stub_sensitive_calls) <> _calls + 1 THEN
    RAISE EXCEPTION 'FAIL 8n: expected exactly one (empty) medical call';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false);
  BEGIN
    PERFORM church.add_child_to_household('40000000-0000-0000-0000-000000000042',
      jsonb_build_object('first_name', 'Kidtwo'));
    RAISE EXCEPTION 'FAIL 8o: a home-cell member added a child';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RAISE NOTICE 'PASS 8 (visitation team and pastors edit people, households, children; all logged; office-only fields and medical stay closed)';
END $a$;

-- =========================================================================
-- 9. Youth, True Vine, SMT; one person = one record; Impact
-- =========================================================================
DO $a$
DECLARE _n INT; _new UUID; _kid UUID; _cls UUID; _gm UUID; _b UUID; _p13 UUID; _p14 UUID;
        _j JSONB; _r RECORD; _who TEXT;
BEGIN
  SELECT id INTO _kid FROM church.people WHERE first_name = 'Kidone';

  -- ---- find before you add ------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000011', false);
  BEGIN
    PERFORM church.care_add_person('00000000-0000-0000-0000-0000000000d1',
      jsonb_build_object('first_name', 'Demo', 'last_name', 'Personfour'));
    RAISE EXCEPTION 'FAIL 9a: a second record was created for someone already in the directory';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM <> 'possible_duplicate' THEN RAISE; END IF;
  END;
  _new := church.care_add_person('00000000-0000-0000-0000-0000000000d1',
    jsonb_build_object('first_name', 'Newyouth', 'last_name', 'Person', 'phone', '555-0150'));
  BEGIN
    PERFORM church.care_add_person('00000000-0000-0000-0000-0000000000d1',
      jsonb_build_object('first_name', 'Small', 'last_name', 'Child', 'is_child', true));
    RAISE EXCEPTION 'FAIL 9c: a ministry team created a child outside their family';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE 'unknown_field%' THEN RAISE; END IF;
  END;
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', false);
  BEGIN
    PERFORM church.care_add_person('00000000-0000-0000-0000-0000000000d1',
      jsonb_build_object('first_name', 'Not', 'last_name', 'Allowed'));
    RAISE EXCEPTION 'FAIL 9d: someone on no care team created a person';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- ---- Youth roster: links, never copies -----------------------------------
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000011', false);
  INSERT INTO church.ministry_members (organization_id, ministry_id, person_id, status) VALUES
    ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000035', _new, 'regular'),
    ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000035', _kid, 'regular'),
    ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000035',
     '20000000-0000-0000-0000-000000000014', 'member');
  -- the child under household B and the youth on the roster are ONE record
  IF (SELECT count(*) FROM church.people WHERE first_name = 'Kidone') <> 1
     OR NOT EXISTS (SELECT 1 FROM church.household_members hm WHERE hm.person_id = _kid
                     AND hm.household_id = '40000000-0000-0000-0000-000000000042') THEN
    RAISE EXCEPTION 'FAIL 9e: the youth on the roster is not the same record as the child in the family';
  END IF;
  BEGIN
    INSERT INTO church.ministry_members (organization_id, ministry_id, person_id)
    VALUES ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000035', _kid);
    RAISE EXCEPTION 'FAIL 9f: the same person was put on the roster twice';
  EXCEPTION WHEN unique_violation THEN NULL; END;

  -- ---- Youth classes: room, teachers, reassignment -------------------------
  INSERT INTO church.groups (organization_id, name, group_type_id, ministry_id, room_id)
  SELECT '00000000-0000-0000-0000-0000000000d1', 'Salvation Class A', t.id,
         '30000000-0000-0000-0000-000000000035', '80000000-0000-0000-0000-000000000081'
    FROM church.group_types t
   WHERE t.organization_id = '00000000-0000-0000-0000-0000000000d1' AND t.code = 'salvation_class'
  RETURNING id INTO _cls;
  BEGIN
    INSERT INTO church.groups (organization_id, name, group_type_id, ministry_id)
    VALUES ('00000000-0000-0000-0000-0000000000d1', 'Youth cell', '70000000-0000-0000-0000-000000000071',
            '30000000-0000-0000-0000-000000000035');
    RAISE EXCEPTION 'FAIL 9g: the Youth team created a home cell';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  SELECT id INTO _r FROM church.ministry_roles
   WHERE organization_id = '00000000-0000-0000-0000-0000000000d1' AND code = 'teacher';
  INSERT INTO church.group_memberships (organization_id, group_id, person_id, role_id)
  VALUES ('00000000-0000-0000-0000-0000000000d1', _cls, '20000000-0000-0000-0000-000000000003', _r.id)
  RETURNING id INTO _gm;
  -- reassign: end one teacher, add another (history kept)
  UPDATE church.group_memberships SET end_date = CURRENT_DATE WHERE id = _gm;
  INSERT INTO church.group_memberships (organization_id, group_id, person_id, role_id)
  VALUES ('00000000-0000-0000-0000-0000000000d1', _cls, '20000000-0000-0000-0000-000000000004', _r.id);
  INSERT INTO church.group_memberships (organization_id, group_id, person_id, role_id)
  VALUES ('00000000-0000-0000-0000-0000000000d1', _cls, _kid, '60000000-0000-0000-0000-000000000061');
  UPDATE church.groups SET name = 'x' WHERE id = '50000000-0000-0000-0000-000000000051';
  GET DIAGNOSTICS _n = ROW_COUNT;
  IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 9h: the Youth team edited a home cell'; END IF;

  _j := church.ministry_impact('30000000-0000-0000-0000-000000000035');
  IF (_j->>'headcount')::INT <> 3 OR jsonb_array_length(_j->'groups') <> 1
     OR (_j->'groups'->0->>'members')::INT <> 1 OR (_j->'groups'->0->>'teachers')::INT <> 1
     OR (_j->>'not_in_any_group')::INT <> 2 THEN
    RAISE EXCEPTION 'FAIL 9i: youth impact wrong: %', _j;
  END IF;

  -- the home-cell team does not see youth classes; SMT does not see the youth roster
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false);
  IF EXISTS (SELECT 1 FROM church.groups WHERE id = _cls) THEN
    RAISE EXCEPTION 'FAIL 9j: the home-cell team sees a youth class';
  END IF;
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000012', false);
  IF EXISTS (SELECT 1 FROM church.ministry_members) THEN
    RAISE EXCEPTION 'FAIL 9k: the SMT team sees the youth roster';
  END IF;

  -- ---- True Vine ----------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000013', false);
  INSERT INTO church.ministry_members (organization_id, ministry_id, person_id, status) VALUES
    ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000036',
     '20000000-0000-0000-0000-000000000012', 'member'),
    ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000036', _new, 'visitor');
  BEGIN
    INSERT INTO church.ministry_members (organization_id, ministry_id, person_id)
    VALUES ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000032',
            '20000000-0000-0000-0000-000000000013');
    RAISE EXCEPTION 'FAIL 9l: a roster row was filed under Visitation';
  EXCEPTION WHEN insufficient_privilege OR check_violation THEN NULL; END;
  SELECT count(*) INTO _n FROM church.ministry_members;
  IF _n <> 2 THEN RAISE EXCEPTION 'FAIL 9m: True Vine team should see only its 2 roster rows, got %', _n; END IF;
  _j := church.ministry_impact('30000000-0000-0000-0000-000000000036');
  IF (_j->>'headcount')::INT <> 2 OR (_j->'by_status'->>'member')::INT <> 1
     OR (_j->'by_status'->>'visitor')::INT <> 1 THEN
    RAISE EXCEPTION 'FAIL 9n: True Vine impact wrong: %', _j;
  END IF;

  -- ---- SMT ----------------------------------------------------------------
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000012', false);
  INSERT INTO church.smt_batches (organization_id, ministry_id, batch_number, starts_on, ends_on)
  VALUES ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000037', 1,
          DATE '2026-01-10', DATE '2026-06-10')
  RETURNING id INTO _b;
  BEGIN
    INSERT INTO church.smt_batches (organization_id, ministry_id, batch_number)
    VALUES ('00000000-0000-0000-0000-0000000000d1', '30000000-0000-0000-0000-000000000035', 9);
    RAISE EXCEPTION 'FAIL 9o: an SMT batch was filed under Youth';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO church.smt_participants (organization_id, batch_id, person_id, preferred_ministry_id)
  VALUES ('00000000-0000-0000-0000-0000000000d1', _b, '20000000-0000-0000-0000-000000000013',
          '30000000-0000-0000-0000-000000000033') RETURNING id INTO _p13;
  INSERT INTO church.smt_participants (organization_id, batch_id, person_id)
  VALUES ('00000000-0000-0000-0000-0000000000d1', _b, '20000000-0000-0000-0000-000000000014')
  RETURNING id INTO _p14;
  BEGIN
    UPDATE church.smt_participants SET service_status = 'serving' WHERE id = _p14;
    RAISE EXCEPTION 'FAIL 9p: "serving" was saved without saying where';
  EXCEPTION WHEN check_violation THEN NULL; END;

  PERFORM church.smt_record_follow_up(jsonb_build_object(
    'participant_id', _p14, 'service_status', 'serving',
    'serving_ministry_id', '30000000-0000-0000-0000-000000000033', 'notes', 'Fictional check-in'));
  -- an older check-in entered late does not undo the newer status
  PERFORM church.smt_record_follow_up(jsonb_build_object(
    'participant_id', _p14, 'service_status', 'not_yet', 'followed_up_on', CURRENT_DATE - 60));
  SELECT * INTO _r FROM church.smt_participants WHERE id = _p14;
  IF _r.service_status <> 'serving' OR (SELECT count(*) FROM church.smt_follow_ups WHERE participant_id = _p14) <> 2 THEN
    RAISE EXCEPTION 'FAIL 9q: follow-up history or current status wrong: %', row_to_json(_r);
  END IF;
  SELECT * INTO _r FROM church.smt_batch_report WHERE batch_id = _b;
  IF _r.participants <> 2 OR _r.serving_here <> 1 OR _r.pct_serving_here <> 50.0 OR _r.not_yet <> 1 THEN
    RAISE EXCEPTION 'FAIL 9r: batch report wrong: %', row_to_json(_r);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM church.smt_serving_where WHERE batch_id = _b
                  AND ministry_name = 'Choir MD' AND people = 1) THEN
    RAISE EXCEPTION 'FAIL 9s: "where are they serving" does not show Choir';
  END IF;
  _j := church.ministry_impact('30000000-0000-0000-0000-000000000037');
  IF (_j->>'pct_serving_any')::NUMERIC <> 50.0 OR jsonb_array_length(_j->'batches') <> 1 THEN
    RAISE EXCEPTION 'FAIL 9t: SMT impact wrong: %', _j;
  END IF;
  FOR _who IN VALUES ('03'), ('11'), ('13'), ('06') LOOP
    PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-0000000000' || _who, false);
    SELECT (SELECT count(*) FROM church.smt_batches) + (SELECT count(*) FROM church.smt_participants)
         + (SELECT count(*) FROM church.smt_follow_ups) INTO _n;
    IF _n <> 0 THEN RAISE EXCEPTION 'FAIL 9u: user % sees % SMT rows', _who, _n; END IF;
  END LOOP;
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', false);
  IF NOT EXISTS (SELECT 1 FROM church.smt_batch_report WHERE batch_id = _b) THEN
    RAISE EXCEPTION 'FAIL 9v: the admin cannot see the SMT report';
  END IF;

  -- ---- Impact for visitation and home cells; counted through the caller's RLS
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000004', false);
  _j := church.ministry_impact('30000000-0000-0000-0000-000000000032');
  IF (_j->>'visits_this_month')::INT <> 3 OR (_j->>'visited_recently')::INT <> 5
     OR (_j->>'people_in_scope')::INT <> (SELECT count(*) FROM church.visitation_coverage) THEN
    RAISE EXCEPTION 'FAIL 9w: visitation impact wrong: %', _j;
  END IF;
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', false);
  _j := church.ministry_impact('30000000-0000-0000-0000-000000000031');
  IF jsonb_array_length(_j->'groups') <> 2 OR (_j->>'people_in_groups')::INT <> 2 THEN
    RAISE EXCEPTION 'FAIL 9x: home-cell impact wrong: %', _j;
  END IF;
  PERFORM set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000006', false);
  _j := church.ministry_impact('30000000-0000-0000-0000-000000000032');
  IF coalesce((_j->>'visits_this_month')::INT, 0) <> 0 OR coalesce((_j->>'people_in_scope')::INT, 0) <> 0 THEN
    RAISE EXCEPTION 'FAIL 9y: an outsider learned visitation numbers: %', _j;
  END IF;
  RAISE NOTICE 'PASS 9 (youth, True Vine, SMT, find-before-add, impact)';
END $a$;

RESET ROLE;

-- As the owner: the child added by the visitation team got pickup permission
-- for the household's adult, as registration does (RLS hides this from teams).
DO $a$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM church.kids_pickup_authorizations k
                   JOIN church.people p ON p.id = k.child_person_id
                  WHERE p.first_name = 'Kidone'
                    AND k.authorized_person_id = '20000000-0000-0000-0000-000000000013') THEN
    RAISE EXCEPTION 'FAIL 8p: the added child has no pickup permission for the household adult';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM church.people_history h JOIN church.people p ON p.id = h.person_id
                  WHERE p.first_name = 'Newyouth' AND h.action = 'care_created'
                    AND h.actor_id = '10000000-0000-0000-0000-000000000011') THEN
    RAISE EXCEPTION 'FAIL 9b: a team-added person was not logged';
  END IF;
  RAISE NOTICE 'PASS 8p/9b (added child collectable by the household adult; team-added person logged)';
END $a$;

SELECT 'ALL MY MINISTRY TESTS PASSED' AS result;
