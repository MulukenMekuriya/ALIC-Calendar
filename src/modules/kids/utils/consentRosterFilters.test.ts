import { describe, expect, it } from "vitest";
import {
  childAge,
  childMatchesAge,
  gradeOptions,
  childrenWithoutBirthDate,
  isAskedToSign,
  matchesFilters,
  type FilterableFamily,
  type RosterChild,
} from "./consentRosterFilters";

const today = new Date(2026, 11, 3); // 3 December 2026

const kid = (over: Partial<RosterChild> = {}): RosterChild => ({
  id: "c",
  name: "Child",
  state: "no_signature",
  birth_year: null,
  birth_month: null,
  grade: null,
  grade_order: null,
  ...over,
});

describe("childAge", () => {
  it("counts whole years from birth year and month", () => {
    expect(childAge(2019, 5, today)).toBe(7);
    expect(childAge(2019, 12, today)).toBe(7); // birthday month counts as had
  });
  it("is one less before the birthday month", () => {
    expect(childAge(2019, 12, new Date(2026, 10, 30))).toBe(6);
  });
  it("uses the year alone when no month is on file", () => {
    expect(childAge(2014, null, today)).toBe(12);
  });
  it("is null with no birth year, and ignores a nonsense month", () => {
    expect(childAge(null, 5, today)).toBeNull();
    expect(childAge(2014, 13, today)).toBe(12);
  });
});

describe("childMatchesAge", () => {
  const liya = kid({ birth_year: 2019, birth_month: 5, grade: "Grade 1", grade_order: 30 });
  const unknown = kid();

  it("matches age ranges at both ends", () => {
    expect(childMatchesAge(liya, "age:6-8", today)).toBe(true);
    expect(childMatchesAge(kid({ birth_year: 2020, birth_month: 12 }), "age:6-8", today)).toBe(true);
    expect(childMatchesAge(kid({ birth_year: 2018, birth_month: 12 }), "age:6-8", today)).toBe(true);
    expect(childMatchesAge(kid({ birth_year: 2017, birth_month: 12 }), "age:6-8", today)).toBe(false);
    expect(childMatchesAge(kid({ birth_year: 2006 }), "age:15+", today)).toBe(true);
  });
  it("matches grades by sort order, and the ungraded and undated", () => {
    expect(childMatchesAge(liya, "grade:30", today)).toBe(true);
    expect(childMatchesAge(liya, "grade:40", today)).toBe(false);
    expect(childMatchesAge(unknown, "grade:none", today)).toBe(true);
    expect(childMatchesAge(liya, "grade:none", today)).toBe(false);
    expect(childMatchesAge(unknown, "age:none", today)).toBe(true);
    expect(childMatchesAge(unknown, "age:6-8", today)).toBe(false);
  });
  it("lets everything through for all, or a value it does not know", () => {
    expect(childMatchesAge(unknown, "all", today)).toBe(true);
    expect(childMatchesAge(unknown, "something", today)).toBe(true);
  });
});

describe("matchesFilters", () => {
  const member: FilterableFamily = {
    family_status: "member",
    children: [kid({ birth_year: 2021, birth_month: 2 }), kid({ grade: "Grade 8", grade_order: 100 })],
  };
  const visitor: FilterableFamily = { family_status: "visitor", children: [kid({ birth_year: 2019 })] };
  const noStatus: FilterableFamily = { family_status: null, children: [kid()] };

  const regular: FilterableFamily = { family_status: "regular_attendee", children: [kid({ birth_year: 2015 })] };

  it("counts members and regular attendees together, and nobody else", () => {
    expect(matchesFilters(member, "counted", "all", today)).toBe(true);
    expect(matchesFilters(regular, "counted", "all", today)).toBe(true);
    expect(matchesFilters(visitor, "counted", "all", today)).toBe(false);
    expect(matchesFilters(noStatus, "counted", "all", today)).toBe(false);
  });

  it("filters by membership", () => {
    expect(matchesFilters(member, "member", "all", today)).toBe(true);
    expect(matchesFilters(regular, "member", "all", today)).toBe(false);
    expect(matchesFilters(visitor, "member", "all", today)).toBe(false);
    expect(matchesFilters(visitor, "visitor", "all", today)).toBe(true);
    expect(matchesFilters(noStatus, "not_recorded", "all", today)).toBe(true);
    expect(matchesFilters(visitor, "all", "all", today)).toBe(true);
  });
  it("keeps a family when any child matches the age", () => {
    expect(matchesFilters(member, "member", "age:4-5", today)).toBe(true);
    expect(matchesFilters(member, "member", "grade:100", today)).toBe(true);
    expect(matchesFilters(member, "member", "age:12-14", today)).toBe(false);
  });
  it("applies both filters together", () => {
    expect(matchesFilters(visitor, "member", "age:6-8", today)).toBe(false);
    expect(matchesFilters(visitor, "visitor", "age:6-8", today)).toBe(true);
  });
});

describe("isAskedToSign", () => {
  it("is members and regular attendees, as the server sends", () => {
    expect(isAskedToSign({ family_status: "member", children: [] })).toBe(true);
    expect(isAskedToSign({ family_status: "regular_attendee", children: [] })).toBe(true);
    for (const s of ["visitor", "not_recorded", null, "something_new"]) {
      expect(isAskedToSign({ family_status: s, children: [] })).toBe(false);
    }
  });
});

describe("childrenWithoutBirthDate", () => {
  it("counts undated children in counted families only", () => {
    expect(
      childrenWithoutBirthDate([
        { family_status: "member", children: [kid(), kid({ birth_year: 2018 })] },
        { family_status: "regular_attendee", children: [kid()] },
        { family_status: "visitor", children: [kid()] },
        { family_status: null, children: [kid()] },
      ]),
    ).toBe(2);
  });
});

describe("gradeOptions", () => {
  it("lists the grades on the list youngest first, then the ungraded", () => {
    const families: FilterableFamily[] = [
      { children: [kid({ grade: "Grade 3", grade_order: 50 }), kid()] },
      { children: [kid({ grade: "Pre-K", grade_order: 10 }), kid({ grade: "Grade 3", grade_order: 50 })] },
    ];
    expect(gradeOptions(families)).toEqual([
      { value: "grade:10", label: "Pre-K" },
      { value: "grade:50", label: "Grade 3" },
      { value: "grade:none", label: "No grade on file" },
    ]);
  });
});
