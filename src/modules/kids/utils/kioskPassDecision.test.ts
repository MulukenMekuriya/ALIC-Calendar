import { describe, expect, it } from "vitest";
import { decideKioskScan, isHardStop, stopReasonText, stopTitle } from "./kioskPassDecision";
import type { KioskPassRow, StopReason } from "../services/passService";

const row = (id: string, extra: Partial<KioskPassRow> = {}): KioskPassRow => ({
  pass_status: "ok", holder_name: "Selam", household_name: "Demo", child_person_id: id,
  child_name: `Child ${id}`, grade_name: "Grade 1", relation: "household", already_checked_in: false,
  pre_checked: false, fit: "in", allergy_label: null, room_id: "r1", room_name: "Joy", consent_state: "covered",
  stop_reason: null, ...extra,
});
const only = (status: KioskPassRow["pass_status"]): KioskPassRow[] => [
  { ...row("x"), pass_status: status, child_person_id: null, child_name: null },
];

const ALL_STOPS: StopReason[] = [
  "check_in_held", "consent_required", "pickup_restriction", "needs_grade",
  "no_open_classroom", "room_full", "allergy_confirm",
];

describe("decideKioskScan", () => {
  it("nothing in the way: the 5-second countdown, every child selected", () => {
    expect(decideKioskScan([row("a"), row("b")])).toEqual({ kind: "countdown", childIds: ["a", "b"] });
  });

  it("pre-checked on the phone: prints at once, only the pre-checked children", () => {
    expect(decideKioskScan([row("a", { pre_checked: true }), row("b")])).toEqual({ kind: "auto", childIds: ["a"] });
  });

  it.each(ALL_STOPS)("%s: STOP, never the countdown and never auto-print", (reason) => {
    const d = decideKioskScan([row("a"), row("b", { stop_reason: reason })]);
    expect(d.kind).toBe("stop");
    // and with a pre-check-in too
    const p = decideKioskScan([row("a", { pre_checked: true, stop_reason: reason })]);
    expect(p.kind).toBe("stop");
  });

  it("a stop on a child the parent did NOT pre-check does not block the ones they did", () => {
    const d = decideKioskScan([row("a", { pre_checked: true }), row("b", { stop_reason: "pickup_restriction" })]);
    expect(d).toEqual({ kind: "auto", childIds: ["a"] });
  });

  it("children already in are left out; all in = nothing to print", () => {
    expect(decideKioskScan([row("a", { already_checked_in: true }), row("b")])).toEqual({ kind: "countdown", childIds: ["b"] });
    expect(decideKioskScan([row("a", { already_checked_in: true })]).kind).toBe("all_in");
  });

  it.each(["unknown", "revoked", "no_children"] as const)("a %s pass prints nothing", (s) => {
    expect(decideKioskScan(only(s)).kind).toBe(s);
  });

  it("no rows at all is treated as unknown", () => {
    expect(decideKioskScan([]).kind).toBe("unknown");
  });
});

describe("the words", () => {
  it("every reason has words that name the next step", () => {
    for (const r of ALL_STOPS) expect(stopReasonText(r, "PEANUT").length).toBeGreaterThan(20);
    expect(stopReasonText("allergy_confirm", "PEANUT")).toContain("PEANUT");
  });
  it("a hard stop sends the family to a volunteer; a soft one asks a question", () => {
    expect(isHardStop("pickup_restriction")).toBe(true);
    expect(isHardStop("allergy_confirm")).toBe(false);
    expect(stopTitle([{ reason: "consent_required" }])).toMatch(/volunteer/);
    expect(stopTitle([{ reason: "allergy_confirm" }])).toMatch(/question/);
  });
});
