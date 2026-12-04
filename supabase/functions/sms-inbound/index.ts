/**
 * sms-inbound: Twilio's "A message comes in" webhook for the Children Ministry
 * number.
 *
 * Records STOP / STOPALL / UNSUBSCRIBE / CANCEL / END / QUIT (opted out) and
 * START / UNSTOP (opted in) against EVERY person with that phone number, and
 * replies to HELP with the approved help text. STOP and START get no reply
 * from us: Twilio already confirms those itself on a regular number, and two
 * confirmations would be one too many. All of the rules live in the database
 * (church.sms_inbound_keyword); this function only checks the request really
 * came from Twilio and passes it on.
 *
 * verify_jwt = false (supabase/config.toml): Twilio cannot send a Supabase JWT.
 * The X-Twilio-Signature check below is the authentication instead, and a
 * request without a valid one changes nothing and gets 403.
 *
 * Secrets: TWILIO_AUTH_TOKEN (already set for sending). Optional
 * TWILIO_WEBHOOK_URL: the exact URL configured in Twilio, if it differs from
 * <SUPABASE_URL>/functions/v1/sms-inbound. The signature covers the URL, so it
 * must match what Twilio called, character for character.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { twiml, verifyTwilioSignature } from "../_shared/twilio.ts";

const xml = (body: string, status = 200) =>
  new Response(body, { status, headers: { "Content-Type": "text/xml; charset=utf-8" } });

serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  const authToken = Deno.env.get("TWILIO_AUTH_TOKEN") ?? "";
  if (!authToken) {
    console.error("sms-inbound: TWILIO_AUTH_TOKEN is not set");
    return new Response("Not configured", { status: 503 });
  }

  const form = await req.formData();
  const params: Record<string, string> = {};
  for (const [k, v] of form.entries()) params[k] = String(v);

  const url = Deno.env.get("TWILIO_WEBHOOK_URL")
    ?? `${Deno.env.get("SUPABASE_URL")}/functions/v1/sms-inbound`;
  const ok = await verifyTwilioSignature(authToken, url, params, req.headers.get("X-Twilio-Signature"));
  if (!ok) {
    // Never log the body: it is a stranger's text message.
    console.warn("sms-inbound: rejected a request with no valid Twilio signature");
    return new Response("Forbidden", { status: 403 });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { db: { schema: "church" } },
  );
  const { data, error } = await supabase.rpc("sms_inbound_keyword", {
    _from: params.From ?? "",
    _body: params.Body ?? "",
  });
  if (error) {
    console.error("sms-inbound: sms_inbound_keyword failed", error.message);
    // Twilio records the failure in its console; applying a keyword twice is harmless.
    return new Response("Error", { status: 500 });
  }

  const row = Array.isArray(data) ? data[0] : data;
  return xml(twiml(row?.reply ?? null));
});
