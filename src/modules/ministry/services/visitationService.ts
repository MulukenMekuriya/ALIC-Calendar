/**
 * Visitation: the coverage board, assignments, visits, follow-ups, prayer
 * requests and the change history of the records the team keeps up to date.
 *
 * Everything is read and written as the caller, so RLS decides: the
 * visitation team (members = leaders), the branch's admins and pastors. A
 * private prayer request reaches pastors and its writer only; the database
 * leaves it out for everyone else, and this code never asks for it specially.
 */
import { church, everyRow, inChunks, isoToday, peopleByIds } from "./base";
import type {
  AssignmentStatusRow,
  AssignmentView,
  CoverageRow,
  HouseholdHistoryRow,
  PeopleHistoryRow,
  PersonLite,
  PrayerRequestRow,
  VisitRow,
  VisitType,
  WindowKind,
} from "../types";
import { personLabel } from "../utils/person";
import { householdLabel } from "../utils/labels";

export interface VisitView extends VisitRow {
  visitors: PersonLite[];
  target_name: string;
}

export interface PrayerView extends PrayerRequestRow {
  target_name: string;
}

export interface LogVisitInput {
  organization_id: string;
  ministry_id: string;
  person_id?: string | null;
  household_id?: string | null;
  visited_on: string;
  visit_type: VisitType;
  notes?: string;
  follow_up_needed: boolean;
  follow_up_on?: string | null;
  visitor_ids: string[];
  prayer_request?: string;
  prayer_private?: boolean;
  assignment_id?: string | null;
  created_by_name: string;
}

export interface AssignmentInput {
  organization_id: string;
  ministry_id: string;
  person_id?: string | null;
  household_id?: string | null;
  window_kind: WindowKind;
  window_start: string;
  window_end: string;
  scheduled_on?: string | null;
  note?: string | null;
  created_by_name?: string;
}

async function householdNames(ids: readonly string[]) {
  const rows = await inChunks<{ id: string; name: string }>(ids, (chunk) =>
    church().from("households").select("id, name").in("id", chunk),
  );
  return new Map(rows.map((h) => [h.id, h.name]));
}

/** "Bekele household" or "Selam Bekele", for anything aimed at a person or a household. */
async function targetNames(rows: { person_id: string | null; household_id: string | null }[]) {
  const [people, households] = await Promise.all([
    peopleByIds(rows.map((r) => r.person_id ?? "")),
    householdNames(rows.map((r) => r.household_id ?? "")),
  ]);
  return (r: { person_id: string | null; household_id: string | null }) => {
    if (r.person_id) {
      const p = people.get(r.person_id);
      return p ? personLabel(p) : "Someone";
    }
    if (r.household_id) {
      const h = households.get(r.household_id);
      return h ? householdLabel(h) : "A household";
    }
    return "—";
  };
}

export const visitationService = {
  /**
   * The visitation TEAM: people with a current church.ministry_assignments
   * row in this ministry (started, not ended). Care teams may read the
   * assignments of their branch ("Care teams can view their ministry
   * assignments"). Used for the "Who will go" / "Who went" buttons, so the
   * leader never has to search the whole church.
   */
  async team(organizationId: string, ministryId: string): Promise<PersonLite[]> {
    const todayIso = isoToday();
    const { data, error } = await church()
      .from("ministry_assignments")
      .select("person_id, start_date, end_date")
      .eq("organization_id", organizationId)
      .eq("ministry_id", ministryId)
      .lte("start_date", todayIso)
      .or(`end_date.is.null,end_date.gte.${todayIso}`);
    if (error) throw error;
    const ids = ((data ?? []) as { person_id: string }[]).map((r) => r.person_id);
    const people = await peopleByIds(ids);
    return [...people.values()].sort(
      (a, b) => personLabel(a).toLowerCase().localeCompare(personLabel(b).toLowerCase()),
    );
  },

  coverage(organizationId: string): Promise<CoverageRow[]> {
    return everyRow<CoverageRow>((from, to) =>
      church()
        .from("visitation_coverage")
        .select("*")
        .eq("organization_id", organizationId)
        .order("last_name")
        .order("person_id")
        .range(from, to),
    );
  },

  /** Every open assignment of the ministry, plus those closed in the last 90 days. */
  async assignments(ministryId: string): Promise<AssignmentView[]> {
    const since = new Date(Date.now() - 90 * 864e5).toISOString();
    const [open, closed] = await Promise.all([
      everyRow<AssignmentStatusRow>((from, to) =>
        church()
          .from("visit_assignment_status")
          .select("*")
          .eq("ministry_id", ministryId)
          .is("visit_id", null)
          .is("cancelled_at", null)
          .order("window_end")
          .range(from, to),
      ),
      church()
        .from("visit_assignment_status")
        .select("*")
        .eq("ministry_id", ministryId)
        .or("visit_id.not.is.null,cancelled_at.not.is.null")
        .gte("updated_at", since)
        .order("updated_at", { ascending: false })
        .limit(300),
    ]);
    if (closed.error) throw closed.error;
    const rows = [...open, ...((closed.data ?? []) as AssignmentStatusRow[])];

    const links = await inChunks<{ assignment_id: string; person_id: string }>(
      rows.map((r) => r.id ?? ""),
      (chunk) => church().from("visit_assignment_visitors").select("assignment_id, person_id").in("assignment_id", chunk),
    );
    const [visitors, name] = await Promise.all([peopleByIds(links.map((l) => l.person_id)), targetNames(rows)]);
    return rows.map((r) => ({
      ...r,
      target_name: name(r),
      visitors: links
        .filter((l) => l.assignment_id === r.id)
        .map((l) => visitors.get(l.person_id))
        .filter((p): p is PersonLite => !!p),
    }));
  },

  async createAssignment(input: AssignmentInput, visitorIds: string[]): Promise<string> {
    const { data, error } = await church().from("visit_assignments").insert(input).select("id").single();
    if (error) throw error;
    if (visitorIds.length) {
      const { error: vErr } = await church()
        .from("visit_assignment_visitors")
        .insert(visitorIds.map((person_id) => ({ assignment_id: data.id, organization_id: input.organization_id, person_id })));
      if (vErr) throw vErr;
    }
    return data.id;
  },

  async updateAssignment(
    id: string,
    patch: Partial<Pick<AssignmentInput, "window_kind" | "window_start" | "window_end" | "scheduled_on" | "note">>,
  ): Promise<void> {
    const { data, error } = await church().from("visit_assignments").update(patch).eq("id", id).select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("Nothing changed. You may not have access to this assignment.");
  },

  /** Assign / reassign: make the visitor list exactly `next`. */
  async setVisitors(assignmentId: string, organizationId: string, current: string[], next: string[]): Promise<void> {
    const remove = current.filter((id) => !next.includes(id));
    const add = next.filter((id) => !current.includes(id));
    if (remove.length) {
      const { error } = await church()
        .from("visit_assignment_visitors")
        .delete()
        .eq("assignment_id", assignmentId)
        .in("person_id", remove);
      if (error) throw error;
    }
    if (add.length) {
      const { error } = await church()
        .from("visit_assignment_visitors")
        .insert(add.map((person_id) => ({ assignment_id: assignmentId, organization_id: organizationId, person_id })));
      if (error) throw error;
    }
  },

  async cancelAssignment(id: string, reason: string): Promise<void> {
    const { data, error } = await church()
      .from("visit_assignments")
      .update({ cancelled_at: new Date().toISOString(), cancelled_reason: reason.trim() || null })
      .eq("id", id)
      .select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("Nothing changed. You may not have access to this assignment.");
  },

  async logVisit(input: LogVisitInput): Promise<string> {
    const { data, error } = await church().rpc("log_visit", { _payload: { ...input } });
    if (error) throw error;
    return data as string;
  },

  /** Visits, newest first; for one person (and their household) when given. */
  async visits(
    organizationId: string,
    opts: { personId?: string | null; householdId?: string | null; limit?: number } = {},
  ): Promise<VisitView[]> {
    let q = church().from("visits").select("*").eq("organization_id", organizationId);
    const ors = [
      opts.personId ? `person_id.eq.${opts.personId}` : null,
      opts.householdId ? `household_id.eq.${opts.householdId}` : null,
    ].filter(Boolean);
    if (ors.length) q = q.or(ors.join(","));
    const { data, error } = await q
      .order("visited_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(opts.limit ?? 100);
    if (error) throw error;
    return this.withVisitors((data ?? []) as VisitRow[]);
  },

  async followUpsDue(organizationId: string): Promise<VisitView[]> {
    const { data, error } = await church()
      .from("visits")
      .select("*")
      .eq("organization_id", organizationId)
      .eq("follow_up_needed", true)
      .is("follow_up_done_at", null)
      .order("follow_up_on", { ascending: true, nullsFirst: false })
      .limit(300);
    if (error) throw error;
    return this.withVisitors((data ?? []) as VisitRow[]);
  },

  async withVisitors(rows: VisitRow[]): Promise<VisitView[]> {
    const links = await inChunks<{ visit_id: string; person_id: string }>(
      rows.map((r) => r.id),
      (chunk) => church().from("visit_visitors").select("visit_id, person_id").in("visit_id", chunk),
    );
    const [people, name] = await Promise.all([peopleByIds(links.map((l) => l.person_id)), targetNames(rows)]);
    return rows.map((r) => ({
      ...r,
      target_name: name(r),
      visitors: links
        .filter((l) => l.visit_id === r.id)
        .map((l) => people.get(l.person_id))
        .filter((p): p is PersonLite => !!p),
    }));
  },

  async markFollowUpDone(visitId: string): Promise<void> {
    const { data, error } = await church()
      .from("visits")
      .update({ follow_up_done_at: new Date().toISOString() })
      .eq("id", visitId)
      .select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("Nothing changed.");
  },

  async prayerRequests(organizationId: string): Promise<PrayerView[]> {
    const { data, error } = await church()
      .from("prayer_requests")
      .select("*")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false })
      .limit(300);
    if (error) throw error;
    const rows = (data ?? []) as PrayerRequestRow[];
    const name = await targetNames(rows);
    return rows.map((r) => ({ ...r, target_name: r.person_id || r.household_id ? name(r) : "From a visit" }));
  },

  async addPrayerRequest(input: {
    organization_id: string;
    person_id?: string | null;
    household_id?: string | null;
    request: string;
    is_private: boolean;
    created_by_name: string;
  }): Promise<void> {
    const { error } = await church().from("prayer_requests").insert({ ...input, request: input.request.trim() });
    if (error) throw error;
  },

  async setAnswered(id: string, answered: boolean): Promise<void> {
    const { data, error } = await church()
      .from("prayer_requests")
      .update({ answered_at: answered ? new Date().toISOString() : null })
      .eq("id", id)
      .select("id");
    if (error) throw error;
    if (!data?.length) throw new Error("Only the person who wrote it, or a pastor, can change a prayer request.");
  },

  /** What has been changed on this person and their household, newest first. */
  async history(personId: string, householdId: string | null) {
    const [people, households] = await Promise.all([
      church()
        .from("people_history")
        .select("*")
        .eq("person_id", personId)
        .order("created_at", { ascending: false })
        .limit(100),
      householdId
        ? church()
            .from("household_history")
            .select("*")
            .eq("household_id", householdId)
            .order("created_at", { ascending: false })
            .limit(100)
        : Promise.resolve({ data: [] as HouseholdHistoryRow[], error: null }),
    ]);
    if (people.error) throw people.error;
    if (households.error) throw households.error;
    type Entry = { kind: "person" | "household"; row: PeopleHistoryRow | HouseholdHistoryRow };
    const all: Entry[] = [
      ...((people.data ?? []) as PeopleHistoryRow[]).map((row) => ({ kind: "person" as const, row })),
      ...((households.data ?? []) as HouseholdHistoryRow[]).map((row) => ({ kind: "household" as const, row })),
    ];
    return all.sort((a, b) => b.row.created_at.localeCompare(a.row.created_at));
  },

  today: isoToday,
};
