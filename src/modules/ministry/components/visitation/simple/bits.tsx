/**
 * Building blocks of Simple Visitation: plain, few choices, in the app's
 * usual type sizes and cards. Buttons are 44px tall (h-11): easy to tap.
 */
import { useState, type ReactNode } from "react";
import { Check, Home, User } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { PersonPicker } from "../../PersonPicker";
import { householdTarget, personTarget, type TargetRef } from "../fields";
import { personLabel } from "../../../utils/person";
import type { PersonLite } from "../../../types";

/** A tab's body: the usual card with a header row. */
export function Panel({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border bg-card shadow-xs" aria-label={title}>
      <div className="border-b border-row-border px-4 py-3 sm:px-5">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      <div className="px-4 py-4 sm:px-5">{children}</div>
    </section>
  );
}

/** One question of a form: a label, then its answer. */
export function Question({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-semibold text-foreground">{label}</legend>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      {children}
    </fieldset>
  );
}

/** A toggle button: one of a few choices, or one of many (aria-pressed). */
export function Choice({
  selected,
  onClick,
  children,
  className,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "inline-flex h-11 min-w-0 items-center justify-center gap-2 rounded-lg border px-4 text-sm font-semibold transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        selected
          ? "border-primary bg-primary text-primary-foreground"
          : "border-input bg-background text-body hover:bg-muted",
        className,
      )}
    >
      {selected && <Check className="h-4 w-4 shrink-0" aria-hidden />}
      {children}
    </button>
  );
}

/**
 * The team as name buttons (all of them, however many). Multi-select.
 * Anyone else picked with SomeoneElse below joins these buttons, selected.
 */
export function TeamButtons({
  people,
  selected,
  onToggle,
  loading,
  meId,
}: {
  people: PersonLite[];
  selected: readonly string[];
  onToggle: (id: string) => void;
  loading?: boolean;
  meId?: string | null;
}) {
  if (loading) return <p className="text-sm text-muted-foreground">Loading the team…</p>;
  if (people.length === 0)
    return (
      <p className="text-sm text-muted-foreground">
        Nobody is on the visitation team yet. The office adds team members in People.
      </p>
    );
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Visitation team">
      {people.map((p) => (
        <Choice key={p.id} selected={selected.includes(p.id)} onClick={() => onToggle(p.id)}>
          <span className="truncate">
            {personLabel(p)}
            {p.id === meId && (
              <>
                {" "}
                <span className="font-normal opacity-80">(me)</span>
              </>
            )}
          </span>
        </Choice>
      ))}
    </div>
  );
}

/**
 * "Someone else? Search the directory" (Mulu, 2 Dec): any ADULT in the branch
 * may go on a visit, not only the team. Folded away under a link, so the team
 * buttons stay the first answer. A visitor from outside the team is recorded
 * on the visit or assignment only; it gives them no access to the workspace
 * (that comes from ministry_assignments, which this never touches).
 */
export function SomeoneElse({
  organizationId,
  excludeIds,
  onPick,
}: {
  organizationId: string;
  excludeIds: readonly string[];
  onPick: (p: PersonLite) => void;
}) {
  const [open, setOpen] = useState(false);
  const [childPicked, setChildPicked] = useState(false);
  if (!open)
    return (
      <SmallLink onClick={() => setOpen(true)} expanded={false}>
        Someone else? Search the directory
      </SmallLink>
    );
  return (
    <div className="space-y-2">
      <p className="text-sm text-muted-foreground">Search for any adult in the church directory.</p>
      <PersonPicker
        organizationId={organizationId}
        allowAdd={false}
        excludeIds={excludeIds}
        placeholder="Type a name"
        onPick={(p) => {
          if (p.is_child) {
            setChildPicked(true);
            return;
          }
          setChildPicked(false);
          onPick(p);
        }}
      />
      {childPicked && (
        <p className="text-sm text-destructive" role="alert">
          Children can't be visitors. Choose an adult.
        </p>
      )}
    </div>
  );
}

/** Who the visit is for: shown when chosen, else the directory search. */
export function PersonQuestion({
  organizationId,
  value,
  onChange,
}: {
  organizationId: string;
  value: TargetRef | null;
  onChange: (t: TargetRef | null) => void;
}) {
  if (value) {
    const Icon = value.kind === "household" ? Home : User;
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-table-head px-3 py-2">
        <span className="flex min-w-0 items-center gap-2 font-semibold text-foreground">
          <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <span className="truncate">{value.label}</span>
        </span>
        <button
          type="button"
          onClick={() => onChange(null)}
          className="h-11 px-2 text-sm font-semibold text-primary underline-offset-4 hover:underline"
        >
          Someone else
        </button>
      </div>
    );
  }
  return (
    <PersonPicker
      organizationId={organizationId}
      allowAdd={false}
      onPick={(p) => onChange(personTarget(p))}
      onPickHousehold={(h) => onChange(householdTarget(h))}
      placeholder="Type a name"
    />
  );
}

/** A small text link ("Pick dates", "More options"). */
export function SmallLink({ onClick, children, expanded }: { onClick: () => void; children: ReactNode; expanded?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={expanded}
      className="h-11 text-sm font-semibold text-primary underline-offset-4 hover:underline"
    >
      {children}
    </button>
  );
}

export const fieldClass =
  "h-11 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
export const textareaClass =
  "w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
