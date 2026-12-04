/**
 * The Impact summary at the top of every workspace, from
 * church.ministry_impact(). Each number is counted through the caller's own
 * RLS, so nobody sees a count they could not have listed.
 */
import { Loader2 } from "lucide-react";
import { useImpact } from "../hooks/useMinistryData";
import type { CareType, MinistryImpact } from "../types";
import { ROSTER_STATUS_LABELS, ROSTER_STATUSES, pct } from "../utils/labels";
import { StatTile, n } from "./common";

interface Tile {
  label: string;
  value: string;
  hint?: string;
  tone?: "warn" | "bad" | "ok";
}

/** Pure: which tiles a care type shows. Exported for the tests. */
export function impactTiles(type: CareType, i: MinistryImpact): Tile[] {
  switch (type) {
    case "visitation":
      return [
        { label: "Visits this month", value: n(i.visits_this_month) },
        {
          label: "Coverage",
          value: pct(i.coverage_pct),
          hint: `${n(i.visited_recently)} of ${n(i.people_in_scope)} visited in ${i.coverage_months ?? 12} months`,
        },
        {
          label: "Follow-ups due",
          value: n(i.follow_ups_due),
          tone: (i.follow_ups_due ?? 0) > 0 ? "warn" : undefined,
          hint: (i.follow_ups_due ?? 0) > 0 ? "Due today or earlier" : "Nothing waiting",
        },
        {
          label: "Open assignments",
          value: n(i.open_assignments),
          tone: (i.overdue_assignments ?? 0) > 0 ? "bad" : undefined,
          hint: `${n(i.overdue_assignments)} overdue`,
        },
      ];
    case "home_cell":
      return [
        { label: "Groups", value: n(i.groups?.length ?? 0), hint: "Home cells and Bible studies in the branch" },
        { label: "People in groups", value: n(i.people_in_groups) },
        {
          label: "Adults in no group",
          value: n(i.adults_not_in_any_group),
          tone: (i.adults_not_in_any_group ?? 0) > 0 ? "warn" : undefined,
        },
      ];
    case "youth":
    case "true_vine": {
      const by = i.by_status ?? {};
      const breakdown = ROSTER_STATUSES.filter((s) => (by[s] ?? 0) > 0)
        .map((s) => `${by[s]} ${ROSTER_STATUS_LABELS[s].toLowerCase()}`)
        .join(" · ");
      return [
        { label: "Headcount", value: n(i.headcount), hint: breakdown || "Nobody on the roster yet" },
        { label: "Joined this month", value: n(i.joined_this_month) },
        { label: type === "youth" ? "Classes" : "Groups", value: n(i.groups?.length ?? 0) },
        {
          label: type === "youth" ? "Not in a class" : "Not in a group",
          value: n(i.not_in_any_group),
          tone: (i.not_in_any_group ?? 0) > 0 ? "warn" : undefined,
        },
      ];
    }
    case "smt":
      return [
        { label: "Batches", value: n(i.batches?.length ?? 0) },
        { label: "Participants", value: n(i.participants) },
        { label: "Serving now", value: pct(i.pct_serving_any), hint: "Here or in another church" },
      ];
  }
}

export function ImpactRow({ ministryId, careType }: { ministryId: string; careType: CareType }) {
  const { data, isLoading, isError } = useImpact(ministryId);
  if (isError) return null;
  const tiles = data ? impactTiles(careType, data) : [];
  return (
    <div
      aria-label="Impact"
      className={
        tiles.length === 3
          ? "grid grid-cols-2 gap-3 sm:grid-cols-3"
          : "grid grid-cols-2 gap-3 lg:grid-cols-4"
      }
    >
      {isLoading ? (
        <div className="col-span-full flex items-center gap-2 rounded-xl border bg-card px-4 py-5 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Counting…
        </div>
      ) : (
        tiles.map((t) => <StatTile key={t.label} {...t} />)
      )}
    </div>
  );
}
