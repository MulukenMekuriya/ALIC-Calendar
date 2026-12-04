/**
 * The My Ministry workspaces the signed-in user may open, in the current
 * branch.
 *
 * church.my_care_workspaces() decides who gets what (a ministry's team, the
 * branch's admins, and pastors for Visitation); this hook only asks. It lives
 * in shared/ because the app shell needs it to decide whether to offer the
 * "My Ministry" nav item, and the shell does not import from modules.
 *
 * Like every nav rule, this is presentation. RLS is the control.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/shared/contexts/AuthContext";
import { useOrganization } from "@/shared/contexts/OrganizationContext";

export type CareType = "home_cell" | "visitation" | "youth" | "true_vine" | "smt";

export interface CareWorkspace {
  ministry_id: string;
  organization_id: string;
  name: string;
  care_type: CareType;
}

export const careWorkspaceKeys = {
  all: ["church", "care-workspaces"] as const,
  forUser: (userId: string) => [...careWorkspaceKeys.all, userId] as const,
};

export function useCareWorkspaces() {
  const { user } = useAuth();
  const { currentOrganization } = useOrganization();

  const query = useQuery({
    queryKey: careWorkspaceKeys.forUser(user?.id ?? ""),
    queryFn: async (): Promise<CareWorkspace[]> => {
      const { data, error } = await supabase.schema("church").rpc("my_care_workspaces");
      if (error) throw error;
      return (data ?? []) as CareWorkspace[];
    },
    enabled: !!user?.id,
    staleTime: 5 * 60_000,
    // Before the migration is applied the function does not exist. Fail quietly
    // (no nav item) rather than retrying a 404.
    retry: false,
  });

  const orgId = currentOrganization?.id;
  const workspaces = (query.data ?? []).filter((w) => !orgId || w.organization_id === orgId);

  return { workspaces, isLoading: query.isLoading, isError: query.isError, error: query.error };
}
