import { useQuery } from "@tanstack/react-query";
import { visitationService } from "../services/visitationService";

export function useCoverage(org: string | undefined) {
  return useQuery({
    queryKey: ["ministry", "coverage", org],
    queryFn: () => visitationService.coverage(org!),
    enabled: !!org,
  });
}

/** The visitation team, for the visitor buttons. */
export function useTeam(org: string | undefined, ministryId: string | undefined) {
  return useQuery({
    queryKey: ["ministry", "team", org, ministryId],
    queryFn: () => visitationService.team(org!, ministryId!),
    enabled: !!org && !!ministryId,
    staleTime: 5 * 60_000,
  });
}

export function useAssignments(ministryId: string | undefined) {
  return useQuery({
    queryKey: ["ministry", "assignments", ministryId],
    queryFn: () => visitationService.assignments(ministryId!),
    enabled: !!ministryId,
  });
}

export function useVisits(org: string | undefined, personId?: string | null, householdId?: string | null, enabled = true) {
  return useQuery({
    queryKey: ["ministry", "visits", org, personId ?? null, householdId ?? null],
    queryFn: () => visitationService.visits(org!, { personId, householdId }),
    enabled: !!org && enabled,
  });
}

export function useFollowUps(org: string | undefined) {
  return useQuery({
    queryKey: ["ministry", "follow-ups", org],
    queryFn: () => visitationService.followUpsDue(org!),
    enabled: !!org,
  });
}

export function usePrayerRequests(org: string | undefined) {
  return useQuery({
    queryKey: ["ministry", "prayer", org],
    queryFn: () => visitationService.prayerRequests(org!),
    enabled: !!org,
  });
}

export function useChangeHistory(personId: string | undefined, householdId: string | null) {
  return useQuery({
    queryKey: ["ministry", "history", personId, householdId],
    queryFn: () => visitationService.history(personId!, householdId),
    enabled: !!personId,
  });
}
