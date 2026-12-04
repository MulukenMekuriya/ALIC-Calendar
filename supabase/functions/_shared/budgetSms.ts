/**
 * The 12 budget texts, and nowhere else (Mulu, 2 Dec 2026).
 *
 * Every text: "ALIC Budget: ", one sentence or two, a blank line, then
 * "Reply STOP to opt out." Plain GSM-7 characters only and ONE segment (160
 * characters or fewer, the two newlines included). A text that would be too
 * long shrinks, it never splits, in this order:
 *   1. the title is cut to fit, at a word, with "..." (never below 8 letters);
 *   2. then the title is dropped ("An expense of $250.00");
 *   3. then the person's name is dropped (or the payment reference);
 *   4. then the ministry's name is dropped.
 * Names are cut first: a title to 40 characters, a ministry to 24, a first
 * name to 20, as the Children Ministry texts cut a room name.
 *
 * Who gets each text is decided where its email is decided
 * (handle-workflow-notification/plan.ts, send-budget-reminders/index.ts);
 * whether they may be texted is church.sms_can_text_budget, applied by
 * church.queue_budget_sms (20260322442700).
 *
 * No Deno imports, so vitest tests this file itself.
 */

export type BudgetSmsKind =
  | "budget_expense_submitted"
  | "budget_expense_leader_approved"
  | "budget_expense_treasury_approved"
  | "budget_request_submitted"
  | "budget_sent_to_board"
  | "budget_board_returned"
  | "budget_request_reminder"
  | "budget_expense_denied"
  | "budget_payment_denied"
  | "budget_payment_complete"
  | "budget_request_approved"
  | "budget_request_denied";

export const BUDGET_SMS_KINDS: readonly BudgetSmsKind[] = [
  "budget_expense_submitted",
  "budget_expense_leader_approved",
  "budget_expense_treasury_approved",
  "budget_request_submitted",
  "budget_sent_to_board",
  "budget_board_returned",
  "budget_request_reminder",
  "budget_expense_denied",
  "budget_payment_denied",
  "budget_payment_complete",
  "budget_request_approved",
  "budget_request_denied",
];

/** A text to queue: what it says, and the logins (profiles) it goes to. */
export interface BudgetText {
  kind: BudgetSmsKind;
  body: string;
}

export const SMS_PREFIX = "ALIC Budget: ";
export const SMS_STOP = "\n\nReply STOP to opt out.";
export const SMS_MAX = 160;
const LINK = "alic.org/budget";

const TITLE_MAX = 40;
const MINISTRY_MAX = 24;
const NAME_MAX = 20;
const TITLE_MIN = 8;

// ---------------------------------------------------------------------------
// Plain characters (a faithful port of church.sms_safe_name, 20260322442500)
// ---------------------------------------------------------------------------

const FOLD_FROM =
  "ÀÁÂÃÄÅàáâãäåÈÉÊËèéêëÌÍÎÏìíîïÒÓÔÕÖØòóôõöøÙÚÛÜùúûüÝýÿÑñÇç‘’‚“”„–—";
const FOLD_TO =
  "AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOOooooooUUUUuuuuYyyNnCc'''\"\"\"--";

/**
 * A name made safe for a plain (GSM-7) text: accents folded to plain letters,
 * curly quotes and dashes straightened, anything else dropped, cut to max.
 * Null when nothing is left (a name written only in Amharic script).
 * Same steps, in the same order, as church.sms_safe_name.
 */
export function smsSafeName(name: string | null | undefined, max = 20): string | null {
  let s = "";
  for (const ch of name ?? "") {
    const i = FOLD_FROM.indexOf(ch);
    s += i >= 0 ? FOLD_TO[i] : ch;
  }
  s = s.replace(/[^A-Za-z0-9 .'()&/-]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
  return s === "" ? null : s;
}

/** "Abel" from "Abel Tesfaye". Null when no part of the name is plain. */
export function smsFirstName(fullName: string | null | undefined): string | null {
  const safe = smsSafeName(fullName, 200);
  return safe ? smsSafeName(safe.split(" ")[0], NAME_MAX) : null;
}

/** The GSM 03.38 basic character set (no escape characters, which count twice). */
const GSM7_BASIC =
  "@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !\"#¤%&'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà";

/** Every character is in the GSM-7 basic set, so one segment holds 160. */
export function isGsm7(text: string): boolean {
  for (const ch of text) if (!GSM7_BASIC.includes(ch)) return false;
  return true;
}

/** One GSM-7 segment, in the approved frame. */
export function isOneSegment(text: string): boolean {
  return text.length <= SMS_MAX && isGsm7(text);
}

// ---------------------------------------------------------------------------
// Amounts and dates
// ---------------------------------------------------------------------------

/** $250.00 / $1,250.00 for expenses; $12,000 for a yearly budget in whole dollars. */
export function smsMoney(amount: number, wholeDollars = false): string {
  const cents = Math.round(Math.abs(Number(amount) || 0) * 100);
  const dollars = Math.floor(cents / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const rest = cents % 100;
  if (wholeDollars && rest === 0) return `$${dollars}`;
  return `$${dollars}.${rest.toString().padStart(2, "0")}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Nov 1" from "2026-11-01", read as a calendar day. */
export function smsMonthDay(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

/** "Worship's", "Missions'". */
function possessive(name: string): string {
  return /s$/i.test(name) ? `${name}'` : `${name}'s`;
}

// ---------------------------------------------------------------------------
// Shrink, never split
// ---------------------------------------------------------------------------

interface Slots {
  title?: string | null;
  who?: string | null;
  ministry?: string | null;
}

function frame(sentence: string): string {
  return `${SMS_PREFIX}${sentence}${SMS_STOP}`;
}

/**
 * The longest version of the text that is one segment: see the header for
 * the order things are given up in.
 */
function fit(render: (s: Slots) => string, slots: Slots): string {
  const cur: Slots = { ...slots };
  const fits = (s: Slots) => render(s).length <= SMS_MAX;
  if (fits(cur)) return render(cur);

  if (cur.title) {
    const room = SMS_MAX - render({ ...cur, title: "" }).length - 3;
    if (room >= TITLE_MIN) {
      // At a word, when that leaves enough of it; never ending on a comma.
      let cut = cur.title.slice(0, room);
      const space = cut.lastIndexOf(" ");
      if (cur.title[room] !== " " && space >= TITLE_MIN) cut = cut.slice(0, space);
      cut = cut.replace(/[\s,;:&/(-]+$/, "");
      if (cut.length >= TITLE_MIN) return render({ ...cur, title: `${cut}...` });
    }
    cur.title = null;
    if (fits(cur)) return render(cur);
  }
  if (cur.who) {
    cur.who = null;
    if (fits(cur)) return render(cur);
  }
  cur.ministry = null;
  return render(cur);
}

const title = (t: string | null | undefined) => smsSafeName(t, TITLE_MAX);
const ministry = (m: string | null | undefined) => smsSafeName(m, MINISTRY_MAX);

/** "Abel (Worship)", "Abel", "Worship", or "A ministry". */
function whoFrom(s: Slots): string {
  if (s.who && s.ministry) return `${s.who} (${s.ministry})`;
  return s.who ?? s.ministry ?? "A ministry";
}

// ---------------------------------------------------------------------------
// The 12 texts
// ---------------------------------------------------------------------------

/** 1. To the ministry leaders (the branch's admins) who review it. */
export function smsExpenseSubmitted(o: {
  requesterName: string | null; ministryName: string | null; title: string | null; amount: number;
}): string {
  const amt = smsMoney(o.amount);
  return fit(
    (s) => frame(`${whoFrom(s)} submitted ${s.title != null ? `an expense: "${s.title}" ${amt}` : `an expense of ${amt}`}. Please review: ${LINK}`),
    { who: smsFirstName(o.requesterName), ministry: ministry(o.ministryName), title: title(o.title) },
  );
}

/** 2. To the treasury, for payment approval. */
export function smsExpenseLeaderApproved(o: {
  title: string | null; amount: number; ministryName: string | null; approverName: string | null;
}): string {
  const amt = smsMoney(o.amount);
  return fit(
    (s) => frame(
      `${s.title != null ? `"${s.title}" ${amt}` : `An expense of ${amt}`}${s.ministry ? ` (${s.ministry})` : ""}`
      + ` was approved${s.who ? ` by ${s.who}` : ""} and needs your payment approval: ${LINK}`,
    ),
    { title: title(o.title), ministry: ministry(o.ministryName), who: smsFirstName(o.approverName) },
  );
}

/** 3. To finance, to process the payment. */
export function smsExpenseTreasuryApproved(o: {
  title: string | null; amount: number; ministryName: string | null;
}): string {
  const amt = smsMoney(o.amount);
  return fit(
    (s) => frame(
      `${s.title != null ? `Payment for "${s.title}" ${amt}` : `Payment of ${amt}`}${s.ministry ? ` (${s.ministry})` : ""}`
      + ` is approved and ready to process: ${LINK}`,
    ),
    { title: title(o.title), ministry: ministry(o.ministryName) },
  );
}

/** 4. To the reviewers (the branch's admins). */
export function smsRequestSubmitted(o: {
  requesterName: string | null; ministryName: string | null; fiscalYear: number | null; amount: number;
}): string {
  const year = o.fiscalYear ? `${o.fiscalYear} ` : "";
  return fit(
    (s) => frame(`${whoFrom(s)} submitted a ${year}budget request for ${smsMoney(o.amount, true)}. Please review: ${LINK}`),
    { who: smsFirstName(o.requesterName), ministry: ministry(o.ministryName) },
  );
}

/** 5. To the Board, once per batch. */
export function smsSentToBoard(o: { count: number; fiscalYear: number | null }): string {
  const n = o.count;
  return frame(
    `${n} budget ${n === 1 ? "request" : "requests"}${o.fiscalYear ? ` for ${o.fiscalYear}` : ""}`
    + ` ${n === 1 ? "is" : "are"} ready for Board review: ${LINK}`,
  );
}

/** 6. To the local leaders (the branch's admins), once per branch per batch. */
export function smsBoardReturned(o: { count: number }): string {
  const n = o.count;
  return frame(`The Board sent ${n} budget ${n === 1 ? "request" : "requests"} back with comments: ${LINK}`);
}

/** 7. To a leader whose ministry has not submitted. */
export function smsRequestReminder(o: {
  ministryNames: string[]; fiscalYear: number; lastDay: string;
}): string {
  const names = o.ministryNames ?? [];
  const one = names.length === 1 ? ministry(names[0]) : null;
  const due = smsMonthDay(o.lastDay);
  return fit(
    (s) => frame(
      s.ministry
        ? `${possessive(s.ministry)} ${o.fiscalYear} budget request is due ${due}. Submit at ${LINK}`
        : `Your ${o.fiscalYear} budget ${names.length > 1 ? "requests are" : "request is"} due ${due}. Submit at ${LINK}`,
    ),
    { ministry: one },
  );
}

/** 8. To the requester. */
export function smsExpenseDenied(o: { title: string | null; amount: number; hasNotes: boolean }): string {
  const amt = smsMoney(o.amount);
  return fit(
    (s) => frame(
      `${s.title != null ? `Your expense "${s.title}" ${amt}` : `Your expense of ${amt}`} was not approved.`
      + ` ${o.hasNotes ? "See the notes" : "Details"}: ${LINK}`,
    ),
    { title: title(o.title) },
  );
}

/** 9. To the requester. */
export function smsPaymentDenied(o: { title: string | null; amount: number; hasNotes: boolean }): string {
  const amt = smsMoney(o.amount);
  return fit(
    (s) => frame(
      `${s.title != null ? `Payment for "${s.title}" ${amt}` : `Payment of ${amt}`} was not approved.`
      + ` ${o.hasNotes ? "See the notes" : "Details"}: ${LINK}`,
    ),
    { title: title(o.title) },
  );
}

/** 10. To the requester. The reference is dropped before the title is. */
export function smsPaymentComplete(o: { title: string | null; amount: number; paymentReference: string | null }): string {
  const amt = smsMoney(o.amount);
  return fit(
    (s) => frame(
      `${s.title != null ? `Payment for "${s.title}" ${amt}` : `Payment of ${amt}`} is complete.`
      + `${s.who ? ` Ref: ${s.who}.` : ""}`,
    ),
    { title: title(o.title), who: smsSafeName(o.paymentReference, NAME_MAX) },
  );
}

/**
 * 11. To the requester: the Board's final approval, in full or in part.
 * The amount is what is approved now (Green, when there is a split).
 */
export function smsRequestApproved(o: {
  ministryName: string | null; fiscalYear: number | null; approvedAmount: number; requestedAmount: number;
}): string {
  const year = o.fiscalYear ? `${o.fiscalYear} ` : "";
  const amount = o.approvedAmount >= o.requestedAmount
    ? smsMoney(o.approvedAmount, true)
    : `${smsMoney(o.approvedAmount, true)} of ${smsMoney(o.requestedAmount, true)}`;
  return fit(
    (s) => frame(`${s.ministry ? possessive(s.ministry) : "Your"} ${year}budget is approved: ${amount}. Details: ${LINK}`),
    { ministry: ministry(o.ministryName) },
  );
}

/** 12. To the requester. */
export function smsRequestDenied(o: { ministryName: string | null; fiscalYear: number | null; hasNotes: boolean }): string {
  const year = o.fiscalYear ? `${o.fiscalYear} ` : "";
  return fit(
    (s) => frame(
      `${s.ministry ? possessive(s.ministry) : "Your"} ${year}budget request was not approved.`
      + ` ${o.hasNotes ? "See the notes" : "Details"}: ${LINK}`,
    ),
    { ministry: ministry(o.ministryName) },
  );
}
