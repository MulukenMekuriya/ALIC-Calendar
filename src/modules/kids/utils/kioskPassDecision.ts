/**
 * What the lobby kiosk does after a pass is scanned. Pure, so the rule that
 * decides whether a label prints with nobody touching the screen is tested on
 * its own (kioskPassDecision.test.ts).
 *
 *   auto        the parent pre-checked in on their phone and nothing about
 *               those children needs a person: check in and print, no taps.
 *   countdown   nothing needs a person: list them all selected,
 *               "Printing in 5... [Change]", then check in and print.
 *   stop        ANY child coming in has a stop reason: nothing prints by
 *               itself. The screen asks (allergy, classroom) or sends the
 *               family to a volunteer (hold, consent, restriction).
 *   unknown / revoked / no_children / all_in   say so, print nothing.
 *
 * The database decides each child's stop_reason (kids_pass_child_stops); this
 * only decides what the SCREEN does with them, and it never turns a stop into
 * an auto-print.
 */
import type { KioskPassRow, StopReason } from "../services/passService";

export type KioskPassDecision =
  | { kind: "unknown" | "revoked" | "no_children" | "all_in" }
  | { kind: "auto"; childIds: string[] }
  | { kind: "countdown"; childIds: string[] }
  | { kind: "stop"; childIds: string[]; stops: Array<{ childId: string; reason: StopReason }> };

/** The family must see a volunteer for this child; the kiosk cannot resolve it. */
export const HARD_STOPS: ReadonlySet<StopReason> = new Set([
  "check_in_held",
  "consent_required",
  "pickup_restriction",
  "no_open_classroom",
]);

export function isHardStop(reason: StopReason | null | undefined): boolean {
  return !!reason && HARD_STOPS.has(reason);
}

export function decideKioskScan(rows: KioskPassRow[]): KioskPassDecision {
  const status = rows[0]?.pass_status ?? "unknown";
  if (status !== "ok") return { kind: status };

  const coming = rows.filter((r) => r.child_person_id && !r.already_checked_in);
  if (coming.length === 0) return { kind: "all_in" };

  const pre = coming.filter((r) => r.pre_checked);
  const chosen = pre.length > 0 ? pre : coming;
  const stops = chosen
    .filter((r) => r.stop_reason)
    .map((r) => ({ childId: r.child_person_id as string, reason: r.stop_reason as StopReason }));
  const childIds = chosen.map((r) => r.child_person_id as string);

  if (stops.length > 0) return { kind: "stop", childIds, stops };
  return pre.length > 0 ? { kind: "auto", childIds } : { kind: "countdown", childIds };
}

/** The parent-facing words for each reason, naming the next step. */
export function stopReasonText(reason: StopReason, allergy?: string | null): string {
  switch (reason) {
    case "check_in_held":
      return "A Children Ministry leader needs a word before this child is checked in. Please see a volunteer.";
    case "consent_required":
      return "We need a signed consent form first. Please see a volunteer, or sign it in My Church.";
    case "pickup_restriction":
      return "There is a pickup note on file. Please see a volunteer to check in this child.";
    case "needs_grade":
      return "We don't have this child's grade. Please choose a classroom.";
    case "no_open_classroom":
      return "No classroom is open for this child. Please see a volunteer.";
    case "room_full":
      return "Their usual classroom is full. Please choose another, or see a volunteer.";
    case "allergy_confirm":
      return `Please confirm the allergy we have on file${allergy ? `: ${allergy}` : ""}.`;
  }
}

/** Short title for the stop screen. */
export function stopTitle(stops: Array<{ reason: StopReason }>): string {
  if (stops.some((s) => isHardStop(s.reason))) return "Please see a Children Ministry volunteer";
  return "One question before we print";
}

/** The seconds before an unattended countdown prints. */
export const COUNTDOWN_SECONDS = 5;
