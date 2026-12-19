/**
 * Simple Visitation (Mulu, 2 Dec): the plain three-button flow for the
 * visitation leader. Everything the screens decide is worked out here, so the
 * tests can hold it without a browser.
 *
 *   Who needs a visit  -> needsVisitList, waitLabel, alreadyGoingSentence
 *   Assign a visit     -> quickWindow (This week / Next 2 weeks / This month)
 *   I made a visit     -> howToVisit ("At church"), defaultWhoWent, prayerPayload
 */
import type { AssignmentStatusRow, CoverageRow, PersonLite, VisitType, WindowKind } from "../types";
import { formatDay, householdLabel } from "./labels";
import { groupCoverage, isOpen, lastVisitOf, openAssignmentsFor } from "./coverage";
import { addDays, monthsSince, today, windowDates, type WindowDates } from "./visitWindow";

// ---------------------------------------------------------------------------
// When: three buttons, each one of the existing window kinds.
// ---------------------------------------------------------------------------

export type QuickWhen = "this_week" | "next_2_weeks" | "this_month";

export const QUICK_WHEN_LABELS: Record<QuickWhen, string> = {
  this_week: "This week",
  next_2_weeks: "Next 2 weeks",
  this_month: "This month",
};

export const QUICK_WHEN: QuickWhen[] = ["this_week", "next_2_weeks", "this_month"];

/**
 * This week = the calendar week (Mon–Sun) containing today ('week').
 * Next 2 weeks = today through 13 days from now, 14 days in all ('between').
 * This month = the calendar month containing today ('month').
 */
export function quickWindow(choice: QuickWhen, asOf: string = today()): WindowDates & { window_kind: WindowKind } {
  switch (choice) {
    case "this_week":
      return { window_kind: "week", ...windowDates("week", asOf)! };
    case "next_2_weeks":
      return { window_kind: "between", ...windowDates("between", asOf, addDays(asOf, 13))! };
    case "this_month":
      return { window_kind: "month", ...windowDates("month", asOf)! };
  }
}

// ---------------------------------------------------------------------------
// I made a visit: How.
// ---------------------------------------------------------------------------

export type VisitHow = "home" | "phone" | "church";

export const VISIT_HOW_LABELS: Record<VisitHow, string> = {
  home: "Home visit",
  phone: "Phone call",
  church: "At church",
};

export const VISIT_HOWS: VisitHow[] = ["home", "phone", "church"];

/** The note an "At church" visit carries, since church.visits has no such type. */
export const AT_CHURCH = "At church";

/**
 * Home visit -> 'home', Phone call -> 'phone'. "At church" is not a visit type
 * (the database allows home, hospital, phone, other), so it is saved as
 * 'other' with "At church" at the start of the notes. No migration.
 */
export function howToVisit(how: VisitHow, notes: string): { visit_type: VisitType; notes: string } {
  const n = notes.trim();
  if (how === "church") return { visit_type: "other", notes: n ? `${AT_CHURCH}. ${n}` : AT_CHURCH };
  return { visit_type: how, notes: n };
}

// ---------------------------------------------------------------------------
// Who went / who will go: the team, as buttons.
// ---------------------------------------------------------------------------

/**
 * The buttons to offer: the visitation team, plus me if I am not on it (a
 * pastor or an admin logging their own visit), plus anyone already chosen.
 * Never the whole church.
 */
export function visitorChoices(team: readonly PersonLite[], me: PersonLite | null, chosen: readonly PersonLite[] = []): PersonLite[] {
  const out: PersonLite[] = [];
  const seen = new Set<string>();
  const add = (p: PersonLite | null | undefined) => {
    if (p && !seen.has(p.id)) {
      seen.add(p.id);
      out.push(p);
    }
  };
  add(me);
  team.forEach(add);
  chosen.forEach(add);
  return out;
}

/** "I made a visit" starts with me chosen, once my record has loaded. */
export function defaultWhoWent(me: PersonLite | null | undefined): string[] {
  return me ? [me.id] : [];
}

export function toggleId(ids: readonly string[], id: string): string[] {
  return ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id];
}

// ---------------------------------------------------------------------------
// Any prayer request?
// ---------------------------------------------------------------------------

/** No = nothing saved, whatever was typed before. Private only counts with Yes. */
export function prayerPayload(hasPrayer: boolean, text: string, isPrivate: boolean) {
  const t = hasPrayer ? text.trim() : "";
  return { prayer_request: t, prayer_private: !!t && isPrivate };
}

// ---------------------------------------------------------------------------
// Who needs a visit.
// ---------------------------------------------------------------------------

/** "Never visited", "Not visited in 8 months", "Visited this month". */
export function waitLabel(lastVisitedOn: string | null | undefined, asOf: string = today()): string {
  const m = monthsSince(lastVisitedOn, asOf);
  if (m === null) return "Never visited";
  if (m === 0) return "Visited this month";
  return `Not visited in ${m} ${m === 1 ? "month" : "months"}`;
}

export interface NeedsVisitEntry {
  key: string;
  kind: "person" | "household";
  /** Person or household id. */
  id: string;
  label: string;
  /** Adults' first names, for a household. */
  names: string[];
  householdId: string | null;
  /** Every person of the household, children too, for the duplicate check. */
  memberIds: string[];
  city: string | null;
  lastVisitedOn: string | null;
}

/**
 * One line per household (adults named under it) or per person on their own.
 * Children stay hidden: a household of only children is left out. Longest
 * wait first: never visited, then the oldest last visit; then by name.
 */
export function needsVisitList(rows: readonly CoverageRow[]): NeedsVisitEntry[] {
  const out: NeedsVisitEntry[] = [];
  for (const e of groupCoverage(rows)) {
    if (e.kind === "person") {
      const p = e.person;
      if (p.is_child) continue;
      out.push({
        key: e.key,
        kind: "person",
        id: p.person_id!,
        label: `${p.first_name ?? ""} ${p.last_name ?? ""}`.trim(),
        names: [],
        householdId: null,
        memberIds: [],
        city: p.city,
        lastVisitedOn: p.last_visited_on,
      });
      continue;
    }
    const adults = e.people.filter((p) => !p.is_child);
    if (adults.length === 0) continue;
    out.push({
      key: e.key,
      kind: "household",
      id: e.household_id,
      label: householdLabel(e.name),
      names: adults.map((p) => p.first_name ?? "").filter(Boolean),
      householdId: e.household_id,
      memberIds: e.people.map((p) => p.person_id!).filter(Boolean),
      city: e.city,
      lastVisitedOn: lastVisitOf(e.people)?.last_visited_on ?? null,
    });
  }
  return out.sort((a, b) => {
    if (!a.lastVisitedOn !== !b.lastVisitedOn) return a.lastVisitedOn ? 1 : -1;
    if (a.lastVisitedOn && b.lastVisitedOn && a.lastVisitedOn !== b.lastVisitedOn)
      return a.lastVisitedOn < b.lastVisitedOn ? -1 : 1;
    return a.label.toLowerCase().localeCompare(b.label.toLowerCase());
  });
}

export function matchesNeedsVisit(e: NeedsVisitEntry, search: string): boolean {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  const hay = `${e.label} ${e.names.join(" ")}`.toLowerCase();
  return q.split(/\s+/).every((t) => hay.includes(t));
}

/**
 * Search by phone (Pastor Dave, Dec 2026: "we've visited members whose last
 * names we don't have"). Four or more digits in the box means a phone search:
 * the digits, else null. "(301) 555" and "301-555" both give "301555".
 */
export function phoneQuery(search: string): string | null {
  const digits = search.replace(/\D/g, "");
  return digits.length >= 4 ? digits : null;
}

/**
 * The people a phone search found in the directory (church.people.phone_digits,
 * through personService.search), as the list entries to show: a person on
 * their own, or the household they belong to.
 */
export function matchesPhoneHits(
  e: NeedsVisitEntry,
  hits: readonly { id: string; household_id?: string | null }[],
): boolean {
  return hits.some((h) =>
    e.kind === "person"
      ? h.id === e.id
      : (!!h.household_id && h.household_id === e.householdId) || e.memberIds.includes(h.id),
  );
}

// ---------------------------------------------------------------------------
// The duplicate warning, as a sentence.
// ---------------------------------------------------------------------------

type AssignmentLike = Pick<
  AssignmentStatusRow,
  "status" | "person_id" | "household_id" | "window_kind" | "window_start" | "window_end"
> & { visitors: Pick<PersonLite, "first_name" | "preferred_name">[] };

/** "this week", "this month", "by Dec 14", "overdue". */
export function windowWords(a: Omit<AssignmentLike, "visitors" | "person_id" | "household_id">, asOf: string = today()): string {
  if (a.status === "overdue") return "overdue";
  if (!a.window_start) return "";
  const week = windowDates("week", asOf)!;
  const month = windowDates("month", asOf)!;
  if (a.window_start === week.window_start && a.window_end === week.window_end) return "this week";
  if (a.window_start === month.window_start && a.window_end === month.window_end) return "this month";
  if (a.window_kind === "on") return `on ${formatDay(a.window_start, false)}`;
  if (a.window_end) return `by ${formatDay(a.window_end, false)}`;
  return "";
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * "Tsion is already going." / "Tsion and Yonatan are already going (this
 * week)." / "Someone is already assigned, but nobody has been chosen yet."
 * Null when nothing is open. Warn, don't block (Mulu, 2 Dec).
 */
export function alreadyGoingSentence(
  open: readonly AssignmentLike[],
  opts: { withWhen?: boolean; asOf?: string } = {},
): string | null {
  const live = open.filter(isOpen);
  if (live.length === 0) return null;
  const names = [
    ...new Set(live.flatMap((a) => a.visitors.map((v) => v.preferred_name?.trim() || v.first_name)).filter(Boolean)),
  ];
  const when = opts.withWhen
    ? [...new Set(live.map((a) => windowWords(a, opts.asOf)).filter(Boolean))].join(", ")
    : "";
  const tail = when ? ` (${when}).` : ".";
  if (names.length === 0) return `A visit is already assigned, but nobody has been chosen to go yet${tail}`;
  return `${joinNames(names)} ${names.length === 1 ? "is" : "are"} already going${tail}`;
}

/** The open assignments that cover a list entry or a chosen target. */
export function openFor<T extends AssignmentLike>(
  assignments: readonly T[],
  target: { kind: "person" | "household"; id: string; householdId?: string | null; memberIds?: readonly string[] },
): T[] {
  return openAssignmentsFor(assignments, {
    personId: target.kind === "person" ? target.id : null,
    householdId: target.kind === "household" ? target.id : (target.householdId ?? null),
    memberIds: target.memberIds,
  });
}
