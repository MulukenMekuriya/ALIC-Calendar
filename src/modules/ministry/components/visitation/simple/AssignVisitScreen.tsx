/**
 * Assign a visit, on ONE screen (a tab, inline): the person, who will go
 * (team buttons), when (three buttons), and one Assign. "Pick dates",
 * "Scheduled for" and "Note" are tucked away. A person or household that
 * already has an open assignment gets a sentence, and can still be assigned
 * (warn, don't block).
 */
import { useMemo, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { errorMessage } from "@/shared/lib/errorMessage";
import { visitationService } from "../../../services/visitationService";
import { useMe, useRefresh } from "../../../hooks/useMinistryData";
import { useAssignments, useTeam } from "../../../hooks/useVisitation";
import { describeWindow, today, windowDates } from "../../../utils/visitWindow";
import {
  QUICK_WHEN,
  QUICK_WHEN_LABELS,
  alreadyGoingSentence,
  openFor,
  quickWindow,
  toggleId,
  visitorChoices,
  type QuickWhen,
} from "../../../utils/simpleVisit";
import { targetIds, type TargetRef } from "../fields";
import { Choice, Panel, PersonQuestion, Question, SmallLink, SomeoneElse, TeamButtons, fieldClass, textareaClass } from "./bits";
import type { CareWorkspace, PersonLite } from "../../../types";

export function AssignVisitScreen({
  workspace,
  target: initialTarget,
  onDone,
}: {
  workspace: CareWorkspace;
  target: TargetRef | null;
  onDone: () => void;
}) {
  const me = useMe(workspace.organization_id);
  const team = useTeam(workspace.organization_id, workspace.ministry_id);
  const all = useAssignments(workspace.ministry_id);
  const refresh = useRefresh();

  const [target, setTarget] = useState<TargetRef | null>(initialTarget);
  const [who, setWho] = useState<string[]>([]);
  // People from outside the team, found with "Someone else?"
  const [extra, setExtra] = useState<PersonLite[]>([]);
  const [when, setWhen] = useState<QuickWhen | "dates">("this_week");
  const [from, setFrom] = useState(today());
  const [to, setTo] = useState("");
  const [more, setMore] = useState(false);
  const [scheduledOn, setScheduledOn] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The whole team (me is not added: the leader is usually sending others),
  // then anyone picked from the directory.
  const choices = useMemo(() => visitorChoices(team.data ?? [], null, extra), [team.data, extra]);

  const sentence = useMemo(
    () => (target ? alreadyGoingSentence(openFor(all.data ?? [], target), { withWhen: true }) : null),
    [all.data, target],
  );

  const win =
    when === "dates"
      ? (() => {
          const d = windowDates("between", from, to || from);
          return d ? { window_kind: "between" as const, ...d } : null;
        })()
      : quickWindow(when);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!target) return setError("Who needs the visit? Type their name above.");
    if (!win) return setError("Pick the dates: the second on or after the first.");
    setSaving(true);
    try {
      await visitationService.createAssignment(
        {
          organization_id: workspace.organization_id,
          ministry_id: workspace.ministry_id,
          ...targetIds(target),
          ...win,
          scheduled_on: scheduledOn || null,
          note: note.trim() || null,
          created_by_name: me.data?.name,
        },
        who,
      );
      toast.success(`Visit to ${target.label} assigned`);
      refresh();
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel title="Assign a visit" subtitle="Who should be visited, who will go, and when.">
      <form onSubmit={submit} className="max-w-2xl space-y-6">
        <Question label="Who needs a visit">
          <PersonQuestion organizationId={workspace.organization_id} value={target} onChange={setTarget} />
          {sentence && (
            <p className="flex items-start gap-2 rounded-lg border border-warn/40 bg-warn-bg px-3 py-2 text-sm" role="status">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden />
              <span>{sentence} You can still assign another visit.</span>
            </p>
          )}
        </Question>

        <Question label="Who will go" hint="Tap one or more names.">
          <TeamButtons
            people={choices}
            selected={who}
            onToggle={(id) => setWho((w) => toggleId(w, id))}
            loading={team.isLoading}
            meId={me.data?.person?.id}
          />
          <SomeoneElse
            organizationId={workspace.organization_id}
            excludeIds={choices.map((p) => p.id)}
            onPick={(p) => {
              setExtra((x) => (x.some((y) => y.id === p.id) ? x : [...x, p]));
              setWho((w) => (w.includes(p.id) ? w : [...w, p.id]));
            }}
          />
        </Question>

        <Question label="When">
          <div className="flex flex-wrap gap-2">
            {QUICK_WHEN.map((q) => (
              <Choice key={q} selected={when === q} onClick={() => setWhen(q)}>
                {QUICK_WHEN_LABELS[q]}
              </Choice>
            ))}
          </div>
          {when === "dates" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1">
                <span className="block text-xs font-medium">From</span>
                <input type="date" className={fieldClass} value={from} onChange={(e) => setFrom(e.target.value)} />
              </label>
              <label className="space-y-1">
                <span className="block text-xs font-medium">To</span>
                <input type="date" className={fieldClass} min={from} value={to} onChange={(e) => setTo(e.target.value)} />
              </label>
            </div>
          ) : (
            <SmallLink onClick={() => setWhen("dates")}>Pick dates</SmallLink>
          )}
          {win && (
            <p className="text-sm text-muted-foreground">{describeWindow(win.window_kind, win.window_start, win.window_end)}</p>
          )}
        </Question>

        <div className="space-y-3">
          <SmallLink onClick={() => setMore((m) => !m)} expanded={more}>
            {more ? "Fewer options" : "More options"}
          </SmallLink>
          {more && (
            <div className="grid gap-3 rounded-lg border bg-table-head p-3 sm:grid-cols-2">
              <label className="block space-y-1">
                <span className="block text-xs font-medium">Scheduled for (optional)</span>
                <input type="date" className={fieldClass} value={scheduledOn} onChange={(e) => setScheduledOn(e.target.value)} />
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="block text-xs font-medium">Note (optional)</span>
                <textarea rows={2} className={textareaClass} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
            </div>
          )}
        </div>

        {error && (
          <p className="text-sm font-medium text-bad" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" disabled={saving} className="h-12 w-full px-8 sm:w-auto">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Assign
        </Button>
      </form>
    </Panel>
  );
}
