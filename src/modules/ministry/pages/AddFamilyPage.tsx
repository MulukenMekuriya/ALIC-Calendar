/**
 * Visitation > Add a member and their family (Pastor Dave, Dec 2026: "Some
 * members we visited aren't listed. How can I add them?").
 *
 * The People tab's full registration form (Mulu, 19 Dec: "full form please"),
 * in its Visitation mode. This page only decides who may open it: someone
 * whose My Ministry includes this Visitation workspace (the team, a pastor or
 * an admin). church.register_member_family, called with _care_team, is the
 * control (church.can_care_edit or members_admin).
 */
import { Navigate, useParams } from "react-router-dom";
import DashboardLayout from "@/shared/components/layout/DashboardLayout";
import { useCareWorkspaces } from "@/shared/hooks/useCareWorkspaces";
import { MemberRegistrationPage } from "@/modules/members/pages";
import { ErrorNote, Loading } from "../components/common";

export default function AddFamilyPage() {
  const { ministryId } = useParams<{ ministryId: string }>();
  const { workspaces, isLoading, isError, error } = useCareWorkspaces();

  if (isLoading) {
    return (
      <DashboardLayout>
        <Loading label="Opening the form…" />
      </DashboardLayout>
    );
  }
  if (isError) {
    return (
      <DashboardLayout>
        <ErrorNote error={error} what="your ministries" />
      </DashboardLayout>
    );
  }

  const workspace = workspaces.find((w) => w.ministry_id === ministryId && w.care_type === "visitation");
  if (!workspace) return <Navigate to={ministryId ? `/my-ministry/${ministryId}` : "/my-ministry"} replace />;

  return <MemberRegistrationPage visitation={{ ministryId: workspace.ministry_id }} />;
}
