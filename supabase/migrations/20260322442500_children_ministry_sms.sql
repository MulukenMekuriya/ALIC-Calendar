-- Children Ministry SMS: consent, page a parent (through the existing
-- send_parent_message), pickup confirmation, the rewritten pickup-code text,
-- and STOP / START / HELP.
--
-- NOT APPLIED. Validated only against a throwaway local Postgres
-- (supabase/tests/local/children_sms). Needs Mulu's approval before production.
-- Branch feature/children-sms, independent of My Ministry.
--
-- THE RULE (Mulu, 2 Dec 2026): every Children Ministry text goes ONLY to an
-- adult who has said yes, on the phone number they said yes for, and has not
-- replied STOP:
--     notify_by_sms AND sms_consent_at IS NOT NULL AND sms_opted_out_at IS NULL
--     AND the consent phone is still their phone.
-- Nobody has consent today, so on the day this ships NO texts go out. Paper
-- slips and emails are unchanged. Parents give consent with a REQUIRED
-- checkbox inside the existing Parent / Guardian Consent form (Mulu, 2 Dec:
-- no separate kiosk screen, no separate My Church checkbox), or the office
-- records consent a parent gave verbally or on paper. A STOP reply still
-- stops texts, whatever the form says; the printed slip and the email stay
-- the fallback.
--
-- NO PLACEHOLDERS (Mulu, 2 Dec 2026): there is no separate Terms page and no
-- church phone number. Terms & Privacy points at alic.org, and the HELP reply
-- ends "Help: alic.org". Both live in ONE place, church.sms_program below.
-- church.sms_go_live_blockers() is kept, and lists any setting that is still a
-- [PLACEHOLDER] (none today).
--
-- Wording approved by Mulu, 2 Dec 2026. Every text: one paragraph, a blank
-- line, then "Reply STOP to opt out." Plain GSM-7 characters only, one
-- segment (160 characters or fewer, the two newlines included).

-- ---------------------------------------------------------------------------
-- 1. Where consent lives on a person
-- ---------------------------------------------------------------------------
-- notify_by_sms, sms_consent_at and sms_opted_out_at already exist
-- (20260320001600). Two more:
ALTER TABLE church.people
  ADD COLUMN IF NOT EXISTS sms_consent_phone TEXT;

COMMENT ON COLUMN church.people.sms_consent_phone IS
  'The phone number the person said yes for. Consent counts only while it is '
  'still their phone: a new number needs a new yes.';

-- ---------------------------------------------------------------------------
-- 2. The one config spot
-- ---------------------------------------------------------------------------
CREATE TABLE church.sms_program (
  id SMALLINT PRIMARY KEY DEFAULT 1,
  terms_url TEXT NOT NULL DEFAULT 'alic.org',
  help_web TEXT NOT NULL DEFAULT 'alic.org',
  -- Bump when the consent wording changes; each consent records the version.
  consent_version INTEGER NOT NULL DEFAULT 1,
  page_cooldown INTERVAL NOT NULL DEFAULT interval '5 minutes',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_sms_program_single_row CHECK (id = 1)
);
INSERT INTO church.sms_program (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE church.sms_program ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone signed in can read the SMS program"
  ON church.sms_program FOR SELECT TO authenticated USING (true);
-- No write policy: changed by an operator at go-live, not from the app.
GRANT SELECT ON church.sms_program TO authenticated;
GRANT ALL ON church.sms_program TO service_role;

CREATE OR REPLACE FUNCTION church.sms_go_live_blockers()
RETURNS TABLE (setting TEXT, value TEXT)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT 'terms_url', terms_url FROM church.sms_program WHERE terms_url LIKE '[%]'
  UNION ALL
  SELECT 'help_web', help_web FROM church.sms_program WHERE help_web LIKE '[%]'
$$;
GRANT EXECUTE ON FUNCTION church.sms_go_live_blockers() TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Small pure helpers (tested one by one)
-- ---------------------------------------------------------------------------
-- The last ten digits: "(301) 555-0123", "+13015550123" and "3015550123" are
-- the same phone.
CREATE OR REPLACE FUNCTION church.sms_digits10(_phone TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
AS $$ SELECT right(regexp_replace(coalesce(_phone, ''), '[^0-9]', '', 'g'), 10) $$;

-- "(301) 555-0123" for the consent sentence.
CREATE OR REPLACE FUNCTION church.sms_phone_display(_phone TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE WHEN length(church.sms_digits10(_phone)) = 10
              THEN '(' || substr(church.sms_digits10(_phone), 1, 3) || ') '
                   || substr(church.sms_digits10(_phone), 4, 3) || '-'
                   || substr(church.sms_digits10(_phone), 7, 4)
              ELSE _phone END
$$;

-- A name made safe for a plain (GSM-7) text: accents folded to plain letters,
-- curly quotes and dashes straightened, anything else dropped, cut to _max.
-- NULL when nothing is left (a name written only in Amharic script); the
-- caller then says "your child".
CREATE OR REPLACE FUNCTION church.sms_safe_name(_name TEXT, _max INTEGER DEFAULT 20)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
AS $$
  SELECT NULLIF(left(btrim(regexp_replace(regexp_replace(
           translate(coalesce(_name, ''),
             'ÀÁÂÃÄÅàáâãäåÈÉÊËèéêëÌÍÎÏìíîïÒÓÔÕÖØòóôõöøÙÚÛÜùúûüÝýÿÑñÇç‘’‚“”„–—',
             'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOOooooooUUUUuuuuYyyNnCc''''''"""--'),
           '[^A-Za-z0-9 .''()&/-]', '', 'g'), '\s+', ' ', 'g')), _max), '')
$$;

-- "Hana", "Hana and Abel", "Hana, Abel and Liya".
CREATE OR REPLACE FUNCTION church.sms_name_list(_names TEXT[])
RETURNS TEXT
LANGUAGE sql IMMUTABLE
AS $$
  SELECT CASE coalesce(cardinality(_names), 0)
           WHEN 0 THEN NULL
           WHEN 1 THEN _names[1]
           ELSE array_to_string(_names[1:cardinality(_names) - 1], ', ')
                || ' and ' || _names[cardinality(_names)] END
$$;

-- 12:41 PM, in the branch's own time zone (default America/New_York).
CREATE OR REPLACE FUNCTION church.sms_clock(_at TIMESTAMPTZ, _organization_id UUID)
RETURNS TEXT
LANGUAGE sql STABLE
SET search_path = church, public
AS $$
  SELECT to_char(_at AT TIME ZONE coalesce(
           (SELECT o.timezone FROM public.organizations o WHERE o.id = _organization_id),
           'America/New_York'), 'FMHH12:MI AM')
$$;

-- May this person be texted right now? THE consent rule, in one place.
CREATE OR REPLACE FUNCTION church.sms_can_text(_person_id UUID)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT coalesce((
    SELECT p.is_active AND p.merged_into_person_id IS NULL AND NOT p.is_child
       AND p.notify_by_sms
       AND p.sms_consent_at IS NOT NULL
       AND p.sms_opted_out_at IS NULL
       AND length(church.sms_digits10(p.phone)) = 10
       AND church.sms_digits10(p.phone) = church.sms_digits10(p.sms_consent_phone)
      FROM church.people p WHERE p.id = _person_id), false)
$$;

-- The adults of a household who may be texted, optionally leaving one out
-- (the person who just picked up).
CREATE OR REPLACE FUNCTION church.sms_household_recipients(
  _household_id UUID, _except_person_id UUID DEFAULT NULL)
RETURNS TABLE (person_id UUID, name TEXT, phone TEXT)
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = church, public
AS $$
  SELECT DISTINCT ON (church.sms_digits10(p.phone))
         p.id, coalesce(p.preferred_name, p.first_name), p.phone
    FROM church.household_members hm
    JOIN church.people p ON p.id = hm.person_id
   WHERE hm.household_id = _household_id
     AND hm.end_date IS NULL
     AND p.id IS DISTINCT FROM _except_person_id
     AND church.sms_can_text(p.id)
   ORDER BY church.sms_digits10(p.phone), p.id
$$;
-- DISTINCT ON the phone: two adults sharing one number get ONE text.

REVOKE ALL ON FUNCTION church.sms_household_recipients(UUID, UUID) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. The texts (the approved wording, and nowhere else)
-- ---------------------------------------------------------------------------
-- Pickup code, at check-in and when a lost slip is reprinted.
--   ALIC Children Ministry: Hana and Abel are checked in. Your pickup code is
--   K7M2. Please show it at pickup.\n\nReply STOP to opt out.
CREATE OR REPLACE FUNCTION church.sms_body_pickup_code(_names TEXT[], _code TEXT)
RETURNS TEXT
LANGUAGE plpgsql IMMUTABLE
AS $$
DECLARE
  _n INTEGER := coalesce(cardinality(_names), 0);
  _safe TEXT[] := ARRAY(SELECT x FROM unnest(_names) x WHERE x IS NOT NULL);
  _who TEXT;
  _code_fmt TEXT := CASE WHEN length(_code) = 6
                         THEN left(_code, 3) || '-' || right(_code, 3) ELSE _code END;
  _body TEXT;
BEGIN
  -- A child whose name could not be written plainly makes the whole list
  -- "your children": half a list of names reads as if a child was missed.
  _who := CASE WHEN _n = 0 OR cardinality(_safe) < _n
               THEN CASE WHEN _n > 1 THEN 'Your ' || _n || ' children' ELSE 'Your child' END
               ELSE church.sms_name_list(_safe) END;
  _body := 'ALIC Children Ministry: ' || _who
           || CASE WHEN _n > 1 THEN ' are' ELSE ' is' END
           || ' checked in. Your pickup code is ' || _code_fmt
           || '. Please show it at pickup.' || E'\n\n' || 'Reply STOP to opt out.';
  IF length(_body) > 160 THEN
    RETURN church.sms_body_pickup_code(array_fill(NULL::TEXT, ARRAY[greatest(_n, 1)]), _code);
  END IF;
  RETURN _body;
END;
$$;

-- Page a parent. Reasons: needs_you, not_well, restroom, other. The sentence
-- is shared by the text and the email, so both say the same thing.
CREATE OR REPLACE FUNCTION church.page_reason_sentence(_reason TEXT, _child TEXT, _room TEXT)
RETURNS TEXT
LANGUAGE plpgsql IMMUTABLE
AS $$
DECLARE
  _mid TEXT := coalesce(_child, 'your child');     -- mid-sentence
  _lead TEXT := coalesce(_child, 'Your child');    -- starts a sentence
  _r TEXT := coalesce(church.sms_safe_name(_room, 24), 'the Children Ministry check-in desk');
  _line TEXT;
BEGIN
  _line := CASE _reason
    WHEN 'needs_you' THEN 'Please come to ' || _r || '. ' || _lead || ' is asking for you.'
    WHEN 'not_well'  THEN 'Please come to ' || _r || '. ' || _lead || ' isn''t feeling well.'
    WHEN 'restroom'  THEN 'Please come to ' || _r || '. ' || _lead || ' needs a little help in the restroom.'
    WHEN 'other'     THEN 'Please come to ' || _r || ' for ' || _mid || '.'
  END;
  IF _line IS NULL THEN RAISE EXCEPTION 'unknown_page_reason: %', _reason; END IF;
  RETURN _line;
END;
$$;

CREATE OR REPLACE FUNCTION church.sms_body_page(_reason TEXT, _child TEXT, _room TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE
AS $$
  SELECT 'ALIC Children Ministry: ' || church.page_reason_sentence(_reason, _child, _room)
         || E'\n\n' || 'Reply STOP to opt out.'
$$;

-- Pickup confirmation, to the household's OTHER adults.
--   ALIC Children Ministry: Hana and Abel were picked up by Selam at 12:41 PM.
--   Thank you for worshiping with us!\n\nReply STOP to opt out.
CREATE OR REPLACE FUNCTION church.sms_body_picked_up(_names TEXT[], _picker TEXT, _clock TEXT)
RETURNS TEXT
LANGUAGE plpgsql IMMUTABLE
AS $$
DECLARE
  _n INTEGER := coalesce(cardinality(_names), 0);
  _safe TEXT[] := ARRAY(SELECT x FROM unnest(_names) x WHERE x IS NOT NULL);
  _who TEXT;
  _body TEXT;
BEGIN
  _who := CASE WHEN _n = 0 OR cardinality(_safe) < _n
               THEN CASE WHEN _n > 1 THEN 'Your ' || _n || ' children' ELSE 'Your child' END
               ELSE church.sms_name_list(_safe) END;
  _body := 'ALIC Children Ministry: ' || _who
           || CASE WHEN _n > 1 THEN ' were' ELSE ' was' END || ' picked up'
           || coalesce(' by ' || _picker, '') || ' at ' || _clock
           || '. Thank you for worshiping with us!' || E'\n\n' || 'Reply STOP to opt out.';
  IF length(_body) > 160 AND cardinality(_safe) = _n THEN
    RETURN church.sms_body_picked_up(array_fill(NULL::TEXT, ARRAY[greatest(_n, 1)]), _picker, _clock);
  END IF;
  IF length(_body) > 160 AND _picker IS NOT NULL THEN
    RETURN church.sms_body_picked_up(_names, NULL, _clock);
  END IF;
  RETURN _body;
END;
$$;

-- The option, built from church.sms_program (Terms & Privacy: alic.org). If
-- that setting ever changes, republish the form with the function below.
CREATE OR REPLACE FUNCTION church.sms_consent_form_option()
RETURNS JSONB
LANGUAGE sql STABLE
SET search_path = church, public
AS $$
  SELECT jsonb_build_object(
    'key', 'sms_consent',
    'text', 'I agree to receive Children Ministry text messages at [phone]: '
         || 'pickup codes, pickup confirmations and messages from my child''s classroom. '
         || 'Up to 4 messages per visit. Message and data rates may apply. '
         || 'Reply STOP to opt out, HELP for help. Terms & Privacy: '
         || (SELECT terms_url FROM church.sms_program WHERE id = 1))
$$;

-- The consent sentence (approved), as the office card shows it for a person.
-- (Mulu, 2 Dec: the same words as the consent form's checkbox.)
CREATE OR REPLACE FUNCTION church.sms_consent_text(_phone TEXT)
RETURNS TEXT
LANGUAGE sql STABLE
SET search_path = church, public
AS $$
  SELECT replace(church.sms_consent_form_option()->>'text', '[phone]',
                 church.sms_phone_display(_phone))
$$;

-- The HELP reply (approved).
CREATE OR REPLACE FUNCTION church.sms_help_text()
RETURNS TEXT
LANGUAGE sql STABLE
SET search_path = church, public
AS $$
  SELECT 'ALIC Children Ministry alerts: pickup codes and classroom messages. '
         || 'Msg & data rates may apply. Reply STOP to opt out. Help: '
         || help_web
    FROM church.sms_program WHERE id = 1
$$;

GRANT EXECUTE ON FUNCTION church.sms_consent_text(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION church.sms_phone_display(TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. The consent log
-- ---------------------------------------------------------------------------
CREATE TABLE church.sms_consent_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID REFERENCES public.organizations(id) ON DELETE CASCADE,
  person_id UUID REFERENCES church.people(id) ON DELETE SET NULL,
  phone TEXT NOT NULL,
  event TEXT NOT NULL,
  source TEXT NOT NULL,
  consent_version INTEGER,
  consent_text TEXT,
  actor_auth_user UUID,
  actor_name TEXT,
  note TEXT,
  -- source 'consent_form': which form version and which signature.
  consent_document_version INTEGER,
  consent_signature_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_sms_consent_event CHECK (event IN
    ('consented', 'withdrawn', 'opted_out', 'opted_in', 'help')),
  CONSTRAINT chk_sms_consent_source CHECK (source IN
    ('consent_form', 'office', 'sms_reply'))
);
CREATE INDEX idx_sms_consent_events_person ON church.sms_consent_events(person_id, created_at DESC);
CREATE INDEX idx_sms_consent_events_phone ON church.sms_consent_events(church.sms_digits10(phone));

ALTER TABLE church.sms_consent_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Office and Children Ministry admins can read the consent log"
  ON church.sms_consent_events FOR SELECT TO authenticated
  USING (organization_id IN (SELECT * FROM church.my_orgs_with_any(
           ARRAY['members_admin', 'kids_admin']::church.module_permission[])));
-- Written only by the functions below.
GRANT SELECT ON church.sms_consent_events TO authenticated;
GRANT ALL ON church.sms_consent_events TO service_role;

-- Apply a yes / withdrawal to one person and log it. Internal.
CREATE OR REPLACE FUNCTION church.sms_apply_consent(
  _person_id UUID, _consent BOOLEAN, _source TEXT, _actor_name TEXT, _note TEXT DEFAULT NULL,
  _document_version INTEGER DEFAULT NULL, _signature_id UUID DEFAULT NULL,
  _consent_text TEXT DEFAULT NULL)
RETURNS VOID
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public
AS $$
DECLARE
  p church.people%ROWTYPE;
  _v INTEGER := (SELECT consent_version FROM church.sms_program WHERE id = 1);
BEGIN
  SELECT * INTO p FROM church.people WHERE id = _person_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'person_not_found'; END IF;
  IF _consent AND length(church.sms_digits10(p.phone)) <> 10 THEN
    RAISE EXCEPTION 'no_mobile_number_on_file';
  END IF;

  IF _consent THEN
    -- Ticking the box themselves is a fresh yes, even after a STOP
    -- (Mulu, 2 Dec). Twilio may still block the number until they text START;
    -- the screens say so.
    UPDATE church.people SET
      notify_by_sms = true, sms_consent_at = now(), sms_consent_phone = p.phone,
      sms_opted_out_at = NULL, updated_at = now()
    WHERE id = _person_id;
  ELSE
    UPDATE church.people SET notify_by_sms = false, updated_at = now() WHERE id = _person_id;
  END IF;

  INSERT INTO church.sms_consent_events (organization_id, person_id, phone, event, source,
    consent_version, consent_text, actor_auth_user, actor_name, note,
    consent_document_version, consent_signature_id)
  VALUES (p.organization_id, p.id, coalesce(p.phone, ''),
          CASE WHEN _consent THEN 'consented' ELSE 'withdrawn' END, _source,
          CASE WHEN _consent THEN _v END,
          CASE WHEN _consent THEN coalesce(_consent_text, church.sms_consent_text(p.phone)) END,
          auth.uid(), _actor_name, _note, _document_version, _signature_id);
END;
$$;
REVOKE ALL ON FUNCTION church.sms_apply_consent(UUID, BOOLEAN, TEXT, TEXT, TEXT, INTEGER, UUID, TEXT) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Giving consent: inside the Parent / Guardian Consent form, or the office
-- ---------------------------------------------------------------------------
-- THE FORM (Mulu, 2 Dec). A REQUIRED checkbox in section 3 of the existing
-- form, right after "I agree to remain reachable ... if ALIC contacts or pages
-- me", like the other acknowledgments. The form is a versioned, hashed
-- document (20260322210000): a signature freezes the words agreed to, so the
-- checkbox arrives as a NEW VERSION of the form, not an edit, and its key is
-- ADDED to that version's required_acknowledgments (sign_kids_consent then
-- refuses a signature without it). Earlier signatures keep their own version
-- and its own required list; nobody has to sign again
-- (kids_consent_needs_resigning does not look at the version).
--
-- The words are hashed, so they hold the token [phone]: the form screen and
-- the PDF put the signer's number there. The number is FROZEN into the
-- signature (answers.sms_consent_phone) by the trigger below. A signer with
-- no phone on file types one in the form (answers.sms_phone); the trigger
-- saves it to their record (only when they had none) and uses it.


-- Publish the form with the checkbox in it: a new version for every branch
-- whose live form lacks it or carries older wording. Same title; the required
-- list gains sms_consent; the old version is retired, never edited. Safe to run again: a form
-- that already carries this exact option is left alone. Run here, and again
-- whenever church.sms_program.terms_url changes.
CREATE OR REPLACE FUNCTION church.publish_consent_form_sms_option()
RETURNS INTEGER
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  d church.consent_documents%ROWTYPE;
  _opt JSONB := church.sms_consent_form_option();
  _body JSONB;
  _n INTEGER := 0;
BEGIN
  FOR d IN SELECT * FROM church.consent_documents
            WHERE code = 'kids_parent_consent' AND retired_at IS NULL
            FOR UPDATE
  LOOP
    -- Already there, word for word, and required: nothing to do.
    IF 'sms_consent' = ANY(d.required_acknowledgments)
       AND EXISTS (SELECT 1 FROM jsonb_array_elements(d.body) s,
                                 jsonb_array_elements(coalesce(s->'options', '[]')) o
                    WHERE o = _opt) THEN
      CONTINUE;
    END IF;

    -- Section 3: drop any older sms_consent option, then put this one right
    -- after safety_reachable (or last, if that item is ever renamed).
    SELECT jsonb_agg(
             CASE WHEN s->>'key' = 'safety_acknowledgment' THEN
               jsonb_set(s, '{options}', (
                 SELECT coalesce(jsonb_agg(x ORDER BY ord), '[]')
                   FROM (
                     SELECT o AS x, (n * 2)::NUMERIC AS ord
                       FROM jsonb_array_elements(s->'options') WITH ORDINALITY AS e(o, n)
                      WHERE o->>'key' <> 'sms_consent'
                     UNION ALL
                     SELECT _opt, coalesce(
                       (SELECT n * 2 + 1 FROM jsonb_array_elements(s->'options') WITH ORDINALITY AS e(o, n)
                         WHERE o->>'key' = 'safety_reachable'), 1e9)
                   ) z))
             ELSE s END
             ORDER BY ord0)
      INTO _body
      FROM jsonb_array_elements(d.body) WITH ORDINALITY AS t(s, ord0);

    IF NOT EXISTS (SELECT 1 FROM jsonb_array_elements(_body) s
                    WHERE s->>'key' = 'safety_acknowledgment') THEN
      RAISE EXCEPTION 'consent form % v% has no safety_acknowledgment section', d.organization_id, d.version;
    END IF;

    UPDATE church.consent_documents SET retired_at = now() WHERE id = d.id;
    INSERT INTO church.consent_documents (
      organization_id, code, version, title, body, body_sha256,
      required_acknowledgments, effective_from, published_by, published_by_name)
    VALUES (d.organization_id, d.code, d.version + 1, d.title, _body,
            church.consent_document_sha256(_body),
            -- required, like the other acknowledgments (Mulu, 2 Dec)
            array_append(array_remove(d.required_acknowledgments, 'sms_consent'), 'sms_consent'),
            CURRENT_DATE, auth.uid(),
            'Children Ministry texts (20260322442500)');
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END;
$$;
REVOKE ALL ON FUNCTION church.publish_consent_form_sms_option() FROM PUBLIC, anon, authenticated;

SELECT church.publish_consent_form_sms_option();

-- Ticking the box when the form is signed. BEFORE INSERT, so the signer's
-- mobile number is frozen into the signature itself (answers.sms_consent_phone,
-- which the PDF prints) and the consent is recorded in the same transaction.
-- A signer with no phone on file types one into the form (answers.sms_phone):
-- it is saved to their record, never over an existing number, and logged.
-- The trigger never stops a signature: with no usable number there is no
-- consent, and the form is still signed (the screen asks for a number first).
CREATE OR REPLACE FUNCTION church.consent_form_sms_choice()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = church, public
AS $$
DECLARE
  p church.people%ROWTYPE;
  _opt TEXT;
BEGIN
  IF coalesce(NEW.answers->>'sms_consent', '') NOT IN ('true', 'yes', 'on') THEN
    RETURN NEW;
  END IF;
  SELECT * INTO p FROM church.people WHERE id = NEW.signer_person_id;
  IF NOT FOUND THEN RETURN NEW; END IF;

  -- No phone on file: the number they typed into the form, if it is one.
  IF length(church.sms_digits10(p.phone)) <> 10
     AND length(church.sms_digits10(NEW.answers->>'sms_phone')) = 10
     AND length(regexp_replace(NEW.answers->>'sms_phone', '[^0-9]', '', 'g')) IN (10, 11) THEN
    UPDATE church.people SET phone = btrim(NEW.answers->>'sms_phone'), updated_at = now()
     WHERE id = p.id
     RETURNING * INTO p;
    INSERT INTO church.people_history (organization_id, person_id, action, field_name,
      old_value, new_value, actor_id, actor_name, notes)
    VALUES (p.organization_id, p.id, 'consent_form', 'phone', NULL, p.phone, auth.uid(),
            NEW.signer_printed_name, 'Added on the Parent / Guardian Consent form');
  END IF;

  IF length(church.sms_digits10(p.phone)) <> 10 THEN
    NEW.answers := NEW.answers || jsonb_build_object('sms_consent_phone', NULL);
    RETURN NEW;
  END IF;

  NEW.answers := NEW.answers
    || jsonb_build_object('sms_consent_phone', church.sms_phone_display(p.phone));

  -- The words they ticked, from the signed version of the form.
  SELECT o->>'text' INTO _opt
    FROM church.consent_documents d,
         jsonb_array_elements(d.body) s,
         jsonb_array_elements(coalesce(s->'options', '[]')) o
   WHERE d.id = NEW.consent_document_id AND o->>'key' = 'sms_consent'
   LIMIT 1;

  PERFORM church.sms_apply_consent(p.id, true, 'consent_form', NEW.signer_printed_name,
    'Ticked on the Parent / Guardian Consent form', NEW.document_version, NEW.id, _opt);
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS consent_form_sms_choice ON church.consent_signatures;
CREATE TRIGGER consent_form_sms_choice
  BEFORE INSERT ON church.consent_signatures
  FOR EACH ROW EXECUTE FUNCTION church.consent_form_sms_choice();

-- OFFICE. Consent a parent gave verbally or on paper, recorded by the office
-- (members_admin or kids_admin). A note saying how is required for a yes.
-- Volunteers at the desk cannot do this: they hold neither grant.
CREATE OR REPLACE FUNCTION church.office_set_sms_consent(_person_id UUID, _consent BOOLEAN, _note TEXT)
RETURNS VOID
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public
AS $$
DECLARE p church.people%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '28000'; END IF;
  SELECT * INTO p FROM church.people WHERE id = _person_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'person_not_found'; END IF;
  IF NOT church.has_permission_in_org(p.organization_id,
           ARRAY['members_admin', 'kids_admin']::church.module_permission[]) THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;
  IF _consent AND coalesce(btrim(_note), '') = '' THEN
    RAISE EXCEPTION 'say_how_consent_was_given';
  END IF;
  IF p.is_child THEN RAISE EXCEPTION 'children_are_not_texted'; END IF;
  PERFORM church.sms_apply_consent(_person_id, _consent, 'office',
    coalesce((SELECT full_name FROM public.profiles WHERE id = auth.uid()), 'Office'),
    nullif(btrim(_note), ''));
END;
$$;
GRANT EXECUTE ON FUNCTION church.office_set_sms_consent(UUID, BOOLEAN, TEXT) TO authenticated;

-- What a form shows: may we text this person, and why not.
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
    p.sms_consent_phone, p.phone,
    (p.sms_consent_at IS NOT NULL
       AND church.sms_digits10(p.phone) <> church.sms_digits10(p.sms_consent_phone)),
    p.sms_opted_out_at, church.sms_consent_text(p.phone);
END;
$$;
GRANT EXECUTE ON FUNCTION church.sms_consent_status(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. New kinds of notification, and how late is too late
-- ---------------------------------------------------------------------------
ALTER TABLE church.notification_log DROP CONSTRAINT IF EXISTS chk_notification_kind;
ALTER TABLE church.notification_log ADD CONSTRAINT chk_notification_kind CHECK (kind = ANY (ARRAY[
  'check_in', 'check_out', 'volunteer_message', 'kids_auto_expired',
  'kids_access_granted', 'kids_late_pickup', 'kids_check_in_held',
  'kids_hold_presented', 'kids_incident_raised', 'kids_incident_to_parent',
  'kids_medical_updated', 'kids_consent_resign_needed',
  'kids_consent_resign_reminder', 'kids_consent_resign_overdue',
  'kids_consent_signed', 'kids_consent_filed', 'kids_records_due',
  'kids_consent_requested', 'kids_family_message',
  -- 20260322442500
  'kids_parent_page', 'kids_pickup_confirmation']::TEXT[]));

-- Unchanged from 20260322420000 except the two marked lines: a page that is
-- 20 minutes late is useless (the teacher has moved on), and a pickup
-- confirmation follows the 3-hour rule of the other Sunday notices.
CREATE OR REPLACE FUNCTION church.claim_queued_notifications(_limit integer DEFAULT 50)
 RETURNS SETOF church.notification_log
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'church', 'public', 'extensions'
AS $function$
BEGIN
  -- One sender at a time. The lock makes the check below and the claim one
  -- step; a run that finds another mid-batch hands out nothing, and the next
  -- minute's run picks the rows up.
  PERFORM pg_advisory_xact_lock(hashtext('church.claim_queued_notifications'));
  IF EXISTS (SELECT 1 FROM church.notification_log n
              WHERE n.status = 'sending'
                AND n.claimed_at > now() - interval '2 minutes') THEN
    RETURN;
  END IF;

  -- A check-in, pickup or urgent classroom notice three hours late is worse
  -- than none: "Hana is checked in" on Monday morning helps nobody.
  UPDATE church.notification_log n
     SET status = 'skipped',
         error = 'not sent: more than 3 hours late, so no longer useful'
   WHERE n.status = 'queued'
     AND n.kind IN ('check_in', 'check_out', 'volunteer_message',
                    'kids_pickup_confirmation')                         -- 442500
     AND n.created_at < now() - interval '3 hours';

  UPDATE church.notification_log n                                       -- 442500
     SET status = 'skipped',
         error = 'not sent: a page more than 20 minutes late is no longer useful'
   WHERE n.status = 'queued'
     AND n.kind = 'kids_parent_page'
     AND n.created_at < now() - interval '20 minutes';

  RETURN QUERY
  WITH claimable AS (
    SELECT n.id
    FROM church.notification_log n
    WHERE n.attempts < 5
      AND (n.not_before IS NULL OR n.not_before <= now())
      AND (
        n.status = 'queued'
        OR (n.status = 'sending' AND n.claimed_at < now() - interval '5 minutes')
      )
    -- Bulk last: false sorts before true.
    ORDER BY (n.kind IN ('kids_family_message', 'kids_consent_requested')), n.created_at
    LIMIT greatest(1, least(coalesce(_limit, 50), 200))
    FOR UPDATE SKIP LOCKED
  )
  UPDATE church.notification_log n
     SET status = 'sending',
         claimed_at = now(),
         attempts = n.attempts + 1
    FROM claimable c
   WHERE n.id = c.id
  RETURNING n.*;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 8. The pickup-code text, rewritten
-- ---------------------------------------------------------------------------
-- Same signature and callers as 20260321001700. Changes: the approved wording,
-- first names, and ONLY adults who can be texted (the consent rule).
CREATE OR REPLACE FUNCTION church.queue_pickup_code_sms(_batch_id UUID, _code TEXT)
RETURNS INTEGER
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  b church.kids_check_in_batches%ROWTYPE;
  t RECORD;
  _n INTEGER := 0;
  _names TEXT[];
  _body TEXT;
BEGIN
  SELECT * INTO b FROM church.kids_check_in_batches WHERE id = _batch_id;
  IF NOT FOUND OR b.household_id IS NULL THEN RETURN 0; END IF;

  SELECT array_agg(church.sms_safe_name(coalesce(p.preferred_name, p.first_name)) ORDER BY ci.tag_number)
    INTO _names
    FROM church.kids_check_ins ci
    JOIN church.people p ON p.id = ci.child_person_id
   WHERE ci.batch_id = _batch_id;

  _body := church.sms_body_pickup_code(_names, _code);

  FOR t IN SELECT * FROM church.sms_household_recipients(b.household_id) LOOP
    BEGIN
      INSERT INTO church.notification_log
        (organization_id, kind, channel, recipient_person_id, recipient_name,
         recipient_phone, kids_session_id, body)
      VALUES (b.organization_id, 'check_in', 'sms', t.person_id, t.name, t.phone,
              b.kids_session_id, _body);
      _n := _n + 1;
    EXCEPTION WHEN OTHERS THEN
      -- A failed text must never undo a completed check-in.
      NULL;
    END;
  END LOOP;
  RETURN _n;
END;
$$;
REVOKE ALL ON FUNCTION church.queue_pickup_code_sms(UUID, TEXT) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- 9. Page a parent
-- ---------------------------------------------------------------------------
CREATE TABLE church.kids_parent_pages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  check_in_id UUID NOT NULL REFERENCES church.kids_check_ins(id) ON DELETE CASCADE,
  child_person_id UUID REFERENCES church.people(id) ON DELETE SET NULL,
  household_id UUID,
  kids_session_id UUID,
  room_name TEXT,
  reason TEXT NOT NULL,
  recipients INTEGER NOT NULL,          -- texts queued (a page is text only)
  sent_by_person_id UUID REFERENCES church.people(id) ON DELETE SET NULL,
  sent_by_volunteer_id UUID,
  sent_by_auth_user UUID,
  sent_by_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_kids_parent_pages_reason CHECK (reason IN ('needs_you', 'not_well', 'restroom', 'other'))
);
CREATE INDEX idx_kids_parent_pages_check_in ON church.kids_parent_pages(check_in_id, created_at DESC);

ALTER TABLE church.kids_parent_pages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Children Ministry team can read pages"
  ON church.kids_parent_pages FOR SELECT TO authenticated
  USING (organization_id IN (SELECT * FROM church.my_orgs_with_any(
           ARRAY['kids_admin', 'kids_leader', 'kids_volunteer']::church.module_permission[])));
GRANT SELECT ON church.kids_parent_pages TO authenticated;
GRANT ALL ON church.kids_parent_pages TO service_role;

-- THE EXISTING PARENT MESSAGE, extended (Mulu, 2 Dec): no parallel function.
-- Unchanged from 20260322350000 when called as before (free text, email only;
-- the screens no longer offer it).
-- New: an optional _reason (needs_you / not_well / restroom / other).
--   * With a reason it is a PAGE, and a page is a TEXT ONLY (Mulu, 2 Dec):
--     the approved SMS to the adults who can be texted, and NO email.
--   * A page carries no note: _message with a reason is refused
--     ('pages_carry_no_note') rather than silently dropped.
--   * Nobody in the family can be texted: refused ('no_phone_to_text'); the
--     screen says "No phone to text. Find the parent another way."
--   * Pages have the cooldown (one per child per 5 minutes) and are logged in
--     kids_parent_pages; the kiosk cannot page.
--   * Room scope (20260322442400): a volunteer only for children in the room
--     they serve in; refused with 42501 'not_your_classroom' otherwise.
-- A new parameter is a new signature: drop the old one, or PostgREST sees two
-- functions that both match a three-argument call.
DROP FUNCTION IF EXISTS church.send_parent_message(uuid, text, text);

CREATE FUNCTION church.send_parent_message(
  _check_in_id uuid, _message text DEFAULT NULL::text,
  _shift_token text DEFAULT NULL::text, _reason text DEFAULT NULL::text)
 RETURNS TABLE(recipient_name text, channel text, destination text, status text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'church', 'public', 'extensions'
AS $function$
DECLARE
  a church.resolved_actor;
  ci church.kids_check_ins%ROWTYPE;
  _queued INTEGER := 0;
  _texts INTEGER := 0;
  _last TIMESTAMPTZ;
  _cool INTERVAL := (SELECT sp.page_cooldown FROM church.sms_program sp WHERE sp.id = 1);
  _child TEXT;
  _sentence TEXT;
  _sms TEXT;
  _page UUID;
  _scope UUID[];
  t RECORD;
BEGIN
  a := church.resolve_actor(_shift_token);
  IF NOT a.can_check_in THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;

  IF _reason IS NOT NULL THEN
    IF _reason NOT IN ('needs_you', 'not_well', 'restroom', 'other') THEN
      RAISE EXCEPTION 'unknown_page_reason';
    END IF;
    IF a.source = 'kiosk' THEN
      RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
    END IF;
    IF coalesce(btrim(_message), '') <> '' THEN
      RAISE EXCEPTION 'pages_carry_no_note';
    END IF;
  ELSIF coalesce(btrim(_message), '') = '' THEN
    RAISE EXCEPTION 'message_required';
  END IF;

  -- One page decision at a time per child: two teachers pressing together
  -- send one page, not two.
  PERFORM pg_advisory_xact_lock(hashtext('send_parent_message:' || _check_in_id::TEXT));

  -- Qualified: `status` is also an output column of this function.
  SELECT * INTO ci FROM church.kids_check_ins k
   WHERE k.id = _check_in_id
     AND k.organization_id = a.organization_id
     AND k.status = 'checked_in';
  IF NOT FOUND THEN RAISE EXCEPTION 'check_in_not_active'; END IF;

  -- 20260322442400: a volunteer messages only the parents of children in the
  -- room they serve in. Directors and team leads keep their scope.
  _scope := church.kids_actor_room_scope(a, ci.kids_session_id);
  IF _scope IS NOT NULL AND (ci.room_id IS NULL OR NOT (ci.room_id = ANY(_scope))) THEN
    RAISE EXCEPTION 'not_your_classroom' USING ERRCODE = '42501';
  END IF;

  IF _reason IS NOT NULL THEN
    SELECT max(pg.created_at) INTO _last FROM church.kids_parent_pages pg
     WHERE pg.check_in_id = _check_in_id;
    IF _last IS NOT NULL AND _last + _cool > now() THEN
      RAISE EXCEPTION 'page_cooldown' USING DETAIL = (_last + _cool)::TEXT;
    END IF;
    IF ci.household_id IS NULL
       OR NOT EXISTS (SELECT 1 FROM church.sms_household_recipients(ci.household_id)) THEN
      RAISE EXCEPTION 'no_phone_to_text';
    END IF;
    SELECT church.sms_safe_name(coalesce(p.preferred_name, p.first_name)) INTO _child
      FROM church.people p WHERE p.id = ci.child_person_id;
    _sentence := church.page_reason_sentence(_reason, _child, ci.label_room_name);
    _sms := 'ALIC Children Ministry: ' || _sentence || E'\n\n' || 'Reply STOP to opt out.';
  END IF;

  -- Free text (no reason): the email, exactly as before. A page sends none.
  IF _reason IS NULL THEN
    _queued := church.queue_child_notification(
      'volunteer_message', _check_in_id,
      btrim(_message),
      -- Where to go, in the subject: it is what a parent reads on a lock screen
      -- in the middle of a service.
      format('Please come to %s', coalesce(ci.label_room_name, 'the Children''s Ministry')),
      'email', a.person_id, a.actor_name);
  END IF;

  IF _reason IS NOT NULL THEN
    INSERT INTO church.kids_parent_pages (organization_id, check_in_id, child_person_id,
      household_id, kids_session_id, room_name, reason, recipients,
      sent_by_person_id, sent_by_volunteer_id, sent_by_auth_user, sent_by_name)
    VALUES (ci.organization_id, ci.id, ci.child_person_id, ci.household_id, ci.kids_session_id,
            ci.label_room_name, _reason, 0, a.person_id, a.volunteer_id,
            auth.uid(), a.actor_name)
    RETURNING id INTO _page;

    IF ci.household_id IS NOT NULL THEN
      FOR t IN SELECT * FROM church.sms_household_recipients(ci.household_id) LOOP
        INSERT INTO church.notification_log (organization_id, kind, channel, recipient_person_id,
          recipient_name, recipient_phone, child_person_id, check_in_id, kids_session_id, body,
          sent_by_person_id, sent_by_name, sent_by_auth_user)
        VALUES (ci.organization_id, 'kids_parent_page', 'sms', t.person_id, t.name, t.phone,
                ci.child_person_id, ci.id, ci.kids_session_id, _sms,
                a.person_id, a.actor_name, auth.uid());
        _texts := _texts + 1;
      END LOOP;
    END IF;
    UPDATE church.kids_parent_pages pg SET recipients = _texts WHERE pg.id = _page;
  END IF;

  INSERT INTO church.check_in_audit (
    organization_id, action, outcome, check_in_id, child_person_id,
    station_id, volunteer_id, actor_auth_user_id, actor_name, detail)
  VALUES (
    a.organization_id, 'sensitive_viewed',
    CASE WHEN coalesce(_queued, 0) + _texts > 0 THEN 'success' ELSE 'error' END,
    _check_in_id, ci.child_person_id, a.station_id, a.volunteer_id,
    auth.uid(), a.actor_name,
    jsonb_build_object('action', 'volunteer_message', 'recipients', _queued,
                       'texts', _texts, 'reason', _reason));

  RETURN QUERY
  SELECT n.recipient_name, n.channel,
         coalesce(n.recipient_email, n.recipient_phone), n.status
  FROM church.notification_log n
  WHERE n.check_in_id = _check_in_id
    AND n.kind IN ('volunteer_message', 'kids_parent_page')
    AND n.created_at > now() - interval '10 seconds'
  ORDER BY n.channel, n.recipient_name;
END;
$function$;
GRANT EXECUTE ON FUNCTION church.send_parent_message(uuid, text, text, text) TO authenticated;

-- For the Live tab's "Still here" list and the classroom roster: per child
-- still in a room, who a page would text (names and numbers, for "Texts Selam
-- (301) 555-0111 and Dawit ..."), whether anyone can be texted (can_page =
-- false: "No phone to text. Find the parent another way."), and the last page.
CREATE OR REPLACE FUNCTION church.kids_page_status(_kids_session_id UUID, _shift_token TEXT DEFAULT NULL)
RETURNS TABLE (check_in_id UUID, can_page BOOLEAN, recipients INTEGER,
               last_paged_at TIMESTAMPTZ, last_paged_by TEXT, last_reason TEXT,
               next_allowed_at TIMESTAMPTZ, recipient_list JSONB)
LANGUAGE plpgsql STABLE SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  a church.resolved_actor;
  _cool INTERVAL := (SELECT page_cooldown FROM church.sms_program WHERE id = 1);
  _scope UUID[];
BEGIN
  a := church.resolve_actor(_shift_token);
  IF a.source = 'kiosk' OR NOT a.can_check_in THEN
    RAISE EXCEPTION 'not_permitted' USING ERRCODE = '42501';
  END IF;
  _scope := church.kids_actor_room_scope(a, _kids_session_id);
  RETURN QUERY
  SELECT ci.id,
         r.n > 0,
         r.n::INTEGER,
         lp.created_at, lp.sent_by_name, lp.reason,
         CASE WHEN lp.created_at + _cool > now() THEN lp.created_at + _cool END,
         r.list
    FROM church.kids_check_ins ci
    CROSS JOIN LATERAL (
      SELECT count(*) AS n,
             coalesce(jsonb_agg(jsonb_build_object('name', x.name,
                                                   'phone', church.sms_phone_display(x.phone))
                                ORDER BY x.name), '[]'::jsonb) AS list
        FROM church.sms_household_recipients(ci.household_id) x) r
    LEFT JOIN LATERAL (SELECT pg.created_at, pg.sent_by_name, pg.reason
                         FROM church.kids_parent_pages pg WHERE pg.check_in_id = ci.id
                        ORDER BY pg.created_at DESC LIMIT 1) lp ON true
   WHERE ci.kids_session_id = _kids_session_id
     AND ci.organization_id = a.organization_id
     AND ci.status = 'checked_in'
     AND (_scope IS NULL OR ci.room_id = ANY(_scope));
END;
$$;
GRANT EXECUTE ON FUNCTION church.kids_page_status(UUID, TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 10. Pickup confirmation
-- ---------------------------------------------------------------------------
-- One checkout of three children is ONE text per household, children grouped.
-- check_out_children is untouched, and it releases children ONE STATEMENT AT A
-- TIME (a loop), so a statement-level trigger alone sent one text per child
-- (found in the local preview, 2 Dec). So: a confirmation already queued IN
-- THIS TRANSACTION (created_at = now(), the transaction's own clock) for the
-- same household, the same person picking up and the same recipient is
-- updated to name the next child too, instead of a second text being queued.
-- A later, separate checkout is a new text, as it should be.
-- Goes to the household's adults who can be texted, EXCEPT the one who picked
-- up. Someone from outside the household (an authorised friend) picking up
-- means every adult gets it. Auto-expired rows are not a pickup: no text.
CREATE OR REPLACE FUNCTION church.queue_pickup_confirmation_sms()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = church, public, extensions
AS $$
DECLARE
  g RECORD;
  t RECORD;
  _picker TEXT;
  _body TEXT;
  _same UUID;
  _ids UUID[];
  _names TEXT[];
  _at TIMESTAMPTZ;
BEGIN
  FOR g IN
    SELECT n.household_id, n.organization_id, n.kids_session_id,
           n.picked_up_by_person_id, n.picked_up_by_name,
           max(n.checked_out_at) AS at,
           array_agg(n.id ORDER BY n.tag_number) AS ids,
           array_agg(church.sms_safe_name(coalesce(c.preferred_name, c.first_name))
                     ORDER BY n.tag_number) AS names
      FROM new_rows n
      JOIN old_rows o ON o.id = n.id
      LEFT JOIN church.people c ON c.id = n.child_person_id
     WHERE n.status = 'checked_out' AND o.status <> 'checked_out'
       AND n.checkout_method IS DISTINCT FROM 'system_auto'
       AND n.household_id IS NOT NULL
     GROUP BY n.household_id, n.organization_id, n.kids_session_id,
              n.picked_up_by_person_id, n.picked_up_by_name
  LOOP
    BEGIN
      _picker := church.sms_safe_name(coalesce(
        (SELECT coalesce(p.preferred_name, p.first_name) FROM church.people p
          WHERE p.id = g.picked_up_by_person_id),
        split_part(btrim(g.picked_up_by_name), ' ', 1)));
      _body := church.sms_body_picked_up(g.names, _picker,
                 church.sms_clock(coalesce(g.at, now()), g.organization_id));

      FOR t IN SELECT * FROM church.sms_household_recipients(g.household_id, g.picked_up_by_person_id) LOOP
        -- The same checkout, one child further on? Then extend that text.
        SELECT n.id INTO _same
          FROM church.notification_log n
         WHERE n.kind = 'kids_pickup_confirmation' AND n.status = 'queued'
           AND n.recipient_person_id = t.person_id
           AND n.created_at = now()
           AND EXISTS (SELECT 1 FROM church.kids_check_ins c
                        WHERE c.id = ANY(n.check_in_ids)
                          AND c.household_id = g.household_id
                          AND c.picked_up_by_person_id IS NOT DISTINCT FROM g.picked_up_by_person_id
                          AND c.picked_up_by_name IS NOT DISTINCT FROM g.picked_up_by_name)
         LIMIT 1;

        IF _same IS NULL THEN
          INSERT INTO church.notification_log (organization_id, kind, channel, recipient_person_id,
            recipient_name, recipient_phone, check_in_id, check_in_ids, kids_session_id, body)
          VALUES (g.organization_id, 'kids_pickup_confirmation', 'sms', t.person_id, t.name,
                  t.phone, g.ids[1], g.ids, g.kids_session_id, _body);
        ELSE
          SELECT array_agg(c.id ORDER BY c.tag_number),
                 array_agg(church.sms_safe_name(coalesce(p.preferred_name, p.first_name)) ORDER BY c.tag_number),
                 max(c.checked_out_at)
            INTO _ids, _names, _at
            FROM church.kids_check_ins c
            LEFT JOIN church.people p ON p.id = c.child_person_id
           WHERE c.id IN (SELECT unnest(n.check_in_ids) FROM church.notification_log n WHERE n.id = _same
                          UNION SELECT unnest(g.ids));
          UPDATE church.notification_log n
             SET check_in_ids = _ids, check_in_id = _ids[1],
                 body = church.sms_body_picked_up(_names, _picker,
                          church.sms_clock(coalesce(_at, now()), g.organization_id))
           WHERE n.id = _same;
        END IF;
      END LOOP;
    EXCEPTION WHEN OTHERS THEN
      -- A failed text must never undo a checkout.
      NULL;
    END;
  END LOOP;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS kids_pickup_confirmation_sms ON church.kids_check_ins;
CREATE TRIGGER kids_pickup_confirmation_sms
  AFTER UPDATE ON church.kids_check_ins
  REFERENCING OLD TABLE AS old_rows NEW TABLE AS new_rows
  FOR EACH STATEMENT EXECUTE FUNCTION church.queue_pickup_confirmation_sms();

-- ---------------------------------------------------------------------------
-- 11. Replies: STOP / START / HELP (called by the sms-inbound edge function)
-- ---------------------------------------------------------------------------
-- Twilio already confirms STOP and START itself on a regular number, so this
-- records them SILENTLY (reply NULL). Only HELP gets our reply.
-- START clears the opt-out; it does not create consent where there was none.
CREATE OR REPLACE FUNCTION church.sms_inbound_keyword(_from TEXT, _body TEXT)
RETURNS TABLE (action TEXT, reply TEXT, people_matched INTEGER)
LANGUAGE plpgsql VOLATILE SECURITY DEFINER
SET search_path = church, public
AS $$
DECLARE
  _kw TEXT := upper(btrim(coalesce(_body, '')));
  _d TEXT := church.sms_digits10(_from);
  _act TEXT;
  _n INTEGER := 0;
  r RECORD;
BEGIN
  _act := CASE
    WHEN _kw IN ('STOP', 'STOPALL', 'UNSUBSCRIBE', 'CANCEL', 'END', 'QUIT') THEN 'opted_out'
    WHEN _kw IN ('START', 'UNSTOP') THEN 'opted_in'
    WHEN _kw = 'HELP' THEN 'help'
    ELSE 'ignored' END;
  IF _act = 'ignored' OR length(_d) <> 10 THEN
    RETURN QUERY SELECT 'ignored'::TEXT, NULL::TEXT, 0; RETURN;
  END IF;

  FOR r IN SELECT p.id, p.organization_id, p.phone FROM church.people p
            WHERE church.sms_digits10(p.phone) = _d AND p.merged_into_person_id IS NULL LOOP
    IF _act = 'opted_out' THEN
      UPDATE church.people SET sms_opted_out_at = coalesce(sms_opted_out_at, now()) WHERE id = r.id;
    ELSIF _act = 'opted_in' THEN
      UPDATE church.people SET sms_opted_out_at = NULL WHERE id = r.id;
    END IF;
    INSERT INTO church.sms_consent_events (organization_id, person_id, phone, event, source, actor_name, note)
    VALUES (r.organization_id, r.id, _from, _act, 'sms_reply', 'Text reply', _kw);
    _n := _n + 1;
  END LOOP;

  IF _n = 0 THEN
    -- A number we do not know. Kept, so a STOP from it is on record.
    INSERT INTO church.sms_consent_events (phone, event, source, actor_name, note)
    VALUES (_from, _act, 'sms_reply', 'Text reply', _kw);
  END IF;

  RETURN QUERY SELECT _act, CASE WHEN _act = 'help' THEN church.sms_help_text() END, _n;
END;
$$;
REVOKE ALL ON FUNCTION church.sms_inbound_keyword(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION church.sms_inbound_keyword(TEXT, TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';
