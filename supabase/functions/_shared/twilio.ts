/**
 * Twilio inbound-webhook helpers, shared by sms-inbound. Web Crypto only, so
 * the same file runs in Deno (the edge function) and Node (vitest).
 *
 * THE SIGNATURE. Twilio signs every webhook request with the account's auth
 * token: HMAC-SHA1 over the full public URL followed by every POST parameter,
 * sorted by name, each as name + value, with no separators; base64-encoded and
 * sent as X-Twilio-Signature. A request that does not carry a matching
 * signature did not come from Twilio and must change nothing.
 */

const encoder = new TextEncoder();

function toBase64(bytes: ArrayBuffer): string {
  let s = "";
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s);
}

/** The string Twilio signs: the URL, then each parameter sorted by name. */
export function twilioSigningString(url: string, params: Record<string, string>): string {
  return url + Object.keys(params).sort().map((k) => k + params[k]).join("");
}

export async function computeTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", encoder.encode(authToken), { name: "HMAC", hash: "SHA-1" }, false, ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(twilioSigningString(url, params)));
  return toBase64(mac);
}

/** Same length and every byte compared, so timing says nothing. */
function constantTimeEqual(a: string, b: string): boolean {
  const x = encoder.encode(a);
  const y = encoder.encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export async function verifyTwilioSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
  signature: string | null | undefined,
): Promise<boolean> {
  if (!authToken || !signature) return false;
  return constantTimeEqual(await computeTwilioSignature(authToken, url, params), signature);
}

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

/**
 * The reply to Twilio. An empty <Response/> sends nothing back (STOP and START:
 * Twilio confirms those itself on a regular number); a message is sent for
 * HELP only.
 */
export function twiml(reply: string | null | undefined): string {
  return reply
    ? `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(reply)}</Message></Response>`
    : `<?xml version="1.0" encoding="UTF-8"?><Response/>`;
}
