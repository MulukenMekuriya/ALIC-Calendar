/**
 * New assignment, or change one: who visits whom, and when.
 *
 * The window is a day, two dates, a week or a month; an optional scheduled
 * date says when it is actually booked. Assigning and reassigning visitors is
 * the same list. When the person or household already has an open
 * assignment, this warns (Mulu, 2 Dec: warn, don't block).
 */
import { useMemo, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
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
import { Field } from "@/shared/components/ui/field";
import { errorMessage } from "@/shared/lib/errorMessage";
import { visitationService } from "../../services/visitationService";
import { useMe, useRefresh } from "../../hooks/useMinistryData";
import { useAssignments } from "../../hooks/useVisitation";
import { WINDOW_KIND_LABELS } from "../../utils/labels";
import { addDays, describeWindow, today, windowDates } from "../../utils/visitWindow";
import { openAssignmentsFor } from "../../utils/coverage";
import { TargetField, VisitorsField, targetIds, type TargetRef } from "./fields";
import type { AssignmentView, CareWorkspace, PersonLite, WindowKind } from "../../types";

const selectClass = "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

export interface AssignmentDialogProps {
  workspace: CareWorkspace;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Edit this one; otherwise a new assignment. */
  assignment?: AssignmentView | null;
  target?: TargetRef | null;
}

export function AssignmentDialog(props: AssignmentDialogProps) {
  return props.open ? <AssignmentForm key={props.assignment?.id ?? "new"} {...props} /> : null;
}

function AssignmentForm({ workspace, open, onOpenChange, assignment, target: initialTarget }: AssignmentDialogProps) {
  const me = useMe(workspace.organization_id);
  const all = useAssignments(workspace.ministry_id);
  const refresh = useRefresh();
  const editing = !!assignment;

  const [target, setTarget] = useState<TargetRef | null>(
    assignment
      ? {
          kind: assignment.person_id ? "person" : "household",
          id: (assignment.person_id ?? assignment.household_id)!,
          label: assignment.target_name,
        }
      : (initialTarget ?? null),
  );
  const [kind, setKind] = useState<WindowKind>((assignment?.window_kind as WindowKind) ?? "between");
  const [start, setStart] = useState(assignment?.window_start ?? today());
  const [end, setEnd] = useState(assignment?.window_end ?? addDays(today(), 14));
  const [scheduledOn, setScheduledOn] = useState(assignment?.scheduled_on ?? "");
  const [note, setNote] = useState(assignment?.note ?? "");
  const [visitors, setVisitors] = useState<PersonLite[]>(assignment?.visitors ?? []);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const win = windowDates(kind, start, end);
  const already = useMemo(() => {
    if (!target || editing) return [];
    return openAssignmentsFor(all.data ?? [], {
      personId: target.kind === "person" ? target.id : null,
      householdId: target.kind === "household" ? target.id : (target.householdId ?? null),
      memberIds: target.memberIds,
    });
  }, [all.data, target, editing]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!target) return setError("Who should be visited?");
    if (!win) return setError(kind === "between" ? "Pick both dates, the end on or after the start." : "Pick a date.");
    setSaving(true);
    try {
      if (assignment?.id) {
        await visitationService.updateAssignment(assignment.id, {
          window_kind: kind,
          ...win,
          scheduled_on: scheduledOn || null,
          note: note.trim() || null,
        });
        await visitationService.setVisitors(
          assignment.id,
          workspace.organization_id,
          assignment.visitors.map((v) => v.id),
          visitors.map((v) => v.id),
        );
        toast.success("Assignment updated");
      } else {
        await visitationService.createAssignment(
          {
            organization_id: workspace.organization_id,
            ministry_id: workspace.ministry_id,
            ...targetIds(target),
            window_kind: kind,
            ...win,
            scheduled_on: scheduledOn || null,
            note: note.trim() || null,
            created_by_name: me.data?.name,
          },
          visitors.map((v) => v.id),
        );
        toast.success(`Visit to ${target.label} assigned`);
      }
      refresh();
      onOpenChange(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{editing ? "Change assignment" : "New assignment"}</DialogTitle>
          <DialogDescription>
            {editing ? `For ${assignment!.target_name}.` : "Who should be visited, by whom, and when."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <span className="text-xs font-medium">Visit</span>
            <TargetField organizationId={workspace.organization_id} value={target} onChange={setTarget} locked={editing} />
          </div>

          {already.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn-bg p-3 text-sm sm:col-span-2" role="alert">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
              <span>
                <strong>Already assigned.</strong>{" "}
                {already
                  .map(
                    (a) =>
                      `${a.target_name}: ${describeWindow(a.window_kind, a.window_start, a.window_end)}${
                        a.visitors.length ? ` (${a.visitors.map((v) => v.first_name).join(", ")})` : ""
                      }`,
                  )
                  .join("; ")}
                . You can still add this one.
              </span>
            </div>
          )}

          <Field id="a-kind" label="When">
            <select id="a-kind" className={selectClass} value={kind} onChange={(e) => setKind(e.target.value as WindowKind)}>
              {(Object.keys(WINDOW_KIND_LABELS) as WindowKind[]).map((k) => (
                <option key={k} value={k}>
                  {WINDOW_KIND_LABELS[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field id="a-start" label={kind === "between" ? "From" : kind === "on" ? "Day" : kind === "week" ? "Any day that week" : "Any day that month"}>
            <Input id="a-start" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          {kind === "between" && (
            <Field id="a-end" label="To">
              <Input id="a-end" type="date" min={start} value={end} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          )}
          {win && (
            <p className="self-end pb-2 text-xs text-muted-foreground sm:col-span-1">
              {describeWindow(kind, win.window_start, win.window_end)}
            </p>
          )}
          <div className="space-y-1.5 sm:col-span-2">
            <span className="text-xs font-medium">Visitors</span>
            <VisitorsField organizationId={workspace.organization_id} value={visitors} onChange={setVisitors} />
          </div>
          <Field id="a-sched" label="Scheduled for (optional)">
            <Input id="a-sched" type="date" value={scheduledOn} onChange={(e) => setScheduledOn(e.target.value)} />
          </Field>
          <Field id="a-note" label="Note (optional)" className="sm:col-span-2">
            <Textarea id="a-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
          {error && <p className="text-sm text-bad sm:col-span-2">{error}</p>}
          <DialogFooter className="gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {editing ? "Save" : "Assign"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
