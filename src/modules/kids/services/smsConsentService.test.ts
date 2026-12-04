import { describe, it, expect } from "vitest";
import { smsConsentState, smsConsentErrorMessage, type SmsConsentStatus } from "./smsConsentService";
import { RpcError } from "./rpcError";

const base: SmsConsentStatus = {
  can_text: false,
  notify_by_sms: false,
  consent_at: null,
  consent_phone: null,
  phone: "301-555-0147",
  phone_changed: false,
  opted_out_at: null,
  consent_text: "from the database",
};

describe("the consent status line", () => {
  it("on, off, number changed, no number", () => {
    expect(smsConsentState({ ...base, can_text: true })).toBe("on");
    expect(smsConsentState(base)).toBe("off");
    expect(smsConsentState({ ...base, phone_changed: true, consent_at: "x" })).toBe("phone_changed");
    expect(smsConsentState({ ...base, phone: null })).toBe("no_phone");
    expect(smsConsentState(null)).toBe("off");
  });

  it("maps the office's required note", () => {
    expect(smsConsentErrorMessage(new RpcError({ message: "say_how_consent_was_given" }))).toBe(
      "Say how they gave consent."
    );
  });
});
