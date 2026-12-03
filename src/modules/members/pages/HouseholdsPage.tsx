/**
 * Families — the repair screen for everything registration got once.
 *
 * Registration captures a whole family in one pass and then never lets anyone
 * touch it again. A family who register and later have a baby, or whose second
 * child was missed on the day, could only be fixed with SQL. The household
 * service and eleven hooks for this have existed since Phase 1 with no screen
 * behind them.
 *
 * Adding a child here is deliberately NOT householdService.addMember(), which
 * attaches an existing person. A child added that way would have no parent
 * relationship and no pickup authorisation, so the check-in desk would offer
 * nobody to collect them and their own mother would be refused.
 */

import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import DashboardLayout from "@/shared/components/layout/DashboardLayout";
import {
  Card,
  CardContent,
} from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Badge } from "@/shared/components/ui/badge";
import { Checkbox } from "@/shared/components/ui/checkbox";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/shared/components/ui/sheet";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  Home,
  Loader2,
  Baby,
  Plus,
  ChevronRight,
  Star,
  UserRound,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/shared/contexts/AuthContext";
import { useOrganization } from "@/shared/contexts/OrganizationContext";
import { useCapabilities } from "@/shared/hooks/useCapabilities";
import { householdService } from "../services/householdService";
import { useDirectoryFamilies, directoryKeys } from "../hooks/useDirectory";
import { FamiliesTable } from "../components/FamiliesTable";
import { useHouseholdWithMembers, useSetPrimaryContact } from "../hooks/useHouseholds";
import { useSchoolGrades } from "../hooks/useReference";
import { MONTH_NAMES } from "../types";

const NONE = "__none__";

const householdKeys = {
  summaries: (orgId: string) => ["church", "households", "summaries", orgId] as const,
};

export default function HouseholdsPage() {
  const navigate = useNavigate();
  const { isAdmin } = useAuth();
  const { currentOrganization } = useOrganization();
  const { can } = useCapabilities();
  const orgId = currentOrganization?.id;
  const canWrite = isAdmin || can("members.write");

  // ?household=<id> opens that household straight away: the Children
  // Ministry consent list links parents' names here.
  const [params, setParams] = useSearchParams();
  const [openId, setOpenId] = useState<string | null>(() => params.get("household"));
  const closeHousehold = () => {
    setOpenId(null);
    if (params.has("household")) {
      const next = new URLSearchParams(params);
      next.delete("household");
      setParams(next, { replace: true });
    }
  };

  // Every family, with its status and last check-in: the table filters,
  // sorts and exports in the browser (utils/directory).
  const {
    data: families,
    isLoading,
    isError,
    error,
    refetch,
  } = useDirectoryFamilies(orgId);

  /**
   * Children with nobody attached. Read here because this is the screen that
   * can fix them — add the parent to the family, or move the child to the
   * family the parent is really in.
   */
  const { data: strandedChildren } = useQuery({
    queryKey: ["church", "households", "children-without-an-adult", orgId ?? ""],
    queryFn: () => householdService.childrenWithoutAnAdult(orgId!),
    enabled: !!orgId,
  });

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="page-sub max-w-2xl">
            Households and who is in them
            {currentOrganization?.name ? ` at ${currentOrganization.name}` : ""}. Check-in, pick-up
            permissions and giving statements all work by household.
          </p>
          {canWrite && (
            <Button onClick={() => navigate("/members/new")}>
              <Plus className="h-4 w-4" />
              Register a household
            </Button>
          )}
        </div>

        {(strandedChildren ?? []).length > 0 && (
          <section className="overflow-hidden rounded-xl border border-[#FEDF89] bg-warn-bg">
            <div className="flex gap-2.5 px-[18px] py-3.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warn" aria-hidden />
              <div className="space-y-0.5">
                <h2 className="font-semibold text-[#93370D]">
                  {strandedChildren!.length}{" "}
                  {strandedChildren!.length === 1 ? "child has" : "children have"} no adult on file
                </h2>
                <p className="text-[13px] text-warn">
                  The check-in desk can only find them by typing the child's own name, checkout has
                  nobody to offer, and no pickup code can be texted. Add a parent to their household,
                  or move them to the household the parent is in.
                </p>
              </div>
            </div>
            {strandedChildren!.slice(0, 8).map((c) => (
              <button
                key={c.person_id}
                className="flex w-full items-center gap-3 border-t border-[#FEDF89] bg-[#FFFCF5] px-[18px] py-2.5 text-left transition-colors hover:bg-white"
                onClick={() => navigate(`/members/${c.person_id}`)}
              >
                <Baby className="h-4 w-4 shrink-0 text-warn" aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-foreground">{c.child_name}</span>
                  <span className="block truncate text-xs text-[#93370D]">
                    {c.has_household
                      ? `In "${c.household_name}", which has no adult on it`
                      : "On no household record at all"}
                    {c.added_by ? ` · added by ${c.added_by}` : ""} · {c.added_on}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-warn" aria-hidden />
              </button>
            ))}
            {strandedChildren!.length > 8 && (
              <p className="border-t border-[#FEDF89] px-[18px] py-2.5 text-xs text-[#93370D]">
                and {strandedChildren!.length - 8} more.
              </p>
            )}
          </section>
        )}

        {isLoading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : isError ? (
          /* "We could not ask" is not "there is nothing". This branch used to
             be missing, so a failed household_summaries call — most often
             not_permitted, because the RPC's permission list had drifted from
             the table's — rendered as the cheerful "No families yet" card
             while the Members page was reporting 516 households. */
          <FamiliesError error={error} onRetry={() => void refetch()} />
        ) : (families ?? []).length === 0 ? (
          <Card>
            <CardContent className="py-12 text-center space-y-2">
              <Home className="h-10 w-10 mx-auto text-muted-foreground" />
              <p className="font-semibold">No households yet</p>
              <p className="text-sm text-muted-foreground">
                Registering a household creates one. Importing a spreadsheet with a
                family column creates them too.
              </p>
            </CardContent>
          </Card>
        ) : (
          <FamiliesTable
            families={families ?? []}
            isLoading={isLoading}
            onOpen={setOpenId}
          />
        )}
      </div>

      <HouseholdSheet
        householdId={openId}
        organizationId={orgId}
        canWrite={canWrite}
        onClose={closeHousehold}
      />
    </DashboardLayout>
  );
}

/**
 * A failed load, said out loud.
 *
 * Deliberately shows the raw message. The one that actually turns up here is
 * `not_permitted` from church.household_summaries, and a reader who can see
 * that word can be told which grant they are missing; "something went wrong"
 * would have hidden a permission drift for as long as nobody thought to look
 * in the network tab.
 */
function FamiliesError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const message = error instanceof Error ? error.message : "Unknown error";
  const denied = /not_permitted|permission denied|42501/i.test(message);

  return (
    <Card className="border-destructive/30 bg-destructive/5">
      <CardContent className="py-10 text-center space-y-3">
        <AlertTriangle className="h-9 w-9 mx-auto text-destructive" />
        <p className="font-semibold">Could not load households</p>
        <p className="text-sm text-muted-foreground max-w-md mx-auto">
          {denied
            ? "Your account can read the member directory but is not permitted to list households. Ask an administrator for the Members viewer grant."
            : "The household list did not come back. This is a failure to load, not an empty church."}
        </p>
        <p className="text-xs text-muted-foreground/80 font-mono break-all max-w-md mx-auto">
          {message}
        </p>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      </CardContent>
    </Card>
  );
}

function HouseholdSheet({
  householdId,
  organizationId,
  canWrite,
  onClose,
}: {
  householdId: string | null;
  organizationId: string | undefined;
  canWrite: boolean;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data, isLoading } = useHouseholdWithMembers(householdId ?? undefined);
  const setPrimary = useSetPrimaryContact();
  const [addingChild, setAddingChild] = useState(false);

  const refresh = () => {
    if (organizationId) {
      queryClient.invalidateQueries({
        queryKey: householdKeys.summaries(organizationId),
      });
    }
    queryClient.invalidateQueries({ queryKey: ["church", "households"] });
    // The families table: counts and status move when someone joins or leaves.
    queryClient.invalidateQueries({ queryKey: directoryKeys.all });
  };

  const members = data?.members ?? [];
  const adults = members.filter((m) => !m.is_child);
  const children = members.filter((m) => m.is_child);

  return (
    <>
      <Sheet open={!!householdId} onOpenChange={(o) => !o && onClose()}>
        <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
          <SheetHeader>
            <SheetTitle>{householdLabel(adults.map((m) => m.preferred_name || m.first_name), data?.name)}</SheetTitle>
            <SheetDescription>
              {[data?.address_line1, data?.city, data?.state]
                .filter(Boolean)
                .join(", ") || "No address on file"}
            </SheetDescription>
          </SheetHeader>

          {isLoading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <div className="mt-4 space-y-5">
              <section className="space-y-2">
                <p className="text-xs font-medium uppercase text-muted-foreground">
                  Adults ({adults.length})
                </p>
                {adults.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    No adults in this household. Nobody can be authorised to
                    collect a child here.
                  </p>
                )}
                {adults.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center gap-2 rounded-md border p-2.5"
                  >
                    <UserRound className="h-4 w-4 text-muted-foreground shrink-0" />
                    <button
                      className="min-w-0 flex-1 text-left"
                      onClick={() => navigate(`/members/${m.id}`)}
                    >
                      <p className="text-sm font-medium truncate">
                        {m.first_name} {m.last_name}
                      </p>
                      {m.phone && (
                        <p className="text-xs text-muted-foreground truncate">
                          {m.phone}
                        </p>
                      )}
                    </button>
                    {m.is_primary_contact ? (
                      <Badge className="gap-1 shrink-0">
                        <Star className="h-3 w-3" />
                        Main contact
                      </Badge>
                    ) : (
                      canWrite && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="shrink-0"
                          onClick={async () => {
                            if (!householdId) return;
                            try {
                              await setPrimary.mutateAsync({
                                householdId,
                                personId: m.id,
                              });
                              toast.success("Main contact updated");
                              refresh();
                            } catch (err) {
                              toast.error(
                                err instanceof Error ? err.message : String(err)
                              );
                            }
                          }}
                        >
                          Make main
                        </Button>
                      )
                    )}
                  </div>
                ))}
              </section>

              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium uppercase text-muted-foreground">
                    Children ({children.length})
                  </p>
                  {canWrite && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setAddingChild(true)}
                    >
                      <Plus className="h-4 w-4" />
                      Add a child
                    </Button>
                  )}
                </div>
                {children.length === 0 && (
                  <p className="text-sm text-muted-foreground">
                    No children on file. A child has to be here before they can
                    be checked in to Children Ministry.
                  </p>
                )}
                {children.map((m) => (
                  <button
                    key={m.id}
                    className="flex w-full items-center gap-2 rounded-md border p-2.5 text-left hover:bg-muted/50"
                    onClick={() => navigate(`/members/${m.id}`)}
                  >
                    <Baby className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">
                        {m.first_name} {m.last_name}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {m.birth_year
                          ? `Born ${m.birth_year}`
                          : "No birth year — cannot be placed in a classroom"}
                      </p>
                    </div>
                  </button>
                ))}
              </section>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <AddChildDialog
        open={addingChild}
        householdId={householdId}
        organizationId={organizationId}
        adultCount={adults.length}
        onClose={() => setAddingChild(false)}
        onAdded={refresh}
      />
    </>
  );
}

function AddChildDialog({
  open,
  householdId,
  organizationId,
  adultCount,
  onClose,
  onAdded,
}: {
  open: boolean;
  householdId: string | null;
  organizationId: string | undefined;
  /**
   * How many adults this family record has. Everything that connects a child to
   * a grown-up — the parent relationship, the pickup authorisation — is written
   * one per adult of the family, so a family record with none produces a child
   * with nobody. The desk can then only find them by typing the child's own
   * name, and checkout has nobody to offer. Said on the dialog, because this is
   * the moment somebody is about to do it.
   */
  adultCount: number;
  onClose: () => void;
  onAdded: () => void;
}) {
  const { data: grades } = useSchoolGrades(organizationId);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    first_name: "",
    last_name: "",
    birth_year: "",
    birth_month: NONE,
    school_grade_id: NONE,
    hasMedical: false,
    allergy_severity: NONE,
    allergies: "",
    medications: "",
  });

  const reset = () =>
    setForm({
      first_name: "",
      last_name: "",
      birth_year: "",
      birth_month: NONE,
      school_grade_id: NONE,
      hasMedical: false,
      allergy_severity: NONE,
      allergies: "",
      medications: "",
    });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o) {
          reset();
          onClose();
        }
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a child</DialogTitle>
          <DialogDescription>
            They get their own member record, and every adult in this household is
            automatically made a parent and authorised to collect them.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
          {adultCount === 0 && (
            <div className="rounded-md border border-amber-400 bg-amber-50 p-3 space-y-1">
              <p className="text-sm font-medium flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                This household has no adult on it
              </p>
              <p className="text-xs text-muted-foreground">
                A child added here gets no parent and nobody authorised to
                collect them, so the check-in desk will only find them by their
                own name and checkout will have nobody to offer. Add the parent
                to this household first — or check whether the household already
                exists under the parent's name.
              </p>
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>
                First name <span className="text-destructive">*</span>
              </Label>
              <Input
                value={form.first_name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, first_name: e.target.value }))
                }
              />
            </div>
            <div className="space-y-2">
              <Label>Last name</Label>
              <Input
                value={form.last_name}
                onChange={(e) =>
                  setForm((f) => ({ ...f, last_name: e.target.value }))
                }
                placeholder="Family surname"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="space-y-2">
              <Label>
                Birth year <span className="text-destructive">*</span>
              </Label>
              <Input
                value={form.birth_year}
                onChange={(e) =>
                  setForm((f) => ({ ...f, birth_year: e.target.value }))
                }
                placeholder="2019"
              />
            </div>
            <div className="space-y-2">
              <Label>Birth month</Label>
              <Select
                value={form.birth_month}
                onValueChange={(v) => setForm((f) => ({ ...f, birth_month: v }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Not given" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Not given</SelectItem>
                  {MONTH_NAMES.map((m, i) => (
                    <SelectItem key={m} value={String(i + 1)}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>School grade</Label>
              <Select
                value={form.school_grade_id}
                onValueChange={(v) =>
                  setForm((f) => ({ ...f, school_grade_id: v }))
                }
              >
                <SelectTrigger>
                  <SelectValue placeholder="Not given" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Not given</SelectItem>
                  {(grades ?? []).map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.display_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            The grade decides their classroom. Birth year is used when no grade
            is on file.
          </p>

          <label className="flex items-center gap-2 text-sm pt-1">
            <Checkbox
              checked={form.hasMedical}
              onCheckedChange={(v) =>
                setForm((f) => ({
                  ...f,
                  hasMedical: !!v,
                  // Cleared on the way out, so a value typed and then unticked
                  // is not submitted anyway.
                  ...(v
                    ? {}
                    : { allergy_severity: NONE, allergies: "", medications: "" }),
                }))
              }
            />
            This child has allergies or medical needs
          </label>

          {form.hasMedical && (
            <div className="rounded-md border bg-muted/30 p-3 space-y-3">
              <div className="space-y-2">
                <Label>Severity</Label>
                <Select
                  value={form.allergy_severity}
                  onValueChange={(v) =>
                    setForm((f) => ({ ...f, allergy_severity: v }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Not asked" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Not asked</SelectItem>
                    <SelectItem value="none">No allergy</SelectItem>
                    <SelectItem value="mild">Mild</SelectItem>
                    <SelectItem value="severe">Severe</SelectItem>
                    <SelectItem value="life_threatening">
                      Life-threatening
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Allergic to</Label>
                <Input
                  value={form.allergies}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, allergies: e.target.value }))
                  }
                  placeholder="Peanuts, dairy"
                />
              </div>
              <div className="space-y-2">
                <Label>Medication</Label>
                <Input
                  value={form.medications}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, medications: e.target.value }))
                  }
                  placeholder="EpiPen in their bag"
                />
              </div>
              <p className="text-xs text-muted-foreground">
                An allergy prints on their name tag and shows on the safety card
                volunteers open in an emergency.
              </p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              reset();
              onClose();
            }}
          >
            Cancel
          </Button>
          <Button
            disabled={saving || !form.first_name.trim() || !form.birth_year.trim()}
            onClick={async () => {
              if (!householdId) return;
              setSaving(true);
              try {
                await householdService.addChild(householdId, {
                  first_name: form.first_name.trim(),
                  last_name: form.last_name.trim() || undefined,
                  birth_year: form.birth_year.trim(),
                  birth_month:
                    form.birth_month === NONE ? undefined : form.birth_month,
                  school_grade_id:
                    form.school_grade_id === NONE
                      ? undefined
                      : form.school_grade_id,
                  ...(form.hasMedical
                    ? {
                        allergy_severity:
                          form.allergy_severity === NONE
                            ? undefined
                            : form.allergy_severity,
                        allergies: form.allergies.trim() || undefined,
                        medications: form.medications.trim() || undefined,
                      }
                    : {}),
                });
                toast.success(`${form.first_name} added to the household`);
                reset();
                onClose();
                onAdded();
              } catch (err) {
                const raw = err instanceof Error ? err.message : String(err);
                toast.error("Could not add the child", {
                  description: raw.includes("child_requires_birth_year")
                    ? "A birth year is needed — it decides their classroom."
                    : raw,
                });
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Add child
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A household is named by its parents ("Selam & Dawit's household"), never
 * "the X family": given name + father's name means nobody shares a surname.
 * Falls back to the record's own name, then to plain "Household".
 */
function householdLabel(adultNames: string[], recordName: string | null | undefined): string {
  const names = adultNames.filter(Boolean);
  if (names.length === 1) return `${names[0]}'s household`;
  if (names.length === 2) return `${names[0]} & ${names[1]}'s household`;
  if (names.length > 2) return `${names.slice(0, -1).join(", ")} & ${names[names.length - 1]}'s household`;
  return recordName || "Household";
}
