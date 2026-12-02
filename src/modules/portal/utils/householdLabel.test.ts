import { describe, expect, it } from "vitest";
import { householdLabel } from "./householdLabel";

describe("householdLabel", () => {
  it("names the adults by first name", () => {
    expect(householdLabel(["Selam Tesfaye", "Dawit Bekele"])).toBe("Selam & Dawit's household");
    expect(householdLabel(["Selam Tesfaye"])).toBe("Selam's household");
    expect(householdLabel(["A One", "B Two", "C Three"])).toBe("A, B & C's household");
  });
  it("falls back to Household", () => {
    expect(householdLabel([])).toBe("Household");
    expect(householdLabel([null, ""])).toBe("Household");
  });
});
