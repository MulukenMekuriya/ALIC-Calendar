/**
 * MinistryBudgetSummary - each ministry's approved budget, what it has paid
 * out, and what is left, for the year selected.
 */

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { cn } from "@/lib/utils";
import type { ExpenseRequestWithRelations, MinistryBudgetSummary as MinistryBudget } from "../types";
import {
  type MinistryBudgetRow,
  formatBudgetAmount,
  ministryBudgetRows,
  ministryBudgetTotals,
} from "../utils/ministryBudget";

interface MinistryBudgetSummaryProps {
  budgets?: MinistryBudget[];
  expenses?: ExpenseRequestWithRelations[];
  /** Ready-made rows, for a viewer who is given totals rather than expenses. */
  rows?: MinistryBudgetRow[];
  /** Names the branch in the title when several are shown together. */
  branchLabel?: string;
}

const cell = "px-4 py-3 text-sm text-body";
const head = "px-4 py-2.5 text-xs font-semibold text-text-secondary bg-table-head";
const amount = "text-right tabular-nums whitespace-nowrap";

/** Share of the approved budget paid out, for the Used bar. */
const usedPercent = (row: MinistryBudgetRow) =>
  row.approved > 0 ? Math.round((row.spent / row.approved) * 100) : row.spent > 0 ? 100 : 0;

const usedColor = (p: number) => (p > 100 ? "bg-[#D92D20]" : p >= 85 ? "bg-[#F79009]" : "bg-[#12B76A]");

export function MinistryBudgetSummary({
  budgets = [],
  expenses = [],
  rows: given,
  branchLabel,
}: MinistryBudgetSummaryProps) {
  const rows = given ?? ministryBudgetRows(budgets, expenses);
  if (rows.length === 0) return null;
  const totals = ministryBudgetTotals(rows);

  return (
    <Card className="overflow-hidden">
      <CardHeader className="border-b border-row-border px-5 py-3.5">
        <CardTitle>
          Ministry Summary{branchLabel ? ` · ${branchLabel}` : ""}
        </CardTitle>
        <CardDescription className="text-[13px]">
          Approved budget against what has been paid, by ministry
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <div className="overflow-x-auto max-md:px-3 max-md:pt-3">
          <table className="stack-table w-full md:min-w-[640px]">
            <thead>
              <tr>
                <th className={cn(head, "text-left")}>Ministry</th>
                <th className={cn(head, "text-right")}>Approved Budget</th>
                <th className={cn(head, "text-right")}>Expenditure to Date</th>
                <th className={cn(head, "text-right")}>Remaining Budget</th>
                <th className={cn(head, "w-[24%] text-left")}>Used</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const p = usedPercent(row);
                return (
                  <tr key={row.ministryId} className="border-b border-row-border hover:bg-table-head">
                    <td data-label="Ministry" className={cn(cell, "font-semibold text-foreground")}>
                      {row.ministry}
                    </td>
                    <td
                      data-label="Approved Budget"
                      className={cn(cell, amount, row.approved === 0 && "text-muted-foreground")}
                    >
                      {formatBudgetAmount(row.approved)}
                    </td>
                    <td data-label="Expenditure to Date" className={cn(cell, amount)}>
                      {formatBudgetAmount(row.spent)}
                    </td>
                    <td
                      data-label="Remaining Budget"
                      className={cn(
                        cell,
                        amount,
                        "font-semibold",
                        row.remaining < 0 ? "text-bad" : "text-ok"
                      )}
                    >
                      {formatBudgetAmount(row.remaining)}
                    </td>
                    <td data-label="Used" className={cell}>
                      <span className="flex w-full max-md:w-1/2 items-center gap-2">
                        <span className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                          <span
                            className={cn("h-full rounded-full", usedColor(p))}
                            style={{ width: `${Math.min(p, 100)}%` }}
                          />
                        </span>
                        <span className="w-10 text-right text-[13px] tabular-nums">{p}%</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot className="max-md:block">
              <tr className="bg-table-head font-bold text-foreground">
                <td data-label="" className={cell}>Total</td>
                <td data-label="Approved Budget" className={cn(cell, amount)}>
                  {formatBudgetAmount(totals.approved)}
                </td>
                <td data-label="Expenditure to Date" className={cn(cell, amount)}>
                  {formatBudgetAmount(totals.spent)}
                </td>
                <td
                  data-label="Remaining Budget"
                  className={cn(cell, amount, totals.remaining < 0 && "text-bad")}
                >
                  {formatBudgetAmount(totals.remaining)}
                </td>
                <td data-label="" className={cn(cell, "max-md:hidden")} />
              </tr>
            </tfoot>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
