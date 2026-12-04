-- QR check-in harness: the production objects 20260322442800-443000 touch,
-- ON TOP OF the Children SMS prelude (../children_sms/prelude.sql, run first),
-- which already stands up people, households, sessions, rooms, grants, the
-- notification log, the consent tables and the resolve_actor STUB.
-- Throwaway local postgres:15 only; never production. All people fictional.
--
--   COPY  = exact production code. The functions themselves are pulled out of
--           the migration files at run time by copy_functions.py (see
--           run-local.sh), so they cannot drift from what production runs.
--   STUB  = a simplified stand-in, named as such.

-- ---------------------------------------------------------------- columns
-- The Children SMS prelude's tables carry only what its own tests need; the
-- check-in and check-out functions need the rest of production's columns.
ALTER TABLE church.people ADD COLUMN photo_path TEXT;
ALTER TABLE church.household_members ADD COLUMN is_primary_household BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE church.kids_age_bands ADD COLUMN code TEXT;
ALTER TABLE church.room_kids_config ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT true;
CREATE TABLE church.kids_events (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  auto_expire_minutes_after_end INTEGER DEFAULT 240);
ALTER TABLE church.kids_sessions ADD COLUMN kids_event_id UUID,
  ADD COLUMN starts_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN ends_at TIMESTAMPTZ NOT NULL DEFAULT now() + interval '2 hours',
  ADD COLUMN next_tag_number INTEGER NOT NULL DEFAULT 100;
ALTER TABLE church.kids_session_rooms ADD PRIMARY KEY (kids_session_id, room_id);

ALTER TABLE church.kids_check_in_batches ALTER COLUMN id SET DEFAULT gen_random_uuid(),
  ADD COLUMN client_batch_key TEXT, ADD COLUMN status TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN created_by_station_id UUID, ADD COLUMN created_by_volunteer_id UUID,
  ADD COLUMN created_by_name TEXT, ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD CONSTRAINT uq_kids_batches_client_key UNIQUE (kids_session_id, client_batch_key);

-- COPY of the columns and constraints of church.kids_check_ins (20260320000900,
-- 20260320001800) that the check-in and check-out functions write.
ALTER TABLE church.kids_check_ins ALTER COLUMN id SET DEFAULT gen_random_uuid(),
  ADD COLUMN label_age_band_code TEXT, ADD COLUMN label_allergy_short TEXT,
  ADD COLUMN label_special_needs_flag BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN checked_in_by_station_id UUID, ADD COLUMN checked_in_by_volunteer_id UUID,
  ADD COLUMN checked_in_by_name TEXT, ADD COLUMN dropped_off_by_person_id UUID,
  ADD COLUMN checked_out_by_station_id UUID, ADD COLUMN checked_out_by_volunteer_id UUID,
  ADD COLUMN checked_out_by_name TEXT, ADD COLUMN override_reason TEXT,
  ADD COLUMN override_verification TEXT, ADD COLUMN override_authorized_by_volunteer_id UUID,
  ADD COLUMN override_authorized_by_name TEXT, ADD COLUMN assignment_reason TEXT,
  ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD CONSTRAINT chk_kids_check_ins_status CHECK (status IN ('checked_in', 'checked_out', 'expired')),
  ADD CONSTRAINT chk_kids_check_ins_method CHECK (checkout_method IS NULL OR checkout_method IN
      ('qr', 'security_code', 'operator_override', 'system_auto')),
  ADD CONSTRAINT chk_kids_check_ins_checkout_complete CHECK (
    status <> 'checked_out' OR (checked_out_at IS NOT NULL AND checkout_method IS NOT NULL)),
  ADD CONSTRAINT chk_kids_check_ins_override CHECK (
    checkout_method <> 'operator_override'
    OR (override_reason IS NOT NULL
        AND (override_authorized_by_volunteer_id IS NOT NULL OR override_authorized_by_name IS NOT NULL))),
  ADD CONSTRAINT uq_kids_check_ins_tag UNIQUE (kids_session_id, tag_number);
CREATE UNIQUE INDEX uq_kids_check_ins_one_active_per_session
  ON church.kids_check_ins(kids_session_id, child_person_id) WHERE status = 'checked_in';

-- COPY of church.check_in_audit's columns and its action list as of
-- 20260322250000 (the latest before 442800), so 442800's DROP/ADD is exercised.
ALTER TABLE church.check_in_audit ADD COLUMN id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ADD COLUMN batch_id UUID, ADD COLUMN kids_session_id UUID, ADD COLUMN room_id UUID,
  ADD COLUMN created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ALTER COLUMN outcome SET DEFAULT 'success',
  ADD CONSTRAINT chk_check_in_audit_action CHECK (action = ANY (ARRAY[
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
    'access_log_read']));

-- ---------------------------------------------------------------- tables
-- COPY (20260320000900, 20260322340500)
CREATE TABLE church.crypto_config (id BOOLEAN PRIMARY KEY DEFAULT true, pickup_pepper BYTEA NOT NULL);
INSERT INTO church.crypto_config VALUES (true, gen_random_bytes(32));
CREATE TABLE church.kids_check_in_secrets (
  batch_id UUID PRIMARY KEY REFERENCES church.kids_check_in_batches(id) ON DELETE CASCADE,
  kids_session_id UUID NOT NULL, code_hash BYTEA NOT NULL, token_hash BYTEA NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, locked_until TIMESTAMPTZ,
  consumed_at TIMESTAMPTZ, rotated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(), pickup_code TEXT, pickup_token TEXT);
CREATE UNIQUE INDEX uq_kids_secrets_code_live ON church.kids_check_in_secrets(kids_session_id, code_hash)
  WHERE consumed_at IS NULL;
CREATE UNIQUE INDEX uq_kids_secrets_token_live ON church.kids_check_in_secrets(kids_session_id, token_hash)
  WHERE consumed_at IS NULL;

-- COPY of the columns the functions read (20260320000400, 20260320000900, 20260320011200)
CREATE TABLE church.person_sensitive (person_id UUID PRIMARY KEY, organization_id UUID,
  allergy_severity TEXT NOT NULL DEFAULT 'none', allergies TEXT, allergy_label_short TEXT,
  medications TEXT, special_needs TEXT, special_needs_flag BOOLEAN NOT NULL DEFAULT false);
CREATE TABLE church.kids_pickup_restrictions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID, child_person_id UUID NOT NULL, restricted_person_id UUID,
  restricted_person_name TEXT, reason_restricted TEXT, effective_from DATE NOT NULL DEFAULT current_date,
  effective_to DATE, lifted_at TIMESTAMPTZ, created_by_name TEXT);
CREATE TABLE church.kids_pickup_authorizations (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID, child_person_id UUID NOT NULL, authorized_person_id UUID NOT NULL,
  relationship_note TEXT, effective_from DATE NOT NULL DEFAULT current_date, effective_to DATE,
  lifted_at TIMESTAMPTZ, created_by_name TEXT, UNIQUE (child_person_id, authorized_person_id));
CREATE TABLE church.relationship_types (id UUID PRIMARY KEY, implies_guardianship BOOLEAN NOT NULL DEFAULT false);
CREATE TABLE church.person_relationships (person_id UUID, related_person_id UUID,
  relationship_type_id UUID, end_date DATE);
CREATE TABLE church.check_in_stations (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID, code TEXT, name TEXT, is_active BOOLEAN NOT NULL DEFAULT true,
  last_seen_at TIMESTAMPTZ);
-- COPY of the columns of kids_check_in_holds that kids_live_hold_for reads (20260322200200)
CREATE TABLE church.kids_check_in_holds (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID, child_person_id UUID NOT NULL, reason TEXT, status TEXT DEFAULT 'pending',
  raised_at TIMESTAMPTZ NOT NULL DEFAULT now(), expires_at TIMESTAMPTZ NOT NULL,
  serving_session_date DATE, settled_at TIMESTAMPTZ);
ALTER TABLE church.kids_consent_policy ADD COLUMN notice_text TEXT;
CREATE TABLE church.kids_consent_exceptions (id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID, child_person_id UUID NOT NULL, kids_session_id UUID NOT NULL);

-- ---------------------------------------------------------------- STUBS
-- STUB kids_serve_hold (20260322200200): records that the hold was served.
CREATE FUNCTION church.kids_serve_hold(_hold_id UUID, _kids_session_id UUID, _actor_name TEXT)
RETURNS BOOLEAN LANGUAGE sql AS $$
  UPDATE church.kids_check_in_holds SET status = 'serving' WHERE id = _hold_id RETURNING true $$;
-- STUB kids_record_late_pickup (20260322200100): a no-op that never raises,
-- which is the property check_out_children relies on.
CREATE FUNCTION church.kids_record_late_pickup(_check_in_id UUID, _source TEXT)
RETURNS UUID LANGUAGE sql AS $$ SELECT NULL::UUID $$;
-- STUB kids_refusal_message (20260322210900): the code, readable.
CREATE FUNCTION church.kids_refusal_message(_first_name TEXT, _code TEXT)
RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$ SELECT _first_name || ': ' || _code $$;
-- STUB household_contact_phone (20260321000200)
CREATE FUNCTION church.household_contact_phone(_household_id UUID)
RETURNS TEXT LANGUAGE sql STABLE AS $$ SELECT NULL::TEXT $$;
-- STUB age_band_for (20260320000300): no age bands in this harness.
CREATE FUNCTION church.age_band_for(_organization_id UUID, _birth_year SMALLINT,
  _birth_month SMALLINT, _as_of DATE DEFAULT CURRENT_DATE)
RETURNS UUID LANGUAGE sql STABLE AS $$ SELECT NULL::UUID $$;
-- STUB kids_preferred_room_for_child (20260322220000): no standing preferences.
CREATE FUNCTION church.kids_preferred_room_for_child(_kids_session_id UUID,
  _organization_id UUID, _child_person_id UUID)
RETURNS TABLE (room_id UUID, carried_years INTEGER) LANGUAGE sql STABLE AS
$$ SELECT NULL::UUID, NULL::INTEGER WHERE false $$;
-- The production check_in_children was replaced by DROP + CREATE across its
-- history; the Children SMS prelude stubs child_has_active_restriction, which
-- the COPY below replaces with the real one.
DROP FUNCTION church.child_has_active_restriction(UUID);
