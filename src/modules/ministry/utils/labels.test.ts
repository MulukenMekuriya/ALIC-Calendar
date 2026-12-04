import { describe, it, expect } from "vitest";
import { displayDay, displayMeeting, householdLabel, switcherType } from "./labels";

describe("meeting days, capitalised for display", () => {
  it("'friday' reads 'Friday'; the stored value is not touched", () => {
    const stored = "friday";
    expect(displayDay(stored)).toBe("Friday");
    expect(stored).toBe("friday");
    expect(displayMeeting("friday", "18:30:00")).toBe("Friday 6:30 PM");
    expect(displayMeeting("Wednesday", null)).toBe("Wednesday");
    expect(displayMeeting(null, null)).toBe("");
  });

  it("free text keeps its words, with only the first letter raised", () => {
    expect(displayDay("first saturday")).toBe("First saturday");
  });
});

describe("household names", () => {
  it("adds 'household' once, never twice", () => {
    expect(householdLabel("Bekele")).toBe("Bekele household");
    expect(householdLabel("Testfamily household")).toBe("Testfamily household");
    expect(householdLabel("Sampleton family")).toBe("Sampleton family");
    expect(householdLabel("")).toBe("Household");
  });
});

describe("the workspace switcher label", () => {
  it("shows the name once when the type says the same", () => {
    expect(switcherType("Visitation", "visitation")).toBeNull();
    expect(switcherType("Visitation Ministry", "visitation")).toBeNull();
    expect(switcherType("SMT", "smt")).toBeNull();
    expect(switcherType("Youth Ministry", "youth")).toBeNull();
  });

  it("shows the type when it differs from the name", () => {
    expect(switcherType("Care Team", "visitation")).toBe("Visitation");
    expect(switcherType("Home Cell Ministry", "home_cell")).toBe("Home cell / Bible study");
  });
});
