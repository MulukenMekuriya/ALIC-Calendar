import { describe, it, expect, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import { duplicateFromError } from "./useRegisterMember";

describe("duplicateFromError (Visitation's duplicate warning, 20260322443600)", () => {
  it("reads the person's match", () => {
    expect(
      duplicateFromError({ message: "possible_duplicate", details: " abc ", hint: "Same phone and surname" }),
    ).toEqual({ who: "person", personId: "abc", reason: "Same phone and surname" });
  });
  it("reads the spouse's match", () => {
    expect(duplicateFromError({ message: "possible_duplicate_spouse", details: "def", hint: "" })).toEqual({
      who: "spouse",
      personId: "def",
      reason: "Looks like the same person",
    });
  });
  it("anything else is not a duplicate", () => {
    expect(duplicateFromError({ message: "not_permitted" })).toBeNull();
    expect(duplicateFromError({ message: "possible_duplicate" })).toBeNull();
    expect(duplicateFromError(null)).toBeNull();
    expect(duplicateFromError("possible_duplicate")).toBeNull();
  });
});
