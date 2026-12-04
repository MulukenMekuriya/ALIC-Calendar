/**
 * The coverage board: everyone in scope, each under their household or on
 * their own (Mulu, 2 Dec), with filters and the duplicate-assignment warning.
 *
 * church.visitation_coverage is one row per person. Grouping, filtering and
 * the chips are worked out here so they can be tested without a browser.
 */
import type { AssignmentStatus, AssignmentStatusRow, CoverageRow } from "../types";
import { ASSIGNMENT_STATUS } from "./labels";
import { monthsSince, today } from "./visitWindow";

export interface CoverageFilters {
  /** Name or household name. */
  search: string;
  /** City or postal code. */
  area: string;
  /** Last visited more than N months ago, or never. null = any. */
  notVisitedMonths: number | null;
  overdueOnly: boolean;
  openOnly: boolean;
  hideChildren: boolean;
}

export const NO_COVERAGE_FILTERS: CoverageFilters = {
  search: "",
  area: "",
  notVisitedMonths: null,
  overdueOnly: false,
  openOnly: false,
  hideChildren: true,
};

export type CoverageEntry =
  | {
      kind: "household";
      key: string;
      household_id: string;
      name: string;
      city: string | null;
      postal_code: string | null;
      people: CoverageRow[];
    }
  | { kind: "person"; key: string; person: CoverageRow };

const lc = (s: string | null | undefined) => (s ?? "").toLowerCase();

export function isDuplicate(row: Pick<CoverageRow, "open_assignment_count">): boolean {
  return Number(row.open_assignment_count ?? 0) >= 2;
}

export function matchesCoverage(row: CoverageRow, f: CoverageFilters, asOf: string = today()): boolean {
  if (f.hideChildren && row.is_child) return false;
  const q = f.search.trim().toLowerCase();
  if (q) {
    const hay = `${lc(row.first_name)} ${lc(row.last_name)} ${lc(row.household_name)}`;
    if (!q.split(/\s+/).every((t) => hay.includes(t))) return false;
  }
  const area = f.area.trim().toLowerCase();
  if (area && !lc(row.city).includes(area) && !lc(row.postal_code).startsWith(area)) return false;
  if (f.notVisitedMonths !== null) {
    const m = monthsSince(row.last_visited_on, asOf);
    if (m !== null && m < f.notVisitedMonths) return false;
  }
  if (f.overdueOnly && row.open_assignment_status !== "overdue") return false;
  if (f.openOnly && !row.open_assignment_id) return false;
  return true;
}

/** Households (alphabetical), then people with no household, each sorted by surname. */
export function groupCoverage(rows: readonly CoverageRow[]): CoverageEntry[] {
  const households = new Map<string, Extract<CoverageEntry, { kind: "household" }>>();
  const singles: CoverageEntry[] = [];
  for (const r of rows) {
    if (r.household_id) {
      let h = households.get(r.household_id);
      if (!h) {
        h = {
          kind: "household",
          key: `h:${r.household_id}`,
          household_id: r.household_id,
          name: r.household_name ?? "Household",
          city: r.city,
          postal_code: r.postal_code,
          people: [],
        };
        households.set(r.household_id, h);
      }
      h.people.push(r);
    } else {
      singles.push({ kind: "person", key: `p:${r.person_id}`, person: r });
    }
  }
  const byName = (a: CoverageRow, b: CoverageRow) =>
    lc(a.last_name).localeCompare(lc(b.last_name)) || lc(a.first_name).localeCompare(lc(b.first_name));
  const hh = [...households.values()];
  hh.forEach((h) => h.people.sort((a, b) => Number(a.is_child) - Number(b.is_child) || byName(a, b)));
  hh.sort((a, b) => lc(a.name).localeCompare(lc(b.name)));
  singles.sort((a, b) =>
    a.kind === "person" && b.kind === "person" ? byName(a.person, b.person) : 0,
  );
  return [...hh, ...singles];
}

export interface Chip {
  label: string;
  variant: "ok" | "warn" | "bad" | "info" | "neu";
}

/** The status chip for one person on the board. */
export function coverageChip(row: CoverageRow, asOf: string = today()): Chip {
  const s = row.open_assignment_status as AssignmentStatus | null;
  if (s && ASSIGNMENT_STATUS[s]) return ASSIGNMENT_STATUS[s];
  const m = monthsSince(row.last_visited_on, asOf);
  if (m === null) return { label: "Never visited", variant: "warn" };
  if (m === 0) return { label: "Visited this month", variant: "ok" };
  return { label: `Visited ${m} mo ago`, variant: m >= 12 ? "warn" : "ok" };
}

/** The most recent visit across a household's people. */
export function lastVisitOf(people: readonly CoverageRow[]): CoverageRow | null {
  let best: CoverageRow | null = null;
  for (const p of people) {
    if (p.last_visited_on && (!best || (best.last_visited_on ?? "") < p.last_visited_on)) best = p;
  }
  return best;
}

export const isOpen = (a: Pick<AssignmentStatusRow, "status">) =>
  a.status !== "visited" && a.status !== "cancelled";

/**
 * Open assignments that already cover this person or household, for the
 * warning in the "New assignment" dialog. A person is covered by their own
 * assignment or their household's; a household by its own or any of its
 * people's. Warn, don't block (Mulu, 2 Dec).
 */
export function openAssignmentsFor<T extends Pick<AssignmentStatusRow, "status" | "person_id" | "household_id">>(
  assignments: readonly T[],
  target: { personId?: string | null; householdId?: string | null; memberIds?: readonly string[] },
): T[] {
  const members = new Set(target.memberIds ?? []);
  return assignments.filter((a) => {
    if (!isOpen(a)) return false;
    if (target.personId && a.person_id === target.personId) return true;
    if (target.householdId && a.household_id === target.householdId) return true;
    if (a.person_id && members.has(a.person_id)) return true;
    return false;
  });
}
