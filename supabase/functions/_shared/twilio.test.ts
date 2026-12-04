import { describe, expect, it } from "vitest";
import { computeTwilioSignature, twilioSigningString, twiml, verifyTwilioSignature } from "./twilio.ts";

// The expected signature was computed independently, with Python hmac/hashlib
// and with Node crypto (both give the same value), following Twilio's
// documented recipe; not by the code under test.
const TOKEN = "12345";
const URL = "https://example.supabase.co/functions/v1/sms-inbound";
const PARAMS = {
  From: "+13015550102",
  To: "+13015550000",
  Body: "STOP",
  MessageSid: "SM0000000000000000000000000000test",
  AccountSid: "AC00000000000000000000000000000000",
};
const EXPECTED = "z+nAZHaRF+Kt348ftQy0aRmJHsM=";

describe("Twilio request signature", () => {
  it("signs the URL followed by the parameters sorted by name", () => {
    expect(twilioSigningString(URL, { b: "2", a: "1" })).toBe(URL + "a1b2");
  });

  it("matches an independently computed signature", async () => {
    expect(await computeTwilioSignature(TOKEN, URL, PARAMS)).toBe(EXPECTED);
  });

  it("accepts the genuine signature", async () => {
    expect(await verifyTwilioSignature(TOKEN, URL, PARAMS, EXPECTED)).toBe(true);
  });

  it("rejects a changed body, a wrong token, a wrong URL, and no signature", async () => {
    expect(await verifyTwilioSignature(TOKEN, URL, { ...PARAMS, Body: "START" }, EXPECTED)).toBe(false);
    expect(await verifyTwilioSignature("wrong", URL, PARAMS, EXPECTED)).toBe(false);
    expect(await verifyTwilioSignature(TOKEN, URL + "x", PARAMS, EXPECTED)).toBe(false);
    expect(await verifyTwilioSignature(TOKEN, URL, PARAMS, null)).toBe(false);
    expect(await verifyTwilioSignature("", URL, PARAMS, EXPECTED)).toBe(false);
  });
});

describe("TwiML reply", () => {
  it("is empty for STOP / START (Twilio confirms those itself)", () => {
    expect(twiml(null)).toBe('<?xml version="1.0" encoding="UTF-8"?><Response/>');
  });

  it("carries the HELP text, escaped", () => {
    expect(twiml("Msg & data rates may apply. <help>")).toBe(
      '<?xml version="1.0" encoding="UTF-8"?><Response><Message>Msg &amp; data rates may apply. &lt;help&gt;</Message></Response>',
    );
  });
});
