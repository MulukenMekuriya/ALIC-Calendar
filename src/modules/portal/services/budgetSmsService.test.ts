import { describe, expect, it } from "vitest";
import {
  budgetSmsErrorMessage,
  budgetSmsState,
  budgetSmsStatusLine,
  budgetSmsSwitchOn,
  type BudgetSmsStatus,
} from "./budgetSmsService";

const base: BudgetSmsStatus = {
  eligible: true, linked: true, can_text: false, consent_at: null, consent_phone: null,
  phone: "(301) 555-0111", phone_changed: false, opted_out_at: null, consent_text: "I agree…",
};

describe("the budget texts card", () => {
  it("is hidden from anyone never sent a budget text", () => {
    expect(budgetSmsState(null)).toBe("hidden");
    expect(budgetSmsState({ ...base, eligible: false })).toBe("hidden");
    expect(budgetSmsState({ ...base, linked: false })).toBe("hidden");
  });
  it("off, on, number changed, no phone, stopped", () => {
    expect(budgetSmsState(base)).toBe("off");
    const on = { ...base, can_text: true, consent_at: "2026-12-02T15:00:00Z", consent_phone: "(301) 555-0111" };
    expect(budgetSmsState(on)).toBe("on");
    expect(budgetSmsSwitchOn(on)).toBe(true);
    expect(budgetSmsStatusLine(on)).toBe("On since Dec 2, 2026. Texts go to (301)\u00a0555\u20110111.");
    const changed = { ...on, can_text: false, phone: "(301) 555-0199", phone_changed: true };
    expect(budgetSmsState(changed)).toBe("phone_changed");
    expect(budgetSmsSwitchOn(changed)).toBe(false);
    expect(budgetSmsStatusLine(changed)).toContain("Your number changed");
    expect(budgetSmsState({ ...base, phone: null })).toBe("no_phone");
    expect(budgetSmsState({ ...on, can_text: false, opted_out_at: "2026-12-01T15:00:00Z" })).toBe("stopped");
  });
  it("says refusals plainly", () => {
    expect(budgetSmsErrorMessage(new Error("no_mobile_number_on_file"))).toBe("Add a mobile number first.");
  });
});
