/**
 * AllocationRequestDetailDialog - View allocation request details
 */

import { SplitChips } from "./review/SplitChips";
import { splitOf } from "../utils/split";
import { formatReviewAmount } from "../utils/reviewMatrix";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import {
  CheckCircle,
  XCircle,
  Undo2,
  Edit,
  ShieldCheck,
  Send,
  Check,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { AllocationRequestStatusBadge, CarriedOverBadge } from "./AllocationRequestStatusBadge";
import type {
  AllocationRequestWithRelations,
  BudgetBreakdownItem,
} from "../types";
import { getPeriodLabel, PERIOD_AMOUNT_CATEGORY } from "../types";

/**
 * The approval path, for display only: where this request sits on the way to
 * the Board's final approval. Statuses off the path (draft, denied,
 * cancelled) show no path.
 */
const APPROVAL_PATH: { label: string; statuses: string[] }[] = [
  { label: "Submitted", statuses: ["pending"] },
  { label: "Under review", statuses: ["under_review"] },
  { label: "Conditional approval", statuses: ["conditionally_approved"] },
  { label: "Board review", statuses: ["board_review"] },
  { label: "Final approval", statuses: ["approved", "partially_approved"] },
];

function ApprovalPath({ status }: { status: string }) {
  const at = APPROVAL_PATH.findIndex((s) => s.statuses.includes(status));
  if (at < 0) return null;
  const finished = at === APPROVAL_PATH.length - 1;
  return (
    <ol className="m-0 flex list-none flex-wrap items-center gap-2 p-0" aria-label="Approval path">
      {APPROVAL_PATH.map((step, k) => {
        const done = k < at || (finished && k === at);
        const now = k === at && !finished;
        return (
          <li key={step.label} className="flex items-center gap-2" aria-current={now ? "step" : undefined}>
            <span
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold",
                done
                  ? "bg-[#12B76A] text-white"
                  : now
                  ? "border-2 border-primary text-primary"
                  : "border-2 border-input text-muted-foreground"
              )}
            >
              {done ? <Check className="h-3.5 w-3.5" /> : k + 1}
            </span>
            <span
              className={cn(
                "text-[13px]",
                now ? "font-bold text-foreground" : "font-medium text-text-secondary"
              )}
            >
              {step.label}
            </span>
            {k < APPROVAL_PATH.length - 1 && <span className="text-input">→</span>}
          </li>
        );
      })}
    </ol>
  );
}

// Month labels for display
const MONTH_LABELS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_KEYS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"] as const;

// Extended type for monthly budget items
interface MonthlyBudgetItem extends BudgetBreakdownItem {
  monthly_data?: {
    chart_of_accounts?: string;
    description?: string;
    jan?: number;
    feb?: number;
    mar?: number;
    apr?: number;
    may?: number;
    jun?: number;
    jul?: number;
    aug?: number;
    sep?: number;
    oct?: number;
    nov?: number;
    dec?: number;
  };
}

interface AllocationRequestDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  request: AllocationRequestWithRelations | null;
  userRole?: "admin" | "treasury" | "finance" | "board" | "requester";
  /** Board: final approval. */
  onApprove?: () => void;
  onDeny?: () => void;
  onRecallApproval?: () => void;
  /** Leadership Council: adjust the request. */
  onEdit?: () => void;
  /** Leadership Council: conditional approval. */
  onConditionalApprove?: () => void;
  onSendToBoard?: () => void;
  /** Board: back to the Leadership Council. */
  onReturn?: () => void;
}

export function AllocationRequestDetailDialog({
  open,
  onOpenChange,
  request,
  userRole = "requester",
  onApprove,
  onDeny,
  onRecallApproval,
  onEdit,
  onConditionalApprove,
  onSendToBoard,
  onReturn,
}: AllocationRequestDetailDialogProps) {
  if (!request) return null;

  // The Leadership Council is the branch's admins: it edits, conditionally
  // approves or denies while the request is with it, and sends it on. The
  // Board, or an admin acting for it, gives final approval.
  const isCouncil = userRole === "admin";
  const councilStep =
    isCouncil && (request.status === "pending" || request.status === "under_review");
  const readyForBoard = isCouncil && request.status === "conditionally_approved";
  const boardStep =
    (userRole === "board" || userRole === "admin") && request.status === "board_review";

  /** Close this dialog, then open whatever the button asks for. */
  const then = (next?: () => void) => () => {
    onOpenChange(false);
    next?.();
  };

  const breakdown = (request.budget_breakdown as MonthlyBudgetItem[]) || [];

  // Separate period amounts from other budget items
  const periodAmounts = breakdown.filter(
    (item) => item.category === PERIOD_AMOUNT_CATEGORY
  );
  // Monthly budget items (new format with monthly_data)
  const monthlyBudgetItems = breakdown.filter(
    (item) => item.category === "monthly_budget_item"
  );
  // Other breakdown items (excluding period amounts and monthly items)
  const otherBreakdown = breakdown.filter(
    (item) => item.category !== PERIOD_AMOUNT_CATEGORY && item.category !== "monthly_budget_item"
  );

  // Use wider dialog for monthly budget requests
  const hasMonthlyItems = monthlyBudgetItems.length > 0;

  // Get period type label
  const periodTypeLabel =
    request.period_type === "annual"
      ? "Annual Budget"
      : request.period_type === "quarterly"
      ? "Quarterly Budget"
      : request.period_type === "monthly"
      ? "Monthly Budget"
      : "Budget";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={`max-h-[90vh] overflow-y-auto ${hasMonthlyItems ? "sm:max-w-[95vw] lg:max-w-[1200px]" : "sm:max-w-[700px]"}`}>
        <DialogHeader className="space-y-1 text-left">
          <div className="flex flex-wrap items-center gap-1.5">
            <AllocationRequestStatusBadge status={request.status} />
            {request.carried_over_from && <CarriedOverBadge />}
          </div>
          <DialogTitle className="text-lg font-bold">
            {request.ministry?.name || "Budget Request Details"}
          </DialogTitle>
          <DialogDescription className="text-[13px] text-text-secondary">
            Budget Request Details · {periodTypeLabel} · Submitted{" "}
            {format(new Date(request.created_at), "MMM d, yyyy")} · {request.requester_name}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Approval path */}
          {APPROVAL_PATH.some((s) => s.statuses.includes(request.status)) && (
            <section className="rounded-xl border bg-card px-5 py-4 shadow-xs">
              <h3 className="mb-3 text-base font-semibold text-foreground">Approval path</h3>
              <ApprovalPath status={request.status} />
            </section>
          )}

          {/* Amount and details */}
          <section className="rounded-xl border bg-card shadow-xs">
            <div className="grid gap-4 border-b border-row-border px-5 py-4 sm:grid-cols-2">
              <div>
                <p className="kpi-label">Requested Amount</p>
                <p className="kpi-num">
                  $
                  {Number(request.requested_amount).toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </p>
              </div>
              {splitOf(request).state !== "none" && (
                <div className="space-y-1">
                  <p className="kpi-label">
                    {splitOf(request).state === "proposed" ? "Proposed split (not yet the Board's decision)" : "Approved (Green)"}
                  </p>
                  <p className="kpi-num text-ok">
                    {formatReviewAmount(splitOf(request).green)}
                  </p>
                  <SplitChips request={request} showReason />
                </div>
              )}
            </div>
            <dl className="m-0 grid grid-cols-[120px_1fr] gap-x-3 gap-y-2 px-5 py-4 text-sm sm:grid-cols-[140px_1fr]">
              <dt className="text-muted-foreground">Ministry</dt>
              <dd className="m-0 font-semibold text-foreground">{request.ministry?.name || "-"}</dd>
              <dt className="text-muted-foreground">Fiscal Year</dt>
              <dd className="m-0 text-body">{request.fiscal_year?.name || "-"}</dd>
              <dt className="text-muted-foreground">Requester</dt>
              <dd className="m-0 text-body">{request.requester_name}</dd>
              <dt className="text-muted-foreground">Submitted</dt>
              <dd className="m-0 text-body">
                {format(new Date(request.created_at), "MMM d, yyyy")}{" "}
                <span className="text-muted-foreground">
                  {format(new Date(request.created_at), "h:mm a")}
                </span>
              </dd>
              {request.reviewed_at && (
                <>
                  <dt className="text-muted-foreground">Reviewed</dt>
                  <dd className="m-0 text-body">
                    {format(new Date(request.reviewed_at), "MMM d, yyyy 'at' h:mm a")}
                  </dd>
                </>
              )}
            </dl>
          </section>

          {/* Justification - Enhanced */}
          <div>
            <h4 className="mb-2 text-base font-semibold text-foreground">
              Justification
            </h4>
            <Card>
              <CardContent className="px-5 py-4">
                <p className="text-body leading-relaxed whitespace-pre-wrap">
                  {request.justification}
                </p>
              </CardContent>
            </Card>
          </div>

          {/* Period Breakdown - Beautiful Timeline View */}
          {periodAmounts.length > 0 && (
            <>
                  <div>
                <h4 className="mb-3 text-base font-semibold text-foreground">
                  {request.period_type === "quarterly"
                    ? "Quarterly Allocation"
                    : "Monthly Allocation"}
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {periodAmounts.map((item, index) => (
                    <Card key={index}>
                      <CardContent className="px-4 py-3">
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <Badge variant="neu">
                              {item.description}
                            </Badge>
                          </div>
                          <p className="text-lg font-bold tabular-nums text-foreground">
                            $
                            {Number(item.amount).toLocaleString("en-US", {
                              minimumFractionDigits: 0,
                              maximumFractionDigits: 0,
                            })}
                          </p>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
                <div className="mt-3 rounded-xl border bg-table-head px-4 py-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-muted-foreground">
                      Total{" "}
                      {request.period_type === "quarterly"
                        ? "Quarterly"
                        : "Monthly"}{" "}
                      Amount
                    </span>
                    <span className="text-lg font-bold tabular-nums text-foreground">
                      $
                      {periodAmounts
                        .reduce((sum, item) => sum + Number(item.amount), 0)
                        .toLocaleString("en-US", {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}
                    </span>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* Monthly Budget Items - Spreadsheet View */}
          {monthlyBudgetItems.length > 0 && (
            <>
                  <div>
                <h4 className="mb-3 text-base font-semibold text-foreground">
                  Monthly Budget Breakdown
                </h4>
                <div className="overflow-x-auto rounded-xl border bg-card">
                  <table className="w-full text-sm border-collapse min-w-[900px]">
                    <thead>
                      <tr className="bg-table-head text-xs text-text-secondary">
                        <th className="text-left px-3 py-2.5 font-semibold border-b">Justification</th>
                        <th className="text-left px-3 py-2.5 font-semibold border-b">Acct #</th>
                        <th className="text-left px-3 py-2.5 font-semibold border-b">Description</th>
                        <th className="text-right px-3 py-2.5 font-semibold border-b">Budget</th>
                        {MONTH_LABELS.map((month) => (
                          <th key={month} className="text-right px-2 py-2.5 font-semibold border-b w-16">{month}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {monthlyBudgetItems.map((item, index) => (
                        <tr key={index} className="border-b border-row-border hover:bg-table-head">
                          <td className="px-3 py-2.5 font-semibold text-foreground">{item.description}</td>
                          <td className="px-3 py-2.5 font-mono text-xs text-text-secondary">{item.monthly_data?.chart_of_accounts || "-"}</td>
                          <td className="px-3 py-2.5 text-text-secondary">{item.monthly_data?.description || "-"}</td>
                          <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-foreground">
                            ${Number(item.amount).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                          </td>
                          {MONTH_KEYS.map((month) => {
                            const val = item.monthly_data?.[month] || 0;
                            return (
                              <td key={month} className="px-2 py-2.5 text-right text-xs tabular-nums">
                                {val > 0 ? `$${Number(val).toLocaleString()}` : "-"}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                      {/* Total row */}
                      <tr className="bg-table-head font-bold text-foreground">
                        <td className="px-3 py-2.5" colSpan={3}>Total</td>
                        <td className="px-3 py-2.5 text-right tabular-nums">
                          ${monthlyBudgetItems.reduce((sum, item) => sum + Number(item.amount), 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                        </td>
                        {MONTH_KEYS.map((month) => {
                          const monthTotal = monthlyBudgetItems.reduce((sum, item) => sum + Number(item.monthly_data?.[month] || 0), 0);
                          return (
                            <td key={month} className="px-2 py-2.5 text-right text-xs tabular-nums">
                              {monthTotal > 0 ? `$${monthTotal.toLocaleString()}` : "-"}
                            </td>
                          );
                        })}
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* Other Budget Breakdown */}
          {otherBreakdown.length > 0 && (
            <>
                  <div>
                <h4 className="mb-3 text-base font-semibold text-foreground">
                  Budget Breakdown by Category
                </h4>
                <Card>
                  <CardContent className="pt-4">
                    <div className="space-y-3">
                      {otherBreakdown.map((item, index) => (
                        <div
                          key={index}
                          className="flex items-center justify-between py-3 border-b last:border-0"
                        >
                          <div className="flex-1">
                            <p className="font-semibold text-foreground">
                              {item.category}
                            </p>
                            <p className="text-sm text-muted-foreground mt-1">
                              {item.description}
                            </p>
                          </div>
                          <p className="ml-4 font-semibold tabular-nums text-foreground">
                            $
                            {Number(item.amount).toLocaleString("en-US", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </p>
                        </div>
                      ))}
                      <div className="flex items-center justify-between pt-3 border-t-2">
                        <span className="font-bold text-foreground">
                          Category Total
                        </span>
                        <span className="font-bold tabular-nums text-foreground">
                          $
                          {otherBreakdown
                            .reduce((sum, item) => sum + Number(item.amount), 0)
                            .toLocaleString("en-US", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                        </span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              </div>
            </>
          )}

          {/* Admin Notes - Enhanced */}
          {request.admin_notes && (
            <>
                  <div>
                <h4 className="mb-2 text-base font-semibold text-foreground">
                  Admin Notes
                </h4>
                <Card className="border-[#FEDF89] bg-warn-bg">
                  <CardContent className="px-5 py-4">
                    <p className="text-foreground leading-relaxed">
                      {request.admin_notes}
                    </p>
                  </CardContent>
                </Card>
              </div>
            </>
          )}

          {/* The Leadership Council's step */}
          {councilStep && (
            <>
                  <div className="flex flex-wrap gap-3 border-t border-row-border pt-4">
                {onEdit && (
                  <Button variant="outline" className="flex-1" onClick={then(onEdit)}>
                    <Edit className="mr-2 h-4 w-4" />
                    Edit
                  </Button>
                )}
                <Button className="flex-1" onClick={then(onConditionalApprove)}>
                  <ShieldCheck className="mr-2 h-4 w-4" />
                  Conditional Approval
                </Button>
                <Button variant="outline" className="flex-1 text-bad hover:bg-bad-bg hover:text-bad" onClick={then(onDeny)}>
                  <XCircle className="mr-2 h-4 w-4" />
                  Deny
                </Button>
              </div>
            </>
          )}

          {/* Conditionally approved: still the Council's to adjust or send on */}
          {readyForBoard && (
            <>
                  <div className="flex flex-wrap gap-3 border-t border-row-border pt-4">
                {onEdit && (
                  <Button variant="outline" className="flex-1" onClick={then(onEdit)}>
                    <Edit className="mr-2 h-4 w-4" />
                    Edit
                  </Button>
                )}
                {onSendToBoard && (
                  <Button className="flex-1" onClick={then(onSendToBoard)}>
                    <Send className="mr-2 h-4 w-4" />
                    Send for Board Review
                  </Button>
                )}
                <Button variant="outline" className="flex-1 text-bad hover:bg-bad-bg hover:text-bad" onClick={then(onDeny)}>
                  <XCircle className="mr-2 h-4 w-4" />
                  Deny
                </Button>
              </div>
            </>
          )}

          {/* The Board's step */}
          {boardStep && (
            <>
                  <div className="flex flex-wrap gap-3 border-t border-row-border pt-4">
                <Button className="flex-1" onClick={then(onApprove)}>
                  <CheckCircle className="mr-2 h-4 w-4" />
                  Final Approval
                </Button>
                <Button variant="outline" className="flex-1" onClick={then(onReturn)}>
                  <Undo2 className="mr-2 h-4 w-4" />
                  Return to Council
                </Button>
                <Button variant="outline" className="flex-1 text-bad hover:bg-bad-bg hover:text-bad" onClick={then(onDeny)}>
                  <XCircle className="mr-2 h-4 w-4" />
                  Deny
                </Button>
              </div>
            </>
          )}

          {/* Recall Approval Action */}
          {(request.status === "approved" || request.status === "partially_approved") &&
            (userRole === "admin" || userRole === "treasury" || userRole === "finance") && (
              <>
                      <div className="flex gap-3 border-t border-row-border pt-4">
                  <Button
                    variant="outline"
                    className="flex-1"
                    onClick={() => {
                      onOpenChange(false);
                      onRecallApproval?.();
                    }}
                  >
                    <Undo2 className="mr-2 h-4 w-4" />
                    Recall Approval
                  </Button>
                </div>
              </>
            )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
