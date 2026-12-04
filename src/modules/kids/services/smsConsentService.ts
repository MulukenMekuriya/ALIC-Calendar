/**
 * Children Ministry texts: consent (20260322442500).
 *
 * Two ways to say yes: the optional tick on the Parent / Guardian Consent
 * form (recorded by a trigger when the form is signed), and the office, here. The sentence itself always comes
 * from the database (sms_consent_status.consent_text, built by
 * church.sms_consent_text) so what a parent saw is what was recorded — it is
 * never written into this code.
 *
 * A volunteer has no path here: office_set_sms_consent needs members_admin or
 * kids_admin.
 */

import { supabase } from "@/integrations/supabase/client";
import { errorMessage, throwRpc } from "./rpcError";

const church = () => supabase.schema("church");

/** A row of church.sms_consent_status. */
export interface SmsConsentStatus {
  can_text: boolean;
  notify_by_sms: boolean;
  consent_at: string | null;
  consent_phone: string | null;
  phone: string | null;
  phone_changed: boolean;
  opted_out_at: string | null;
  /** Null when there is no phone number on the record. */
  consent_text: string | null;
}

export const smsConsentService = {
  async status(personId: string): Promise<SmsConsentStatus | null> {
    const { data, error } = await church().rpc("sms_consent_status", {
      _person_id: personId,
    });
    throwRpc(error);
    return ((data ?? []) as unknown as SmsConsentStatus[])[0] ?? null;
  },

  /** The office, for consent given on paper or in person. A note is required for a yes. */
  async setByOffice(personId: string, consent: boolean, note: string): Promise<void> {
    const { error } = await church().rpc("office_set_sms_consent", {
      _person_id: personId,
      _consent: consent,
      _note: note,
    });
    throwRpc(error);
  },
};

/** What the status line says. */
export type SmsConsentState = "on" | "off" | "phone_changed" | "no_phone";

export function smsConsentState(s: SmsConsentStatus | null | undefined): SmsConsentState {
  if (!s) return "off";
  const digits = (s.phone ?? "").replace(/\D/g, "");
  if (digits.length < 10) return "no_phone";
  if (s.phone_changed) return "phone_changed";
  return s.can_text ? "on" : "off";
}

/** The office's view of the same warning, about someone else. */
export const SMS_STOP_WARNING_OFFICE =
  "They replied STOP earlier. Ask them to text START to our number too, or their phone company may still block our texts.";

/** The plain sentence for a refusal from any of the consent functions. */
export function smsConsentErrorMessage(err: unknown): string {
  const m = errorMessage(err);
  if (m.includes("say_how_consent_was_given")) return "Say how they gave consent.";
  if (m.includes("no_mobile_number_on_file")) return "Add a mobile number first.";
  if (m.includes("children_are_not_texted")) return "Children are never texted.";
  if (m.includes("not_permitted")) return "Your login cannot change text consent.";
  return m;
}
