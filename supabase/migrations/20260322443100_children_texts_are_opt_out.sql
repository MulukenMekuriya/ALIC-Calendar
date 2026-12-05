-- Children Ministry texts are OPT-OUT (Mulu, 4 Dec 2026).
--
-- LOCAL ONLY so far: applied to the local preview, trialled against
-- production in a transaction that rolled back. NOT applied to production.
--
-- BEFORE (20260322442500): a Children Ministry text went only to an adult who
-- had ticked the required SMS box on the consent form (or whom the office had
-- recorded as saying yes), on the number they said yes for.
--
-- NOW: page-a-parent, pickup-code and pickup-confirmation texts go to EVERY
-- active adult in the household with a 10-digit mobile number, whether or not
-- they ever ticked a box. Skipped only:
--   * anyone who replied STOP (people.sms_opted_out_at, set by sms-inbound);
--     START clears it and they are texted again;
--   * anyone the office turned texts off for (their latest Children Ministry
--     entry in church.sms_consent_events is 'withdrawn'; an office "on"
--     or a START after it switches them back on).
-- HELP is unchanged. Every text still ends "Reply STOP to opt out."
-- people.notify_by_sms is no longer read here: it defaulted to false for
-- everyone and meant "never asked", not "said no".
--
-- Every Children Ministry text already goes through church.sms_can_text (via
-- church.sms_household_recipients), so page parent's "can_page" greys out
-- only when no adult has a textable number or all have opted out.
--
-- BUDGET TEXTS ARE UNCHANGED: church.sms_can_text_budget keeps its own opt-in.
--
-- THE FORM: the required "I agree to receive ... text messages" checkbox is
-- removed. In its place, after the safety section, an information line:
--   "We'll text you about your children (pickup codes, pages). Reply STOP
--    anytime to opt out."
-- Published as a NEW version of the form (signatures freeze their version;
-- nobody has to sign again: kids_consent_needs_resigning ignores the version).

-- ---------------------------------------------------------------------------
-- 1. The words, in one place
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION church.sms_children_info_text()
RETURNS TEXT
LANGUAGE sql IMMUTABLE
AS $$
  SELECT 'We''ll text you about your children (pickup codes, pages). Reply STOP anytime to opt out.'::TEXT
$$;
GRANT EXECUTE ON FUNCTION church.sms_children_info_text() TO authenticated;

-- What the office card shows under its switch, and what the consent log
-- records for an office "on". Same signature as 20260322442500.
CREATE OR REPLACE FUNCTION church.sms_consent_text(_phone TEXT)
RETURNS TEXT
LANGUAGE sql STABLE
SET search_path = church, public
AS $$
  SELECT church.sms_children_info_text()
$$;

-- ---------------------------------------------------------------------------
-- 2. The rule
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION church.sms_can_text(_person_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT coalesce((
    SELECT p.is_active AND p.merged_into_person_id IS NULL AND NOT p.is_child
       AND p.sms_opted_out_at IS NULL                                   -- STOP
       AND length(church.sms_digits10(p.phone)) = 10
       AND coalesce((SELECT e.event FROM church.sms_consent_events e     -- office "off"
                      WHERE e.person_id = p.id
                        AND e.program IN ('children', 'all')
                        AND e.event IN ('consented', 'withdrawn', 'opted_out', 'opted_in')
                      ORDER BY e.created_at DESC, e.id DESC
                      LIMIT 1), 'none') NOT IN ('withdrawn', 'opted_out')
      FROM church.people p WHERE p.id = _person_id), false)
$$;

-- The status a form shows. Same columns as 20260322442500; phone_changed is
-- always false now (a new number is texted like any other).
CREATE OR REPLACE FUNCTION church.sms_consent_status(_person_id UUID)
RETURNS TABLE (can_text BOOLEAN, notify_by_sms BOOLEAN, consent_at TIMESTAMPTZ,
               consent_phone TEXT, phone TEXT, phone_changed BOOLEAN,
               opted_out_at TIMESTAMPTZ, consent_text TEXT)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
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
    p.sms_consent_phone, p.phone, false, p.sms_opted_out_at,
    church.sms_consent_text(p.phone);
END;
$$;

-- ---------------------------------------------------------------------------
-- 3. The form: the checkbox becomes an information line
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION church.publish_consent_form_sms_info()
RETURNS INTEGER
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  d church.consent_documents%ROWTYPE;
  _info JSONB := jsonb_build_object(
    'key', 'text_messages', 'kind', 'statement', 'heading', 'Text messages',
    'text', church.sms_children_info_text());
  _body JSONB;
  _n INTEGER := 0;
BEGIN
  FOR d IN SELECT * FROM church.consent_documents
            WHERE code = 'kids_parent_consent' AND retired_at IS NULL
            FOR UPDATE
  LOOP
    -- Already done: no checkbox, not required, and the line word for word.
    IF NOT ('sms_consent' = ANY(d.required_acknowledgments))
       AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements(d.body) s,
                                     jsonb_array_elements(coalesce(s->'options', '[]')) o
                        WHERE o->>'key' = 'sms_consent')
       AND EXISTS (SELECT 1 FROM jsonb_array_elements(d.body) s WHERE s = _info) THEN
      CONTINUE;
    END IF;

    -- Drop the checkbox from every section and any older info line, then put
    -- the line right after the safety section (or last, if it is renamed).
    SELECT jsonb_agg(x ORDER BY ord)
      INTO _body
      FROM (
        SELECT CASE WHEN s ? 'options' AND jsonb_typeof(s->'options') = 'array' THEN
                 jsonb_set(s, '{options}', coalesce((
                   SELECT jsonb_agg(o ORDER BY n)
                     FROM jsonb_array_elements(s->'options') WITH ORDINALITY AS e(o, n)
                    WHERE o->>'key' <> 'sms_consent'), '[]'))
               ELSE s END AS x,
               (ord0 * 2)::NUMERIC AS ord
          FROM jsonb_array_elements(d.body) WITH ORDINALITY AS t(s, ord0)
         WHERE s->>'key' <> 'text_messages'
        UNION ALL
        SELECT _info, coalesce(
          (SELECT ord0 * 2 + 1 FROM jsonb_array_elements(d.body) WITH ORDINALITY AS t(s, ord0)
            WHERE s->>'key' = 'safety_acknowledgment'), 1e9)
      ) z;

    UPDATE church.consent_documents SET retired_at = now() WHERE id = d.id;
    INSERT INTO church.consent_documents (
      organization_id, code, version, title, body, body_sha256,
      required_acknowledgments, effective_from, published_by, published_by_name)
    VALUES (d.organization_id, d.code, d.version + 1, d.title, _body,
            church.consent_document_sha256(_body),
            array_remove(d.required_acknowledgments, 'sms_consent'),
            CURRENT_DATE, auth.uid(),
            'Children Ministry texts are opt-out (20260322443100)');
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END;
$$;
REVOKE ALL ON FUNCTION church.publish_consent_form_sms_info() FROM PUBLIC, anon, authenticated;

SELECT church.publish_consent_form_sms_info();

NOTIFY pgrst, 'reload schema';
