-- Minimal stand-in for the production objects that 20260322442400 and
-- 20260322442500 touch. Throwaway local postgres:15 only; never production.
-- Exact copies are marked COPY; simplified stand-ins are marked STUB.
CREATE EXTENSION IF NOT EXISTS pgcrypto;
DO $r$ BEGIN
  CREATE ROLE authenticated NOLOGIN; CREATE ROLE anon NOLOGIN;
  CREATE ROLE service_role NOLOGIN BYPASSRLS;
EXCEPTION WHEN duplicate_object THEN NULL; END $r$;

CREATE SCHEMA auth;
CREATE TABLE auth.users (id UUID PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS UUID LANGUAGE sql STABLE AS
$$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::UUID $$;

CREATE TABLE public.organizations (id UUID PRIMARY KEY, name TEXT, timezone TEXT DEFAULT 'America/New_York');
CREATE TABLE public.profiles (id UUID PRIMARY KEY, full_name TEXT, email TEXT);
CREATE TABLE public.user_organizations (user_id UUID, organization_id UUID, role TEXT,
  UNIQUE (user_id, organization_id));
CREATE TABLE public.rooms (id UUID PRIMARY KEY, organization_id UUID, name TEXT);

CREATE SCHEMA church;
CREATE TYPE church.module_permission AS ENUM ('members_admin', 'members_viewer',
  'members_import', 'kids_admin', 'kids_volunteer', 'leadership_viewer',
  'giving_admin', 'giving_viewer', 'kids_leader');
CREATE TABLE church.module_grants (user_id UUID, organization_id UUID,
  permission church.module_permission, UNIQUE (user_id, organization_id, permission));
-- COPY (20260320000200 family)
CREATE FUNCTION church.my_admin_orgs() RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public AS $$
  SELECT organization_id FROM public.user_organizations WHERE user_id = auth.uid() AND role = 'admin' $$;
CREATE FUNCTION church.my_orgs_with_any(_p church.module_permission[]) RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = church, public AS $$
  SELECT * FROM church.my_admin_orgs() UNION
  SELECT organization_id FROM church.module_grants WHERE user_id = auth.uid() AND permission = ANY(_p) $$;
CREATE FUNCTION church.has_permission_in_org(_o UUID, _p church.module_permission[]) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = church, public AS $$
  SELECT EXISTS (SELECT 1 FROM church.my_orgs_with_any(_p) o WHERE o = _o) $$;

CREATE TABLE church.people (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL,
  profile_id UUID, first_name TEXT NOT NULL, last_name TEXT NOT NULL, preferred_name TEXT,
  phone TEXT, email TEXT, is_child BOOLEAN NOT NULL DEFAULT false,
  school_grade_id UUID, birth_year SMALLINT, birth_month SMALLINT,
  is_active BOOLEAN NOT NULL DEFAULT true, merged_into_person_id UUID,
  notify_by_email BOOLEAN NOT NULL DEFAULT true,
  notify_by_sms BOOLEAN NOT NULL DEFAULT false, sms_consent_at TIMESTAMPTZ, sms_opted_out_at TIMESTAMPTZ,
  phone_digits TEXT GENERATED ALWAYS AS (regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g')) STORED,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE church.households (id UUID PRIMARY KEY, organization_id UUID NOT NULL, name TEXT);
CREATE TABLE church.household_members (household_id UUID, person_id UUID, end_date DATE,
  is_primary_contact BOOLEAN NOT NULL DEFAULT false);

CREATE TABLE church.kids_sessions (id UUID PRIMARY KEY, organization_id UUID, status TEXT DEFAULT 'open',
  service_label TEXT DEFAULT 'Second Service', session_date DATE DEFAULT current_date);
CREATE TABLE church.kids_session_rooms (kids_session_id UUID, room_id UUID, organization_id UUID,
  is_open BOOLEAN DEFAULT true, capacity_override INTEGER);
CREATE TABLE church.school_grades (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID,
  code TEXT, display_name TEXT, sort_order INTEGER);
CREATE TABLE church.kids_age_bands (id UUID PRIMARY KEY, display_name TEXT);
CREATE TABLE church.room_kids_config (room_id UUID PRIMARY KEY, organization_id UUID, label_room_name TEXT,
  sort_order INTEGER, capacity INTEGER, school_grade_id UUID, kids_age_band_id UUID,
  is_checkin_location BOOLEAN DEFAULT true);
CREATE TABLE church.kids_classroom_teachers (room_id UUID, person_id UUID, is_lead BOOLEAN DEFAULT false,
  effective_to DATE);
CREATE FUNCTION church.kids_sync_session_rooms(UUID) RETURNS TABLE (rooms_attached INT, rooms_closed INT)
LANGUAGE sql AS $$ SELECT 0, 0 $$;   -- STUB
CREATE TABLE church.kids_session_staffing (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID, kids_session_id UUID, room_id UUID, person_id UUID,
  role TEXT DEFAULT 'classroom_volunteer', ended_at TIMESTAMPTZ);
CREATE TABLE church.kids_leader_scope (user_id UUID, organization_id UUID, room_id UUID);
-- COPY (kids_leader_orgs, latest); STUB child_has_active_restriction
CREATE FUNCTION church.kids_leader_orgs() RETURNS SETOF UUID LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public AS $$
  SELECT church.my_orgs_with_any(ARRAY['kids_admin', 'kids_leader', 'leadership_viewer']::church.module_permission[]) $$;
CREATE FUNCTION church.child_has_active_restriction(UUID) RETURNS BOOLEAN LANGUAGE sql AS $$ SELECT false $$;
-- COPY (20260321000700)
CREATE FUNCTION church.kids_leader_sees_all_rooms(_organization_id UUID) RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = church, public AS $$
  SELECT NOT EXISTS (SELECT 1 FROM church.kids_leader_scope s
                      WHERE s.user_id = auth.uid() AND s.organization_id = _organization_id) $$;
CREATE FUNCTION church.kids_leader_room_ids(_organization_id UUID) RETURNS SETOF UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = church, public AS $$
  SELECT s.room_id FROM church.kids_leader_scope s
   WHERE s.user_id = auth.uid() AND s.organization_id = _organization_id
  UNION ALL
  SELECT k.room_id FROM church.room_kids_config k
   WHERE k.organization_id = _organization_id AND k.is_checkin_location
     AND church.kids_leader_sees_all_rooms(_organization_id) $$;

CREATE TABLE church.kids_check_in_batches (id UUID PRIMARY KEY, organization_id UUID,
  kids_session_id UUID, household_id UUID);
CREATE TABLE church.kids_check_ins (id UUID PRIMARY KEY, organization_id UUID, batch_id UUID,
  kids_session_id UUID, child_person_id UUID, room_id UUID, household_id UUID,
  status TEXT NOT NULL DEFAULT 'checked_in', tag_number INTEGER, label_room_name TEXT, label_child_name TEXT,
  label_allergy_flag BOOLEAN DEFAULT false, has_pickup_restriction BOOLEAN DEFAULT false,
  checked_in_at TIMESTAMPTZ DEFAULT now(), checked_out_at TIMESTAMPTZ,
  picked_up_by_person_id UUID, picked_up_by_name TEXT, checkout_method TEXT);
CREATE TABLE church.check_in_audit (organization_id UUID, action TEXT, outcome TEXT,
  check_in_id UUID, child_person_id UUID, station_id UUID, volunteer_id UUID,
  actor_auth_user_id UUID, actor_name TEXT, detail JSONB);

CREATE TABLE church.notification_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL,
  kind TEXT NOT NULL, channel TEXT NOT NULL DEFAULT 'email',
  recipient_person_id UUID, recipient_name TEXT, recipient_email TEXT, recipient_phone TEXT,
  child_person_id UUID, check_in_id UUID, check_in_ids UUID[], kids_session_id UUID,
  subject TEXT, body TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued',
  provider_message_id TEXT, error TEXT, attempts INTEGER NOT NULL DEFAULT 0,
  sent_by_person_id UUID, sent_by_name TEXT, sent_by_auth_user UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), sent_at TIMESTAMPTZ,
  claimed_at TIMESTAMPTZ, not_before TIMESTAMPTZ,
  CONSTRAINT chk_notification_kind CHECK (kind IN ('check_in', 'check_out', 'volunteer_message')),
  CONSTRAINT chk_notification_destination CHECK (recipient_email IS NOT NULL OR recipient_phone IS NOT NULL));

-- STUB of queue_child_notification (20260322210700): same 10-argument
-- signature; emails every active adult of the child's household who has an
-- email ("the email to everyone, as today").
CREATE FUNCTION church.queue_child_notification(_kind TEXT, _check_in_id UUID, _body TEXT,
  _subject TEXT DEFAULT NULL, _channel TEXT DEFAULT 'email', _sent_by_person_id UUID DEFAULT NULL,
  _sent_by_name TEXT DEFAULT NULL, _a TEXT DEFAULT NULL, _b TEXT DEFAULT NULL, _c TEXT DEFAULT NULL)
RETURNS INTEGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = church, public AS $$
DECLARE _n INTEGER;
BEGIN
  INSERT INTO church.notification_log (organization_id, kind, channel, recipient_person_id,
    recipient_name, recipient_email, check_in_id, subject, body, sent_by_person_id, sent_by_name)
  SELECT ci.organization_id, _kind, 'email', p.id, p.first_name, p.email, ci.id, _subject, _body,
         _sent_by_person_id, _sent_by_name
    FROM church.kids_check_ins ci
    JOIN church.household_members hm ON hm.household_id = ci.household_id AND hm.end_date IS NULL
    JOIN church.people p ON p.id = hm.person_id
   WHERE ci.id = _check_in_id AND NOT p.is_child AND p.email IS NOT NULL AND p.notify_by_email;
  GET DIAGNOSTICS _n = ROW_COUNT;
  RETURN _n;
END $$;

-- COPY of the type (20260320000800); STUB of resolve_actor: the identity comes
-- from test settings instead of shift tokens and volunteer rows.
--   test.kiosk = 'on'          -> the lobby kiosk
--   test.station_person = uuid -> a station shift token for that volunteer
--   otherwise                  -> the signed-in user (auth.uid()) and their grants
CREATE TYPE church.resolved_actor AS (organization_id UUID, person_id UUID, volunteer_id UUID,
  station_id UUID, actor_name TEXT, source TEXT, can_check_in BOOLEAN, can_check_out BOOLEAN,
  can_override BOOLEAN);
CREATE FUNCTION church.resolve_actor(_shift_token TEXT DEFAULT NULL) RETURNS church.resolved_actor
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = church, public AS $$
DECLARE a church.resolved_actor; _org UUID; p church.people%ROWTYPE;
BEGIN
  SELECT organization_id INTO _org FROM public.user_organizations WHERE user_id = auth.uid() LIMIT 1;
  IF current_setting('test.kiosk', true) = 'on' THEN
    a := (_org, NULL, NULL, NULL, 'Check-in kiosk', 'kiosk', true, false, false); RETURN a;
  END IF;
  IF _shift_token IS NOT NULL THEN
    SELECT * INTO p FROM church.people WHERE id = _shift_token::UUID;
    a := (p.organization_id, p.id, gen_random_uuid(), gen_random_uuid(),
          p.first_name || ' ' || p.last_name, 'station', true, true, false); RETURN a;
  END IF;
  IF NOT church.has_permission_in_org(_org, ARRAY['kids_admin','kids_leader','kids_volunteer']::church.module_permission[]) THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO p FROM church.people WHERE profile_id = auth.uid() AND organization_id = _org LIMIT 1;
  a := (_org, p.id, NULL, NULL, coalesce(p.first_name || ' ' || p.last_name, 'Signed in'),
        'signed_in', true, true, false);
  RETURN a;
END $$;

-- The consent form (20260322210000 / 210100): the tables as in production;
-- the hash is a STUB (sha256 of the jsonb text, not the canonical digest).
CREATE TABLE church.consent_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL,
  code TEXT NOT NULL, version INTEGER NOT NULL, title TEXT NOT NULL, body JSONB NOT NULL,
  body_sha256 TEXT NOT NULL, required_acknowledgments TEXT[] NOT NULL DEFAULT '{}',
  effective_from DATE NOT NULL, retired_at TIMESTAMPTZ, published_by UUID,
  published_by_name TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_consent_document_version UNIQUE (organization_id, code, version));
CREATE UNIQUE INDEX uq_consent_document_current ON church.consent_documents (organization_id, code)
  WHERE retired_at IS NULL;
CREATE FUNCTION church.consent_document_sha256(_body JSONB) RETURNS TEXT LANGUAGE sql IMMUTABLE AS
$$ SELECT encode(digest(convert_to(_body::text, 'UTF8'), 'sha256'), 'hex') $$;
CREATE TABLE church.consent_signatures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID NOT NULL,
  household_id UUID, consent_document_id UUID NOT NULL REFERENCES church.consent_documents(id),
  document_code TEXT NOT NULL, document_version INTEGER NOT NULL, document_sha256 TEXT NOT NULL,
  signer_person_id UUID NOT NULL, signer_printed_name TEXT NOT NULL,
  signed_at TIMESTAMPTZ NOT NULL DEFAULT now(), answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  source TEXT NOT NULL, revoked_at TIMESTAMPTZ, reviewed_at TIMESTAMPTZ, pdf_storage_path TEXT);

-- For 20260322442600 (Grade 8). COPY: age_in_months (20260320000300) and
-- kids_is_past_eighth_grade (20260322390000). STUBS: child_consent_state
-- (covered = a live signature for the child's household), can_read_consent_pdf,
-- kids_join_names; the consent policy and reminder tables as in 20260322370000.
CREATE FUNCTION church.age_in_months(_birth_year SMALLINT, _birth_month SMALLINT, _as_of DATE)
RETURNS INTEGER LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE WHEN _birth_year IS NULL OR _birth_month IS NULL THEN NULL
    ELSE (EXTRACT(YEAR FROM _as_of)::INTEGER * 12 + EXTRACT(MONTH FROM _as_of)::INTEGER)
       - (_birth_year::INTEGER * 12 + _birth_month::INTEGER) END $$;
CREATE FUNCTION church.kids_is_past_eighth_grade(_organization_id UUID, _school_grade_id UUID,
  _birth_year SMALLINT, _birth_month SMALLINT)
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = church, public AS $$
  SELECT CASE
    WHEN _school_grade_id IS NOT NULL THEN coalesce((
      SELECT g.sort_order > coalesce((
               SELECT g8.sort_order FROM church.school_grades g8
               WHERE g8.organization_id = _organization_id AND g8.code = 'g8'), 100)
      FROM church.school_grades g WHERE g.id = _school_grade_id), false)
    ELSE coalesce(church.age_in_months(_birth_year, _birth_month,
           make_date(EXTRACT(YEAR FROM current_date)::INTEGER
                     - CASE WHEN EXTRACT(MONTH FROM current_date) >= 8 THEN 0 ELSE 1 END,
                     9, 1)) > 168, false)
  END $$;
CREATE FUNCTION church.child_consent_state(_child_person_id UUID, _for_household_id UUID DEFAULT NULL)
RETURNS TABLE (state TEXT, signature_id UUID, signed_at TIMESTAMPTZ, document_version INTEGER,
  medical_changed_at TIMESTAMPTZ, resign_due_by DATE)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = church, public AS $$
  SELECT CASE WHEN hm.household_id IS NULL THEN 'no_household'
              WHEN s.id IS NOT NULL THEN 'covered' ELSE 'not_signed' END,
         s.id, s.signed_at, s.document_version, NULL::TIMESTAMPTZ, NULL::DATE
    FROM (SELECT 1) one
    LEFT JOIN church.household_members hm ON hm.person_id = _child_person_id AND hm.end_date IS NULL
         AND (_for_household_id IS NULL OR hm.household_id = _for_household_id)
    LEFT JOIN LATERAL (SELECT * FROM church.consent_signatures cs
                        WHERE cs.household_id = hm.household_id AND cs.revoked_at IS NULL
                        ORDER BY cs.signed_at DESC LIMIT 1) s ON true
   LIMIT 1 $$;
CREATE FUNCTION church.can_read_consent_pdf(UUID) RETURNS BOOLEAN LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION church.kids_join_names(_names TEXT[]) RETURNS TEXT LANGUAGE sql IMMUTABLE AS
$$ SELECT array_to_string(_names, ' and ') $$;
CREATE TABLE church.people_history (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), organization_id UUID,
  person_id UUID, action TEXT, field_name TEXT, old_value TEXT, new_value TEXT, actor_id UUID,
  actor_name TEXT, notes TEXT, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE church.kids_consent_policy (organization_id UUID PRIMARY KEY, mode TEXT, enforce_from DATE);
CREATE TABLE church.kids_consent_reminders (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL, household_id UUID NOT NULL, sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_by UUID, sent_by_name TEXT, manual BOOLEAN NOT NULL, emails INTEGER NOT NULL);

GRANT USAGE ON SCHEMA auth, public, church TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA church TO service_role;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO authenticated;
-- Table privileges as in production (RLS, where a table has it, decides rows).
GRANT SELECT ON ALL TABLES IN SCHEMA church TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA church, auth TO authenticated;
