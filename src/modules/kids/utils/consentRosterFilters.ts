/**
 * The Families list's two filters: membership and age.
 *
 * MEMBERSHIP is the household's status from the server
 * (church.kids_household_family_status, 20260322441750), the same Status
 * People › Households shows: the strongest among its current members. Member
 * and Regular attendee families are the ones asked to sign and the ones the
 * coverage card counts (Mulu, 3 Dec 2026), so the list opens on them.
 * Visitors and families with no status stay findable so the office can fix
 * their records, but are not counted.
 *
 * The server leaves children 18 and over off the list altogether; a child
 * with no birth year is kept and counted, and "No birth date" finds them.
 *
 * AGE is what the directory already holds for each child: school grade where
 * one is on file, and birth year and month. A family matches when ANY of its
 * children does: the list is a list of families, and "families with a child in
 * Grade 3" is the question being asked.
 *
 * Only birth year and month are on file, never the day, so an age is exact
 * except in the birth month itself, where the child is counted as already
 * having had their birthday. With no month, the age is the year difference,
 * which may be one too many until their birthday comes round.
 */

import { asFamily, type FamilyStatus } from "./attendanceFamilies";

/** "counted" is members and regular attendees together: the families asked to sign. */
export type MembershipFilter = "counted" | FamilyStatus | "all";

export const MEMBERSHIP_OPTIONS: { value: MembershipFilter; label: string }[] = [
  { value: "counted", label: "Members & regular attendees" },
  { value: "member", label: "Members" },
  { value: "regular_attendee", label: "Regular attendees" },
  { value: "visitor", label: "Visitors" },
  { value: "not_recorded", label: "No status" },
  { value: "all", label: "All families" },
];

export interface RosterChild {
  id: string;
  name: string;
  state: string;
  birth_year?: number | null;
  birth_month?: number | null;
  grade?: string | null;
  grade_order?: number | null;
}

export interface FilterableFamily {
  family_status?: string | null;
  children: readonly RosterChild[];
}

/** Age in whole years on `today`, or null when no birth year is on file. */
export function childAge(
  birthYear: number | null | undefined,
  birthMonth: number | null | undefined,
  today: Date,
): number | null {
  if (!birthYear || !Number.isFinite(birthYear)) return null;
  const years = today.getFullYear() - birthYear;
  if (!birthMonth || birthMonth < 1 || birthMonth > 12) return years;
  // getMonth() is zero-based.
  return today.getMonth() + 1 < birthMonth ? years - 1 : years;
}

export interface AgeRange {
  key: string;
  label: string;
  min: number;
  max: number;
}

/** Ranges that follow the classrooms: nursery, Pre-K and K, then the grades in threes. */
export const AGE_RANGES: readonly AgeRange[] = [
  { key: "0-3", label: "Ages 0–3", min: 0, max: 3 },
  { key: "4-5", label: "Ages 4–5", min: 4, max: 5 },
  { key: "6-8", label: "Ages 6–8", min: 6, max: 8 },
  { key: "9-11", label: "Ages 9–11", min: 9, max: 11 },
  { key: "12-14", label: "Ages 12–14", min: 12, max: 14 },
  { key: "15+", label: "15 and over", min: 15, max: Number.POSITIVE_INFINITY },
];

/**
 * The age filter's value:
 *   "all"          every family
 *   "age:<key>"    a range from AGE_RANGES
 *   "age:none"     a child with no birth year on file ("No birth date")
 *   "grade:<n>"    a school grade, by its sort order (Grade 1 is 30)
 *   "grade:none"   a child with no grade on file
 */
export type AgeFilter = string;

export interface AgeOption {
  value: AgeFilter;
  label: string;
}

/** The grades actually on the list, youngest first, for the filter's menu. */
export function gradeOptions(families: readonly FilterableFamily[]): AgeOption[] {
  const seen = new Map<number, string>();
  let ungraded = false;
  for (const f of families) {
    for (const c of f.children) {
      if (c.grade && c.grade_order !== null && c.grade_order !== undefined) {
        seen.set(c.grade_order, c.grade);
      } else {
        ungraded = true;
      }
    }
  }
  const options = [...seen.entries()]
    .sort(([a], [b]) => a - b)
    .map(([order, label]) => ({ value: `grade:${order}`, label }));
  if (ungraded) options.push({ value: "grade:none", label: "No grade on file" });
  return options;
}

export function childMatchesAge(child: RosterChild, filter: AgeFilter, today: Date): boolean {
  if (filter === "all") return true;
  const [kind, value] = filter.split(":", 2);
  if (kind === "grade") {
    const hasGrade = !!child.grade && child.grade_order !== null && child.grade_order !== undefined;
    if (value === "none") return !hasGrade;
    return hasGrade && String(child.grade_order) === value;
  }
  if (kind === "age") {
    const age = childAge(child.birth_year, child.birth_month, today);
    if (value === "none") return age === null;
    const range = AGE_RANGES.find((r) => r.key === value);
    return !!range && age !== null && age >= range.min && age <= range.max;
  }
  return true;
}

export function familyStatus(f: FilterableFamily): FamilyStatus {
  return asFamily(f.family_status);
}

/** Whether the server would send this family a request: members and regular attendees. */
export function isAskedToSign(f: FilterableFamily): boolean {
  const s = familyStatus(f);
  return s === "member" || s === "regular_attendee";
}

/** Children in counted families with no birth year on file: counted, but worth fixing. */
export function childrenWithoutBirthDate(families: readonly FilterableFamily[]): number {
  return families
    .filter(isAskedToSign)
    .reduce((n, f) => n + f.children.filter((c) => !c.birth_year).length, 0);
}

export function matchesFilters(
  f: FilterableFamily,
  membership: MembershipFilter,
  age: AgeFilter,
  today: Date,
): boolean {
  const ok =
    membership === "all" ||
    (membership === "counted" ? isAskedToSign(f) : familyStatus(f) === membership);
  if (!ok) return false;
  if (age === "all") return true;
  return f.children.some((c) => childMatchesAge(c, age, today));
}
