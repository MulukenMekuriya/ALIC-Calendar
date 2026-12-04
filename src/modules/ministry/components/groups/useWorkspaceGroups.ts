/**
 * The groups a workspace shows, and which of them it may change.
 *
 * Home cell sees every home cell and Bible study in the branch (Mulu, 2 Dec)
 * but edits only its own ministry's. Youth and True Vine show their own
 * ministry's groups only. Admins edit everything (the existing membership
 * admin policies), which is what canEdit mirrors.
 */
import { useCallback } from "react";
import { useOrganization } from "@/shared/contexts/OrganizationContext";
import { useGroups, useGroupTypes, useRoles } from "../../hooks/useMinistryData";
import { CARE_GROUP_TYPES } from "../../utils/labels";
import type { CareType, CareWorkspace, GroupWithPeople } from "../../types";

export interface GroupMode {
  codes: string[];
  withHost: boolean;
  withRoom: boolean;
  withTeachers: boolean;
  /** Only this ministry's groups (not the whole branch's). */
  ownOnly: boolean;
  noun: string;
  plural: string;
}

export const GROUP_MODES: Partial<Record<CareType, GroupMode>> = {
  home_cell: {
    codes: CARE_GROUP_TYPES.home_cell!,
    withHost: true,
    withRoom: false,
    withTeachers: false,
    ownOnly: false,
    noun: "group",
    plural: "Home cells & Bible studies",
  },
  youth: {
    codes: CARE_GROUP_TYPES.youth!,
    withHost: false,
    withRoom: true,
    withTeachers: true,
    ownOnly: true,
    noun: "class",
    plural: "Classes",
  },
  true_vine: {
    codes: CARE_GROUP_TYPES.true_vine!,
    withHost: true,
    withRoom: false,
    withTeachers: false,
    ownOnly: true,
    noun: "group",
    plural: "True Vine groups",
  },
};

export function useWorkspaceGroups(ws: CareWorkspace, includeArchived: boolean) {
  const mode = GROUP_MODES[ws.care_type]!;
  const { isOrgAdmin } = useOrganization();
  const types = useGroupTypes(ws.organization_id, mode.codes);
  const roles = useRoles(ws.organization_id);
  const groups = useGroups(ws.organization_id, types.data, roles.data, includeArchived);

  const visible = (groups.data ?? []).filter((g) => !mode.ownOnly || g.ministry_id === ws.ministry_id);
  const canEdit = useCallback(
    (g: GroupWithPeople) => isOrgAdmin || g.ministry_id === ws.ministry_id,
    [isOrgAdmin, ws.ministry_id],
  );

  return {
    mode,
    types: types.data ?? [],
    roles: roles.data ?? [],
    groups: visible,
    isLoading: types.isLoading || roles.isLoading || groups.isLoading,
    error: types.error ?? roles.error ?? groups.error,
    refetch: groups.refetch,
    canEdit,
  };
}
