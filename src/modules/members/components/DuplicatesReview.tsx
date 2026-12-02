/**
 * People who share a name, side by side, so an admin can tell one person
 * entered twice from two people with one name.
 *
 * There is no merge yet. Fixing a real duplicate is done by hand: open both,
 * keep the fuller record, move what belongs to the other, and mark the other
 * inactive. Two different people are marked as such, and the group is not
 * offered again unless someone else with the name is added.
 */

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { CheckCircle2, ExternalLink, KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { formatPhone, personName, type DuplicateGroup } from "../utils/directory";
import { useDismissDuplicates } from "../hooks/useDirectory";
import { StatusBadge } from "./StatusBadge";

/** What the records in a group have in common, beyond the name. */
function inCommon(group: DuplicateGroup): string[] {
  const same = (pick: (p: DuplicateGroup["people"][number]) => string | null | undefined) => {
    const values = group.people.map((p) => pick(p)?.trim().toLowerCase() || null);
    return values.every((v) => v !== null && v === values[0]);
  };
  return [
    same((p) => p.phone?.replace(/\D/g, "")) && "Same phone",
    same((p) => p.email) && "Same email",
    same((p) => p.household_id) && "Same household",
  ].filter((x): x is string => !!x);
}

const shortDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

interface Props {
  organizationId: string | undefined;
  groups: DuplicateGroup[];
  canWrite: boolean;
}

export function DuplicatesReview({ organizationId, groups, canWrite }: Props) {
  const navigate = useNavigate();
  const dismiss = useDismissDuplicates(organizationId);
  const [confirming, setConfirming] = useState<DuplicateGroup | null>(null);

  async function markDifferent(group: DuplicateGroup) {
    try {
      await dismiss.mutateAsync(group.people.map((p) => p.id));
      toast.success(`${personName(group.people[0])}: marked as different people`);
    } catch (err) {
      toast.error("Could not save that", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setConfirming(null);
    }
  }

  return (
    <div className="space-y-5">
      <p className="page-sub max-w-3xl">
        {groups.length > 0
          ? `${groups.length.toLocaleString("en-US")} ${groups.length === 1 ? "name appears" : "names appear"} more than once among active people. `
          : ""}
        For one person entered twice, open both records, keep the fuller one up to date, and mark the other
        inactive. Two different people can be marked as such, and they are not shown again.
      </p>

      {groups.length === 0 ? (
        <div className="flex items-center gap-2 rounded-xl border bg-card px-5 py-4 text-sm font-semibold text-ok shadow-xs">
          <CheckCircle2 className="h-4 w-4" aria-hidden /> No likely duplicates.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
          {groups.map((group) => {
            const common = inCommon(group);
            return (
              <section key={group.key} className="border-b border-row-border last:border-b-0">
                <div className="flex flex-wrap items-start justify-between gap-3 px-4 pb-2 pt-4 md:px-5">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <h3 className="font-semibold text-foreground">{personName(group.people[0])}</h3>
                      <span className="text-xs text-muted-foreground">
                        {group.people.length} records with this name
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {common.map((c) => (
                        <Badge key={c} variant="info">
                          {c}
                        </Badge>
                      ))}
                      {common.length === 0 && <Badge variant="neu">Name only</Badge>}
                    </div>
                  </div>
                  {canWrite && (
                    <Button variant="outline" size="sm" onClick={() => setConfirming(group)}>
                      Different people
                    </Button>
                  )}
                </div>
                <div className="px-4 pb-4 md:px-5">
                  <div className="overflow-hidden rounded-lg border border-row-border max-md:border-0">
                    {/* Fixed columns, so every group lines up with the next. */}
                    <Table className="stack-table md:min-w-[52rem] md:table-fixed">
                      <TableHeader>
                        <TableRow>
                          <TableHead className="w-[20%]">Record</TableHead>
                          <TableHead className="w-[12%]">Membership</TableHead>
                          <TableHead className="w-[17%]">Household</TableHead>
                          <TableHead className="w-[14%]">Phone</TableHead>
                          <TableHead className="w-[21%]">Email</TableHead>
                          <TableHead className="w-[12%]">Added</TableHead>
                          <TableHead className="w-12" />
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {group.people.map((p) => (
                          <TableRow key={p.id}>
                            <TableCell data-label="Record" className="whitespace-nowrap">
                              <span className="font-semibold text-foreground">{p.is_child ? "Child" : "Adult"}</span>
                              {p.has_login && (
                                <span className="ml-2 inline-flex items-center gap-1 text-xs font-normal text-muted-foreground">
                                  <KeyRound className="h-3 w-3" aria-hidden /> Signs in
                                </span>
                              )}
                              {p.last_check_in && (
                                <span className="ml-2 text-xs font-normal text-muted-foreground md:ml-0 md:block">
                                  Last checked in {shortDate(p.last_check_in)}
                                </span>
                              )}
                            </TableCell>
                            <TableCell data-label="Membership">
                              {p.is_child && !p.membership_code ? (
                                <span className="text-muted-foreground">—</span>
                              ) : (
                                <StatusBadge code={p.membership_code} name={p.membership_name} />
                              )}
                            </TableCell>
                            <TableCell data-label="Household" className="truncate text-text-secondary">
                              {p.household_name ?? "—"}
                            </TableCell>
                            <TableCell data-label="Phone" className="whitespace-nowrap tabular-nums text-text-secondary">
                              {formatPhone(p.phone) || "—"}
                            </TableCell>
                            <TableCell data-label="Email" className="truncate text-text-secondary" title={p.email ?? undefined}>
                              {p.email ?? "—"}
                            </TableCell>
                            <TableCell data-label="Added" className="whitespace-nowrap text-muted-foreground">
                              {shortDate(p.created_at)}
                              {p.created_by_name && <span className="ml-1 text-xs md:ml-0 md:block">{p.created_by_name}</span>}
                            </TableCell>
                            <TableCell data-label="">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-primary max-md:w-full max-md:justify-center max-md:border max-md:border-input"
                                onClick={() => navigate(`/members/${p.id}`)}
                                aria-label={`Open ${personName(p)}, added ${shortDate(p.created_at)}`}
                              >
                                <span className="md:hidden">Open this record</span>
                                <ExternalLink className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <AlertDialog open={!!confirming} onOpenChange={(o) => !o && !dismiss.isPending && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>These are different people?</AlertDialogTitle>
            <AlertDialogDescription>
              The {confirming?.people.length} records named {confirming ? personName(confirming.people[0]) : ""} will
              no longer be offered as duplicates. Nothing about them changes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={dismiss.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={dismiss.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (confirming) void markDifferent(confirming);
              }}
            >
              {dismiss.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Yes, different people
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
