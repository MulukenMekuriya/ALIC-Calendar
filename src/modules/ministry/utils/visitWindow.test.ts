import { describe, it, expect } from "vitest";
import { addMonths, describeWindow, monthsSince, windowDates } from "./visitWindow";

describe("windowDates: window kind to the two dates the database stores", () => {
  it("'on' is a single day", () => {
    expect(windowDates("on", "2026-12-09")).toEqual({ window_start: "2026-12-09", window_end: "2026-12-09" });
  });

  it("'between' keeps both dates, and refuses an end before the start", () => {
    expect(windowDates("between", "2026-12-01", "2026-12-14")).toEqual({
      window_start: "2026-12-01",
      window_end: "2026-12-14",
    });
    expect(windowDates("between", "2026-12-14", "2026-12-01")).toBeNull();
    expect(windowDates("between", "2026-12-14", "")).toBeNull();
  });

  it("'week' is Monday to Sunday of the week containing the date", () => {
    // 2 Dec 2026 is a Wednesday.
    expect(windowDates("week", "2026-12-02")).toEqual({ window_start: "2026-11-30", window_end: "2026-12-06" });
    // A Sunday belongs to the week that started the Monday before.
    expect(windowDates("week", "2026-12-06")).toEqual({ window_start: "2026-11-30", window_end: "2026-12-06" });
    // A Monday starts its own week.
    expect(windowDates("week", "2026-12-07")).toEqual({ window_start: "2026-12-07", window_end: "2026-12-13" });
  });

  it("'month' is the whole calendar month, leap years included", () => {
    expect(windowDates("month", "2026-12-17")).toEqual({ window_start: "2026-12-01", window_end: "2026-12-31" });
    expect(windowDates("month", "2028-02-10")).toEqual({ window_start: "2028-02-01", window_end: "2028-02-29" });
  });

  it("needs a start date", () => {
    expect(windowDates("on", "")).toBeNull();
  });
});

describe("describeWindow", () => {
  it("reads naturally for each kind", () => {
    expect(describeWindow("on", "2026-12-09", "2026-12-09")).toBe("Dec 9, 2026");
    expect(describeWindow("week", "2026-11-30", "2026-12-06")).toBe("Week of Nov 30, 2026");
    expect(describeWindow("month", "2026-12-01", "2026-12-31")).toBe("December 2026");
    expect(describeWindow("between", "2026-12-01", "2026-12-14")).toBe("Dec 1 – Dec 14, 2026");
  });
});

describe("monthsSince / addMonths", () => {
  it("counts whole months, and null for never", () => {
    expect(monthsSince(null, "2026-12-02")).toBeNull();
    expect(monthsSince("2026-06-02", "2026-12-02")).toBe(6);
    expect(monthsSince("2026-06-03", "2026-12-02")).toBe(5);
    expect(monthsSince("2027-01-01", "2026-12-02")).toBe(0);
  });

  it("clamps to the end of a shorter month", () => {
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
  });
});
