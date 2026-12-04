/**
 * Find or add: the ONE way My Ministry adds someone to anything.
 *
 * ONE PERSON = ONE RECORD (church leadership). The team searches the branch
 * directory first, by name, phone, email or household name, and picks the
 * person who is already there. Only when nothing fits do they press "Add a new
 * person", which calls church.care_add_person. That checks again with the
 * import's matcher and, on a likely duplicate, this shows the match with
 * "Use this person" or "It's someone else" (which calls again, confirmed).
 *
 * Children are never created here: a child is added under their family from
 * the household (Visitation). Merging two records is the office's job, in
 * People > Data health > Duplicates; this links there and builds nothing new.
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Home, Loader2, Search, UserPlus, X } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/shared/components/ui/input";
import { Button } from "@/shared/components/ui/button";
import { Field } from "@/shared/components/ui/field";
import { errorMessage } from "@/shared/lib/errorMessage";
import { cn } from "@/shared/lib/utils";
import { personService, type NewPerson } from "../services/personService";
import { duplicateReason, parseDuplicateError } from "../utils/duplicate";
import type { HouseholdLite, PersonLite } from "../types";
import { personLabel } from "../utils/person";

export { personLabel };

function useDebounced(value: string, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

interface PersonPickerProps {
  organizationId: string;
  onPick: (person: PersonLite) => void;
  /** Offer whole households too (Visitation targets). */
  onPickHousehold?: (household: HouseholdLite) => void;
  /** Already on the list: shown, but not pickable. */
  excludeIds?: readonly string[];
  /** Hide "Add a new person" (e.g. choosing a visitor from the team). */
  allowAdd?: boolean;
  placeholder?: string;
  autoFocus?: boolean;
}

const EMPTY_NEW: Record<keyof NewPerson, string> = {
  first_name: "",
  last_name: "",
  middle_name: "",
  preferred_name: "",
  email: "",
  phone: "",
  birth_year: "",
  birth_month: "",
  gender: "",
};

export function PersonPicker({
  organizationId,
  onPick,
  onPickHousehold,
  excludeIds = [],
  allowAdd = true,
  placeholder = "Search by name, phone, email or family",
  autoFocus,
}: PersonPickerProps) {
  const [query, setQuery] = useState("");
  const debounced = useDebounced(query);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState(EMPTY_NEW);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [match, setMatch] = useState<{ person: PersonLite; reason: string } | null>(null);

  const search = useQuery({
    queryKey: ["ministry", "person-search", organizationId, debounced.trim().toLowerCase()],
    queryFn: () => personService.search(organizationId, debounced),
    enabled: debounced.trim().length >= 2,
    staleTime: 30_000,
  });

  const excluded = new Set(excludeIds);
  const people = search.data?.people ?? [];
  const households = onPickHousehold ? (search.data?.households ?? []) : [];
  const searched = debounced.trim().length >= 2 && !search.isLoading;

  const startAdding = () => {
    const parts = query.trim().split(/\s+/);
    setDraft({
      ...EMPTY_NEW,
      first_name: /\d|@/.test(query) ? "" : (parts[0] ?? ""),
      last_name: /\d|@/.test(query) ? "" : parts.slice(1).join(" "),
      email: query.includes("@") ? query.trim() : "",
      phone: /^\+?[\d\s().-]{7,}$/.test(query.trim()) ? query.trim() : "",
    });
    setError(null);
    setMatch(null);
    setAdding(true);
  };

  const toPayload = (): NewPerson => ({
    first_name: draft.first_name,
    last_name: draft.last_name,
    email: draft.email || undefined,
    phone: draft.phone || undefined,
    birth_year: draft.birth_year ? Number(draft.birth_year) : undefined,
    gender: draft.gender || undefined,
  });

  const save = async (confirmedNew: boolean) => {
    setError(null);
    if (!draft.first_name.trim() || !draft.last_name.trim()) {
      setError("A first and last name are both needed.");
      return;
    }
    if (draft.birth_year && !/^(19|20)\d{2}$/.test(draft.birth_year)) {
      setError("Birth year should be four digits, like 1998.");
      return;
    }
    setSaving(true);
    try {
      const id = await personService.add(organizationId, toPayload(), confirmedNew);
      const person = (await personService.person(id)) ?? {
        id,
        first_name: draft.first_name.trim(),
        last_name: draft.last_name.trim(),
        preferred_name: null,
        email: draft.email || null,
        phone: draft.phone || null,
        is_child: false,
        birth_year: draft.birth_year ? Number(draft.birth_year) : null,
      };
      setAdding(false);
      setMatch(null);
      setQuery("");
      onPick(person);
    } catch (e) {
      const dup = parseDuplicateError(e);
      if (dup) {
        const existing = await personService.person(dup.personId).catch(() => null);
        if (existing) {
          setMatch({ person: existing, reason: duplicateReason(dup.reason) });
        } else {
          setError(
            `${duplicateReason(dup.reason)}: someone like this is already in the directory, but you cannot see their record. Ask the church office.`,
          );
        }
      } else if (/invalid_email/.test(errorMessage(e))) {
        setError("That email address is not valid.");
      } else {
        setError(errorMessage(e));
      }
    } finally {
      setSaving(false);
    }
  };

  const set = (k: keyof NewPerson, v: string) => setDraft((d) => ({ ...d, [k]: v }));

  if (adding) {
    return (
      <div className="space-y-3 rounded-lg border bg-table-head p-3">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold text-foreground">Add a new person</p>
          <Button variant="ghost" size="sm" onClick={() => setAdding(false)} aria-label="Back to search">
            <X className="h-4 w-4" />
          </Button>
        </div>

        {match ? (
          <div className="space-y-3 rounded-lg border border-warn/40 bg-warn-bg p-3" role="alert">
            <p className="flex items-start gap-2 text-sm text-foreground">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" />
              <span>
                <strong>{personLabel(match.person)}</strong> is already in the directory ({match.reason}
                {match.person.household_name ? `, ${match.person.household_name}` : ""}). Is this the same
                person?
              </span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={() => {
                  const p = match.person;
                  setAdding(false);
                  setMatch(null);
                  setQuery("");
                  onPick(p);
                }}
              >
                Use this person
              </Button>
              <Button size="sm" variant="outline" disabled={saving} onClick={() => void save(true)}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                It&rsquo;s someone else
              </Button>
            </div>
          </div>
        ) : (
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              void save(false);
            }}
          >
            <Field id="pp-first" label="First name">
              <Input id="pp-first" value={draft.first_name} onChange={(e) => set("first_name", e.target.value)} autoFocus />
            </Field>
            <Field id="pp-last" label="Last name">
              <Input id="pp-last" value={draft.last_name} onChange={(e) => set("last_name", e.target.value)} />
            </Field>
            <Field id="pp-phone" label="Phone (optional)">
              <Input id="pp-phone" inputMode="tel" value={draft.phone} onChange={(e) => set("phone", e.target.value)} />
            </Field>
            <Field id="pp-email" label="Email (optional)">
              <Input id="pp-email" type="email" value={draft.email} onChange={(e) => set("email", e.target.value)} />
            </Field>
            <Field id="pp-year" label="Birth year (optional)">
              <Input
                id="pp-year"
                inputMode="numeric"
                maxLength={4}
                value={draft.birth_year}
                onChange={(e) => set("birth_year", e.target.value.replace(/\D/g, ""))}
              />
            </Field>
            <Field id="pp-gender" label="Gender (optional)">
              <select
                id="pp-gender"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                value={draft.gender}
                onChange={(e) => set("gender", e.target.value)}
              >
                <option value="">Not recorded</option>
                <option value="male">Male</option>
                <option value="female">Female</option>
              </select>
            </Field>
            <p className="text-xs text-muted-foreground sm:col-span-2">
              Adults and youth only. A child is added under their family, from the household on the
              Visitation board.
            </p>
            <div className="flex justify-end sm:col-span-2">
              <Button type="submit" size="sm" disabled={saving}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Add person
              </Button>
            </div>
          </form>
        )}
        {error && <p className="text-sm text-bad">{error}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 rounded-md border border-input bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
        <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          placeholder={placeholder}
          aria-label="Search the directory"
          value={query}
          autoFocus={autoFocus}
          onChange={(e) => setQuery(e.target.value)}
        />
        {search.isFetching && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
      </label>

      {search.isError && <p className="text-sm text-bad">{errorMessage(search.error)}</p>}

      {(people.length > 0 || households.length > 0) && (
        <ul className="max-h-72 divide-y overflow-y-auto rounded-md border" aria-label="Search results">
          {households.map((h) => (
            <li key={`h-${h.id}`}>
              <button
                type="button"
                className="flex w-full items-start gap-3 px-3 py-2.5 text-left hover:bg-muted/60"
                onClick={() => {
                  setQuery("");
                  onPickHousehold?.(h);
                }}
              >
                <Home className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold text-foreground">{h.name}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    Whole household · {h.members.map((m) => m.preferred_name || m.first_name).join(", ") || "no one listed"}
                    {h.city ? ` · ${h.city}` : ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {people.map((p) => {
            const taken = excluded.has(p.id);
            return (
              <li key={p.id}>
                <button
                  type="button"
                  disabled={taken}
                  className={cn(
                    "flex w-full items-start gap-3 px-3 py-2.5 text-left",
                    taken ? "cursor-default opacity-60" : "hover:bg-muted/60",
                  )}
                  onClick={() => {
                    setQuery("");
                    onPick(p);
                  }}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-tint text-[11px] font-bold text-[hsl(var(--primary-hover))]">
                    {(p.first_name[0] ?? "") + (p.last_name[0] ?? "")}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-foreground">
                      {personLabel(p)}
                      {p.is_child && <span className="ml-1.5 text-xs font-normal text-muted-foreground">child</span>}
                      {taken && <span className="ml-1.5 text-xs font-normal text-muted-foreground">already added</span>}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {[p.household_name, p.phone, p.email].filter(Boolean).join(" · ") || "No household or contact on file"}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {searched && people.length === 0 && households.length === 0 && !search.isError && (
        <p className="px-1 text-sm text-muted-foreground">Nobody in the directory matches &ldquo;{debounced.trim()}&rdquo;.</p>
      )}

      {allowAdd && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <p className="text-xs text-muted-foreground">
            Search first: one person, one record.{" "}
            <Link to="/members" className="underline underline-offset-2">
              Duplicates are merged by the office
            </Link>
            .
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={debounced.trim().length < 2 || search.isLoading}
            onClick={startAdding}
          >
            <UserPlus className="h-4 w-4" />
            Add a new person
          </Button>
        </div>
      )}
    </div>
  );
}
