/**
 * Follow-ups due, and the most recent visits.
 */
import type { ReactNode } from "react";
import { Check, History, ListTodo } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { errorMessage } from "@/shared/lib/errorMessage";
import { visitationService, type VisitView } from "../../services/visitationService";
import { useFollowUps, useVisits } from "../../hooks/useVisitation";
import { useRefresh } from "../../hooks/useMinistryData";
import { VISIT_TYPE_LABELS, formatDay } from "../../utils/labels";
import { today } from "../../utils/visitWindow";
import { personLabel } from "../../utils/person";
import { Empty, ErrorNote, Loading, Section } from "../common";
import type { CareWorkspace, VisitType } from "../../types";

function VisitLine({ v, action }: { v: VisitView; action?: ReactNode }) {
  return (
    <li className="flex flex-wrap items-start gap-2 px-4 py-3 sm:px-5">
      <div className="min-w-0 flex-[1_1_240px] space-y-0.5">
        <p className="flex flex-wrap items-center gap-2 text-sm">
          <span className="font-semibold text-foreground">{v.target_name}</span>
          <Badge variant="neu">{VISIT_TYPE_LABELS[v.visit_type as VisitType] ?? v.visit_type}</Badge>
          <span className="text-xs text-muted-foreground">{formatDay(v.visited_on)}</span>
        </p>
        {v.visitors.length > 0 && <p className="text-xs text-muted-foreground">By {v.visitors.map(personLabel).join(", ")}</p>}
        {v.notes && <p className="line-clamp-2 text-sm text-text-secondary">{v.notes}</p>}
      </div>
      {action}
    </li>
  );
}

export function VisitsPanel({ workspace }: { workspace: CareWorkspace }) {
  const due = useFollowUps(workspace.organization_id);
  const recent = useVisits(workspace.organization_id);
  const refresh = useRefresh();
  const now = today();

  const done = async (v: VisitView) => {
    try {
      await visitationService.markFollowUpDone(v.id);
      toast.success(`Follow-up for ${v.target_name} done`);
      refresh();
    } catch (e) {
      toast.error("That did not save", { description: errorMessage(e) });
    }
  };

  return (
    <div className="space-y-5">
      <Section title="Follow-ups" icon={<ListTodo className="h-4 w-4 text-muted-foreground" />} count={due.data?.length}>
        {due.error ? (
          <div className="p-4">
            <ErrorNote error={due.error} what="follow-ups" />
          </div>
        ) : due.isLoading ? (
          <Loading />
        ) : (due.data ?? []).length === 0 ? (
          <Empty>No follow-ups waiting.</Empty>
        ) : (
          <ul className="divide-y divide-row-border">
            {due.data!.map((v) => (
              <VisitLine
                key={v.id}
                v={v}
                action={
                  <div className="flex items-center gap-2">
                    {v.follow_up_on && (
                      <Badge variant={v.follow_up_on <= now ? "bad" : "warn"}>
                        {v.follow_up_on <= now ? "Due" : "By"} {formatDay(v.follow_up_on, false)}
                      </Badge>
                    )}
                    <Button size="sm" variant="outline" onClick={() => void done(v)}>
                      <Check className="h-3.5 w-3.5" /> Done
                    </Button>
                  </div>
                }
              />
            ))}
          </ul>
        )}
      </Section>

      <Section title="Recent visits" icon={<History className="h-4 w-4 text-muted-foreground" />}>
        {recent.error ? (
          <div className="p-4">
            <ErrorNote error={recent.error} what="visits" />
          </div>
        ) : recent.isLoading ? (
          <Loading />
        ) : (recent.data ?? []).length === 0 ? (
          <Empty>No visits logged yet.</Empty>
        ) : (
          <ul className="divide-y divide-row-border">
            {recent.data!.slice(0, 50).map((v) => (
              <VisitLine key={v.id} v={v} />
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
