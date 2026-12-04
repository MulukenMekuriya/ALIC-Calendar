import { describe, it, expect } from "vitest";
import {
  PAGE_REASONS,
  pageReasonLabel,
  pageErrorMessage,
  formatCountdown,
  cooldownNote,
  cooldownRemaining,
  formatPageClock,
  pagedNote,
  parsePgTimestamp,
  isNotAssigned,
  NOT_SERVING_MESSAGE,
  NO_PHONE_TO_TEXT,
  PAGE_DIALOG_SUBTITLE,
  pageDialogTitle,
  recipientLine,
  joinAnd,
} from "./parentPage";
import { RpcError } from "../services/rpcError";

describe("the four reasons", () => {
  it("are the approved four, in order, with the approved labels", () => {
    expect(PAGE_REASONS.map((r) => [r.value, r.label])).toEqual([
      ["needs_you", "Needs you"],
      ["not_well", "Not feeling well"],
      ["restroom", "Restroom help"],
      ["other", "Other"],
    ]);
  });

  it("map a code back to its label", () => {
    expect(pageReasonLabel("restroom")).toBe("Restroom help");
    expect(pageReasonLabel("not_well")).toBe("Not feeling well");
    expect(pageReasonLabel(null)).toBe("");
    expect(pageReasonLabel("something_new")).toBe("something_new");
  });

});

describe("the text-only pager's words", () => {
  it("titles and explains the dialog", () => {
    expect(pageDialogTitle("Abel Tesfaye")).toBe("Text Abel Tesfaye's parents");
    expect(PAGE_DIALOG_SUBTITLE).toBe("Pick a reason. We'll text the parents who can receive texts.");
    expect(NO_PHONE_TO_TEXT).toBe("No phone to text. Find the parent another way.");
  });

  it("names who will be texted: one, two, or a list", () => {
    expect(recipientLine([{ name: "Selam Bekele", phone: "(301) 555-0111" }])).toBe(
      "Texts Selam (301) 555-0111"
    );
    expect(
      recipientLine([
        { name: "Selam", phone: "(301) 555-0111" },
        { name: "Dawit", phone: "(301) 555-0117" },
      ])
    ).toBe("Texts Selam (301) 555-0111 and Dawit (301) 555-0117");
    expect(joinAnd(["A", "B", "C"])).toBe("A, B and C");
    expect(recipientLine([])).toBe("");
    expect(recipientLine(null)).toBe("");
  });

  it("maps no_phone_to_text and pages_carry_no_note", () => {
    expect(pageErrorMessage(new RpcError({ message: "no_phone_to_text" }))).toBe(NO_PHONE_TO_TEXT);
    expect(pageErrorMessage(new RpcError({ message: "pages_carry_no_note" }))).toBe(
      "The text could not be sent. Please try again."
    );
  });
});

describe("the refusals, in plain words", () => {
  it("page_cooldown names the time in the branch's zone, from the DETAIL", () => {
    // Postgres's own timestamptz text, as `(_last + _cool)::TEXT` produces it.
    const err = new RpcError({
      message: "page_cooldown",
      code: "P0001",
      details: "2026-12-06 15:47:03.123456+00",
    });
    expect(pageErrorMessage(err, "America/New_York")).toBe(
      "Already paged. You can page again at 10:47 AM."
    );
  });

  it("page_cooldown without a usable time still says what happened", () => {
    const err = new RpcError({ message: "page_cooldown", details: null });
    expect(pageErrorMessage(err)).toBe("Already paged. You can page again in a few minutes.");
  });

  it("not_your_classroom", () => {
    const err = new RpcError({ message: "not_your_classroom", code: "42501" });
    expect(pageErrorMessage(err)).toBe("This child is not in your classroom.");
  });

  it("passes anything else through", () => {
    expect(pageErrorMessage(new Error("boom"))).toBe("boom");
  });
});

describe("the cooldown countdown", () => {
  it("formats minutes and seconds", () => {
    expect(formatCountdown(252_000)).toBe("4:12");
    expect(formatCountdown(300_000)).toBe("5:00");
    expect(formatCountdown(9_000)).toBe("0:09");
  });

  it("rounds up, so it never shows 0:00 while still locked", () => {
    expect(formatCountdown(400)).toBe("0:01");
    expect(formatCountdown(0)).toBe("0:00");
    expect(formatCountdown(-5_000)).toBe("0:00");
  });

  it("counts down to the next allowed time, then disappears", () => {
    const next = "2026-12-06T15:47:00Z";
    const now = Date.parse("2026-12-06T15:42:48Z");
    expect(cooldownRemaining(next, now)).toBe(252_000);
    expect(cooldownNote(next, now)).toBe("Page again in 4:12");
    expect(cooldownNote(next, Date.parse("2026-12-06T15:47:01Z"))).toBe("");
    expect(cooldownNote(null, now)).toBe("");
  });
});

describe("Paged … by …", () => {
  it("is local time in America/New_York and the sender's first name", () => {
    // 15:42 UTC on 6 Dec is 10:42 AM Eastern (standard time).
    expect(pagedNote("2026-12-06T15:42:10Z", "Saron Bekele")).toBe("Paged 10:42 AM by Saron");
  });

  it("follows daylight saving", () => {
    // 14:42 UTC in September is 10:42 AM Eastern (daylight time).
    expect(pagedNote("2026-09-13T14:42:00Z", "Dawit")).toBe("Paged 10:42 AM by Dawit");
  });

  it("reads Postgres's own timestamp text as well as ISO", () => {
    expect(parsePgTimestamp("2026-12-06 15:42:10.5+00")?.toISOString()).toBe(
      "2026-12-06T15:42:10.500Z"
    );
    expect(formatPageClock("2026-12-06 13:05:00-05")).toBe("1:05 PM");
  });

  it("is empty for a child nobody has paged, and drops a missing name", () => {
    expect(pagedNote(null, null)).toBe("");
    expect(pagedNote("2026-12-06T15:42:10Z", null)).toBe("Paged 10:42 AM");
  });
});

describe("not serving in a classroom yet", () => {
  it("is a volunteer scope with no rooms, and nothing else", () => {
    expect(isNotAssigned({ scope_kind: "assigned", room_ids: [] })).toBe(true);
    expect(isNotAssigned({ scope_kind: "assigned", room_ids: null })).toBe(true);
    expect(isNotAssigned({ scope_kind: "assigned", room_ids: ["r1"] })).toBe(false);
    expect(isNotAssigned({ scope_kind: "all", room_ids: null })).toBe(false);
    expect(isNotAssigned({ scope_kind: "leader", room_ids: [] })).toBe(false);
    expect(isNotAssigned(null)).toBe(false);
  });

  it("points to the room picker, not to the director (option 3)", () => {
    expect(NOT_SERVING_MESSAGE).toBe(
      "You're not serving in a classroom yet. Choose your room to start your shift."
    );
  });
});
