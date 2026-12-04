/**
 * /home: send a signed-in person to their role home (see roleHome). Used after
 * sign-in and by every route guard that turns somebody away, so nobody is
 * left on an empty page for a module they cannot use.
 */
import { Navigate } from "react-router-dom";
import { useAuth } from "@/shared/contexts/AuthContext";
import { useIsKiosk } from "@/shared/hooks/useIsKiosk";
import { useCapabilities } from "@/shared/hooks/useCapabilities";
import { useCareWorkspaces } from "@/shared/hooks/useCareWorkspaces";
import { KIDS_ROUTE_CAPS, roleHome } from "@/shared/lib/roleHome";
import { PageLoader } from "@/shared/components/ui/loading";

export function RoleHomeRedirect() {
  const { isAdmin, isStaff, loading } = useAuth();
  const { isKiosk, loading: kioskLoading } = useIsKiosk();
  const { canAny, loading: capsLoading } = useCapabilities();
  // A failed workspace query counts as "no workspace": the person still
  // lands somewhere they can use.
  const { workspaces, isLoading: careLoading } = useCareWorkspaces();

  if (loading || kioskLoading || capsLoading || careLoading) {
    return <PageLoader message="Loading…" />;
  }

  return (
    <Navigate
      replace
      to={roleHome({
        isKiosk,
        isAdmin,
        isStaff,
        hasCareWorkspace: workspaces.length > 0,
        canOpenKids: canAny(KIDS_ROUTE_CAPS),
      })}
    />
  );
}
