/**
 * Form pieces shared by the Visitation dialogs: who the visit is for (a person
 * or a whole household) and who went / is going.
 */
import { Home, User, X } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { PersonPicker } from "../PersonPicker";
import { personLabel } from "../../utils/person";
import { householdLabel } from "../../utils/labels";
import type { HouseholdLite, PersonLite } from "../../types";

/** A visit / assignment / prayer request is for a person or a household. */
export interface TargetRef {
  kind: "person" | "household";
  id: string;
  label: string;
  /** For a person: their household, so the duplicate check can look there too. */
  householdId?: string | null;
  /** For a household: its people, for the same reason. */
  memberIds?: string[];
}

export const personTarget = (p: PersonLite): TargetRef => ({
  kind: "person",
  id: p.id,
  label: personLabel(p),
  householdId: p.household_id ?? null,
});

export const householdTarget = (h: HouseholdLite): TargetRef => ({
  kind: "household",
  id: h.id,
  label: householdLabel(h.name),
  memberIds: h.members.map((m) => m.id),
});

export const targetIds = (t: TargetRef) =>
  t.kind === "person" ? { person_id: t.id, household_id: null } : { person_id: null, household_id: t.id };

export function TargetField({
  organizationId,
  value,
  onChange,
  locked,
}: {
  organizationId: string;
  value: TargetRef | null;
  onChange: (t: TargetRef | null) => void;
  locked?: boolean;
}) {
  if (value) {
    const Icon = value.kind === "household" ? Home : User;
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border bg-table-head px-3 py-2">
        <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="truncate">{value.label}</span>
        </span>
        {!locked && (
          <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)} aria-label="Choose someone else">
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
    );
  }
  return (
    <PersonPicker
      organizationId={organizationId}
      onPick={(p) => onChange(personTarget(p))}
      onPickHousehold={(h) => onChange(householdTarget(h))}
      placeholder="Find a person or a family"
    />
  );
}

export function VisitorsField({
  organizationId,
  value,
  onChange,
}: {
  organizationId: string;
  value: PersonLite[];
  onChange: (people: PersonLite[]) => void;
}) {
  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Visitors">
          {value.map((p) => (
            <li
              key={p.id}
              className="flex items-center gap-1 rounded-full bg-tint py-0.5 pl-2.5 pr-1 text-xs font-semibold text-[hsl(var(--primary-hover))]"
            >
              {personLabel(p)}
              <button
                type="button"
                className="rounded-full p-0.5 hover:bg-white/60"
                aria-label={`Remove ${personLabel(p)}`}
                onClick={() => onChange(value.filter((v) => v.id !== p.id))}
              >
                <X className="h-3 w-3" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <PersonPicker
        organizationId={organizationId}
        allowAdd={false}
        excludeIds={value.map((v) => v.id)}
        onPick={(p) => onChange([...value, p])}
        placeholder="Add a visitor from the team"
      />
    </div>
  );
}
