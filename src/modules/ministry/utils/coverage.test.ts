import { describe, it, expect } from "vitest";
import {
  NO_COVERAGE_FILTERS,
  coverageChip,
  groupCoverage,
  isDuplicate,
  matchesCoverage,
  openAssignmentsFor,
} from "./coverage";
import type { AssignmentStatusRow, CoverageRow } from "../types";

const row = (over: Partial<CoverageRow>): CoverageRow => ({
  person_id: "p",
  organization_id: "o",
  first_name: "A",
  last_name: "B",
  is_child: false,
  membership_status_id: null,
  household_id: null,
  household_name: null,
  city: null,
  postal_code: null,
  last_visit_id: null,
  last_visited_on: null,
  last_visit_type: null,
  last_visited_by: null,
  open_assignment_id: null,
  open_assignment_status: null,
  open_window_start: null,
  open_window_end: null,
  open_assignment_count: 0,
  ...over,
});

const ASOF = "2026-12-02";

describe("groupCoverage", () => {
  it("puts people under their household, households first, singles after", () => {
    const rows = [
      row({ person_id: "1", first_name: "Zed", last_name: "Alone" }),
      row({ person_id: "2", first_name: "Selam", last_name: "Bekele", household_id: "h1", household_name: "Bekele" }),
      row({ person_id: "3", first_name: "Liya", last_name: "Bekele", household_id: "h1", household_name: "Bekele", is_child: true }),
      row({ person_id: "4", first_name: "Dawit", last_name: "Abebe", household_id: "h2", household_name: "Abebe" }),
    ];
    const g = groupCoverage(rows);
    expect(g.map((e) => (e.kind === "household" ? `H:${e.name}` : `P:${e.person.first_name}`))).toEqual([
      "H:Abebe",
      "H:Bekele",
      "P:Zed",
    ]);
    const bekele = g[1];
    expect(bekele.kind === "household" && bekele.people.map((p) => p.first_name)).toEqual(["Selam", "Liya"]);
  });
});

describe("matchesCoverage", () => {
  const f = { ...NO_COVERAGE_FILTERS, hideChildren: false };

  it("filters on area by city or postal code prefix", () => {
    const r = row({ city: "Silver Spring", postal_code: "20910" });
    expect(matchesCoverage(r, { ...f, area: "silver" }, ASOF)).toBe(true);
    expect(matchesCoverage(r, { ...f, area: "209" }, ASOF)).toBe(true);
    expect(matchesCoverage(r, { ...f, area: "Rockville" }, ASOF)).toBe(false);
  });

  it("'not visited in N months' keeps the never-visited and the long-ago", () => {
    expect(matchesCoverage(row({}), { ...f, notVisitedMonths: 6 }, ASOF)).toBe(true);
    expect(matchesCoverage(row({ last_visited_on: "2026-01-10" }), { ...f, notVisitedMonths: 6 }, ASOF)).toBe(true);
    expect(matchesCoverage(row({ last_visited_on: "2026-10-10" }), { ...f, notVisitedMonths: 6 }, ASOF)).toBe(false);
  });

  it("overdue-only and open-only", () => {
    const overdue = row({ open_assignment_id: "a", open_assignment_status: "overdue" });
    const open = row({ open_assignment_id: "b", open_assignment_status: "assigned" });
    expect(matchesCoverage(overdue, { ...f, overdueOnly: true }, ASOF)).toBe(true);
    expect(matchesCoverage(open, { ...f, overdueOnly: true }, ASOF)).toBe(false);
    expect(matchesCoverage(open, { ...f, openOnly: true }, ASOF)).toBe(true);
    expect(matchesCoverage(row({}), { ...f, openOnly: true }, ASOF)).toBe(false);
  });

  it("hides children by default, and searches names and household", () => {
    expect(matchesCoverage(row({ is_child: true }), NO_COVERAGE_FILTERS, ASOF)).toBe(false);
    const r = row({ first_name: "Selam", last_name: "Bekele", household_name: "Bekele Family" });
    expect(matchesCoverage(r, { ...f, search: "selam bek" }, ASOF)).toBe(true);
    expect(matchesCoverage(r, { ...f, search: "family" }, ASOF)).toBe(true);
    expect(matchesCoverage(r, { ...f, search: "dawit" }, ASOF)).toBe(false);
  });
});

describe("chips and the duplicate warning", () => {
  it("an open assignment's status wins over the last visit", () => {
    expect(coverageChip(row({ open_assignment_status: "overdue", last_visited_on: "2026-11-01" }), ASOF)).toEqual({
      label: "Overdue",
      variant: "bad",
    });
  });

  it("otherwise says when, or never", () => {
    expect(coverageChip(row({}), ASOF).label).toBe("Never visited");
    expect(coverageChip(row({ last_visited_on: "2026-12-01" }), ASOF).label).toBe("Visited this month");
    expect(coverageChip(row({ last_visited_on: "2025-10-01" }), ASOF)).toEqual({
      label: "Visited 14 mo ago",
      variant: "warn",
    });
  });

  it("two or more open assignments is a duplicate", () => {
    expect(isDuplicate({ open_assignment_count: 1 })).toBe(false);
    expect(isDuplicate({ open_assignment_count: 2 })).toBe(true);
    expect(isDuplicate({ open_assignment_count: null })).toBe(false);
  });
});

describe("openAssignmentsFor (the New assignment warning)", () => {
  const a = (over: Partial<AssignmentStatusRow>) => ({ id: "x", status: "assigned", person_id: null, household_id: null, ...over }) as AssignmentStatusRow;
  const list = [
    a({ id: "1", person_id: "p1" }),
    a({ id: "2", household_id: "h1" }),
    a({ id: "3", person_id: "p2", status: "visited" }),
    a({ id: "4", person_id: "p3", status: "cancelled" }),
  ];

  it("finds the person's own and their household's open ones", () => {
    expect(openAssignmentsFor(list, { personId: "p1" }).map((x) => x.id)).toEqual(["1"]);
    expect(openAssignmentsFor(list, { personId: "p9", householdId: "h1" }).map((x) => x.id)).toEqual(["2"]);
  });

  it("for a household, includes open ones on any of its people", () => {
    expect(openAssignmentsFor(list, { householdId: "h1", memberIds: ["p1"] }).map((x) => x.id)).toEqual(["1", "2"]);
  });

  it("ignores visited and cancelled", () => {
    expect(openAssignmentsFor(list, { personId: "p2" })).toEqual([]);
    expect(openAssignmentsFor(list, { personId: "p3" })).toEqual([]);
  });
});
