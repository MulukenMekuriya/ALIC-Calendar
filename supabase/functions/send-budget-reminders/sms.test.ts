/** The reminder's text (#7): when it goes, and what it says. */
import { describe, expect, it } from "vitest";
import { SMS_STOP } from "../_shared/budgetSms.ts";
import type { ReminderRow } from "./email.ts";
import { reminderText } from "./sms.ts";

const row: ReminderRow = {
  id: "r1", user_id: "u-abel", organization_id: "org-md", stage: "final", fiscal_year: 2027,
  send_on: "2026-10-30", opens_on: "2026-09-01", last_day: "2026-11-01",
  recipient_name: "Abel", recipient_email: "abel@example.test", ministry_names: ["Worship"],
  signed_by: "ALIC MD Leadership Council",
};

describe("the budget request reminder's text", () => {
  it("names the ministry and the last day", () => {
    expect(reminderText(row)).toEqual({
      kind: "budget_request_reminder",
      body: "ALIC Budget: Worship's 2027 budget request is due Nov 1. Submit at alic.org/budget" + SMS_STOP,
    });
  });
  it("goes for opened, reminder and final; not for the August 'it opens soon' emails", () => {
    for (const stage of ["opened", "reminder", "final"] as const) expect(reminderText({ ...row, stage })).not.toBeNull();
    expect(reminderText({ ...row, stage: "upcoming" })).toBeNull();
  });
});
