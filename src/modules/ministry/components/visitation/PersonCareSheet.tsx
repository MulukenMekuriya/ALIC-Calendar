/**
 * One person, from the visitation team's side: their visits, and their record
 * kept up to date (Mulu, 2 Dec, Q8).
 *
 * The edits use the EXISTING forms and functions: MemberDetailsDialog
 * (church.update_person_details), the family's HouseholdDialog
 * (church.update_my_household) and ChildDialog in add mode
 * (church.add_child_to_household, no medical fields). The database widened
 * those functions for the team and writes every change to people_history /
 * household_history, which the "Change history" list reads back.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ClipboardPlus, History, Home, Pencil, Phone, Mail, UserPlus, NotebookPen } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/shared/components/ui/sheet";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { MemberDetailsDialog } from "@/modules/members/components/MemberDetailsDialog";
import { HouseholdDialog } from "@/modules/portal/components/HouseholdDialog";
import { ChildDialog } from "@/modules/portal/components/ChildDialog";
import { personService } from "../../services/personService";
import { useChangeHistory, useVisits } from "../../hooks/useVisitation";
import { useRefresh } from "../../hooks/useMinistryData";
import { VISIT_TYPE_LABELS, formatDay } from "../../utils/labels";
import { personLabel } from "../../utils/person";
import { Loading } from "../common";
import type { TargetRef } from "./fields";
import type { CareWorkspace, VisitType } from "../../types";

interface Props {
  workspace: CareWorkspace;
  personId: string | null;
  onOpenChange: (open: boolean) => void;
  onAssign: (t: TargetRef) => void;
  onLogVisit: (t: TargetRef) => void;
}

const FIELD_NAMES: Record<string, string> = {
  first_name: "First name",
  last_name: "Last name",
  middle_name: "Middle name",
  preferred_name: "Preferred name",
  phone: "Phone",
  email: "Email",
  primary_phone: "Phone",
  address_line1: "Address",
  address_line2: "Address line 2",
  postal_code: "ZIP",
  membership_status_id: "Status",
};

export function PersonCareSheet({ workspace, personId, onOpenChange, onAssign, onLogVisit }: Props) {
  const refresh = useRefresh();
  const [editing, setEditing] = useState<"person" | "household" | "child" | null>(null);

  const person = useQuery({
    queryKey: ["ministry", "person-full", personId],
    queryFn: () => personService.fullPerson(personId!),
    enabled: !!personId,
  });
  const lite = useQuery({
    queryKey: ["ministry", "person-lite", personId],
    queryFn: () => personService.person(personId!),
    enabled: !!personId,
  });
  const householdId = lite.data?.household_id ?? null;
  const household = useQuery({
    queryKey: ["ministry", "household-full", householdId],
    queryFn: () => personService.fullHousehold(householdId!),
    enabled: !!householdId,
  });
  const visits = useVisits(workspace.organization_id, personId, householdId, !!personId && !lite.isLoading);
  const history = useChangeHistory(personId ?? undefined, householdId);

  const p = person.data;
  const h = household.data;
  const target: TargetRef | null = p
    ? { kind: "person", id: p.id, label: personLabel(p), householdId }
    : null;

  const closeEdit = (o: boolean) => {
    if (!o) {
      setEditing(null);
      refresh();
    }
  };

  return (
    <Sheet open={!!personId} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
        {!p ? (
          <Loading />
        ) : (
          <>
            <SheetHeader>
              <SheetTitle>{personLabel(p)}</SheetTitle>
              <SheetDescription className="flex flex-wrap items-center gap-x-3 gap-y-1">
                {p.is_child && <Badge variant="neu">Child</Badge>}
                {p.phone && (
                  <span className="flex items-center gap-1">
                    <Phone className="h-3.5 w-3.5" /> {p.phone}
                  </span>
                )}
                {p.email && (
                  <span className="flex items-center gap-1 break-all">
                    <Mail className="h-3.5 w-3.5" /> {p.email}
                  </span>
                )}
              </SheetDescription>
            </SheetHeader>

            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" onClick={() => target && onLogVisit(target)}>
                <NotebookPen className="h-4 w-4" /> Log visit
              </Button>
              <Button size="sm" variant="outline" onClick={() => target && onAssign(target)}>
                <ClipboardPlus className="h-4 w-4" /> Assign
              </Button>
              <Button size="sm" variant="outline" onClick={() => setEditing("person")}>
                <Pencil className="h-4 w-4" /> Edit details
              </Button>
            </div>

            <section className="mt-6 space-y-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Home className="h-4 w-4 text-muted-foreground" /> Household
              </h3>
              {householdId && h ? (
                <div className="space-y-2 rounded-lg border p-3 text-sm">
                  <p className="font-semibold text-foreground">{h.name}</p>
                  <p className="text-text-secondary">
                    {[h.address_line1, h.address_line2, [h.city, h.state].filter(Boolean).join(", "), h.postal_code]
                      .filter(Boolean)
                      .join(" · ") || "No address on file"}
                    {h.primary_phone ? ` · ${h.primary_phone}` : ""}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => setEditing("household")}>
                      <Pencil className="h-3.5 w-3.5" /> Edit household
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setEditing("child")}>
                      <UserPlus className="h-3.5 w-3.5" /> Add a child
                    </Button>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  {lite.isLoading ? "Loading…" : "Not in a household. Moving people between households stays with the church office."}
                </p>
              )}
            </section>

            <section className="mt-6 space-y-2">
              <h3 className="text-sm font-semibold">Visits</h3>
              {visits.isLoading ? (
                <Loading />
              ) : (visits.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No visits recorded.</p>
              ) : (
                <ul className="divide-y rounded-lg border">
                  {visits.data!.map((v) => (
                    <li key={v.id} className="space-y-0.5 px-3 py-2.5 text-sm">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">{formatDay(v.visited_on)}</span>
                        <Badge variant="neu">{VISIT_TYPE_LABELS[v.visit_type as VisitType] ?? v.visit_type}</Badge>
                        {v.household_id && !v.person_id && <span className="text-xs text-muted-foreground">household visit</span>}
                        {v.follow_up_needed && !v.follow_up_done_at && (
                          <Badge variant="warn">Follow up{v.follow_up_on ? ` by ${formatDay(v.follow_up_on, false)}` : ""}</Badge>
                        )}
                      </p>
                      {v.visitors.length > 0 && (
                        <p className="text-xs text-muted-foreground">By {v.visitors.map(personLabel).join(", ")}</p>
                      )}
                      {v.notes && <p className="whitespace-pre-line text-text-secondary">{v.notes}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="mt-6 space-y-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <History className="h-4 w-4 text-muted-foreground" /> Change history
              </h3>
              {history.isLoading ? (
                <Loading />
              ) : (history.data ?? []).length === 0 ? (
                <p className="text-sm text-muted-foreground">No changes recorded.</p>
              ) : (
                <ul className="divide-y rounded-lg border text-sm">
                  {history.data!.slice(0, 40).map(({ kind, row }) => (
                    <li key={row.id} className="px-3 py-2">
                      <p>
                        <span className="font-medium">
                          {kind === "household" ? "Household · " : ""}
                          {row.field_name ? (FIELD_NAMES[row.field_name] ?? row.field_name.replace(/_/g, " ")) : row.action.replace(/_/g, " ")}
                        </span>
                        {row.field_name && (
                          <span className="text-text-secondary">
                            {": "}
                            <span className="line-through">{row.old_value || "empty"}</span> → {row.new_value || "empty"}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDay(row.created_at.slice(0, 10))} · {row.actor_name}
                        {row.notes ? ` · ${row.notes}` : ""}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <MemberDetailsDialog
              member={p}
              open={editing === "person"}
              onOpenChange={closeEdit}
              canAdmin={false}
              organizationId={workspace.organization_id}
            />
            {h && (
              <HouseholdDialog
                household={{
                  household_id: h.id,
                  organization_id: h.organization_id,
                  name: h.name,
                  address_line1: h.address_line1,
                  address_line2: h.address_line2,
                  city: h.city,
                  state: h.state,
                  postal_code: h.postal_code,
                  primary_phone: h.primary_phone,
                  i_can_edit: true,
                }}
                open={editing === "household"}
                onOpenChange={closeEdit}
              />
            )}
            {h && (
              <ChildDialog
                child={null}
                householdId={h.id}
                organizationId={workspace.organization_id}
                open={editing === "child"}
                onOpenChange={closeEdit}
                byTeam
              />
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
