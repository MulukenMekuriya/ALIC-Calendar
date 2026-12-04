/**
 * Words for the codes My Ministry stores. Pure, so the tests can hold them.
 */
import type {
  AssignmentStatus,
  CareType,
  RosterStatus,
  ServiceStatus,
  VisitType,
  WindowKind,
} from "../types";

export const CARE_TYPE_LABELS: Record<CareType, string> = {
  home_cell: "Home cell / Bible study",
  visitation: "Visitation",
  youth: "Youth",
  true_vine: "True Vine",
  smt: "SMT",
};

/** The order of the care-type select on Administration > Ministries. */
export const CARE_TYPE_OPTIONS: CareType[] = ["home_cell", "visitation", "youth", "true_vine", "smt"];

/**
 * Which group types each care type runs. Mirrors church.is_care_group_type;
 * the database decides again on every write.
 */
export const CARE_GROUP_TYPES: Partial<Record<CareType, string[]>> = {
  home_cell: ["home_cell", "bible_study"],
  youth: ["youth_class", "discipleship_class", "salvation_class"],
  true_vine: ["true_vine_group", "bible_study"],
};

export const VISIT_TYPE_LABELS: Record<VisitType, string> = {
  home: "Home visit",
  hospital: "Hospital",
  phone: "Phone call",
  other: "Other",
};

export const WINDOW_KIND_LABELS: Record<WindowKind, string> = {
  on: "On a day",
  between: "Between two dates",
  week: "During a week",
  month: "During a month",
};

export const ASSIGNMENT_STATUS: Record<
  AssignmentStatus,
  { label: string; variant: "ok" | "warn" | "bad" | "info" | "neu" }
> = {
  unassigned: { label: "Nobody assigned", variant: "warn" },
  assigned: { label: "Assigned", variant: "info" },
  scheduled: { label: "Scheduled", variant: "info" },
  visited: { label: "Visited", variant: "ok" },
  overdue: { label: "Overdue", variant: "bad" },
  cancelled: { label: "Cancelled", variant: "neu" },
};

export const ROSTER_STATUS_LABELS: Record<RosterStatus, string> = {
  member: "Member",
  regular: "Regular",
  visitor: "Visitor",
  inactive: "Inactive",
};
export const ROSTER_STATUSES: RosterStatus[] = ["member", "regular", "visitor", "inactive"];

export const SERVICE_STATUS: Record<
  ServiceStatus,
  { label: string; variant: "ok" | "info" | "warn" }
> = {
  serving: { label: "Serving here", variant: "ok" },
  serving_elsewhere: { label: "Serving elsewhere", variant: "info" },
  not_yet: { label: "Not serving yet", variant: "warn" },
};

export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

/** "19:30:00" -> "7:30 PM". Leaves anything it does not understand alone. */
export function formatTime(t: string | null | undefined): string {
  if (!t) return "";
  const m = /^(\d{1,2}):(\d{2})/.exec(t);
  if (!m) return t;
  const h = Number(m[1]);
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${m[2]} ${suffix}`;
}

/** "2026-12-02" -> "Dec 2, 2026", read as a calendar day (no time zone shift). */
export function formatDay(d: string | null | undefined, withYear = true): string {
  if (!d) return "";
  const [y, mo, da] = d.slice(0, 10).split("-").map(Number);
  if (!y || !mo || !da) return d;
  return new Date(y, mo - 1, da).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

export function pct(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return `${Math.round(Number(n))}%`;
}

/**
 * "friday" -> "Friday", for display only; the stored value is left as typed.
 * Free text that is not a weekday ("First Saturday") gets only its first
 * letter raised.
 */
export function displayDay(d: string | null | undefined): string {
  const t = (d ?? "").trim();
  if (!t) return "";
  const weekday = WEEKDAYS.find((w) => w.toLowerCase() === t.toLowerCase());
  return weekday ?? t.charAt(0).toUpperCase() + t.slice(1);
}

/** "friday" + "18:30:00" -> "Friday 6:30 PM". */
export function displayMeeting(day: string | null | undefined, time: string | null | undefined): string {
  return [displayDay(day), formatTime(time)].filter(Boolean).join(" ");
}

/**
 * A household's display name. Some are stored as "Bekele", some as "Bekele
 * family" or "Testfamily household"; adding " household" to those read
 * "Testfamily household household".
 */
export function householdLabel(name: string | null | undefined): string {
  const t = (name ?? "").trim();
  if (!t) return "Household";
  return /\b(household|family)$/i.test(t) ? t : `${t} household`;
}

/**
 * The workspace switcher's second word: the care type, but only when it says
 * something the name does not ("Visitation" + a "Visitation" badge read
 * twice). "Visitation Ministry" counts as the same as "Visitation".
 */
export function switcherType(name: string, careType: CareType): string | null {
  const label = CARE_TYPE_LABELS[careType];
  const norm = (s: string) =>
    s
      .trim()
      .toLowerCase()
      .replace(/\s+ministry$/, "")
      .replace(/\s+/g, " ");
  return norm(name) === norm(label) ? null : label;
}
