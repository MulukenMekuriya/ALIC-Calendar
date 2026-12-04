/**
 * Groups a care ministry runs: home cells and Bible studies, youth classes,
 * True Vine groups. The existing church.groups / church.group_memberships.
 *
 * Archive = is_active false; leaving = end_date. Nothing is deleted (there is
 * no DELETE policy for care teams), so who was in which group stays on record.
 * A class's teachers are memberships with the 'teacher' role; reassigning ends
 * one membership and starts another.
 */
import { church, inChunks, isoToday, peopleByIds } from "./base";
import type { GroupMembershipRow, GroupRow, GroupType, GroupWithPeople, RoleRef } from "../types";
import type { TablesInsert, TablesUpdate } from "@/integrations/supabase/types";

export type GroupInsert = TablesInsert<{ schema: "church" }, "groups">;
export type GroupUpdate = TablesUpdate<{ schema: "church" }, "groups">;

export const groupService = {
  /**
   * Every group of these types in the branch that RLS lets me see, with its
   * current memberships and their people.
   */
  async list(
    organizationId: string,
    types: readonly GroupType[],
    roles: readonly RoleRef[],
    includeArchived: boolean,
  ): Promise<GroupWithPeople[]> {
    if (types.length === 0) return [];
    let q = church()
      .from("groups")
      .select("*")
      .eq("organization_id", organizationId)
      .in("group_type_id", types.map((t) => t.id))
      .order("name");
    if (!includeArchived) q = q.eq("is_active", true);
    const { data, error } = await q;
    if (error) throw error;
    const groups = (data ?? []) as GroupRow[];

    const today = isoToday();
    const memberships = await inChunks<GroupMembershipRow>(
      groups.map((g) => g.id),
      (chunk) =>
        church()
          .from("group_memberships")
          .select("*")
          .in("group_id", chunk)
          .or(`end_date.is.null,end_date.gt.${today}`),
    );
    const people = await peopleByIds([
      ...memberships.map((m) => m.person_id),
      ...groups.map((g) => g.host_person_id ?? ""),
    ]);
    const roleById = new Map(roles.map((r) => [r.id, r]));
    const typeById = new Map(types.map((t) => [t.id, t]));

    return groups.map((g) => ({
      ...g,
      type_code: typeById.get(g.group_type_id)?.code ?? "",
      type_name: typeById.get(g.group_type_id)?.display_name ?? "",
      host: g.host_person_id ? (people.get(g.host_person_id) ?? null) : null,
      memberships: memberships
        .filter((m) => m.group_id === g.id)
        .map((m) => ({ ...m, person: people.get(m.person_id) ?? null, role: roleById.get(m.role_id) ?? null })),
    }));
  },

  async create(group: GroupInsert): Promise<void> {
    const { error } = await church().from("groups").insert(group);
    if (error) throw error;
  },

  async update(id: string, patch: GroupUpdate): Promise<void> {
    // .select() so a write the policies refused cannot read as a success.
    const { data, error } = await church().from("groups").update(patch).eq("id", id).select("id");
    if (error) throw error;
    if (!data || data.length === 0) throw new Error("Nothing changed. This group may belong to another ministry.");
  },

  async addMember(organizationId: string, groupId: string, personId: string, roleId: string): Promise<void> {
    const { error } = await church().from("group_memberships").insert({
      organization_id: organizationId,
      group_id: groupId,
      person_id: personId,
      role_id: roleId,
      start_date: isoToday(),
    });
    if (error) throw error;
  },

  /** Leaving: the membership ends today. */
  async endMember(membershipId: string): Promise<void> {
    const { data, error } = await church()
      .from("group_memberships")
      .update({ end_date: isoToday() })
      .eq("id", membershipId)
      .select("id");
    if (error) throw error;
    if (!data || data.length === 0) throw new Error("Nothing changed. You may not manage this group.");
  },
};

/** The current host, people in the group, and its leaders, for the list. */
export function splitMemberships(g: GroupWithPeople) {
  const leaders = g.memberships.filter((m) => m.role?.is_leadership_role || m.role?.code === "teacher");
  const teachers = g.memberships.filter((m) => m.role?.code === "teacher");
  const members = g.memberships.filter((m) => !(m.role?.is_leadership_role || m.role?.code === "teacher"));
  return { leaders, teachers, members };
}
