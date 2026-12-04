/**
 * Who needs a visit (the default tab): a plain list, longest wait first, in
 * plain words ("Never visited", "Not visited in 8 months"). Each line has
 * Assign and Visited, which open those tabs prefilled. An open assignment is
 * a sentence ("Tsion is already going."), not a badge. Children stay hidden.
 */
import { useMemo, useState } from "react";
import { Home, Search, User } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { useAssignments, useCoverage } from "../../../hooks/useVisitation";
import { alreadyGoingSentence, matchesNeedsVisit, needsVisitList, openFor, waitLabel, type NeedsVisitEntry } from "../../../utils/simpleVisit";
import { Empty, ErrorNote, Loading, Section } from "../../common";
import type { TargetRef } from "../fields";
import type { AssignmentView, CareWorkspace } from "../../../types";
import { cn } from "@/shared/lib/utils";

const PAGE = 25;

const entryTarget = (e: NeedsVisitEntry): TargetRef => ({
  kind: e.kind,
  id: e.id,
  label: e.label,
  householdId: e.householdId,
  memberIds: e.memberIds,
});

export function NeedsVisitList({
  workspace,
  onAssign,
  onVisited,
}: {
  workspace: CareWorkspace;
  onAssign: (t: TargetRef) => void;
  onVisited: (t: TargetRef) => void;
}) {
  const coverage = useCoverage(workspace.organization_id);
  const assignments = useAssignments(workspace.ministry_id);
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE);

  const all = useMemo(() => needsVisitList(coverage.data ?? []), [coverage.data]);
  const list = useMemo(() => all.filter((e) => matchesNeedsVisit(e, search)), [all, search]);

  return (
    <Section
      title="Who needs a visit"
      count={coverage.isLoading ? undefined : list.length.toLocaleString("en-US")}
      actions={<span className="text-sm text-muted-foreground">Longest wait first</span>}
    >
      <div className="border-b border-row-border px-4 py-3 sm:px-5">
        <label className="flex items-center gap-2 rounded-md border border-input bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            placeholder="Find a name"
            aria-label="Find a name"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setShown(PAGE);
            }}
          />
        </label>
      </div>

      {coverage.error ? (
        <div className="p-4">
          <ErrorNote error={coverage.error} what="the list" />
        </div>
      ) : coverage.isLoading ? (
        <Loading />
      ) : list.length === 0 ? (
        <Empty>Nobody matches that name.</Empty>
      ) : (
        <>
          <ul className="divide-y divide-row-border" aria-label="People who need a visit">
            {list.slice(0, shown).map((e) => (
              <NeedsVisitRow
                key={e.key}
                entry={e}
                assignments={assignments.data ?? []}
                onAssign={() => onAssign(entryTarget(e))}
                onVisited={() => onVisited(entryTarget(e))}
              />
            ))}
          </ul>
          {list.length > shown && (
            <div className="flex justify-center py-3">
              <Button variant="outline" className="h-11" onClick={() => setShown((s) => s + PAGE)}>
                Show more ({list.length - shown} more)
              </Button>
            </div>
          )}
        </>
      )}
    </Section>
  );
}

function NeedsVisitRow({
  entry,
  assignments,
  onAssign,
  onVisited,
}: {
  entry: NeedsVisitEntry;
  assignments: AssignmentView[];
  onAssign: () => void;
  onVisited: () => void;
}) {
  const sentence = alreadyGoingSentence(openFor(assignments, entry));
  const Icon = entry.kind === "household" ? Home : User;
  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 font-semibold text-foreground">
          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="truncate">{entry.label}</span>
          {entry.kind === "household" && entry.names.length > 0 && (
            <span className="truncate text-sm font-normal text-muted-foreground">· {entry.names.join(", ")}</span>
          )}
        </p>
        <p className={cn("text-sm", entry.lastVisitedOn ? "text-text-secondary" : "font-medium text-warn")}>
          {waitLabel(entry.lastVisitedOn)}
        </p>
        {sentence && <p className="text-sm text-[hsl(var(--primary-hover))]">{sentence}</p>}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:w-56">
        <Button variant="outline" className="h-11" onClick={onAssign}>
          Assign
        </Button>
        <Button className="h-11" onClick={onVisited}>
          Visited
        </Button>
      </div>
    </li>
  );
}
