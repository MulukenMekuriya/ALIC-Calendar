/**
 * I made a visit, on ONE screen (a tab, inline): the person, how (Home visit
 * / Phone call / At church), who went (me already chosen; tap teammates), the
 * date (today), any prayer request, and one Save.
 *
 * Save is the same church.log_visit as before, so it still closes the open
 * assignment(s) for that person or household in this ministry.
 *
 * "At church" is not a visit type: it is saved as 'other' with "At church" at
 * the start of the notes (howToVisit). No migration.
 */
import { useMemo, useState } from "react";
import { Loader2, Lock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { Switch } from "@/shared/components/ui/switch";
import { errorMessage } from "@/shared/lib/errorMessage";
import { visitationService } from "../../../services/visitationService";
import { useMe, useRefresh } from "../../../hooks/useMinistryData";
import { useTeam } from "../../../hooks/useVisitation";
import { today } from "../../../utils/visitWindow";
import {
  VISIT_HOWS,
  VISIT_HOW_LABELS,
  defaultWhoWent,
  howToVisit,
  prayerPayload,
  toggleId,
  visitorChoices,
  type VisitHow,
} from "../../../utils/simpleVisit";
import { targetIds, type TargetRef } from "../fields";
import { Choice, Panel, PersonQuestion, Question, SmallLink, SomeoneElse, TeamButtons, fieldClass, textareaClass } from "./bits";
import type { CareWorkspace, PersonLite } from "../../../types";

export function MadeVisitScreen({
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
  const refresh = useRefresh();

  const [target, setTarget] = useState<TargetRef | null>(initialTarget);
  const [how, setHow] = useState<VisitHow>("home");
  // null = untouched: me, once my record has loaded.
  const [who, setWho] = useState<string[] | null>(null);
  // People from outside the team, found with "Someone else?"
  const [extra, setExtra] = useState<PersonLite[]>([]);
  const [visitedOn, setVisitedOn] = useState(today());
  const [hasPrayer, setHasPrayer] = useState(false);
  const [prayer, setPrayer] = useState("");
  const [prayerPrivate, setPrayerPrivate] = useState(false);
  const [more, setMore] = useState(false);
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const myPerson = me.data?.person ?? null;
  const chosen = who ?? defaultWhoWent(myPerson);
  const choices = useMemo(() => visitorChoices(team.data ?? [], myPerson, extra), [team.data, myPerson, extra]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!target) return setError("Who did you visit? Type their name above.");
    if (!visitedOn) return setError("Which day was the visit?");
    if (visitedOn > today()) return setError("That day has not come yet. Use “Assign a visit” for a visit still to make.");
    if (chosen.length === 0) return setError("Tap who went.");
    if (hasPrayer && !prayer.trim()) return setError("Write the prayer request, or tap No.");
    setSaving(true);
    try {
      await visitationService.logVisit({
        organization_id: workspace.organization_id,
        ministry_id: workspace.ministry_id,
        ...targetIds(target),
        visited_on: visitedOn,
        ...howToVisit(how, notes),
        follow_up_needed: false,
        follow_up_on: null,
        visitor_ids: chosen,
        ...prayerPayload(hasPrayer, prayer, prayerPrivate),
        assignment_id: null,
        created_by_name: me.data?.name ?? "Unknown",
      });
      toast.success(`Visit to ${target.label} saved`, { description: "Any open assignment for them is closed." });
      refresh();
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel title="I made a visit" subtitle="Saving closes any open assignment for them.">
      <form onSubmit={submit} className="max-w-2xl space-y-6">
        <Question label="Who did you visit">
          <PersonQuestion organizationId={workspace.organization_id} value={target} onChange={setTarget} />
        </Question>

        <Question label="How">
          <div className="flex flex-wrap gap-2">
            {VISIT_HOWS.map((h) => (
              <Choice key={h} selected={how === h} onClick={() => setHow(h)}>
                {VISIT_HOW_LABELS[h]}
              </Choice>
            ))}
          </div>
        </Question>

        <Question label="Who went" hint="You are already chosen. Tap anyone who went with you.">
          <TeamButtons
            people={choices}
            selected={chosen}
            onToggle={(id) => setWho(toggleId(chosen, id))}
            loading={team.isLoading || me.isLoading}
            meId={myPerson?.id}
          />
          <SomeoneElse
            organizationId={workspace.organization_id}
            excludeIds={choices.map((p) => p.id)}
            onPick={(p) => {
              setExtra((x) => (x.some((y) => y.id === p.id) ? x : [...x, p]));
              setWho(chosen.includes(p.id) ? chosen : [...chosen, p.id]);
            }}
          />
        </Question>

        <Question label="Date">
          <input
            type="date"
            aria-label="Date of the visit"
            className={`${fieldClass} sm:w-56`}
            max={today()}
            value={visitedOn}
            onChange={(e) => setVisitedOn(e.target.value)}
          />
        </Question>

        <Question label="Any prayer request?">
          <div className="flex gap-2">
            <Choice selected={!hasPrayer} onClick={() => setHasPrayer(false)} className="w-24">
              No
            </Choice>
            <Choice selected={hasPrayer} onClick={() => setHasPrayer(true)} className="w-24">
              Yes
            </Choice>
          </div>
          {hasPrayer && (
            <div className="space-y-2">
              <textarea
                rows={3}
                aria-label="Prayer request"
                placeholder="What should we pray for?"
                className={textareaClass}
                value={prayer}
                onChange={(e) => setPrayer(e.target.value)}
                autoFocus
              />
              <label className="flex h-11 cursor-pointer items-center gap-2 text-sm">
                <Switch checked={prayerPrivate} onCheckedChange={setPrayerPrivate} aria-label="Private, pastors only" />
                <Lock className="h-4 w-4 text-muted-foreground" aria-hidden />
                <span className="font-medium">Private, pastors only</span>
              </label>
            </div>
          )}
        </Question>

        <div className="space-y-3">
          <SmallLink onClick={() => setMore((m) => !m)} expanded={more}>
            {more ? "Fewer options" : "More options"}
          </SmallLink>
          {more && (
            <label className="block space-y-1 rounded-lg border bg-table-head p-3">
              <span className="block text-xs font-medium">Notes (optional)</span>
              <textarea rows={3} className={textareaClass} value={notes} onChange={(e) => setNotes(e.target.value)} />
              <span className="block text-xs text-muted-foreground">Seen by the visitation team and pastors.</span>
            </label>
          )}
        </div>

        {error && (
          <p className="text-sm font-medium text-bad" role="alert">
            {error}
          </p>
        )}
        <Button type="submit" disabled={saving} className="h-12 w-full px-8 sm:w-auto">
          {saving && <Loader2 className="h-4 w-4 animate-spin" />}
          Save
        </Button>
      </form>
    </Panel>
  );
}
