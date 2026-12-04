/**
 * The coverage board: everyone in scope, under their household or on their
 * own, with when they were last visited and any open assignment.
 */
import { useMemo, useState } from "react";
import { AlertTriangle, ChevronRight, Home, LayoutGrid, Search, User } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Input } from "@/shared/components/ui/input";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { useCoverage } from "../../hooks/useVisitation";
import {
  NO_COVERAGE_FILTERS,
  coverageChip,
  groupCoverage,
  isDuplicate,
  lastVisitOf,
  matchesCoverage,
  type CoverageEntry,
  type CoverageFilters,
} from "../../utils/coverage";
import { VISIT_TYPE_LABELS, formatDay, householdLabel } from "../../utils/labels";
import { Empty, ErrorNote, Loading, Section } from "../common";
import type { CareWorkspace, CoverageRow, VisitType } from "../../types";
import type { TargetRef } from "./fields";

const PAGE = 30;

export interface BoardActions {
  openPerson: (row: CoverageRow) => void;
  assign: (t: TargetRef) => void;
  logVisit: (t: TargetRef) => void;
}

const personRef = (r: CoverageRow): TargetRef => ({
  kind: "person",
  id: r.person_id!,
  label: `${r.first_name} ${r.last_name}`,
  householdId: r.household_id,
});

export function CoverageBoard({ workspace, actions }: { workspace: CareWorkspace; actions: BoardActions }) {
  const { data, isLoading, error } = useCoverage(workspace.organization_id);
  const [f, setF] = useState<CoverageFilters>(NO_COVERAGE_FILTERS);
  const [shown, setShown] = useState(PAGE);
  const set = <K extends keyof CoverageFilters>(k: K, v: CoverageFilters[K]) => {
    setF((x) => ({ ...x, [k]: v }));
    setShown(PAGE);
  };

  const entries = useMemo(() => groupCoverage((data ?? []).filter((r) => matchesCoverage(r, f))), [data, f]);
  const people = entries.reduce((n, e) => n + (e.kind === "household" ? e.people.length : 1), 0);
  const dupes = (data ?? []).filter(isDuplicate).length;

  return (
    <Section
      title="Coverage board"
      icon={<LayoutGrid className="h-4 w-4 text-muted-foreground" aria-hidden />}
      count={isLoading ? undefined : `${people.toLocaleString("en-US")} people`}
    >
      <div className="grid gap-2.5 border-b border-row-border px-4 py-3 sm:grid-cols-2 sm:px-5 lg:grid-cols-[1.4fr_1fr_1fr]">
        <label className="flex items-center gap-2 rounded-md border border-input bg-background px-3">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none"
            placeholder="Name or household"
            aria-label="Search the board"
            value={f.search}
            onChange={(e) => set("search", e.target.value)}
          />
        </label>
        <Input placeholder="Area: city or ZIP" aria-label="Area" value={f.area} onChange={(e) => set("area", e.target.value)} />
        <select
          aria-label="Last visited"
          className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          value={f.notVisitedMonths ?? ""}
          onChange={(e) => set("notVisitedMonths", e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">Any last visit</option>
          {[3, 6, 12, 24].map((m) => (
            <option key={m} value={m}>
              Not visited in {m} months
            </option>
          ))}
        </select>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm sm:col-span-2 lg:col-span-3">
          <label className="flex items-center gap-2">
            <Checkbox checked={f.overdueOnly} onCheckedChange={(c) => set("overdueOnly", c === true)} /> Overdue
          </label>
          <label className="flex items-center gap-2">
            <Checkbox checked={f.openOnly} onCheckedChange={(c) => set("openOnly", c === true)} /> Has an open assignment
          </label>
          <label className="flex items-center gap-2">
            <Checkbox checked={!f.hideChildren} onCheckedChange={(c) => set("hideChildren", c !== true)} /> Show children
          </label>
          {dupes > 0 && (
            <span className="flex items-center gap-1.5 text-bad">
              <AlertTriangle className="h-4 w-4" /> {dupes} with more than one open assignment
            </span>
          )}
        </div>
      </div>

      {error ? (
        <div className="p-4">
          <ErrorNote error={error} what="the coverage board" />
        </div>
      ) : isLoading ? (
        <Loading />
      ) : entries.length === 0 ? (
        <Empty>Nobody matches these filters.</Empty>
      ) : (
        <>
          <ul className="divide-y divide-row-border">
            {entries.slice(0, shown).map((e) => (
              <Entry key={e.key} entry={e} actions={actions} />
            ))}
          </ul>
          {entries.length > shown && (
            <div className="flex justify-center py-3">
              <Button variant="outline" size="sm" onClick={() => setShown((s) => s + PAGE)}>
                Show more ({entries.length - shown} left)
              </Button>
            </div>
          )}
        </>
      )}
    </Section>
  );
}

function Entry({ entry, actions }: { entry: CoverageEntry; actions: BoardActions }) {
  if (entry.kind === "person") {
    const t = personRef(entry.person);
    return (
      <li className="px-3 py-2.5 sm:px-5">
        <div className="flex flex-wrap items-center gap-2">
          <User className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <div className="min-w-0 flex-1">
            <PersonLine row={entry.person} onOpen={() => actions.openPerson(entry.person)} />
          </div>
          <EntryButtons onAssign={() => actions.assign(t)} onLog={() => actions.logVisit(t)} />
        </div>
      </li>
    );
  }
  const t: TargetRef = {
    kind: "household",
    id: entry.household_id,
    label: householdLabel(entry.name),
    memberIds: entry.people.map((p) => p.person_id!),
  };
  const last = lastVisitOf(entry.people);
  return (
    <li className="px-3 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-2">
        <Home className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-foreground">{householdLabel(entry.name)}</p>
          <p className="truncate text-xs text-muted-foreground">
            {[entry.city, entry.postal_code].filter(Boolean).join(" ") || "No address on file"}
            {last ? ` · last visit ${formatDay(last.last_visited_on)}` : " · never visited"}
          </p>
        </div>
        <EntryButtons onAssign={() => actions.assign(t)} onLog={() => actions.logVisit(t)} />
      </div>
      <ul className="mt-2 space-y-1 border-l-2 border-row-border pl-3 sm:ml-1.5">
        {entry.people.map((p) => (
          <li key={p.person_id}>
            <PersonLine row={p} onOpen={() => actions.openPerson(p)} compact />
          </li>
        ))}
      </ul>
    </li>
  );
}

function EntryButtons({ onAssign, onLog }: { onAssign: () => void; onLog: () => void }) {
  return (
    <div className="flex w-full gap-1.5 sm:w-auto">
      <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={onAssign}>
        Assign
      </Button>
      <Button size="sm" variant="outline" className="flex-1 sm:flex-none" onClick={onLog}>
        Log visit
      </Button>
    </div>
  );
}

function PersonLine({ row, onOpen, compact }: { row: CoverageRow; onOpen: () => void; compact?: boolean }) {
  const chip = coverageChip(row);
  const dup = isDuplicate(row);
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group flex w-full flex-wrap items-center gap-x-2 gap-y-1 rounded-md px-1 py-1 text-left hover:bg-muted/60"
    >
      <span className={compact ? "text-sm text-foreground" : "text-sm font-semibold text-foreground"}>
        {row.first_name} {row.last_name}
        {row.is_child && <span className="ml-1 text-xs text-muted-foreground">(child)</span>}
      </span>
      <Badge variant={chip.variant}>{chip.label}</Badge>
      {dup && (
        <Badge variant="bad" className="gap-1" title="Their own and their household's assignments are both open. Cancel the extra one.">
          <AlertTriangle className="h-3 w-3" /> {row.open_assignment_count} open assignments
        </Badge>
      )}
      {row.last_visited_on && (
        <span className="w-full text-xs text-muted-foreground sm:w-auto">
          {formatDay(row.last_visited_on)}
          {row.last_visit_type ? ` · ${VISIT_TYPE_LABELS[row.last_visit_type as VisitType] ?? row.last_visit_type}` : ""}
          {row.last_visited_by ? ` · by ${row.last_visited_by}` : ""}
        </span>
      )}
      <ChevronRight className="ml-auto h-4 w-4 text-muted-foreground opacity-0 group-hover:opacity-100" aria-hidden />
    </button>
  );
}
