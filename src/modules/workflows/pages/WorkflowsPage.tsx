/**
 * Follow-up — the board of people somebody owes a phone call.
 *
 * Overdue first, always. A follow-up list sorted by anything else is a list
 * whose top is a matter of taste, and the whole value of the board is that the
 * thing at the top is the thing that has been waiting longest.
 */

import { useEffect, useMemo, useState } from "react";
import DashboardLayout from "@/shared/components/layout/DashboardLayout";
import { Card, CardContent } from "@/shared/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  Loader2,
  AlertTriangle,
  Sparkles,
  UserRound,
  Plus,
} from "lucide-react";
import { useOrganization } from "@/shared/contexts/OrganizationContext";
import { useCapabilities } from "@/shared/hooks/useCapabilities";
import { workflowService } from "../services";
import {
  useWorkflowSummaries,
  useWorkflowBoard,
} from "../hooks";
import { PersonAvatar } from "@/modules/members/components/PersonAvatar";
import { CardSheet } from "../components/CardSheet";
import { AddToWorkflowDialog } from "../components/AddToWorkflowDialog";
import type { BoardCard } from "../types";

export default function WorkflowsPage() {
  const { currentOrganization } = useOrganization();
  const { can } = useCapabilities();
  const orgId = currentOrganization?.id;
  const canManage = can("members.write");

  const [workflowId, setWorkflowId] = useState<string | null>(null);
  const [includeClosed, setIncludeClosed] = useState(false);
  const [onlyMine, setOnlyMine] = useState(false);
  const [openCard, setOpenCard] = useState<BoardCard | null>(null);
  const [adding, setAdding] = useState(false);

  const { data: summaries, isLoading: summariesLoading } = useWorkflowSummaries(orgId);
  const { data: cards, isLoading: cardsLoading } = useWorkflowBoard(
    orgId,
    workflowId,
    includeClosed,
    onlyMine
  );

  // Land on the first workflow rather than an "all" view nobody asked for.
  useEffect(() => {
    if (!workflowId && summaries && summaries.length > 0) {
      setWorkflowId(summaries[0].workflow_id);
    }
  }, [summaries, workflowId]);

  // A snooze that has expired should be back on the board the next time
  // somebody looks at it, without waiting for a cron tick.
  useEffect(() => {
    if (orgId) void workflowService.wakeSnoozed(orgId).catch(() => undefined);
  }, [orgId]);

  const current = useMemo(
    () => summaries?.find((s) => s.workflow_id === workflowId),
    [summaries, workflowId]
  );

  if (!orgId) {
    return (
      <DashboardLayout>
        <p className="text-muted-foreground">No organization in context.</p>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="page-sub max-w-2xl">
            {current?.description ??
              `The people somebody owes a phone call${currentOrganization?.name ? ` at ${currentOrganization.name}` : ""}, longest-waiting first.`}
          </p>
          {canManage && (
            <Button onClick={() => setAdding(true)} disabled={!workflowId}>
              <Plus className="h-4 w-4" />
              Add somebody
            </Button>
          )}
        </div>

        {summariesLoading ? (
          <div className="flex items-center justify-center py-16 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin mr-2" />
            Loading workflows…
          </div>
        ) : (summaries?.length ?? 0) === 0 ? (
          <Card>
            <CardContent className="py-12 text-center text-sm text-muted-foreground">
              No workflows in this branch yet.
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="flex flex-wrap gap-3">
              {summaries!.map((summary) => {
                const on = summary.workflow_id === workflowId;
                return (
                  <button
                    key={summary.workflow_id}
                    onClick={() => setWorkflowId(summary.workflow_id)}
                    aria-pressed={on}
                    className={
                      "flex flex-[1_1_280px] flex-col gap-1.5 rounded-xl border bg-card px-[18px] py-4 text-left shadow-xs transition-colors sm:max-w-md " +
                      (on ? "border-[1.5px] border-primary bg-[#F5F8FE]" : "hover:border-tint-border")
                    }
                  >
                    <span className="flex w-full items-start justify-between gap-2">
                      <span className="text-[15px] font-semibold text-foreground">{summary.name}</span>
                      {summary.auto_add_on_status_code && (
                        <Badge variant="info" className="shrink-0 gap-1">
                          <Sparkles className="h-3 w-3" />
                          Automatic
                        </Badge>
                      )}
                    </span>
                    <span className="flex flex-wrap gap-x-1.5 gap-y-1 text-[13px] text-text-secondary">
                      <span>
                        <strong className="tabular-nums text-foreground">{summary.open_count}</strong> open
                      </span>
                      {summary.overdue_count > 0 && (
                        <span className="text-bad">
                          · <strong className="tabular-nums">{summary.overdue_count}</strong> overdue
                        </span>
                      )}
                      {summary.my_count > 0 && (
                        <span>
                          · <strong className="tabular-nums text-foreground">{summary.my_count}</strong> mine
                        </span>
                      )}
                      <span>· {summary.completed_30d} finished in 30 days</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="overflow-hidden rounded-xl border bg-card shadow-xs max-md:overflow-visible max-md:rounded-none max-md:border-0 max-md:bg-transparent max-md:shadow-none">
              <div className="flex flex-wrap items-center gap-2 border-b border-row-border px-4 py-3 max-md:border-0 max-md:px-0 max-md:pt-0">
                <h2 className="mr-auto text-base font-semibold text-foreground">{current?.name ?? "Board"}</h2>
                <Button
                  variant={onlyMine ? "default" : "outline"}
                  size="sm"
                  aria-pressed={onlyMine}
                  onClick={() => setOnlyMine((v) => !v)}
                >
                  <UserRound className="h-4 w-4" />
                  Mine only
                </Button>
                <Select
                  value={includeClosed ? "all" : "open"}
                  onValueChange={(v) => setIncludeClosed(v === "all")}
                >
                  <SelectTrigger className="h-9 w-40" aria-label="Open or finished"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="open">Open only</SelectItem>
                    <SelectItem value="all">Include finished</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {cardsLoading ? (
                <div className="flex items-center justify-center py-12 text-muted-foreground">
                  <Loader2 className="h-5 w-5 animate-spin mr-2" />
                  Loading the board…
                </div>
              ) : (cards?.length ?? 0) === 0 ? (
                <p className="py-12 text-center text-sm text-muted-foreground max-md:rounded-xl max-md:border max-md:bg-card">
                  {onlyMine
                    ? "Nothing is assigned to you."
                    : "Nobody is in this workflow right now."}
                </p>
              ) : (
                <Table className="stack-table md:min-w-[860px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>Person</TableHead>
                      <TableHead>Step</TableHead>
                      <TableHead>Assigned to</TableHead>
                      <TableHead>Due</TableHead>
                      <TableHead>Last note</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {cards!.map((card) => (
                      <TableRow
                        key={card.card_id}
                        className="cursor-pointer"
                        onClick={() => setOpenCard(card)}
                      >
                        <TableCell data-label="Person">
                          <span className="flex items-center gap-2.5">
                            <PersonAvatar name={card.person_name} size="sm" className="h-8 w-8" />
                            <span className="flex min-w-0 flex-col">
                              <span className="font-semibold text-foreground">{card.person_name}</span>
                              {card.household_name && (
                                <span className="text-xs font-normal text-muted-foreground">
                                  {card.household_name}
                                </span>
                              )}
                            </span>
                          </span>
                        </TableCell>
                        <TableCell data-label="Step" className="whitespace-nowrap">
                          {card.step_name ?? "—"}
                          <span className="text-muted-foreground"> · day {card.days_in_step}</span>
                        </TableCell>
                        <TableCell data-label="Assigned to" className="whitespace-nowrap">
                          {card.assignee_name ?? <Badge variant="neu">Unassigned</Badge>}
                        </TableCell>
                        <TableCell data-label="Due" className="whitespace-nowrap">
                          {card.status === "completed" || card.status === "removed" ? (
                            <Badge variant="neu">
                              {card.status === "completed" ? "Finished" : "Removed"}
                            </Badge>
                          ) : card.is_overdue ? (
                            <Badge variant="bad" className="gap-1">
                              <AlertTriangle className="h-3 w-3" />
                              {card.due_on}
                            </Badge>
                          ) : card.status === "snoozed" ? (
                            <span className="text-muted-foreground">
                              Snoozed to {card.snooze_until}
                            </span>
                          ) : card.due_on ? (
                            <Badge variant="warn">Due {card.due_on}</Badge>
                          ) : (
                            "—"
                          )}
                        </TableCell>
                        <TableCell data-label="Last note" className="md:max-w-[18rem]">
                          <span className="block truncate text-sm text-text-secondary">
                            {card.last_note ?? "—"}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </div>
          </>
        )}
      </div>

      <CardSheet
        card={openCard}
        workflowId={workflowId}
        onOpenChange={(open) => { if (!open) setOpenCard(null); }}
        canManage={canManage}
      />

      <AddToWorkflowDialog
        open={adding}
        onOpenChange={setAdding}
        organizationId={orgId}
        workflowId={workflowId}
        workflowName={current?.name ?? ""}
      />
    </DashboardLayout>
  );
}
