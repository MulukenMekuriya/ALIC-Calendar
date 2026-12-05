import { describe, expect, it } from "vitest";
import { smsStatusLine } from "./SmsConsentCards";
import type { SmsConsentStatus } from "../services/smsConsentService";

// Opt-out (20260322443100): a parent who never said yes is "On".
const base: SmsConsentStatus = {
  can_text: true, notify_by_sms: false, consent_at: null, consent_phone: null,
  phone: "(301) 555-0111", phone_changed: false, opted_out_at: null,
  consent_text: "We'll text you about your children (pickup codes, pages). Reply STOP anytime to opt out.",
};

describe("smsStatusLine (opt-out)", () => {
  it("is On for a parent who never ticked anything", () => {
    expect(smsStatusLine(base)).toBe("On. Texts go to (301) 555-0111.");
  });
  it("says when they replied STOP", () => {
    expect(smsStatusLine({ ...base, can_text: false, opted_out_at: "2026-12-04T15:00:00Z" })).toMatch(/^Off\. They replied STOP on Dec 4, 2026\.$/);
  });
  it("says the office turned them off", () => {
    expect(smsStatusLine({ ...base, can_text: false })).toBe("Off. The office turned texts off.");
  });
  it("has no number to text", () => {
    expect(smsStatusLine({ ...base, phone: null, can_text: false })).toBe("No mobile number on file.");
  });
});
