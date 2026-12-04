/**
 * Paging a parent from the classroom: the words on the screen.
 *
 * The approved SMS wording lives in the database (church.page_reason_sentence,
 * 20260322442500) and is never rebuilt here. What lives here is what the
 * TEACHER sees: the four reason labels, the "Paged 10:42 AM by Saron" note,
 * the cooldown countdown, and the plain sentence for each refusal.
 */

import { errorMessage, type RpcErrorShape } from "../services/rpcError";

/** The four approved reasons, in the order the chips show them. */
export const PAGE_REASONS = [
  { value: "needs_you", label: "Needs you" },
  { value: "not_well", label: "Not feeling well" },
  { value: "restroom", label: "Restroom help" },
  { value: "other", label: "Other" },
] as const;

export type PageReason = (typeof PAGE_REASONS)[number]["value"];

/** The chip label for a reason code; unknown codes come back as they are. */
export function pageReasonLabel(reason: string | null | undefined): string {
  if (!reason) return "";
  return PAGE_REASONS.find((r) => r.value === reason)?.label ?? reason;
}

/**
 * The pager is TEXT ONLY (Mulu, 2 Dec): a reason, the approved sentence, to
 * the adults who can be texted. No email, and no free-text note.
 */
export const PAGE_DIALOG_SUBTITLE = "Pick a reason. We'll text the parents who can receive texts.";
export const pageDialogTitle = (childName: string) => `Text ${childName}'s parents`;

/** Nobody in the family can be texted (can_page false, or no_phone_to_text). */
export const NO_PHONE_TO_TEXT = "No phone to text. Find the parent another way.";
/** The tooltip on a row's disabled "Page parent" button. */
export const NO_PHONE_TEXT_TOOLTIP = "No phone to text";

/** The row button: "Page parent", or "Page again in 4:04" during the cooldown. */
export function pageButtonLabel(msLeft: number): string {
  return msLeft > 0 ? `Page again in ${formatCountdown(msLeft)}` : "Page parent";
}

/**
 * "Call Nebiyu · (301) 675-0779": the call button's tooltip and aria-label,
 * and the overflow menu item at phone width. A number that is not ten digits
 * is shown as stored.
 */
export function callLabel(name: string | null | undefined, phone: string): string {
  const digits = phone.replace(/\D/g, "").slice(-10);
  const shown =
    digits.length === 10
      ? `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`
      : phone;
  const who = firstName(name);
  return who ? `Call ${who} · ${shown}` : `Call · ${shown}`;
}

/** One entry of kids_page_status.recipient_list. */
export interface PageRecipient {
  name: string;
  phone: string;
}

/** "A, B and C" */
export function joinAnd(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "Texts Selam (301) 555-0111 and Dawit (301) 555-0117", or "" for nobody. */
export function recipientLine(list: PageRecipient[] | null | undefined): string {
  const people = (list ?? []).filter((r) => r && (r.name || r.phone));
  if (people.length === 0) return "";
  return `Texts ${joinAnd(people.map((r) => [firstName(r.name), r.phone].filter(Boolean).join(" ")))}`;
}

/**
 * A volunteer serving in no room yet (Mulu, 2 Dec: option 3, today's
 * behaviour). Not a dead end: they choose a room and start their shift, as
 * before; a leader can also place them in the Volunteers tab.
 */
export const NOT_SERVING_MESSAGE =
  "You're not serving in a classroom yet. Choose your room to start your shift.";

/** On a room card the volunteer is not serving in: the roster opens after. */
export const START_SHIFT_TO_SEE_ROSTER =
  "Tap \"I'm serving here\" to see who is in this room.";

/** The branch's zone when the organization row has none. */
export const DEFAULT_TIME_ZONE = "America/New_York";

/**
 * A Postgres timestamptz as text, to a Date.
 *
 * The page_cooldown DETAIL is `(timestamptz)::TEXT`, which is Postgres's own
 * output format ("2026-12-06 15:47:12.345678+00"), not ISO 8601. Safari and
 * older engines refuse that form, so it is normalised first: a T for the
 * space, milliseconds rather than microseconds, and a full "+00:00" offset.
 * Real ISO strings (PostgREST's JSON) pass through unchanged.
 */
export function parsePgTimestamp(value: string | null | undefined): Date | null {
  if (!value) return null;
  const m = value
    .trim()
    .match(
      /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2})?)(?:\.(\d+))?\s*(Z|[+-]\d{2}(?::?\d{2})?)?$/
    );
  if (!m) {
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const [, date, time, frac, zone] = m;
  const ms = frac ? `.${frac.slice(0, 3).padEnd(3, "0")}` : "";
  let tz = zone ?? "Z";
  if (/^[+-]\d{2}$/.test(tz)) tz = `${tz}:00`;
  else if (/^[+-]\d{4}$/.test(tz)) tz = `${tz.slice(0, 3)}:${tz.slice(3)}`;
  const hms = time.length === 5 ? `${time}:00` : time;
  const d = new Date(`${date}T${hms}${ms}${tz}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** "10:42 AM", in the branch's own time zone. */
export function formatPageClock(
  at: Date | string | null | undefined,
  timeZone: string = DEFAULT_TIME_ZONE
): string {
  const d = typeof at === "string" ? parsePgTimestamp(at) : at;
  if (!d) return "";
  const fmt = (zone: string) =>
    d
      .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: zone })
      // Newer ICU puts a narrow no-break space before AM/PM.
      .replace(/[\u202f\u00a0]/g, " ");
  try {
    return fmt(timeZone || DEFAULT_TIME_ZONE);
  } catch {
    // An unknown zone name on the organization row: fall back to the default.
    return fmt(DEFAULT_TIME_ZONE);
  }
}

/** "Saron" from "Saron Bekele". */
export function firstName(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}

/** "Paged 10:42 AM by Saron", or "" when the child has not been paged. */
export function pagedNote(
  lastPagedAt: string | null | undefined,
  lastPagedBy: string | null | undefined,
  timeZone: string = DEFAULT_TIME_ZONE
): string {
  const clock = formatPageClock(lastPagedAt ?? null, timeZone);
  if (!clock) return "";
  const who = firstName(lastPagedBy);
  return who ? `Paged ${clock} by ${who}` : `Paged ${clock}`;
}

/** Milliseconds left as "4:12". Rounded UP, so it never reads 0:00 early. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** Milliseconds until the next page is allowed; 0 when it already is. */
export function cooldownRemaining(
  nextAllowedAt: string | Date | null | undefined,
  now: number = Date.now()
): number {
  const d =
    nextAllowedAt instanceof Date ? nextAllowedAt : parsePgTimestamp(nextAllowedAt ?? null);
  if (!d) return 0;
  return Math.max(0, d.getTime() - now);
}

/** "Page again in 4:12", or "" once the cooldown is over. */
export function cooldownNote(
  nextAllowedAt: string | Date | null | undefined,
  now: number = Date.now()
): string {
  const left = cooldownRemaining(nextAllowedAt, now);
  return left > 0 ? `Page again in ${formatCountdown(left)}` : "";
}

/**
 * The plain sentence for a refusal from send_parent_message.
 *
 * page_cooldown carries the time the next page is allowed in its DETAIL;
 * everything else is named by its message.
 */
export function pageErrorMessage(
  err: unknown,
  timeZone: string = DEFAULT_TIME_ZONE
): string {
  const message = errorMessage(err);
  if (message.includes("page_cooldown")) {
    const details =
      err && typeof err === "object" ? (err as RpcErrorShape).details ?? null : null;
    const clock = formatPageClock(details ?? null, timeZone);
    return clock
      ? `Already paged. You can page again at ${clock}.`
      : "Already paged. You can page again in a few minutes.";
  }
  if (message.includes("not_your_classroom")) {
    return "This child is not in your classroom.";
  }
  if (message.includes("unknown_page_reason")) {
    return "That reason is not one we can send. Choose one of the four.";
  }
  if (message.includes("no_phone_to_text")) {
    return NO_PHONE_TO_TEXT;
  }
  if (message.includes("pages_carry_no_note") || message.includes("message_required")) {
    // The screen sends neither; reaching these is a bug, not the teacher's doing.
    return "The text could not be sent. Please try again.";
  }
  if (message.includes("check_in_not_active")) {
    return "This child has already been checked out.";
  }
  if (message.includes("not_permitted")) {
    return "Your login cannot message parents.";
  }
  return message;
}

/** A row of church.kids_page_status. */
export interface PageStatusRow {
  check_in_id: string;
  can_page: boolean;
  recipients: number;
  last_paged_at: string | null;
  last_paged_by: string | null;
  last_reason: string | null;
  next_allowed_at: string | null;
  /** Who a page would text (20260322442500). Absent on an older database. */
  recipient_list?: PageRecipient[] | null;
}

/** A row of church.my_classroom_scope. */
export interface ClassroomScope {
  scope_kind: "all" | "leader" | "assigned" | string;
  room_ids: string[] | null;
}

/** A volunteer serving in no room yet (they still get the room picker). */
export function isNotAssigned(scope: ClassroomScope | null | undefined): boolean {
  return !!scope && scope.scope_kind === "assigned" && (scope.room_ids ?? []).length === 0;
}
