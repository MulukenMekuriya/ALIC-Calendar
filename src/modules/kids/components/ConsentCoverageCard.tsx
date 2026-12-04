/**
 * How the signature collection is going.
 *
 * This is the card a Kids Ministry admin reads in mid-October to decide one
 * thing: does the enforcement date hold, or does it move. It exists because
 * the alternative is discovering the answer on the first enforced Sunday,
 * with a queue, which is not a decision anybody gets to make calmly.
 *
 * It deliberately shows BOTH counts. 216 households cover 534 children, so
 * the two numbers diverge by a factor of two and a half: reading only the
 * child count makes the job look larger than it is, and reading only the
 * household count hides a family who signed without naming a new baby.
 *
 * NURSERY TO GRADE 8 (20260322442600). Every count here is Children Ministry
 * children only: Grade 8 or under, or, with no grade, under 14 by birth date.
 * A child with neither a grade nor a birth month cannot be placed either way,
 * so they are listed under "Needs a grade" for the office to fix rather than
 * counted or silently dropped.
 */

import { useState } from "react";
import { Link } from "react-router-dom";
import { Card, CardContent, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { ChevronRight, Loader2 } from "lucide-react";
import { useCapabilities } from "@/shared/hooks/useCapabilities";
import { formatSessionDate } from "../utils/sessionDate";
import { Badge } from "@/shared/components/ui/badge";
import { Progress } from "@/shared/components/ui/progress";
import { useConsentCoverage, useNeedsGradeList } from "../hooks/useConsent";
import { sundaysBefore, signaturesPerSunday } from "../utils/consentSchedule";

interface Props {
  organizationId: string | undefined;
  /** The first enforced Sunday, once a policy row exists. */
  enforceFrom?: string | null;
}

export const NEEDS_GRADE_EXPLANATION =
  "No grade or birth month on file, so they aren't counted or reminded. Add a grade to include them.";

function pct(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

export function ConsentCoverageCard({ organizationId, enforceFrom }: Props) {
  const { data, isLoading, error } = useConsentCoverage(organizationId);
  const [showNeedsGrade, setShowNeedsGrade] = useState(false);

  if (error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Consent forms</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          The coverage figures could not be loaded.
        </CardContent>
      </Card>
    );
  }

  if (isLoading || !data) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Consent forms</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">Counting…</CardContent>
      </Card>
    );
  }

  const childPct = pct(data.children_covered, data.children_total);
  const homePct = pct(data.households_signed, data.households_total);
  const sundays = enforceFrom ? sundaysBefore(enforceFrom, new Date()) : null;

  // The number that actually decides it: signatures still needed, divided by
  // the Sundays left to collect them in.
  const homesLeft = Math.max(0, data.households_total - data.households_signed);
  const perSunday = sundays === null ? null : signaturesPerSunday(homesLeft, sundays);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex flex-wrap items-center gap-2">
          Consent forms
          <Badge variant={childPct >= 90 ? "default" : "secondary"}>
            {childPct}% of children
          </Badge>
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          Children Ministry children only: nursery to Grade 8.
        </p>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <div className="flex justify-between text-sm">
            <span>Children covered</span>
            <span className="tabular-nums">
              {data.children_covered} of {data.children_total}
            </span>
          </div>
          <Progress value={childPct} />
        </div>

        <div className="space-y-1.5">
          <div className="flex justify-between text-sm">
            <span>Families who have signed</span>
            <span className="tabular-nums">
              {data.households_signed} of {data.households_total}
            </span>
          </div>
          <Progress value={homePct} />
          <p className="text-xs text-muted-foreground">
            One form covers a whole family, so this is the number of conversations
            still to have — not {data.children_uncovered}.
          </p>
        </div>

        {data.children_needs_grade != null && (
          <div className="space-y-1">
            <Button
              variant="outline"
              size="sm"
              className="w-full justify-between"
              disabled={data.children_needs_grade === 0}
              onClick={() => setShowNeedsGrade(true)}
            >
              <span>
                Needs a grade:{" "}
                <span className="font-semibold tabular-nums">{data.children_needs_grade}</span>
              </span>
              {data.children_needs_grade > 0 && <ChevronRight className="h-4 w-4" />}
            </Button>
            <p className="text-xs text-muted-foreground">{NEEDS_GRADE_EXPLANATION}</p>
          </div>
        )}

        {data.children_no_household > 0 && (
          /*
           * A child with no recorded guardian cannot be signed for at all —
           * the RPC refuses with no_guardian_on_record — so this number is a
           * different job from the rest of the card and must not be buried
           * inside "uncovered", where it would look like a form nobody has
           * got round to.
           */
          <div className="rounded-lg border border-[#FEDF89] bg-[#FFFCF5] p-3 text-sm text-[#93370D]">
            <p className="font-medium">
              {data.children_no_household}{" "}
              {data.children_no_household === 1 ? "child has" : "children have"} no
              parent or guardian on file
            </p>
            <p className="text-muted-foreground mt-1">
              These cannot be signed for until a family record exists. Register the
              family first, then the form will work.
            </p>
          </div>
        )}

        {perSunday !== null && sundays !== null && (
          <div className="rounded-md border p-3 text-sm">
            <p>
              <span className="font-medium tabular-nums">{sundays}</span>{" "}
              {sundays === 1 ? "Sunday" : "Sundays"} left before the form is required,
              and <span className="font-medium tabular-nums">{homesLeft}</span>{" "}
              {homesLeft === 1 ? "family" : "families"} still to sign.
            </p>
            <p className="text-muted-foreground mt-1">
              That is about{" "}
              <span className="font-medium tabular-nums">{perSunday}</span> a Sunday.
              If that looks unrealistic in October, move the date rather than turning
              families away on the first Sunday it applies.
            </p>
          </div>
        )}

        {sundays === 0 && enforceFrom && (
          <div className="rounded-md border p-3 text-sm text-muted-foreground">
            The form is required from {enforceFrom}. Families who have not signed can
            still sign at the desk, and a leader can let a family through for one
            service.
          </div>
        )}

        {data.signatures_unreviewed > 0 && (
          <p className="text-xs text-muted-foreground">
            {data.signatures_unreviewed} signed{" "}
            {data.signatures_unreviewed === 1 ? "form has" : "forms have"} not been
            marked as reviewed.
          </p>
        )}
      </CardContent>

      {showNeedsGrade && (
        <NeedsGradeDialog
          organizationId={organizationId}
          count={data.children_needs_grade ?? 0}
          onClose={() => setShowNeedsGrade(false)}
        />
      )}
    </Card>
  );
}

/** Who needs a grade, with their family and when they were last here. */
function NeedsGradeDialog({
  organizationId,
  count,
  onClose,
}: {
  organizationId: string | undefined;
  count: number;
  onClose: () => void;
}) {
  const { data, isLoading, error } = useNeedsGradeList(organizationId, true);
  const { can } = useCapabilities();
  // The member record is behind members.read; without it the name is text.
  const canOpenRecord = can("members.read");

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Needs a grade ({count})</DialogTitle>
          <DialogDescription>{NEEDS_GRADE_EXPLANATION}</DialogDescription>
        </DialogHeader>
        {isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : error ? (
          <p className="text-sm text-muted-foreground">The list could not be loaded.</p>
        ) : (data ?? []).length === 0 ? (
          <p className="text-sm text-muted-foreground">Nobody needs a grade.</p>
        ) : (
          <ul className="divide-y rounded-md border">
            {(data ?? []).map((c) => (
              <li key={c.person_id} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  {canOpenRecord ? (
                    <Link
                      to={`/members/${c.person_id}`}
                      className="text-sm font-medium text-primary underline-offset-2 hover:underline"
                    >
                      {c.child_name}
                    </Link>
                  ) : (
                    <p className="text-sm font-medium">{c.child_name}</p>
                  )}
                  <p className="truncate text-xs text-muted-foreground">
                    {c.household_name ?? "No family on file"}
                  </p>
                </div>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {c.last_check_in
                    ? `Last here ${formatSessionDate(c.last_check_in, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}`
                    : "Never checked in"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
