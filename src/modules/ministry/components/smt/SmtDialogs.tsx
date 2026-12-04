/**
 * SMT dialogs: a batch (number, name, dates), and a follow-up with the
 * participant's follow-up history underneath it.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Badge } from "@/shared/components/ui/badge";
import { Field } from "@/shared/components/ui/field";
import { errorMessage } from "@/shared/lib/errorMessage";
import { smtService, type ParticipantView } from "../../services/smtService";
import { useMe, useRefresh } from "../../hooks/useMinistryData";
import { SERVICE_STATUS, formatDay } from "../../utils/labels";
import { today } from "../../utils/visitWindow";
import { personLabel } from "../../utils/person";
import type { CareWorkspace, MinistryRef, ServiceStatus, SmtBatchReportRow } from "../../types";

const selectClass = "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

export function BatchDialog({
  workspace,
  batch,
  nextNumber,
  open,
  onOpenChange,
}: {
  workspace: CareWorkspace;
  batch: SmtBatchReportRow | null;
  nextNumber: number;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  if (!open) return null;
  return <BatchForm key={batch?.batch_id ?? "new"} {...{ workspace, batch, nextNumber, open, onOpenChange }} />;
}

function BatchForm({
  workspace,
  batch,
  nextNumber,
  open,
  onOpenChange,
}: {
  workspace: CareWorkspace;
  batch: SmtBatchReportRow | null;
  nextNumber: number;
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const refresh = useRefresh();
  const [num, setNum] = useState(String(batch?.batch_number ?? nextNumber));
  const [name, setName] = useState(batch?.name ?? "");
  const [startsOn, setStartsOn] = useState(batch?.starts_on ?? "");
  const [endsOn, setEndsOn] = useState(batch?.ends_on ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const n = Number(num);
    if (!Number.isInteger(n) || n <= 0) return setError("The batch number is a whole number, 1 or more.");
    if (startsOn && endsOn && endsOn < startsOn) return setError("The batch ends before it starts.");
    const input = { batch_number: n, name: name.trim() || null, starts_on: startsOn || null, ends_on: endsOn || null };
    setSaving(true);
    try {
      if (batch?.batch_id) await smtService.updateBatch(batch.batch_id, input);
      else await smtService.createBatch(workspace.organization_id, workspace.ministry_id, input);
      toast.success(`Batch ${n} saved`);
      refresh();
      onOpenChange(false);
    } catch (err) {
      const msg = errorMessage(err);
      setError(/uq_smt_batches_number/.test(msg) ? `There is already a batch ${n}.` : msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{batch ? `Batch ${batch.batch_number}` : "New batch"}</DialogTitle>
          <DialogDescription>A group that went through SMT together.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Field id="b-num" label="Batch number">
            <Input id="b-num" inputMode="numeric" value={num} onChange={(e) => setNum(e.target.value.replace(/\D/g, ""))} />
          </Field>
          <Field id="b-name" label="Name (optional)">
            <Input id="b-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Spring 2026" />
          </Field>
          <Field id="b-start" label="Started">
            <Input id="b-start" type="date" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
          </Field>
          <Field id="b-end" label="Ended">
            <Input id="b-end" type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
          </Field>
          {error && <p className="text-sm text-bad sm:col-span-2">{error}</p>}
          <DialogFooter className="gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function FollowUpDialog({
  workspace,
  participant,
  ministries,
  onOpenChange,
}: {
  workspace: CareWorkspace;
  participant: ParticipantView | null;
  ministries: MinistryRef[];
  onOpenChange: (o: boolean) => void;
}) {
  if (!participant) return null;
  return <FollowUpForm key={participant.id} {...{ workspace, participant, ministries, onOpenChange }} />;
}

function FollowUpForm({
  workspace,
  participant,
  ministries,
  onOpenChange,
}: {
  workspace: CareWorkspace;
  participant: ParticipantView;
  ministries: MinistryRef[];
  onOpenChange: (o: boolean) => void;
}) {
  const me = useMe(workspace.organization_id);
  const refresh = useRefresh();
  const history = useQuery({
    queryKey: ["ministry", "smt-follow-ups", participant.id],
    queryFn: () => smtService.followUps(participant.id),
  });
  const [status, setStatus] = useState<ServiceStatus>((participant.service_status as ServiceStatus) ?? "not_yet");
  const [ministryId, setMinistryId] = useState(participant.serving_ministry_id ?? participant.preferred_ministry_id ?? "");
  const [elsewhere, setElsewhere] = useState(participant.serving_elsewhere ?? "");
  const [notes, setNotes] = useState("");
  const [on, setOn] = useState(today());
  const [next, setNext] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ministryName = (id: string | null) => ministries.find((m) => m.id === id)?.name ?? "a ministry";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (status === "serving" && !ministryId) return setError("Which ministry are they serving in?");
    if (status === "serving_elsewhere" && !elsewhere.trim()) return setError("Where are they serving?");
    if (next && next < on) return setError("The next follow-up is before this one.");
    setSaving(true);
    try {
      await smtService.recordFollowUp({
        participant_id: participant.id,
        service_status: status,
        serving_ministry_id: status === "serving" ? ministryId : null,
        serving_elsewhere: status === "serving_elsewhere" ? elsewhere.trim() : null,
        notes,
        followed_up_on: on,
        next_follow_up_on: next || null,
        created_by_name: me.data?.name ?? "Unknown",
      });
      toast.success("Follow-up recorded");
      refresh();
      onOpenChange(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Follow up: {participant.person ? personLabel(participant.person) : "participant"}</DialogTitle>
          <DialogDescription>Where are they serving now? This becomes their current status.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Field id="f-status" label="Status" className="sm:col-span-2">
            <select id="f-status" className={selectClass} value={status} onChange={(e) => setStatus(e.target.value as ServiceStatus)}>
              {(Object.keys(SERVICE_STATUS) as ServiceStatus[]).map((s) => (
                <option key={s} value={s}>
                  {SERVICE_STATUS[s].label}
                </option>
              ))}
            </select>
          </Field>
          {status === "serving" && (
            <Field id="f-min" label="In which ministry" className="sm:col-span-2">
              <select id="f-min" className={selectClass} value={ministryId} onChange={(e) => setMinistryId(e.target.value)}>
                <option value="">Choose…</option>
                {ministries.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {status === "serving_elsewhere" && (
            <Field id="f-else" label="Where" className="sm:col-span-2">
              <Input id="f-else" value={elsewhere} onChange={(e) => setElsewhere(e.target.value)} placeholder="Another church or ministry" />
            </Field>
          )}
          <Field id="f-on" label="Followed up on">
            <Input id="f-on" type="date" max={today()} value={on} onChange={(e) => setOn(e.target.value)} />
          </Field>
          <Field id="f-next" label="Next follow-up (optional)">
            <Input id="f-next" type="date" min={on} value={next} onChange={(e) => setNext(e.target.value)} />
          </Field>
          <Field id="f-notes" label="Notes" className="sm:col-span-2">
            <Textarea id="f-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          {error && <p className="text-sm text-bad sm:col-span-2">{error}</p>}
          <DialogFooter className="gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Record follow-up
            </Button>
          </DialogFooter>
        </form>

        <section className="space-y-2 border-t pt-4">
          <h3 className="text-sm font-semibold">History</h3>
          {history.isLoading ? (
            <p className="text-sm text-muted-foreground">Loading…</p>
          ) : (history.data ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">No follow-ups yet.</p>
          ) : (
            <ul className="divide-y rounded-md border text-sm">
              {history.data!.map((f) => {
                const s = SERVICE_STATUS[f.service_status as ServiceStatus];
                return (
                  <li key={f.id} className="space-y-0.5 px-3 py-2">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{formatDay(f.followed_up_on)}</span>
                      <Badge variant={s?.variant ?? "neu"}>
                        {f.service_status === "serving"
                          ? `Serving in ${ministryName(f.serving_ministry_id)}`
                          : f.service_status === "serving_elsewhere"
                            ? `Serving at ${f.serving_elsewhere}`
                            : (s?.label ?? f.service_status)}
                      </Badge>
                    </p>
                    {f.notes && <p className="text-text-secondary">{f.notes}</p>}
                    <p className="text-xs text-muted-foreground">
                      {f.created_by_name ?? ""}
                      {f.next_follow_up_on ? ` · next ${formatDay(f.next_follow_up_on)}` : ""}
                    </p>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </DialogContent>
    </Dialog>
  );
}
