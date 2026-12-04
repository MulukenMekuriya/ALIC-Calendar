/**
 * "Text me budget alerts": the signed-in login's own budget-text consent
 * (20260322442700). Separate from Children Ministry consent.
 *
 * The consent sentence always comes from the database
 * (my_budget_sms_status.consent_text, built by church.budget_sms_consent_text),
 * so what someone saw is what was logged. It is never written into this code.
 */

import { supabase } from "@/integrations/supabase/client";
import { errorMessage, throwRpc } from "@/modules/kids/services/rpcError";

const church = () => supabase.schema("church");

/** A row of church.my_budget_sms_status. */
export interface BudgetSmsStatus {
  /** Holds a budget role (admin, contributor, treasury, finance, board). */
  eligible: boolean;
  /** Has a member record linked to the login. */
  linked: boolean;
  can_text: boolean;
  consent_at: string | null;
  consent_phone: string | null;
  phone: string | null;
  phone_changed: boolean;
  opted_out_at: string | null;
  /** Null when there is no mobile number on the record. */
  consent_text: string | null;
}

export const budgetSmsService = {
  async status(): Promise<BudgetSmsStatus | null> {
    const { data, error } = await church().rpc("my_budget_sms_status");
    throwRpc(error);
    return ((data ?? []) as unknown as BudgetSmsStatus[])[0] ?? null;
  },

  async set(consent: boolean): Promise<void> {
    const { error } = await church().rpc("set_my_budget_sms_consent", { _consent: consent });
    throwRpc(error);
  },
};

export type BudgetSmsState = "hidden" | "on" | "off" | "phone_changed" | "no_phone" | "stopped";

/** What the card shows. Hidden for anyone who is never sent a budget text. */
export function budgetSmsState(s: BudgetSmsStatus | null | undefined): BudgetSmsState {
  if (!s || !s.eligible || !s.linked) return "hidden";
  if ((s.phone ?? "").replace(/\D/g, "").length < 10) return "no_phone";
  if (s.opted_out_at) return "stopped";
  if (s.phone_changed) return "phone_changed";
  return s.can_text ? "on" : "off";
}

/** Whether the switch shows on: a yes that is still recorded. */
export function budgetSmsSwitchOn(s: BudgetSmsStatus | null | undefined): boolean {
  return !!s?.consent_at && !s.phone_changed;
}

function formatDay(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** A phone number that never breaks across lines: "(301) 555-0137". */
const whole = (phone: string | null | undefined) =>
  (phone ?? "your phone").replace(/ /g, "\u00a0").replace(/-/g, "\u2011");

/** The line under the title. */
export function budgetSmsStatusLine(s: BudgetSmsStatus | null | undefined): string {
  switch (budgetSmsState(s)) {
    case "on":
      return `On since ${formatDay(s?.consent_at)}. Texts go to ${whole(s?.phone)}.`;
    case "phone_changed":
      return `Your number changed, so budget texts are off. Turn them on again to get them at ${whole(s?.phone)}.`;
    case "no_phone":
      return "Add a mobile number to your record (Edit contact, above) to get texts.";
    case "stopped":
      return `You replied STOP on ${formatDay(s?.opted_out_at)}, so no texts go to ${whole(s?.phone)}. Text START to our number to get them again.`;
    case "off":
      return "Off. Budget news comes by email, as always.";
    default:
      return "";
  }
}

export function budgetSmsErrorMessage(err: unknown): string {
  const m = errorMessage(err);
  if (m.includes("no_mobile_number_on_file")) return "Add a mobile number first.";
  if (m.includes("not_budget_staff")) return "Budget texts are for ministry leaders and the finance team.";
  if (m.includes("no_member_record_linked")) return "Your login is not linked to a member record yet.";
  return m;
}
