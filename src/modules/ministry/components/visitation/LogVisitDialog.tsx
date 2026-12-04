/**
 * Log a visit: one call to church.log_visit saves the visit, who went, an
 * optional prayer request, and closes the assignment it answers (the one
 * named, or every open one for that person / household in this ministry).
 */
import { useState } from "react";
import { Loader2, Lock } from "lucide-react";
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
import { Switch } from "@/shared/components/ui/switch";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Field } from "@/shared/components/ui/field";
import { Label } from "@/shared/components/ui/label";
import { errorMessage } from "@/shared/lib/errorMessage";
import { visitationService } from "../../services/visitationService";
import { useMe, useRefresh } from "../../hooks/useMinistryData";
import { VISIT_TYPE_LABELS } from "../../utils/labels";
import { today } from "../../utils/visitWindow";
import { TargetField, VisitorsField, targetIds, type TargetRef } from "./fields";
import type { CareWorkspace, PersonLite, VisitType } from "../../types";

const selectClass = "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

export interface LogVisitDialogProps {
  workspace: CareWorkspace;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target?: TargetRef | null;
  /** When logging against an assignment: it is closed by this visit. */
  assignmentId?: string | null;
  visitors?: PersonLite[];
}

export function LogVisitDialog(props: LogVisitDialogProps) {
  return props.open ? <LogVisitForm {...props} /> : null;
}

function LogVisitForm({ workspace, open, onOpenChange, target: initialTarget, assignmentId, visitors: initialVisitors }: LogVisitDialogProps) {
  const me = useMe(workspace.organization_id);
  const refresh = useRefresh();
  const [target, setTarget] = useState<TargetRef | null>(initialTarget ?? null);
  const [visitedOn, setVisitedOn] = useState(today());
  const [type, setType] = useState<VisitType>("home");
  const [visitors, setVisitors] = useState<PersonLite[] | null>(initialVisitors ?? null);
  const [notes, setNotes] = useState("");
  const [followUp, setFollowUp] = useState(false);
  const [followUpOn, setFollowUpOn] = useState("");
  const [prayer, setPrayer] = useState("");
  const [prayerPrivate, setPrayerPrivate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Default visitor: me, once my record has loaded (and only if nobody was chosen).
  const shownVisitors = visitors ?? (me.data?.person ? [me.data.person] : []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!target) return setError("Who was visited?");
    if (!visitedOn) return setError("When was the visit?");
    if (visitedOn > today()) return setError("A visit cannot be logged in the future. Make an assignment instead.");
    if (followUp && followUpOn && followUpOn < visitedOn) return setError("The follow-up date is before the visit.");
    setSaving(true);
    try {
      await visitationService.logVisit({
        organization_id: workspace.organization_id,
        ministry_id: workspace.ministry_id,
        ...targetIds(target),
        visited_on: visitedOn,
        visit_type: type,
        notes,
        follow_up_needed: followUp,
        follow_up_on: followUp && followUpOn ? followUpOn : null,
        visitor_ids: shownVisitors.map((v) => v.id),
        prayer_request: prayer,
        prayer_private: prayerPrivate,
        assignment_id: assignmentId ?? null,
        created_by_name: me.data?.name ?? "Unknown",
      });
      toast.success(`Visit to ${target.label} logged`, {
        description: assignmentId ? "The assignment is closed." : "Any open assignment for them is closed.",
      });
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
          <DialogTitle>Log a visit</DialogTitle>
          <DialogDescription>
            Notes are seen by the visitation team and pastors. A prayer request can be kept for pastors only.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <span className="text-xs font-medium">Visited</span>
            <TargetField
              organizationId={workspace.organization_id}
              value={target}
              onChange={setTarget}
              locked={!!assignmentId}
            />
          </div>
          <Field id="v-on" label="Date">
            <Input id="v-on" type="date" max={today()} value={visitedOn} onChange={(e) => setVisitedOn(e.target.value)} />
          </Field>
          <Field id="v-type" label="Kind of visit">
            <select id="v-type" className={selectClass} value={type} onChange={(e) => setType(e.target.value as VisitType)}>
              {(Object.keys(VISIT_TYPE_LABELS) as VisitType[]).map((k) => (
                <option key={k} value={k}>
                  {VISIT_TYPE_LABELS[k]}
                </option>
              ))}
            </select>
          </Field>
          <div className="space-y-1.5 sm:col-span-2">
            <span className="text-xs font-medium">Who went</span>
            <VisitorsField organizationId={workspace.organization_id} value={shownVisitors} onChange={setVisitors} />
          </div>
          <Field id="v-notes" label="Notes" className="sm:col-span-2">
            <Textarea id="v-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
          <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
            <label className="flex items-center gap-2 text-sm">
              <Checkbox checked={followUp} onCheckedChange={(c) => setFollowUp(c === true)} />
              Needs a follow-up
            </label>
            {followUp && (
              <Input
                type="date"
                aria-label="Follow up by"
                className="w-auto"
                min={visitedOn}
                value={followUpOn}
                onChange={(e) => setFollowUpOn(e.target.value)}
              />
            )}
          </div>
          <Field id="v-prayer" label="Prayer request (optional)" className="sm:col-span-2">
            <Textarea id="v-prayer" rows={2} value={prayer} onChange={(e) => setPrayer(e.target.value)} />
          </Field>
          {prayer.trim() && (
            <div className="flex items-center gap-2 sm:col-span-2">
              <Switch id="v-private" checked={prayerPrivate} onCheckedChange={setPrayerPrivate} />
              <Label htmlFor="v-private" className="flex items-center gap-1.5 text-sm font-normal">
                <Lock className="h-3.5 w-3.5" /> Private: pastors only
              </Label>
            </div>
          )}
          {error && <p className="text-sm text-bad sm:col-span-2">{error}</p>}
          <DialogFooter className="gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              Log visit
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
