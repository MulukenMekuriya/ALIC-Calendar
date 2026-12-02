/**
 * BudgetOverview - Enterprise-grade unified budget analytics dashboard
 * Combines expenses and allocations in a single, cohesive interface
 */

import { useState } from "react";
import type { ComponentProps } from "react";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/components/ui/tabs";
import { Badge } from "@/shared/components/ui/badge";
import { useSearch } from "@/shared/contexts/SearchContext";
import { BarChart3 } from "lucide-react";
import BudgetSection from "./BudgetSection";
import { MinistryBudgetSummary } from "./MinistryBudgetSummary";
import { ExpenseList } from "./ExpenseList";
import { CollapsibleListSection } from "./CollapsibleListSection";
import { AllocationRequestList } from "./AllocationRequestList";
import type {
  ExpenseRequestWithRelations,
  AllocationRequestWithRelations,
  MinistryBudgetSummary as MinistryBudgetSummaryRow,
} from "../types";

interface BudgetOverviewProps {
  expenses: ExpenseRequestWithRelations[];
  allocations: AllocationRequestWithRelations[];
  title?: string;
  description?: string;
  defaultView?: "expenses" | "allocations" | "combined";
  // Props for detailed lists
  showDetailedLists?: boolean;
  // Hide ministry breakdown for contributors (they only see their own ministry)
  showMinistryBreakdown?: boolean;
  /** Each ministry's approved budget for the year, for the Ministry Summary. */
  ministryBudgets?: MinistryBudgetSummaryRow[];
  expenseListProps?: {
    isLoading?: boolean;
    userRole?: "admin" | "treasury" | "finance" | "requester";
    onRefresh?: () => void;
  };
  allocationListProps?: {
    isLoading?: boolean;
    userRole?: "admin" | "treasury" | "finance" | "board" | "requester";
    onRefresh?: () => void;
  };
}

/** In-page sub-tabs: the mockup's underline row. */
const UNDERLINE_TAB =
  "rounded-none border-b-2 border-transparent bg-transparent px-0.5 pb-3 pt-2.5 text-sm font-semibold text-muted-foreground shadow-none data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none";

/**
 * The fold, held open while the header search has text: the search filters
 * the expense list, so a folded list would answer it with nothing.
 *
 * Its own component so that only this subtree listens to the search. Read in
 * BudgetOverview, every keystroke re-rendered the whole Overview and replayed
 * all its chart animations.
 */
const ExpenseListSection = (
  props: Omit<ComponentProps<typeof CollapsibleListSection>, "forceOpen">,
) => {
  const { searchQuery } = useSearch();
  return <CollapsibleListSection {...props} forceOpen={searchQuery.trim() !== ""} />;
};

const BudgetOverview = ({
  expenses,
  allocations,
  title = "Budget Overview",
  description = "Comprehensive view of your financial requests and allocations",
  defaultView = "combined",
  showDetailedLists = false,
  showMinistryBreakdown = true,
  ministryBudgets = [],
  expenseListProps = {},
  allocationListProps = {},
}: BudgetOverviewProps) => {
  const [activeView, setActiveView] = useState(defaultView);

  // Filter out cancelled requests completely
  const activeExpenses = expenses.filter((e) => e.status !== "cancelled");
  const activeAllocations = allocations.filter((a) => a.status !== "cancelled");

  const hasExpenses = activeExpenses.length > 0;
  const hasAllocations = activeAllocations.length > 0;

  // Calculate quick stats (excluding cancelled requests)
  const expenseTotal = activeExpenses.reduce((sum, e) => sum + e.amount, 0);
  const allocationTotal = activeAllocations.reduce(
    (sum, a) => sum + a.requested_amount,
    0
  );
  const totalBudgetActivity = expenseTotal + allocationTotal;

  // Determine default tab based on available data
  const getDefaultTab = () => {
    if (defaultView === "combined") {
      return hasExpenses
        ? "expenses"
        : hasAllocations
        ? "allocations"
        : "expenses";
    }
    return defaultView;
  };

  return (
    <div className="space-y-5">
      {/* Header with Summary Stats */}
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">{title}</h2>
          <p className="page-sub">{description}</p>
        </div>

        {/* Quick Summary */}
        {(hasExpenses || hasAllocations) && (
          <dl className="grid grid-cols-2 gap-3 sm:flex sm:flex-wrap">
            {hasExpenses && (
              <div className="rounded-xl border bg-card px-4 py-2.5 shadow-xs">
                <dt className="kpi-label">Expenses</dt>
                <dd className="text-lg font-bold tabular-nums text-foreground">
                  ${expenseTotal.toLocaleString()}
                </dd>
              </div>
            )}
            {hasAllocations && (
              <div className="rounded-xl border bg-card px-4 py-2.5 shadow-xs">
                <dt className="kpi-label">Allocations</dt>
                <dd className="text-lg font-bold tabular-nums text-foreground">
                  ${allocationTotal.toLocaleString()}
                </dd>
              </div>
            )}
            {hasExpenses && hasAllocations && (
              <div className="col-span-2 rounded-xl border bg-card px-4 py-2.5 shadow-xs sm:col-span-1">
                <dt className="kpi-label">Total Activity</dt>
                <dd className="text-lg font-bold tabular-nums text-foreground">
                  ${totalBudgetActivity.toLocaleString()}
                </dd>
              </div>
            )}
          </dl>
        )}
      </div>

      {/* Tabbed Interface */}
      {hasExpenses || hasAllocations ? (
        <div>
          <Tabs
            defaultValue={getDefaultTab()}
            value={activeView !== "combined" ? activeView : undefined}
            onValueChange={(value) => setActiveView(value as typeof activeView)}
            className="w-full"
          >
            {/* Tab Navigation */}
            <div className="flex flex-col space-y-4">
              <div className="flex flex-col gap-2 border-b sm:flex-row sm:items-end sm:justify-between">
                <div className="pb-2 sm:pb-3">
                  <h3 className="text-base font-semibold text-foreground">
                    Financial Overview
                  </h3>
                  <p className="text-[13px] text-muted-foreground">
                    Breakdown by category
                  </p>
                </div>
                <TabsList className="h-auto justify-start gap-6 rounded-none bg-transparent p-0">
                  {hasExpenses && (
                    <TabsTrigger value="expenses" className={UNDERLINE_TAB}>
                      Expenses
                      <Badge variant="neu" className="ml-2 tabular-nums">
                        {activeExpenses.length}
                      </Badge>
                    </TabsTrigger>
                  )}
                  {hasAllocations && (
                    <TabsTrigger value="allocations" className={UNDERLINE_TAB}>
                      Allocations
                      <Badge variant="neu" className="ml-2 tabular-nums">
                        {activeAllocations.length}
                      </Badge>
                    </TabsTrigger>
                  )}
                </TabsList>
              </div>

              <div>
                  {/* Tab Content */}
                  <div className="space-y-4">
                    {/* Expense Tab */}
                    {hasExpenses && (
                      <TabsContent value="expenses" className="mt-0">
                        <div className="space-y-5">
                          <BudgetSection
                            type="expenses"
                            data={activeExpenses}
                            showHeader={false}
                          />

                          {showMinistryBreakdown && (
                            <MinistryBudgetSummary
                              budgets={ministryBudgets}
                              expenses={activeExpenses}
                            />
                          )}

                          {/* Detailed Expense List: one row per request, so it
                              folds away. */}
                          {showDetailedLists && (
                            <ExpenseListSection
                              title="All Expense Requests"
                              summary={`${activeExpenses.length} ${
                                activeExpenses.length === 1 ? "request" : "requests"
                              } \u00b7 $${expenseTotal.toLocaleString()}`}
                              storageKey="budget.all-expenses"
                            >
                              <ExpenseList
                                expenses={activeExpenses}
                                isLoading={expenseListProps.isLoading || false}
                                userRole={expenseListProps.userRole || "admin"}
                                onRefresh={
                                  expenseListProps.onRefresh || (() => {})
                                }
                              />
                            </ExpenseListSection>
                          )}
                        </div>
                      </TabsContent>
                    )}

                    {/* Allocation Tab */}
                    {hasAllocations && (
                      <TabsContent value="allocations" className="mt-0">
                        <div className="space-y-5">
                          <BudgetSection
                            type="allocations"
                            data={activeAllocations}
                            showHeader={false}
                          />

                          {showMinistryBreakdown && (
                            <MinistryBudgetSummary
                              budgets={ministryBudgets}
                              expenses={activeExpenses}
                            />
                          )}

                          {/* Detailed Allocation List */}
                          {showDetailedLists && (
                            <div>
                              <h3 className="mb-3 text-base font-semibold text-foreground">
                                All Budget Requests
                              </h3>
                              <AllocationRequestList
                                requests={activeAllocations}
                                isLoading={
                                  allocationListProps.isLoading || false
                                }
                                userRole={
                                  allocationListProps.userRole || "requester"
                                }
                                onRefresh={
                                  allocationListProps.onRefresh || (() => {})
                                }
                              />
                            </div>
                          )}
                        </div>
                      </TabsContent>
                    )}
                  </div>
              </div>
            </div>
          </Tabs>
        </div>
      ) : (
        // Empty state
        <div className="rounded-xl border border-dashed bg-card py-12 text-center">
          <div className="space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted">
              <BarChart3 className="h-6 w-6 text-muted-foreground" />
            </div>
            <div>
              <h3 className="mb-1.5 text-base font-semibold">No Budget Activity</h3>
              <p className="text-sm text-muted-foreground">
                Start by creating an expense request or budget allocation
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default BudgetOverview;
