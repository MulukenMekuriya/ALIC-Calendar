/**
 * My Ministry: the workspace of each care ministry the user serves in.
 *
 * church.my_care_workspaces() decides which ministries appear (the team,
 * the branch's admins, and pastors for Visitation). One route,
 * /my-ministry/:ministryId, with a switcher when there are two or more; each
 * workspace starts with its Impact row and puts its views in the top bar.
 */
import type { ComponentType } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { HandHeart } from "lucide-react";
import DashboardLayout from "@/shared/components/layout/DashboardLayout";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Badge } from "@/shared/components/ui/badge";
import { useCareWorkspaces } from "@/shared/hooks/useCareWorkspaces";
import { ImpactRow } from "../components/ImpactRow";
import { Empty, ErrorNote, Loading } from "../components/common";
import { HomeCellWorkspace } from "../components/workspaces/HomeCellWorkspace";
import { VisitationWorkspace } from "../components/workspaces/VisitationWorkspace";
import { SmtWorkspace } from "../components/workspaces/SmtWorkspace";
import { TrueVineWorkspace, YouthWorkspace } from "../components/workspaces/RosterWorkspace";
import { switcherType } from "../utils/labels";
import type { CareType, CareWorkspace } from "../types";

const WORKSPACES: Partial<Record<CareType, ComponentType<{ workspace: CareWorkspace }>>> = {
  home_cell: HomeCellWorkspace,
  visitation: VisitationWorkspace,
  smt: SmtWorkspace,
  youth: YouthWorkspace,
  true_vine: TrueVineWorkspace,
};

export default function MyMinistryPage() {
  const { ministryId } = useParams<{ ministryId?: string }>();
  const navigate = useNavigate();
  const { workspaces, isLoading, isError, error } = useCareWorkspaces();

  if (isLoading) {
    return (
      <DashboardLayout>
        <Loading label="Finding your ministries…" />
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

  // Not on any team in this branch (typed the address, or arrived from
  // someone else's page): their role home, not an empty workspace.
  if (workspaces.length === 0) return <Navigate to="/home" replace />;

  const current = workspaces.find((w) => w.ministry_id === ministryId);
  if (!current) return <Navigate to={`/my-ministry/${workspaces[0].ministry_id}`} replace />;

  const Workspace = WORKSPACES[current.care_type];

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-tint text-[hsl(var(--primary-hover))]">
              <HandHeart className="h-5 w-5" aria-hidden />
            </span>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-bold tracking-[-0.01em] text-foreground">{current.name}</h1>
              {switcherType(current.name, current.care_type) && (
                <p className="page-sub">{switcherType(current.name, current.care_type)}</p>
              )}
            </div>
          </div>
          {workspaces.length > 1 && (
            <Select value={current.ministry_id} onValueChange={(id) => navigate(`/my-ministry/${id}`)}>
              <SelectTrigger className="w-full sm:w-[300px]" aria-label="Switch ministry">
                {/* The closed switcher shows the name alone, on one line. */}
                <SelectValue>
                  <span className="truncate">{current.name}</span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {workspaces.map((w) => {
                  // The name once; the type only when it says something more.
                  const type = switcherType(w.name, w.care_type);
                  return (
                    <SelectItem key={w.ministry_id} value={w.ministry_id}>
                      <span className="flex items-center gap-2">
                        {w.name}
                        {type && (
                          <Badge variant="neu" className="font-medium">
                            {type}
                          </Badge>
                        )}
                      </span>
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          )}
        </div>

        <ImpactRow ministryId={current.ministry_id} careType={current.care_type} />

        {Workspace ? (
          <Workspace key={current.ministry_id} workspace={current} />
        ) : (
          <div className="rounded-xl border bg-card shadow-xs">
            <Empty>This kind of ministry has no workspace yet.</Empty>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
