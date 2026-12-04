import { describe, it, expect } from "vitest";
import { crossCheck, servingWhereByBatch } from "./smt";
import type { SmtServingWhereRow } from "../types";

const row = (over: Partial<SmtServingWhereRow>): SmtServingWhereRow => ({
  batch_id: "b1",
  organization_id: "o",
  service_status: "serving",
  serving_ministry_id: null,
  ministry_name: null,
  serving_elsewhere: null,
  people: 1,
  ...over,
});

describe("servingWhereByBatch", () => {
  it("lists where each batch serves, biggest first, merging the same place", () => {
    const m = servingWhereByBatch([
      row({ ministry_name: "Choir", people: 2 }),
      row({ service_status: "serving_elsewhere", serving_elsewhere: "Grace Church", people: 1 }),
      row({ service_status: "serving_elsewhere", serving_elsewhere: "grace church", people: 2 }),
      row({ ministry_name: "Ushers", people: 1 }),
      row({ batch_id: "b2", ministry_name: "Media", people: 4 }),
    ]);
    expect(m.get("b1")).toEqual([
      { label: "Grace Church", people: 3, here: false },
      { label: "Choir", people: 2, here: true },
      { label: "Ushers", people: 1, here: true },
    ]);
    expect(m.get("b2")).toEqual([{ label: "Media", people: 4, here: true }]);
  });
});

describe("crossCheck", () => {
  it("agrees, or warns when the roster and the statuses are 2 or more apart", () => {
    expect(crossCheck({ serving_here: 3, assigned_now: 3 })).toEqual({ text: "3 on a team roster now, as recorded", warn: false });
    expect(crossCheck({ serving_here: 3, assigned_now: 4 }).warn).toBe(false);
    expect(crossCheck({ serving_here: 5, assigned_now: 2 })).toEqual({
      text: "2 on a team roster now, 5 recorded as serving here",
      warn: true,
    });
  });
});
