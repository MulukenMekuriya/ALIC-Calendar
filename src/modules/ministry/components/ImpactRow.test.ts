import { describe, it, expect } from "vitest";
import { impactTiles } from "./ImpactRow";
import type { MinistryImpact } from "../types";

const base = { ministry_id: "m", name: "M" } as const;

describe("impactTiles", () => {
  it("visitation: visits, coverage, follow-ups, open with overdue", () => {
    const t = impactTiles("visitation", {
      ...base,
      care_type: "visitation",
      visits_this_month: 7,
      people_in_scope: 400,
      visited_recently: 100,
      coverage_pct: 25,
      coverage_months: 12,
      follow_ups_due: 3,
      open_assignments: 9,
      overdue_assignments: 2,
    } as MinistryImpact);
    expect(t.map((x) => [x.label, x.value])).toEqual([
      ["Visits this month", "7"],
      ["Coverage", "25%"],
      ["Follow-ups due", "3"],
      ["Open assignments", "9"],
    ]);
    expect(t[1].hint).toBe("100 of 400 visited in 12 months");
    expect(t[3]).toMatchObject({ tone: "bad", hint: "2 overdue" });
  });

  it("True Vine: headcount with the by-status breakdown", () => {
    const t = impactTiles("true_vine", {
      ...base,
      care_type: "true_vine",
      headcount: 42,
      by_status: { member: 30, visitor: 12 },
      joined_this_month: 2,
      groups: [],
      not_in_any_group: 0,
    } as MinistryImpact);
    expect(t[0]).toMatchObject({ label: "Headcount", value: "42", hint: "30 member · 12 visitor" });
    expect(t[3]).toMatchObject({ label: "Not in a group", value: "0", tone: undefined });
  });

  it("youth says class; SMT shows the serving percentage; nothing is NaN", () => {
    expect(impactTiles("youth", { ...base, care_type: "youth" } as MinistryImpact).map((x) => x.label)).toContain(
      "Not in a class",
    );
    const smt = impactTiles("smt", { ...base, care_type: "smt", batches: [], participants: 0, pct_serving_any: null } as MinistryImpact);
    expect(smt.map((x) => x.value)).toEqual(["0", "0", "—"]);
  });
});
