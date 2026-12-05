-- DOWN for 20260322443100_children_texts_are_opt_out
-- Generated 5 Dec 2026 from a snapshot of production taken BEFORE it was applied.
-- Run as one transaction:
--   supabase db query --remote --yes -f docs/rollback-dec4/20260322443100_children_texts_are_opt_out.down.sql
-- Run 443200's down before 443100's (newest first).
--
-- Puts back the OPT-IN rule (20260322442500): texts again go only to adults
-- who ticked the SMS box or whom the office recorded as saying yes. Nobody on
-- production had ticked it on 5 Dec, so texts effectively stop.
-- The consent form: republished WITH the required SMS box as a new version
-- (church.publish_consent_form_sms_option, from 442500). Signatures made on
-- the opt-out version stay valid; nobody has to sign again.

BEGIN;
-- church.sms_can_text: exactly as production had it before 5 Dec
CREATE OR REPLACE FUNCTION church.sms_can_text(_person_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'church', 'public'
AS $function$
  SELECT coalesce((
    SELECT p.is_active AND p.merged_into_person_id IS NULL AND NOT p.is_child
       AND p.notify_by_sms
       AND p.sms_consent_at IS NOT NULL
       AND p.sms_opted_out_at IS NULL
       AND length(church.sms_digits10(p.phone)) = 10
       AND church.sms_digits10(p.phone) = church.sms_digits10(p.sms_consent_phone)
      FROM church.people p WHERE p.id = _person_id), false)
$function$;
REVOKE ALL ON FUNCTION church.sms_can_text(_person_id uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION church.sms_can_text(_person_id uuid) TO service_role;
GRANT EXECUTE ON FUNCTION church.sms_can_text(_person_id uuid) TO postgres;
GRANT EXECUTE ON FUNCTION church.sms_can_text(_person_id uuid) TO PUBLIC;
-- church.sms_consent_status: exactly as production had it before 5 Dec
CREATE OR REPLACE FUNCTION church.sms_consent_status(_person_id uuid)
 RETURNS TABLE(can_text boolean, notify_by_sms boolean, consent_at timestamp with time zone, consent_phone text, phone text, phone_changed boolean, opted_out_at timestamp with time zone, consent_text text)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'church', 'public'
AS $function$
DECLARE p church.people%ROWTYPE;
BEGIN
  SELECT * INTO p FROM church.people WHERE id = _person_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'person_not_found'; END IF;
  IF NOT (p.profile_id = auth.uid()
          OR church.has_permission_in_org(p.organization_id,
               ARRAY['members_admin', 'members_viewer', 'kids_admin']::church.module_permission[])) THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY SELECT church.sms_can_text(p.id), p.notify_by_sms, p.sms_consent_at,
    p.sms_consent_phone, p.phone,
    (p.sms_consent_at IS NOT NULL
       AND church.sms_digits10(p.phone) <> church.sms_digits10(p.sms_consent_phone)),
    p.sms_opted_out_at, church.sms_consent_text(p.phone);
END;
$function$;
REVOKE ALL ON FUNCTION church.sms_consent_status(_person_id uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION church.sms_consent_status(_person_id uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION church.sms_consent_status(_person_id uuid) TO service_role;
GRANT EXECUTE ON FUNCTION church.sms_consent_status(_person_id uuid) TO postgres;
GRANT EXECUTE ON FUNCTION church.sms_consent_status(_person_id uuid) TO PUBLIC;
-- church.sms_consent_text: exactly as production had it before 5 Dec
CREATE OR REPLACE FUNCTION church.sms_consent_text(_phone text)
 RETURNS text
 LANGUAGE sql
 STABLE
 SET search_path TO 'church', 'public'
AS $function$
  SELECT replace(church.sms_consent_form_option()->>'text', '[phone]',
                 church.sms_phone_display(_phone))
$function$;
REVOKE ALL ON FUNCTION church.sms_consent_text(_phone text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION church.sms_consent_text(_phone text) TO authenticated;
GRANT EXECUTE ON FUNCTION church.sms_consent_text(_phone text) TO service_role;
GRANT EXECUTE ON FUNCTION church.sms_consent_text(_phone text) TO postgres;
GRANT EXECUTE ON FUNCTION church.sms_consent_text(_phone text) TO PUBLIC;
SELECT church.publish_consent_form_sms_option();
DROP FUNCTION IF EXISTS church.publish_consent_form_sms_info();
DROP FUNCTION IF EXISTS church.sms_children_info_text();

DELETE FROM supabase_migrations.schema_migrations WHERE version = '20260322443100';
NOTIFY pgrst, 'reload schema';
COMMIT;
