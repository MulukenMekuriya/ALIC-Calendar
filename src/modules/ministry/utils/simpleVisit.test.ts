import { describe, it, expect } from "vitest";
import {
  alreadyGoingSentence,
  defaultWhoWent,
  howToVisit,
  needsVisitList,
  prayerPayload,
  quickWindow,
  toggleId,
  visitorChoices,
  waitLabel,
} from "./simpleVisit";
import type { CoverageRow, PersonLite } from "../types";

const ASOF = "2026-12-02"; // a Wednesday

const person = (id: string, first: string, last = "Teamer"): PersonLite => ({
  id,
  first_name: first,
  last_name: last,
  preferred_name: null,
  email: null,
  phone: null,
  is_child: false,
  birth_year: null,
});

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

describe("When: This week / Next 2 weeks / This month", () => {
  it("This week is the Monday-to-Sunday week containing today ('week')", () => {
    expect(quickWindow("this_week", ASOF)).toEqual({
      window_kind: "week",
      window_start: "2026-11-30",
      window_end: "2026-12-06",
    });
  });

  it("Next 2 weeks is today through 13 days on, 14 days in all ('between')", () => {
    expect(quickWindow("next_2_weeks", ASOF)).toEqual({
      window_kind: "between",
      window_start: "2026-12-02",
      window_end: "2026-12-15",
    });
  });

  it("This month is the calendar month ('month'), also across a year end", () => {
    expect(quickWindow("this_month", ASOF)).toEqual({
      window_kind: "month",
      window_start: "2026-12-01",
      window_end: "2026-12-31",
    });
    expect(quickWindow("next_2_weeks", "2026-12-25").window_end).toBe("2027-01-07");
  });

  it("a Sunday belongs to the week that started six days before", () => {
    expect(quickWindow("this_week", "2026-12-06")).toMatchObject({ window_start: "2026-11-30", window_end: "2026-12-06" });
  });
});

describe("Who went / who will go", () => {
  const vera = person("me", "Vera", "Visitation");
  const team = [person("t1", "Tsion"), person("t2", "Yonatan", "Helper"), vera];

  it("'I made a visit' starts with the signed-in user chosen", () => {
    expect(defaultWhoWent(vera)).toEqual(["me"]);
    expect(defaultWhoWent(null)).toEqual([]);
  });

  it("offers the team only, me first, each once", () => {
    expect(visitorChoices(team, vera).map((p) => p.id)).toEqual(["me", "t1", "t2"]);
  });

  it("a pastor not on the team still sees themself, but nobody else outside it", () => {
    const pastor = person("pastor", "Paul", "Pastor");
    expect(visitorChoices(team, pastor).map((p) => p.id)).toEqual(["pastor", "t1", "t2", "me"]);
  });

  it("Assign offers the team and nothing more", () => {
    expect(visitorChoices(team, null).map((p) => p.id)).toEqual(["t1", "t2", "me"]);
  });

  it("tapping a name adds it, tapping again takes it away", () => {
    expect(toggleId(["me"], "t1")).toEqual(["me", "t1"]);
    expect(toggleId(["me", "t1"], "me")).toEqual(["t1"]);
  });
});

describe("How: Home visit / Phone call / At church", () => {
  it("maps onto the existing visit types", () => {
    expect(howToVisit("home", "")).toEqual({ visit_type: "home", notes: "" });
    expect(howToVisit("phone", " Called ")).toEqual({ visit_type: "phone", notes: "Called" });
  });

  it("At church is 'other' with 'At church' leading the notes (no migration)", () => {
    expect(howToVisit("church", "")).toEqual({ visit_type: "other", notes: "At church" });
    expect(howToVisit("church", "After the service")).toEqual({
      visit_type: "other",
      notes: "At church. After the service",
    });
  });
});

describe("Any prayer request?", () => {
  it("No saves nothing, even if something was typed before", () => {
    expect(prayerPayload(false, "Healing", true)).toEqual({ prayer_request: "", prayer_private: false });
  });

  it("Yes saves the text, and the private switch", () => {
    expect(prayerPayload(true, " Healing ", false)).toEqual({ prayer_request: "Healing", prayer_private: false });
    expect(prayerPayload(true, "Healing", true)).toEqual({ prayer_request: "Healing", prayer_private: true });
  });
});

describe("Who needs a visit", () => {
  it("plain words for the wait", () => {
    expect(waitLabel(null, ASOF)).toBe("Never visited");
    expect(waitLabel("2026-04-01", ASOF)).toBe("Not visited in 8 months");
    expect(waitLabel("2026-11-01", ASOF)).toBe("Not visited in 1 month");
    expect(waitLabel("2026-12-01", ASOF)).toBe("Visited this month");
  });

  it("longest wait first: never visited, then the oldest last visit, then by name", () => {
    const list = needsVisitList([
      row({ person_id: "recent", first_name: "Recent", last_name: "One", last_visited_on: "2026-11-20" }),
      row({ person_id: "old", first_name: "Old", last_name: "One", last_visited_on: "2025-01-10" }),
      row({ person_id: "never-b", first_name: "Bea", last_name: "Never" }),
      row({ person_id: "never-a", first_name: "Abe", last_name: "Never" }),
      row({ person_id: "mid", first_name: "Mid", last_name: "One", last_visited_on: "2026-03-01" }),
    ]);
    expect(list.map((e) => e.id)).toEqual(["never-a", "never-b", "old", "mid", "recent"]);
  });

  it("a household is one line under its adults; its latest visit counts; children stay hidden", () => {
    const list = needsVisitList([
      row({ person_id: "a1", first_name: "Selam", household_id: "h1", household_name: "Bekele", last_visited_on: "2026-01-05" }),
      row({ person_id: "a2", first_name: "Dawit", household_id: "h1", household_name: "Bekele" }),
      row({ person_id: "c1", first_name: "Kid", household_id: "h1", household_name: "Bekele", is_child: true }),
      row({ person_id: "c2", first_name: "Lonely", is_child: true }),
      row({ person_id: "c3", first_name: "Only", household_id: "h2", household_name: "Kids only family", is_child: true }),
    ]);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({
      kind: "household",
      id: "h1",
      label: "Bekele household",
      names: ["Dawit", "Selam"],
      lastVisitedOn: "2026-01-05",
    });
    // The duplicate check still looks at the child's own assignments.
    expect(list[0].memberIds).toContain("c1");
  });

  it("never says 'household household'", () => {
    const list = needsVisitList([row({ person_id: "x", household_id: "h", household_name: "Testfamily household" })]);
    expect(list[0].label).toBe("Testfamily household");
  });
});

describe("the duplicate, as a sentence", () => {
  const open = (over: object) => ({
    status: "assigned",
    person_id: "p1",
    household_id: null,
    window_kind: "week",
    window_start: "2026-11-30",
    window_end: "2026-12-06",
    visitors: [{ first_name: "Tsion", preferred_name: null }],
    ...over,
  });

  it("names who is already going", () => {
    expect(alreadyGoingSentence([open({})])).toBe("Tsion is already going.");
  });

  it("says when, on the Assign screen", () => {
    expect(alreadyGoingSentence([open({})], { withWhen: true, asOf: ASOF })).toBe("Tsion is already going (this week).");
    expect(
      alreadyGoingSentence(
        [open({ window_kind: "between", window_start: "2026-12-02", window_end: "2026-12-15" })],
        { withWhen: true, asOf: ASOF },
      ),
    ).toBe("Tsion is already going (by Dec 15).");
  });

  it("two people, two assignments", () => {
    expect(
      alreadyGoingSentence([
        open({}),
        open({ visitors: [{ first_name: "Yonatan", preferred_name: null }, { first_name: "Tsion", preferred_name: null }] }),
      ]),
    ).toBe("Tsion and Yonatan are already going.");
  });

  it("an open assignment with nobody chosen yet", () => {
    expect(alreadyGoingSentence([open({ visitors: [] })])).toBe(
      "A visit is already assigned, but nobody has been chosen to go yet.",
    );
  });

  it("nothing open, nothing said (visited and cancelled are closed)", () => {
    expect(alreadyGoingSentence([])).toBeNull();
    expect(alreadyGoingSentence([open({ status: "visited" }), open({ status: "cancelled" })])).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Search by phone (Pastor Dave, Dec 2026)
// ---------------------------------------------------------------------------

import { matchesNeedsVisit, matchesPhoneHits, phoneQuery, type NeedsVisitEntry } from "./simpleVisit";

describe("phoneQuery", () => {
  it("four or more digits is a phone search, whatever the punctuation", () => {
    expect(phoneQuery("(301) 555-0199")).toBe("3015550199");
    expect(phoneQuery("301-5")).toBe("3015");
    expect(phoneQuery("0199")).toBe("0199");
  });
  it("a name, or too few digits, is not", () => {
    expect(phoneQuery("Abebe")).toBeNull();
    expect(phoneQuery("301")).toBeNull();
    expect(phoneQuery("")).toBeNull();
  });
});

describe("matchesPhoneHits", () => {
  const alone: NeedsVisitEntry = {
    key: "p-1", kind: "person", id: "p1", label: "Abebe Kebede", names: [],
    householdId: null, memberIds: [], city: null, lastVisitedOn: null,
  };
  const family: NeedsVisitEntry = {
    key: "h-1", kind: "household", id: "h1", label: "Tesfaye family", names: ["Selam", "Dawit"],
    householdId: "h1", memberIds: ["p2", "p3", "kid"], city: null, lastVisitedOn: null,
  };

  it("finds a person on their own by their id", () => {
    expect(matchesPhoneHits(alone, [{ id: "p1", household_id: null }])).toBe(true);
    expect(matchesPhoneHits(alone, [{ id: "p2", household_id: "h1" }])).toBe(false);
  });
  it("finds a household by any member's phone, or the member's household", () => {
    expect(matchesPhoneHits(family, [{ id: "p3", household_id: null }])).toBe(true);
    expect(matchesPhoneHits(family, [{ id: "someone", household_id: "h1" }])).toBe(true);
    expect(matchesPhoneHits(family, [{ id: "p1", household_id: null }])).toBe(false);
  });
  it("no hits, no match", () => {
    expect(matchesPhoneHits(family, [])).toBe(false);
  });
  it("a name search still works by first name alone (no last name needed)", () => {
    expect(matchesNeedsVisit(family, "selam")).toBe(true);
    expect(matchesNeedsVisit(alone, "abebe")).toBe(true);
  });
});
