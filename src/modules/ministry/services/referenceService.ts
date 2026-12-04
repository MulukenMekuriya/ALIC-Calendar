/**
 * Reference lists and the Impact summary.
 */
import { supabase } from "@/integrations/supabase/client";
import { church } from "./base";
import type { GroupType, MinistryImpact, MinistryRef, RoleRef, RoomRef } from "../types";

export const referenceService = {
  async impact(ministryId: string): Promise<MinistryImpact | null> {
    const { data, error } = await church().rpc("ministry_impact", { _ministry_id: ministryId });
    if (error) throw error;
    return (data ?? null) as unknown as MinistryImpact | null;
  },

  async groupTypes(organizationId: string, codes: readonly string[]): Promise<GroupType[]> {
    const { data, error } = await church()
      .from("group_types")
      .select("id, code, display_name")
      .eq("organization_id", organizationId)
      .in("code", [...codes])
      .order("sort_order");
    if (error) throw error;
    return data ?? [];
  },

  async roles(organizationId: string): Promise<RoleRef[]> {
    const { data, error } = await church()
      .from("ministry_roles")
      .select("id, code, display_name, is_leadership_role")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("sort_order");
    if (error) throw error;
    return data ?? [];
  },

  async rooms(organizationId: string): Promise<RoomRef[]> {
    const { data, error } = await supabase
      .from("rooms")
      .select("id, name")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("name");
    if (error) throw error;
    return data ?? [];
  },

  /** The branch's active ministries, for SMT's "preferred" and "serving in". */
  async ministries(organizationId: string): Promise<MinistryRef[]> {
    const { data, error } = await supabase
      .schema("budget")
      .from("ministries")
      .select("id, name")
      .eq("organization_id", organizationId)
      .eq("is_active", true)
      .order("name");
    if (error) throw error;
    return data ?? [];
  },
};
