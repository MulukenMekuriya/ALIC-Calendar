/**
 * church.care_add_person refuses a new person who looks like someone already
 * in the directory, unless the caller confirms it is someone else:
 *
 *   RAISE EXCEPTION 'possible_duplicate'
 *     USING DETAIL = <matching person_id>, HINT = <why it matched>;
 *
 * PostgREST passes those through as error.details and error.hint.
 */
export interface DuplicateMatch {
  personId: string;
  reason: string;
}

export function parseDuplicateError(error: unknown): DuplicateMatch | null {
  if (!error || typeof error !== "object") return null;
  const e = error as { message?: unknown; details?: unknown; hint?: unknown };
  const message = typeof e.message === "string" ? e.message : "";
  if (!message.includes("possible_duplicate")) return null;
  const personId = typeof e.details === "string" ? e.details.trim() : "";
  if (!personId) return null;
  return { personId, reason: typeof e.hint === "string" ? e.hint : "" };
}

/**
 * church.find_duplicate_person already says why in words ("Same email
 * address", "Same phone and surname", "Same name and birthday").
 */
export function duplicateReason(reason: string): string {
  return reason.trim() || "Looks like the same person";
}
