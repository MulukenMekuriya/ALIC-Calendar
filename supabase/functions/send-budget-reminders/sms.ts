/**
 * The budget request reminder's text (budget SMS, 20260322442700): the 7th
 * of the 12 approved texts, worded in _shared/budgetSms.ts.
 *
 * Only while requests can be made. The August "it opens on 1 September"
 * reminders stay email only: a text saying "Submit at alic.org/budget" when
 * the form is still locked would send a leader to a refusal.
 *
 * No Deno imports, so vitest tests this file itself.
 */

import { type BudgetText, smsRequestReminder } from "../_shared/budgetSms.ts";
import type { ReminderRow } from "./email.ts";

export function reminderText(row: ReminderRow): BudgetText | null {
  if (row.stage === "upcoming") return null;
  return {
    kind: "budget_request_reminder",
    body: smsRequestReminder({
      ministryNames: row.ministry_names ?? [],
      fiscalYear: row.fiscal_year,
      lastDay: row.last_day,
    }),
  };
}
