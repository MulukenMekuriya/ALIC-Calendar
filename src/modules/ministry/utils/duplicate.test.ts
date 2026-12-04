import { describe, it, expect } from "vitest";
import { duplicateReason, parseDuplicateError } from "./duplicate";

describe("parseDuplicateError", () => {
  it("reads the match out of care_add_person's possible_duplicate", () => {
    expect(
      parseDuplicateError({ code: "P0001", message: "possible_duplicate", details: "abc-123", hint: "Same email address" }),
    ).toEqual({ personId: "abc-123", reason: "Same email address" });
  });

  it("is null for any other error, or one without the person", () => {
    expect(parseDuplicateError({ message: "invalid_email" })).toBeNull();
    expect(parseDuplicateError({ message: "possible_duplicate", details: null })).toBeNull();
    expect(parseDuplicateError(null)).toBeNull();
    expect(parseDuplicateError("possible_duplicate")).toBeNull();
  });

  it("falls back to a sentence when there is no reason", () => {
    expect(duplicateReason("")).toBe("Looks like the same person");
    expect(duplicateReason("Same phone and surname")).toBe("Same phone and surname");
  });
});
