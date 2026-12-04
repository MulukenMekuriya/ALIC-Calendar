/**
 * An assignment's window: when the visit should happen.
 *
 * The database stores window_start and window_end for every kind, and checks
 * that 'on' is a single day and that the end is not before the start. 'week'
 * and 'month' mean the calendar week (Monday to Sunday) or month that contains
 * the date picked. This turns what the form holds into the two dates.
 *
 * Dates are "YYYY-MM-DD" strings throughout, read as calendar days, so no
 * time zone can move them.
 */
import type { WindowKind } from "../types";
import { formatDay } from "./labels";

function parse(d: string): Date {
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, day);
}

export function toISODate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function today(): string {
  return toISODate(new Date());
}

export function addDays(d: string, n: number): string {
  const x = parse(d);
  x.setDate(x.getDate() + n);
  return toISODate(x);
}

export function addMonths(d: string, n: number): string {
  const x = parse(d);
  const day = x.getDate();
  x.setDate(1);
  x.setMonth(x.getMonth() + n);
  const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate();
  x.setDate(Math.min(day, last));
  return toISODate(x);
}

export interface WindowDates {
  window_start: string;
  window_end: string;
}

/**
 * The start and end the database should store. `end` is used only for
 * 'between'. Returns null when the input cannot make a valid window.
 */
export function windowDates(kind: WindowKind, start: string, end?: string | null): WindowDates | null {
  if (!start) return null;
  const s = parse(start);
  if (Number.isNaN(s.getTime())) return null;
  switch (kind) {
    case "on":
      return { window_start: start, window_end: start };
    case "between": {
      if (!end) return null;
      if (end < start) return null;
      return { window_start: start, window_end: end };
    }
    case "week": {
      // Monday is day 1; Sunday (0) belongs to the week that started six days earlier.
      const offset = (s.getDay() + 6) % 7;
      const monday = new Date(s);
      monday.setDate(s.getDate() - offset);
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      return { window_start: toISODate(monday), window_end: toISODate(sunday) };
    }
    case "month": {
      const first = new Date(s.getFullYear(), s.getMonth(), 1);
      const last = new Date(s.getFullYear(), s.getMonth() + 1, 0);
      return { window_start: toISODate(first), window_end: toISODate(last) };
    }
  }
}

/** How the window reads in a list: "Dec 7", "Dec 1 – Dec 14", "week of Dec 1", "December 2026". */
export function describeWindow(kind: string | null | undefined, start: string | null, end: string | null): string {
  if (!start) return "";
  switch (kind) {
    case "on":
      return formatDay(start);
    case "week":
      return `Week of ${formatDay(start)}`;
    case "month": {
      const s = parse(start);
      return s.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    }
    default:
      return end && end !== start ? `${formatDay(start, false)} – ${formatDay(end)}` : formatDay(start);
  }
}

/** Whole months between a date and today (0 if in the future). Null date = null. */
export function monthsSince(d: string | null | undefined, asOf: string = today()): number | null {
  if (!d) return null;
  const a = parse(d);
  const b = parse(asOf);
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() < a.getDate()) months -= 1;
  return Math.max(0, months);
}
