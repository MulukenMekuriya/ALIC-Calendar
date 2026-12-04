/**
 * SMT batches and, for the one picked, its participants: add through the
 * PersonPicker, preferred ministry, current status, follow-ups.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { GraduationCap, Pencil, Plus, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { errorMessage } from "@/shared/lib/errorMessage";
import { cn } from "@/shared/lib/utils";
import { smtService, type ParticipantView } from "../../services/smtService";
import { useBranchMinistries, useRefresh } from "../../hooks/useMinistryData";
import { SERVICE_STATUS, formatDay, pct } from "../../utils/labels";
import { personLabel } from "../../utils/person";
import { PersonPicker } from "../PersonPicker";
import { Empty, ErrorNote, Loading, Section } from "../common";
import { BatchDialog, FollowUpDialog } from "./SmtDialogs";
import type { CareWorkspace, MinistryRef, ServiceStatus, SmtBatchReportRow } from "../../types";

export function useSmtBatches(ministryId: string) {
  return useQuery({
    queryKey: ["ministry", "smt-batches", ministryId],
    queryFn: () => smtService.batches(ministryId),
  });
}

export function statusText(p: Pick<ParticipantView, "service_status" | "serving_ministry_id" | "serving_elsewhere">, ministries: MinistryRef[]) {
  if (p.service_status === "serving")
    return `Serving in ${ministries.find((m) => m.id === p.serving_ministry_id)?.name ?? "a ministry"}`;
  if (p.service_status === "serving_elsewhere") return `Serving at ${p.serving_elsewhere ?? "another church"}`;
  return SERVICE_STATUS.not_yet.label;
}

export function SmtBatches({ workspace }: { workspace: CareWorkspace }) {
  const batches = useSmtBatches(workspace.ministry_id);
  const ministries = useBranchMinistries(workspace.organization_id);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState<SmtBatchReportRow | "new" | null>(null);

  const list = batches.data ?? [];
  const current = list.find((b) => b.batch_id === selected) ?? list[0] ?? null;
  const nextNumber = list.reduce((m, b) => Math.max(m, b.batch_number ?? 0), 0) + 1;

  return (
    <div className="space-y-5">
      <Section
        title="Batches"
        icon={<GraduationCap className="h-4 w-4 text-muted-foreground" />}
        count={list.length}
        actions={
          <Button size="sm" onClick={() => setEditing("new")}>
            <Plus className="h-4 w-4" /> New batch
          </Button>
        }
      >
        {batches.error ? (
          <div className="p-4">
            <ErrorNote error={batches.error} what="the batches" />
          </div>
        ) : batches.isLoading ? (
          <Loading />
        ) : list.length === 0 ? (
          <Empty>No batches yet. Add the first one with &ldquo;New batch&rdquo;.</Empty>
        ) : (
          <div className="p-3 md:p-0">
            <Table className="stack-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Batch</TableHead>
                  <TableHead>Dates</TableHead>
                  <TableHead className="text-right">People</TableHead>
                  <TableHead className="text-right">Serving here</TableHead>
                  <TableHead className="text-right">Serving anywhere</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.map((b) => (
                  <TableRow
                    key={b.batch_id}
                    className={cn("cursor-pointer", current?.batch_id === b.batch_id && "bg-tint/50")}
                    onClick={() => setSelected(b.batch_id)}
                  >
                    <TableCell data-label="Batch" className="font-semibold text-foreground">
                      Batch {b.batch_number}
                      {b.name ? <span className="font-normal text-text-secondary"> · {b.name}</span> : null}
                    </TableCell>
                    <TableCell data-label="Dates">
                      {b.starts_on ? `${formatDay(b.starts_on)}${b.ends_on ? ` – ${formatDay(b.ends_on)}` : ""}` : "—"}
                    </TableCell>
                    <TableCell data-label="People" className="text-right tabular-nums">
                      {b.participants ?? 0}
                    </TableCell>
                    <TableCell data-label="Serving here" className="text-right tabular-nums">
                      {pct(b.pct_serving_here)}
                    </TableCell>
                    <TableCell data-label="Serving anywhere" className="text-right tabular-nums">
                      {pct(b.pct_serving_any)}
                    </TableCell>
                    <TableCell data-label="" className="text-right">
                      <div className="flex w-full justify-end gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1 md:flex-none"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(b.batch_id);
                          }}
                        >
                          <Users className="h-3.5 w-3.5" /> People
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Edit batch ${b.batch_number}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditing(b);
                          }}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Section>

      {current?.batch_id && (
        <Participants workspace={workspace} batch={current} ministries={ministries.data ?? []} />
      )}

      <BatchDialog
        workspace={workspace}
        batch={editing === "new" ? null : editing}
        nextNumber={nextNumber}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
      />
    </div>
  );
}

function Participants({
  workspace,
  batch,
  ministries,
}: {
  workspace: CareWorkspace;
  batch: SmtBatchReportRow;
  ministries: MinistryRef[];
}) {
  const refresh = useRefresh();
  const people = useQuery({
    queryKey: ["ministry", "smt-participants", batch.batch_id],
    queryFn: () => smtService.participants(batch.batch_id!),
  });
  const [adding, setAdding] = useState(false);
  const [preferred, setPreferred] = useState("");
  const [following, setFollowing] = useState<ParticipantView | null>(null);
  const rows = people.data ?? [];

  const run = async (work: () => Promise<void>, done: string) => {
    try {
      await work();
      toast.success(done);
      refresh();
    } catch (e) {
      const msg = errorMessage(e);
      toast.error("That did not save", {
        description: /uq_smt_participants_person/.test(msg) ? "They are already in this batch." : msg,
      });
    }
  };

  return (
    <Section
      title={`Batch ${batch.batch_number} participants`}
      icon={<Users className="h-4 w-4 text-muted-foreground" />}
      count={rows.length}
      actions={
        !adding && (
          <Button size="sm" onClick={() => setAdding(true)}>
            <UserPlus className="h-4 w-4" /> Add participant
          </Button>
        )
      }
    >
      {adding && (
        <div className="space-y-2 border-b border-row-border bg-table-head px-4 py-3 sm:px-5">
          <select
            aria-label="Preferred ministry"
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            value={preferred}
            onChange={(e) => setPreferred(e.target.value)}
          >
            <option value="">Preferred ministry: not said yet</option>
            {ministries.map((m) => (
              <option key={m.id} value={m.id}>
                Prefers {m.name}
              </option>
            ))}
          </select>
          <PersonPicker
            organizationId={workspace.organization_id}
            excludeIds={rows.map((r) => r.person_id)}
            autoFocus
            onPick={(p) => {
              setAdding(false);
              void run(
                () => smtService.addParticipant(workspace.organization_id, batch.batch_id!, p.id, preferred || null),
                `${personLabel(p)} added to batch ${batch.batch_number}`,
              );
            }}
          />
          <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
            Done
          </Button>
        </div>
      )}
      {people.error ? (
        <div className="p-4">
          <ErrorNote error={people.error} what="participants" />
        </div>
      ) : people.isLoading ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Empty>Nobody in this batch yet.</Empty>
      ) : (
        <div className="p-3 md:p-0">
          <Table className="stack-table">
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead>Preferred ministry</TableHead>
                <TableHead>Now</TableHead>
                <TableHead>As of</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => {
                const s = SERVICE_STATUS[p.service_status as ServiceStatus] ?? SERVICE_STATUS.not_yet;
                return (
                  <TableRow key={p.id}>
                    <TableCell data-label="Person" className="font-semibold text-foreground">
                      {p.person ? personLabel(p.person) : "Unknown"}
                    </TableCell>
                    <TableCell data-label="Preferred ministry">
                      <select
                        aria-label={`Preferred ministry for ${p.person ? personLabel(p.person) : "participant"}`}
                        className="h-9 w-full max-w-[220px] rounded-md border border-input bg-background px-2 text-sm"
                        value={p.preferred_ministry_id ?? ""}
                        onChange={(e) =>
                          void run(() => smtService.setPreferred(p.id, e.target.value || null), "Preferred ministry saved")
                        }
                      >
                        <option value="">Not said yet</option>
                        {ministries.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.name}
                          </option>
                        ))}
                      </select>
                    </TableCell>
                    <TableCell data-label="Now">
                      <Badge variant={s.variant}>{statusText(p, ministries)}</Badge>
                    </TableCell>
                    <TableCell data-label="As of">{formatDay(p.status_as_of)}</TableCell>
                    <TableCell data-label="" className="text-right">
                      <Button size="sm" variant="outline" className="w-full md:w-auto" onClick={() => setFollowing(p)}>
                        Follow up
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}
      <FollowUpDialog
        workspace={workspace}
        participant={following}
        ministries={ministries}
        onOpenChange={(o) => !o && setFollowing(null)}
      />
    </Section>
  );
}
