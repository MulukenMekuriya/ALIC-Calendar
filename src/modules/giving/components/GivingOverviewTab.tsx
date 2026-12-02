/**
 * Where the year stands.
 *
 * The four numbers at the top are stat tiles, not a chart, because a single
 * headline figure has no shape to show. The only chart is the monthly one,
 * which is a single series and so needs no legend — the heading names it.
 * Fund totals are a table: there are four funds, the exact dollars matter, and
 * a pie of four slices tells a treasurer less than four rows do.
 */

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { Button } from "@/shared/components/ui/button";
import { Loader2, HelpCircle } from "lucide-react";
import { useGivingOverview, useFundTotals } from "../hooks";
import { formatMoney, formatMoneyShort } from "../utils/money";

const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

interface GivingOverviewTabProps {
  organizationId: string;
  year: number;
  onShowUnmatched: () => void;
}

function StatTile({
  label,
  value,
  detail,
  tone = "default",
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: "default" | "attention" | "good";
}) {
  return (
    <Card className="px-[18px] py-4">
      <p className="kpi-label">{label}</p>
      <p className={"kpi-num mt-1 break-words max-sm:text-[22px] " + (tone === "attention" ? "text-warn" : "")}>{value}</p>
      {detail && (
        <p
          className={
            "mt-0.5 text-xs " +
            (tone === "attention"
              ? "font-medium text-warn"
              : tone === "good"
                ? "font-medium text-ok"
                : "text-muted-foreground")
          }
        >
          {detail}
        </p>
      )}
    </Card>
  );
}

export function GivingOverviewTab({
  organizationId,
  year,
  onShowUnmatched,
}: GivingOverviewTabProps) {
  const { data: overview, isLoading } = useGivingOverview(organizationId, year);
  const { data: funds } = useFundTotals(organizationId, year);

  if (isLoading || !overview) {
    return (
      <div className="flex items-center justify-center py-16 text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2" />
        Loading {year}…
      </div>
    );
  }

  const months = overview.by_month ?? [];
  const peak = months.reduce((max, m) => Math.max(max, m.total_cents), 0);
  const peakMonth = months.find((m) => m.total_cents === peak && peak > 0);

  return (
    <div className="space-y-5">
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <StatTile
          label={`Given in ${year}`}
          value={formatMoney(overview.total_cents)}
          detail={`${overview.gift_count} gift${overview.gift_count === 1 ? "" : "s"} · refunds excluded`}
        />
        <StatTile
          label="Donors"
          value={String(overview.donor_count)}
          detail="people or households credited"
        />
        <StatTile
          label="Unidentified"
          value={formatMoney(overview.unmatched_cents)}
          detail={`${overview.unmatched_count} gift${overview.unmatched_count === 1 ? "" : "s"} with no donor`}
          tone={overview.unmatched_count > 0 ? "attention" : "default"}
        />
        <StatTile
          label="Open batches"
          value={String(overview.open_batches)}
          detail={overview.open_batches > 0 ? "not yet posted" : "Everything is posted"}
          tone={overview.open_batches > 0 ? "default" : "good"}
        />
      </div>

      {overview.unmatched_count > 0 && (
        <Card className="border-warn/30 bg-warn-bg">
          <CardContent className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
            <p className="text-sm text-body">
              <strong>{overview.unmatched_count} gift
              {overview.unmatched_count === 1 ? "" : "s"}</strong> worth{" "}
              {formatMoney(overview.unmatched_cents)} have no donor attached.
              They count toward the fund totals but cannot appear on anyone's
              year-end statement.
            </p>
            <Button variant="outline" size="sm" onClick={onShowUnmatched}>
              Identify them
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-stretch gap-5">
      <Card className="min-w-0 flex-[2_1_520px]">
        <CardHeader className="px-5 pb-2 pt-[18px]">
          <CardTitle>Giving by month, {year}</CardTitle>
          <CardDescription>
            Every gift recorded, refunds excluded.
          </CardDescription>
        </CardHeader>
        <CardContent className="px-5 pb-[18px]">
          {peak === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              Nothing recorded for {year} yet.
            </p>
          ) : (
            <>
              {/* Thin bars, 2px apart, rounded only at the data end and
                  anchored to the baseline. One series, so no legend: the card
                  title is the label. */}
              <div
                className="flex h-[200px] items-end gap-1.5 border-b border-row-border sm:gap-2.5"
                role="presentation"
              >
                {months.map((month) => {
                  const heightPct = peak > 0 ? (month.total_cents / peak) * 100 : 0;
                  return (
                    <Tooltip key={month.month}>
                      <TooltipTrigger asChild>
                        <div className="group flex h-full flex-1 flex-col justify-end">
                          <div
                            className="w-full rounded-t-[3px] bg-primary transition-opacity group-hover:opacity-80"
                            style={{
                              height: `${Math.max(heightPct, month.total_cents > 0 ? 2 : 0)}%`,
                            }}
                          />
                        </div>
                      </TooltipTrigger>
                      <TooltipContent>
                        {MONTH_NAMES[month.month - 1]} · {formatMoney(month.total_cents)}
                      </TooltipContent>
                    </Tooltip>
                  );
                })}
              </div>
              <div className="mt-2 flex gap-1.5 sm:gap-2.5">
                {months.map((month) => (
                  <div
                    key={month.month}
                    className="flex-1 text-center text-[10px] text-muted-foreground sm:text-xs"
                  >
                    <span className="sm:hidden">{MONTH_LABELS[month.month - 1][0]}</span>
                    <span className="hidden sm:inline">{MONTH_LABELS[month.month - 1]}</span>
                  </div>
                ))}
              </div>
              {peakMonth && (
                <p className="mt-3 text-xs text-muted-foreground">
                  Biggest month: {MONTH_NAMES[peakMonth.month - 1]},{" "}
                  {formatMoneyShort(peakMonth.total_cents)}.
                </p>
              )}

              {/* The same numbers, for a screen reader and for anyone who
                  cannot use a hover tooltip. */}
              <table className="sr-only">
                <caption>Giving by month, {year}</caption>
                <thead>
                  <tr><th>Month</th><th>Total</th></tr>
                </thead>
                <tbody>
                  {months.map((m) => (
                    <tr key={m.month}>
                      <td>{MONTH_NAMES[m.month - 1]}</td>
                      <td>{formatMoney(m.total_cents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </CardContent>
      </Card>

      <Card className="min-w-0 flex-[1_1_300px] overflow-hidden">
        <CardHeader className="border-b border-row-border px-5 py-3.5">
          <CardTitle className="flex items-center gap-1.5">
            By fund
            <Tooltip>
              <TooltipTrigger asChild>
                <HelpCircle className="h-3.5 w-3.5 text-muted-foreground" />
              </TooltipTrigger>
              <TooltipContent>
                Donors counts people, so a household that gives from two names
                appears twice.
              </TooltipContent>
            </Tooltip>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0 max-md:p-3">
          <Table className="stack-table">
            <TableHeader>
              <TableRow>
                <TableHead>Fund</TableHead>
                <TableHead className="text-right">Gifts</TableHead>
                <TableHead className="text-right">Donors</TableHead>
                <TableHead className="text-right">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(funds ?? []).map((fund) => (
                <TableRow key={fund.fund_id}>
                  <TableCell data-label="Fund" className="font-semibold text-foreground">
                    {fund.fund_name}
                  </TableCell>
                  <TableCell data-label="Gifts" className="text-right tabular-nums">{fund.gift_count}</TableCell>
                  <TableCell data-label="Donors" className="text-right tabular-nums">{fund.donor_count}</TableCell>
                  <TableCell data-label="Total" className="text-right font-semibold tabular-nums whitespace-nowrap">
                    {formatMoney(fund.total_cents)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      </div>
    </div>
  );
}
