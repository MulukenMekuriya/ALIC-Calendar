/**
 * React Query hooks for My Ministry. Every key starts with "ministry", so a
 * write can refresh the whole workspace with one invalidate (useRefresh).
 */
import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/shared/contexts/AuthContext";
import { referenceService } from "../services/referenceService";
import { groupService } from "../services/groupService";
import { personService } from "../services/personService";
import { myName } from "../services/base";
import type { GroupType, RoleRef } from "../types";

export const ministryKeys = {
  all: ["ministry"] as const,
  impact: (id: string) => ["ministry", "impact", id] as const,
  groupTypes: (org: string, codes: readonly string[]) => ["ministry", "group-types", org, ...codes] as const,
  roles: (org: string) => ["ministry", "roles", org] as const,
  rooms: (org: string) => ["ministry", "rooms", org] as const,
  ministries: (org: string) => ["ministry", "ministries", org] as const,
  groups: (org: string, codes: readonly string[], archived: boolean) =>
    ["ministry", "groups", org, archived, ...codes] as const,
  me: (org: string, user: string) => ["ministry", "me", org, user] as const,
  everyone: (org: string) => ["ministry", "everyone", org] as const,
};

/** Refresh everything My Ministry shows (and the directory caches it shares). */
export function useRefresh() {
  const qc = useQueryClient();
  return useCallback(() => {
    void qc.invalidateQueries({ queryKey: ministryKeys.all });
  }, [qc]);
}

export function useImpact(ministryId: string | undefined) {
  return useQuery({
    queryKey: ministryKeys.impact(ministryId ?? ""),
    queryFn: () => referenceService.impact(ministryId!),
    enabled: !!ministryId,
  });
}

export function useGroupTypes(org: string | undefined, codes: readonly string[]) {
  return useQuery({
    queryKey: ministryKeys.groupTypes(org ?? "", codes),
    queryFn: () => referenceService.groupTypes(org!, codes),
    enabled: !!org && codes.length > 0,
    staleTime: 10 * 60_000,
  });
}

export function useRoles(org: string | undefined) {
  return useQuery({
    queryKey: ministryKeys.roles(org ?? ""),
    queryFn: () => referenceService.roles(org!),
    enabled: !!org,
    staleTime: 10 * 60_000,
  });
}

export function useRooms(org: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ministryKeys.rooms(org ?? ""),
    queryFn: () => referenceService.rooms(org!),
    enabled: !!org && enabled,
    staleTime: 10 * 60_000,
  });
}

export function useBranchMinistries(org: string | undefined) {
  return useQuery({
    queryKey: ministryKeys.ministries(org ?? ""),
    queryFn: () => referenceService.ministries(org!),
    enabled: !!org,
    staleTime: 10 * 60_000,
  });
}

export function useGroups(
  org: string | undefined,
  types: readonly GroupType[] | undefined,
  roles: readonly RoleRef[] | undefined,
  includeArchived: boolean,
) {
  const codes = (types ?? []).map((t) => t.code);
  return useQuery({
    queryKey: ministryKeys.groups(org ?? "", codes, includeArchived),
    queryFn: () => groupService.list(org!, types!, roles!, includeArchived),
    enabled: !!org && !!types && !!roles,
  });
}

/** My own person record in this branch (for "My visits" and default visitor). */
export function useMe(org: string | undefined) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ministryKeys.me(org ?? "", user?.id ?? ""),
    queryFn: async () => {
      const [person, name] = await Promise.all([
        personService.me(org!, user!.id),
        myName(user!.id, user!.email ?? "Unknown"),
      ]);
      return { person, name };
    },
    enabled: !!org && !!user?.id,
    staleTime: 10 * 60_000,
  });
}

/** Everyone active in the branch (home cell "not in any group"). */
export function useEveryone(org: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ministryKeys.everyone(org ?? ""),
    queryFn: () => personService.everyone(org!),
    enabled: !!org && enabled,
    staleTime: 5 * 60_000,
  });
}
