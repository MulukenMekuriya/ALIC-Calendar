/**
 * Youth and True Vine rosters: church.ministry_members, the people a ministry
 * serves (not its team). One row per person per ministry; leaving sets
 * left_on, rejoining clears it. Nothing is deleted.
 */
import { church, inChunks, isoToday, peopleByIds } from "./base";
import type { MinistryMemberRow, PersonLite, RosterEntry, RosterStatus } from "../types";
import { personLabel } from "../utils/person";

export interface FamilyInfo {
  household_name: string | null;
  /** Adults of the household, when this person is a child in it. */
  parents: string[];
}

export const rosterService = {
  async list(ministryId: string): Promise<RosterEntry[]> {
    const { data, error } = await church().from("ministry_members").select("*").eq("ministry_id", ministryId);
    if (error) throw error;
    const rows = (data ?? []) as MinistryMemberRow[];
    const people = await peopleByIds(rows.map((r) => r.person_id));
    return rows
      .map((r) => ({ ...r, person: people.get(r.person_id) ?? null }))
      .sort(
        (a, b) =>
          (a.person?.last_name ?? "").localeCompare(b.person?.last_name ?? "") ||
          (a.person?.first_name ?? "").localeCompare(b.person?.first_name ?? ""),
      );
  },

  /**
   * Add someone, or bring back someone who left (the unique key is one row per
   * person per ministry, so a rejoin reopens their row).
   */
  async add(
    organizationId: string,
    ministryId: string,
    person: PersonLite,
    status: RosterStatus,
    existing: RosterEntry | undefined,
  ): Promise<void> {
    if (existing) {
      const { error } = await church()
        .from("ministry_members")
        .update({ left_on: null, status, joined_on: isoToday() })
        .eq("id", existing.id);
      if (error) throw error;
      return;
    }
    const { error } = await church().from("ministry_members").insert({
      organization_id: organizationId,
      ministry_id: ministryId,
      person_id: person.id,
      status,
    });
    if (error) throw error;
  },

  async update(
    id: string,
    patch: { status?: RosterStatus; joined_on?: string; notes?: string | null; left_on?: string | null },
  ): Promise<void> {
    const { data, error } = await church().from("ministry_members").update(patch).eq("id", id).select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("Nothing changed. You may not have access to this roster.");
  },

  /** Leaving: left_on today. The row and its history stay. */
  leave(id: string): Promise<void> {
    return this.update(id, { left_on: isoToday() });
  },

  /**
   * Each person's household, and, if they are a child in it, its adults: the
   * "parent in the church" True Vine shows.
   */
  async families(personIds: string[]): Promise<Map<string, FamilyInfo>> {
    type Link = { person_id: string; household_id: string; household_role: string; is_primary_household: boolean };
    const mine = await inChunks<Link>(personIds, (chunk) =>
      church()
        .from("household_members")
        .select("person_id, household_id, household_role, is_primary_household")
        .in("person_id", chunk)
        .is("end_date", null),
    );
    const primary = new Map<string, Link>();
    for (const l of mine) {
      const cur = primary.get(l.person_id);
      if (!cur || (!cur.is_primary_household && l.is_primary_household)) primary.set(l.person_id, l);
    }
    const hhIds = [...new Set([...primary.values()].map((l) => l.household_id))];
    const [households, everyone] = await Promise.all([
      inChunks<{ id: string; name: string }>(hhIds, (chunk) => church().from("households").select("id, name").in("id", chunk)),
      inChunks<Link>(hhIds, (chunk) =>
        church()
          .from("household_members")
          .select("person_id, household_id, household_role, is_primary_household")
          .in("household_id", chunk)
          .is("end_date", null),
      ),
    ]);
    const adultIds = everyone.filter((l) => l.household_role === "adult").map((l) => l.person_id);
    const adults = await peopleByIds(adultIds);
    const names = new Map(households.map((h) => [h.id, h.name]));

    const out = new Map<string, FamilyInfo>();
    for (const [pid, link] of primary) {
      const parents =
        link.household_role === "child"
          ? everyone
              .filter((l) => l.household_id === link.household_id && l.household_role === "adult" && l.person_id !== pid)
              .map((l) => adults.get(l.person_id))
              .filter((p): p is PersonLite => !!p && !p.is_child)
              .map(personLabel)
          : [];
      out.set(pid, { household_name: names.get(link.household_id) ?? null, parents });
    }
    return out;
  },
};
