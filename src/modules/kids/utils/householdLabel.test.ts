import { describe, expect, it } from "vitest";
import { householdLabel } from "./householdLabel";

describe("householdLabel", () => {
  it("names the household after its two parents, primary contact first", () => {
    expect(
      householdLabel(
        [
          { display_name: "Dawit Bekele", relationship: "parent" },
          { display_name: "Selam Tesfaye", relationship: "parent", is_primary_contact: true },
        ],
        "Tesfaye family"
      )
    ).toBe("Selam & Dawit's household");
  });

  it("prefers parents over other adults", () => {
    expect(
      householdLabel(
        [
          { display_name: "Grandma Test", relationship: "grandparent" },
          { display_name: "Selam Tesfaye", relationship: "guardian" },
        ],
        "x"
      )
    ).toBe("Selam's household");
  });

  it("falls back to the record's name with no adults", () => {
    expect(householdLabel([], "Household")).toBe("Household");
  });
});
