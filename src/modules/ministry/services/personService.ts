/**
 * The directory, as a care team sees it: search before you add.
 *
 * ONE PERSON = ONE RECORD (church leadership). Every "add someone" in My
 * Ministry searches church.people and church.households first; only when
 * nothing fits does it call church.care_add_person, which checks again with
 * the import's matcher and refuses a likely duplicate unless confirmed.
 *
 * Care teams read their branch's directory through the policies in
 * 20260322441900 section 3. Medical and pickup tables are never read here.
 */
import { church, everyRow, inChunks, peopleByIds, PERSON_COLUMNS } from "./base";
import type { HouseholdLite, PersonLite } from "../types";
import type { Member, Household } from "@/modules/members/types";

/** Characters that would break PostgREST's or=(...) syntax or act as wildcards. */
const clean = (s: string) => s.replace(/[,()*%\\:"']/g, " ").trim();

export interface NewPerson {
  first_name: string;
  last_name: string;
  middle_name?: string;
  preferred_name?: string;
  email?: string;
  phone?: string;
  birth_year?: number;
  birth_month?: number;
  gender?: string;
}

interface HouseholdLink {
  person_id: string;
  household_id: string;
  is_primary_household: boolean;
}

/** Each person's current primary household (id and name). */
export async function householdsOf(personIds: readonly string[]) {
  const links = await inChunks<HouseholdLink>(personIds, (chunk) =>
    church()
      .from("household_members")
      .select("person_id, household_id, is_primary_household")
      .in("person_id", chunk)
      .is("end_date", null),
  );
  const best = new Map<string, HouseholdLink>();
  for (const l of links) {
    const cur = best.get(l.person_id);
    if (!cur || (!cur.is_primary_household && l.is_primary_household)) best.set(l.person_id, l);
  }
  const hh = await inChunks<{ id: string; name: string }>(
    [...best.values()].map((l) => l.household_id),
    (chunk) => church().from("households").select("id, name").in("id", chunk),
  );
  const names = new Map(hh.map((h) => [h.id, h.name]));
  const out = new Map<string, { household_id: string; household_name: string | null }>();
  for (const [pid, l] of best) out.set(pid, { household_id: l.household_id, household_name: names.get(l.household_id) ?? null });
  return out;
}

export const personService = {
  async search(organizationId: string, query: string): Promise<{ people: PersonLite[]; households: HouseholdLite[] }> {
    const q = clean(query.toLowerCase());
    if (q.length < 2) return { people: [], households: [] };
    const tokens = q.split(/\s+/).filter(Boolean);
    const longest = [...tokens].sort((a, b) => b.length - a.length)[0];
    const digits = query.replace(/\D/g, "");

    const ors = [`search_name.ilike.%${longest}%`, `preferred_name.ilike.%${longest}%`, `email.ilike.%${longest}%`];
    if (digits.length >= 4) ors.push(`phone_digits.ilike.%${digits}%`);

    const { data, error } = await church()
      .from("people")
      .select(PERSON_COLUMNS + ", search_name, phone_digits")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .is("merged_into_person_id", null)
      .or(ors.join(","))
      .order("last_name")
      .limit(40);
    if (error) throw error;

    type Hit = PersonLite & { search_name: string | null; phone_digits: string | null };
    const hits = ((data ?? []) as unknown as Hit[]).filter((p) => {
      if (digits.length >= 4 && (p.phone_digits ?? "").includes(digits)) return true;
      const hay = `${p.search_name ?? ""} ${(p.preferred_name ?? "").toLowerCase()} ${(p.email ?? "").toLowerCase()}`;
      return tokens.every((t) => hay.includes(t));
    });

    const { data: hhData, error: hhError } = await church()
      .from("households")
      .select("id, name, city, postal_code")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .ilike("name", `%${longest}%`)
      .order("name")
      .limit(8);
    if (hhError) throw hhError;

    const households = await this.withMembers(
      (hhData ?? []) as { id: string; name: string; city: string | null; postal_code: string | null }[],
    );
    const links = await householdsOf(hits.map((h) => h.id));
    const people = hits.slice(0, 20).map(({ search_name: _s, phone_digits: _d, ...p }) => ({
      ...p,
      household_id: links.get(p.id)?.household_id ?? null,
      household_name: links.get(p.id)?.household_name ?? null,
    }));
    return { people, households };
  },

  /**
   * Everyone whose phone contains these digits (church.people.phone_digits),
   * with their household, for "Who needs a visit" (Pastor Dave, Dec 2026).
   */
  async byPhone(organizationId: string, digits: string): Promise<{ id: string; household_id: string | null }[]> {
    const d = digits.replace(/\D/g, "");
    if (d.length < 4) return [];
    const { data, error } = await church()
      .from("people")
      .select("id")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .is("merged_into_person_id", null)
      .ilike("phone_digits", `%${d}%`)
      .limit(200);
    if (error) throw error;
    const ids = ((data ?? []) as { id: string }[]).map((r) => r.id);
    const links = await householdsOf(ids);
    return ids.map((id) => ({ id, household_id: links.get(id)?.household_id ?? null }));
  },

  /** Attach each household's current members. */
  async withMembers(
    households: { id: string; name: string; city: string | null; postal_code: string | null }[],
  ): Promise<HouseholdLite[]> {
    if (households.length === 0) return [];
    const links = await inChunks<{ household_id: string; person_id: string }>(
      households.map((h) => h.id),
      (chunk) =>
        church().from("household_members").select("household_id, person_id").in("household_id", chunk).is("end_date", null),
    );
    const people = await peopleByIds(links.map((l) => l.person_id));
    return households.map((h) => ({
      ...h,
      members: links
        .filter((l) => l.household_id === h.id)
        .map((l) => people.get(l.person_id))
        .filter((p): p is PersonLite => !!p)
        .map((p) => ({ ...p, household_id: h.id, household_name: h.name })),
    }));
  },

  async household(householdId: string): Promise<HouseholdLite | null> {
    const { data, error } = await church()
      .from("households")
      .select("id, name, city, postal_code")
      .eq("id", householdId)
      .maybeSingle();
    if (error) throw error;
    if (!data) return null;
    return (await this.withMembers([data]))[0];
  },

  async person(personId: string): Promise<PersonLite | null> {
    const map = await peopleByIds([personId]);
    const p = map.get(personId);
    if (!p) return null;
    const hh = (await householdsOf([personId])).get(personId);
    return { ...p, household_id: hh?.household_id ?? null, household_name: hh?.household_name ?? null };
  },

  /** The whole record, for the existing member edit form. */
  async fullPerson(personId: string): Promise<Member | null> {
    const { data, error } = await church().from("people").select("*").eq("id", personId).maybeSingle();
    if (error) throw error;
    return data;
  },

  async fullHousehold(householdId: string): Promise<Household | null> {
    const { data, error } = await church().from("households").select("*").eq("id", householdId).maybeSingle();
    if (error) throw error;
    return data;
  },

  /**
   * church.care_add_person. Throws the PostgREST error as is, so the picker
   * can read a possible_duplicate's details and hint.
   */
  async add(organizationId: string, person: NewPerson, confirmedNew: boolean): Promise<string> {
    const payload: Record<string, string | number> = {};
    for (const [k, v] of Object.entries(person)) {
      if (v === undefined || v === null) continue;
      const t = typeof v === "string" ? v.trim() : v;
      if (t !== "") payload[k] = t;
    }
    const { data, error } = await church().rpc("care_add_person", {
      _organization_id: organizationId,
      _person: payload,
      _confirmed_new: confirmedNew,
    });
    if (error) throw error;
    return data as string;
  },

  /** The person record linked to my login in this branch, if any. */
  async me(organizationId: string, userId: string): Promise<PersonLite | null> {
    const { data, error } = await church()
      .from("people")
      .select(PERSON_COLUMNS)
      .eq("organization_id", organizationId)
      .eq("profile_id", userId)
      .is("merged_into_person_id", null)
      .limit(1);
    if (error) throw error;
    return ((data ?? [])[0] as PersonLite | undefined) ?? null;
  },

  /** Every active adult and child in the branch (sliced past 1,000). */
  async everyone(organizationId: string): Promise<PersonLite[]> {
    return everyRow<PersonLite>((from, to) =>
      church()
        .from("people")
        .select(PERSON_COLUMNS)
        .eq("organization_id", organizationId)
        .eq("is_active", true)
        .is("merged_into_person_id", null)
        .order("last_name")
        .order("id")
        .range(from, to),
    );
  },
};
