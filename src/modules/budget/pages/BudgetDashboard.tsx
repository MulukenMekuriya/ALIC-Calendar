/**
 * Budget Dashboard - Enterprise Budget Management System
 */

import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import DashboardLayout from "@/shared/components/layout/DashboardLayout";
import { Tabs, TabsContent } from "@/shared/components/ui/tabs";
import {
  TopBarTabsList,
  TopBarTabsTrigger,
  TabCount,
} from "@/shared/components/layout/PageTabs";
import { cn } from "@/lib/utils";
import { Button } from "@/shared/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/shared/components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import {
  Loader2,
  DollarSign,
  Plus,
  Wallet,
  ChevronDown,
  ChevronRight,
  BarChart3,
  ShieldAlert,
} from "lucide-react";
import { useAuth } from "@/shared/contexts/AuthContext";
import { useOrganization } from "@/shared/contexts/OrganizationContext";
import { useUserProfile } from "@/hooks/useUserProfile";
import { useFiscalYears, useActiveFiscalYear, useRequestSeason } from "../hooks";
import { useExpenses, useExpenseStatistics } from "../hooks";
import { useOrganizationBudgetSummary } from "../hooks";
import { useAllocationRequests } from "../hooks";
import { useMinistryFlags } from "../hooks";
import {
  ExpenseRequestForm,
  ExpenseList,
  BudgetMetricsGrid,
  EnhancedReportExport,
  BudgetOverview,
  FlaggedMinistriesPanel,
} from "../components";
import { AllocationRequestForm } from "../components/AllocationRequestForm";
import { AllocationRequestList } from "../components/AllocationRequestList";
import { BudgetReviewSection } from "../components/review/BudgetReviewSection";
import BoardBudgetPage from "./BoardBudgetPage";
import { MonthlyBudgetSummary } from "../components/MonthlyBudgetSummary";
import { MinistryFlagBadge } from "../components/MinistryFlagBadge";
import { RequestSeasonBanner } from "../components/RequestSeasonBanner";
import { canStartRequest, seasonMonthDay } from "../utils/requestSeason";
import { format, parseISO } from "date-fns";

function AllocationViewSwitch({
  value,
  onChange,
}: {
  value: "month" | "list";
  onChange: (v: "month" | "list") => void;
}) {
  return (
    <div
      role="group"
      aria-label="Allocations view"
      className="inline-flex overflow-hidden rounded-lg border border-input bg-white"
    >
      {(["month", "list"] as const).map((v, i) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onChange(v)}
          className={cn(
            "px-3 py-2 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            i > 0 && "border-l border-input",
            value === v
              ? "bg-tint font-semibold text-[hsl(var(--primary-hover))]"
              : "font-medium text-body hover:bg-table-head"
          )}
        >
          {v === "month" ? "By month" : "List"}
        </button>
      ))}
    </div>
  );
}

const StaffBudgetDashboard = () => {
  const { user, isAdmin, isTreasury, isFinance, isBoard } = useAuth();
  const { currentOrganization } = useOrganization();
  const { profile } = useUserProfile();

  // State
  const [isExpenseFormOpen, setIsExpenseFormOpen] = useState(false);
  const [isAllocationFormOpen, setIsAllocationFormOpen] = useState(false);
  const [selectedFiscalYearId, setSelectedFiscalYearId] = useState<
    string | null
  >(null);
  const [activeTab, setActiveTab] = useState("overview");
  // Allocations for the office: the by-month review first, the list one click away.
  const [allocationView, setAllocationView] = useState<"month" | "list">("month");

  // A year picked in one branch is that branch's fiscal year id. Kept across a
  // branch switch it points at the other branch's year, and the page went on
  // showing the first branch's requests under the second branch's name.
  useEffect(() => {
    setSelectedFiscalYearId(null);
  }, [currentOrganization?.id]);
  const [isMetricsCollapsed, setIsMetricsCollapsed] = useState(true);

  // Determine if user has elevated permissions (can see all data)
  // The Board is here to read the whole year — one ministry's request means
  // nothing to it without the other twenty beside it — so it sees the
  // organisation's figures like the rest of the office. What it does NOT get
  // is the Leadership Council's steps: a board member's actions are the
  // Board's own, final approval, return or deny, at Sent for Board Review.
  const hasFullAccess = isAdmin || isTreasury || isFinance || isBoard;
  const isContributor = !hasFullAccess;

  const { data: season } = useRequestSeason(currentOrganization?.id);

  // Fetch fiscal years
  const { data: fiscalYears, isLoading: fiscalYearsLoading } = useFiscalYears(
    currentOrganization?.id
  );
  const { data: activeFiscalYear } = useActiveFiscalYear(
    currentOrganization?.id
  );

  // Get current year's fiscal year, or fallback to active fiscal year if it's not a past year
  const currentYear = new Date().getFullYear();
  const currentYearFiscal = fiscalYears?.find((fy) => fy.year === currentYear);
  // The by-month review is about the budget being requested (2027 from
  // September), so until a year is picked it opens on that year, and the year
  // selector above says so. Picking a year changes the whole page, review included.
  const seasonYearFiscal =
    activeTab === "allocations" && allocationView === "month" && season?.fiscal_year
      ? fiscalYears?.find((fy) => fy.year === season.fiscal_year)
      : undefined;
  const effectiveFiscalYearId =
    selectedFiscalYearId ||
    seasonYearFiscal?.id ||
    currentYearFiscal?.id ||
    (activeFiscalYear && activeFiscalYear.year >= currentYear
      ? activeFiscalYear.id
      : undefined);

  // Fetch expenses - filter by requester for contributors
  const expenseFilters = effectiveFiscalYearId
    ? {
        fiscal_year_id: effectiveFiscalYearId,
        ...(isContributor && user?.id ? { requester_id: user.id } : {}),
      }
    : isContributor && user?.id
    ? { requester_id: user.id }
    : undefined;

  const {
    data: expenses,
    isLoading: expensesLoading,
    refetch: refetchExpenses,
  } = useExpenses(currentOrganization?.id, expenseFilters);

  const { data: statistics, isLoading: statisticsLoading } =
    useExpenseStatistics(currentOrganization?.id, effectiveFiscalYearId);

  const { data: budgetSummary, isLoading: summaryLoading } =
    useOrganizationBudgetSummary(
      currentOrganization?.id,
      effectiveFiscalYearId
    );

  // Fetch allocation requests
  const { data: allocationRequests, refetch: refetchAllocationRequests } =
    useAllocationRequests(currentOrganization?.id, effectiveFiscalYearId);

  // Next year's budget requests: open from 1 September to 1 November.
  const { data: seasonRequests } = useAllocationRequests(
    currentOrganization?.id,
    season?.fiscal_year_id ?? undefined,
    { enabled: !!season?.enforced && !!season.fiscal_year_id }
  );
  // In already: anything past a draft, from this person or for their ministry.
  const seasonSubmitted = (seasonRequests ?? []).some(
    (r) =>
      r.status !== "draft" &&
      r.status !== "cancelled" &&
      (r.requester_id === user?.id ||
        (!!profile?.ministry_name &&
          r.ministry?.name?.toLowerCase() === profile.ministry_name.toLowerCase()))
  );
  const canRequestBudget = canStartRequest(season);

  // The emails link here. The reminder's ?request=budget opens the form; a
  // finance notice's ?tab=expenses, ?tab=allocations or (to board@alic.org)
  // ?tab=board opens that list.
  const [searchParams, setSearchParams] = useSearchParams();
  useEffect(() => {
    const request = searchParams.get("request");
    const tab = searchParams.get("tab");
    if (request !== "budget" && !tab) return;
    if (request === "budget") setIsAllocationFormOpen(true);
    if (tab === "overview" || tab === "expenses" || tab === "allocations") {
      setActiveTab(tab);
    }
    // The old Board Review tab is the by-month review inside Allocations now.
    if (tab === "board") setActiveTab("allocations");
    const next = new URLSearchParams(searchParams);
    next.delete("request");
    next.delete("tab");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  // User's expenses (requester's own) - EXCLUDE cancelled
  const myExpenses =
    expenses?.filter(
      (e) => e.requester_id === user?.id && e.status !== "cancelled"
    ) || [];

  // User's allocation requests - EXCLUDE cancelled
  const myAllocationRequests =
    allocationRequests?.filter(
      (r) => r.requester_id === user?.id && r.status !== "cancelled"
    ) || [];

  // Get contributor's ministry IDs from their expenses/allocations
  const contributorMinistryIds = isContributor
    ? [
        ...new Set([
          ...myExpenses.map((e) => e.ministry_id),
          ...myAllocationRequests.map((r) => r.ministry_id),
        ]),
      ]
    : [];

  // Fetch unresolved flags for contributor's ministries
  const { data: allUnresolvedFlags = [] } = useMinistryFlags(
    isContributor && contributorMinistryIds.length > 0
      ? currentOrganization?.id
      : undefined,
    { unresolvedOnly: true }
  );

  const myMinistryFlags = allUnresolvedFlags.filter((f) =>
    contributorMinistryIds.includes(f.ministry_id)
  );

  // Filtered data for admin views - EXCLUDE cancelled
  const activeExpenses =
    expenses?.filter((e) => e.status !== "cancelled") || [];
  const activeAllocationRequests =
    allocationRequests?.filter((r) => r.status !== "cancelled") || [];

  // Get ministry name from user's profile (from DB)
  const userMinistryName =
    profile?.ministry_name ||
    myExpenses[0]?.ministry?.name ||
    myAllocationRequests[0]?.ministry?.name ||
    "Ministries";

  const handleRefresh = () => {
    refetchExpenses();
    refetchAllocationRequests();
  };

  const isLoading =
    fiscalYearsLoading ||
    expensesLoading ||
    statisticsLoading ||
    summaryLoading;

  if (!currentOrganization) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center h-[60vh]">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-5">
        {/* Header: the top bar already says "Budget" */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="page-sub m-0 max-w-[640px]">
            {hasFullAccess
              ? "Manage expenses, track budgets, and process payments"
              : `Submit and track ${userMinistryName.toLowerCase()} expense requests`}
          </p>
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            {/* Fiscal Year Selector */}
            <Select
              value={effectiveFiscalYearId || ""}
              onValueChange={setSelectedFiscalYearId}
            >
              <SelectTrigger aria-label="Fiscal year" className="w-full bg-white sm:w-[180px]">
                <SelectValue placeholder="Select fiscal year" />
              </SelectTrigger>
              <SelectContent>
                {fiscalYears
                  ?.filter((fy) => fy.year >= currentYear - 5)
                  .map((fy) => (
                    <SelectItem key={fy.id} value={fy.id}>
                      {fy.name} {fy.is_active && fy.year >= currentYear && "(Active)"}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>

            <div className="flex flex-1 items-center gap-2 sm:flex-none">
              {/* Enhanced Report Export - Role-based data filtering */}
              {hasFullAccess &&
                (activeExpenses?.length > 0 ||
                  activeAllocationRequests?.length > 0) &&
                user && (
                  <EnhancedReportExport
                    expenses={expenses || []}
                    allocations={allocationRequests || []}
                    userName={user.email || "User"}
                    organizationName={currentOrganization.name}
                    ministryName="All Ministries"
                    fiscalYearName={
                      fiscalYears?.find((fy) => fy.id === effectiveFiscalYearId)
                        ?.name
                    }
                    isContributor={false}
                  />
                )}
              {isContributor &&
                (myExpenses?.length > 0 || myAllocationRequests?.length > 0) &&
                user && (
                  <EnhancedReportExport
                    expenses={myExpenses}
                    allocations={myAllocationRequests}
                    userName={user.email || "User"}
                    organizationName={currentOrganization.name}
                    ministryName={userMinistryName}
                    fiscalYearName={
                      fiscalYears?.find((fy) => fy.id === effectiveFiscalYearId)
                        ?.name
                    }
                    isContributor={true}
                  />
                )}

              {/* New Request Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="default" className="flex-1 sm:flex-none">
                    <Plus className="mr-1.5 h-4 w-4" />
                    <span className="hidden xs:inline">New&nbsp;</span>Request
                    <ChevronDown className="ml-1.5 h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onClick={() => setIsExpenseFormOpen(true)}>
                    <DollarSign className="mr-2 h-4 w-4" />
                    Expense Request
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => setIsAllocationFormOpen(true)}
                    disabled={!canRequestBudget}
                  >
                    <Wallet className="mr-2 h-4 w-4" />
                    <span className="flex flex-col">
                      Budget Request
                      {!canRequestBudget && season && (
                        <span className="text-xs text-muted-foreground">
                          {season.state === "upcoming"
                            ? `Opens ${seasonMonthDay(season.opens_on)}`
                            : `Closed since ${seasonMonthDay(season.last_day)}`}
                        </span>
                      )}
                    </span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </div>

        <RequestSeasonBanner
          season={season}
          submitted={seasonSubmitted}
          onStart={() => setIsAllocationFormOpen(true)}
          onView={() => {
            setSelectedFiscalYearId(season?.fiscal_year_id ?? null);
            setActiveTab("allocations");
          }}
        />

        {/* Budget, spent, remaining, and the full metrics one click away */}
        {!isLoading && budgetSummary && expenses && hasFullAccess && (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <Card className="px-[18px] py-4">
                <div className="kpi-label">Budget</div>
                <div className="kpi-num">
                  ${budgetSummary.total_allocated.toLocaleString()}
                </div>
              </Card>
              <Card className="px-[18px] py-4">
                <div className="kpi-label">Spent</div>
                <div className="kpi-num">
                  ${budgetSummary.total_spent.toLocaleString()}
                </div>
              </Card>
              <Card className="col-span-2 px-[18px] py-4 md:col-span-1">
                <div className="kpi-label">Remaining</div>
                <div
                  className={cn(
                    "kpi-num",
                    budgetSummary.total_remaining < 0 ? "text-bad" : "text-ok"
                  )}
                >
                  ${budgetSummary.total_remaining.toLocaleString()}
                </div>
              </Card>
            </div>

            <Collapsible
              open={!isMetricsCollapsed}
              onOpenChange={(open) => setIsMetricsCollapsed(!open)}
            >
              <Card>
                <CollapsibleTrigger asChild>
                  <CardHeader className="cursor-pointer rounded-xl px-5 py-3.5 transition-colors hover:bg-table-head collapsible-trigger">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <CardTitle className="flex items-center gap-2">
                          <BarChart3 className="h-4 w-4 text-primary" />
                          Budget Metrics
                        </CardTitle>
                        <p className="mt-0.5 text-[13px] text-muted-foreground">
                          {isMetricsCollapsed
                            ? "Click to view detailed financial metrics"
                            : "Comprehensive overview of budget performance with real-time data"}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-body">
                        <span className="hidden sm:inline">
                          {isMetricsCollapsed ? "Show details" : "Hide details"}
                        </span>
                        {isMetricsCollapsed ? (
                          <ChevronRight className="h-4 w-4 transition-transform collapsible-icon" />
                        ) : (
                          <ChevronDown className="h-4 w-4 transition-transform collapsible-icon" />
                        )}
                      </div>
                    </div>
                  </CardHeader>
                </CollapsibleTrigger>
                <CollapsibleContent className="collapsible-content">
                  <CardContent className="border-t border-row-border px-5 pt-5">
                    <BudgetMetricsGrid
                      budgetSummary={budgetSummary}
                      expenses={expenses || []}
                      allocations={allocationRequests || []}
                    />
                  </CardContent>
                </CollapsibleContent>
              </Card>
            </Collapsible>
          </>
        )}

        {/* Tabs */}
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TopBarTabsList aria-label="Budget sections">
            <TopBarTabsTrigger value="overview">Home</TopBarTabsTrigger>
            <TopBarTabsTrigger value="expenses">
              Expenses
              {hasFullAccess
                ? activeExpenses &&
                  activeExpenses.length > 0 && <TabCount>{activeExpenses.length}</TabCount>
                : myExpenses.length > 0 && <TabCount>{myExpenses.length}</TabCount>}
            </TopBarTabsTrigger>
            <TopBarTabsTrigger value="allocations">
              Allocations
              {hasFullAccess
                ? activeAllocationRequests &&
                  activeAllocationRequests.length > 0 && (
                    <TabCount>{activeAllocationRequests.length}</TabCount>
                  )
                : myAllocationRequests.length > 0 && (
                    <TabCount>{myAllocationRequests.length}</TabCount>
                  )}
            </TopBarTabsTrigger>
          </TopBarTabsList>

          {/* Overview Tab - World Class Analytics */}
          <TabsContent value="overview" className="mt-0 space-y-5">
            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <>
                {/* World-Class Overview for Admin/Treasury/Finance */}
                {hasFullAccess && budgetSummary && activeExpenses && (
                  <>
                    {/* Flagged Ministries Alert Panel */}
                    <FlaggedMinistriesPanel organizationId={currentOrganization?.id} />

                    <BudgetOverview
                      expenses={activeExpenses}
                      allocations={activeAllocationRequests || []}
                      ministryBudgets={budgetSummary.ministry_summaries}
                      title="Organization Overview"
                      description={`Comprehensive view of ${currentOrganization.name} expenses and budget allocations`}
                      showDetailedLists={true}
                      expenseListProps={{
                        isLoading: expensesLoading,
                        // A Board login is neither an approver nor a payer of
                        // expenses; it used to fall through to "finance" here.
                        userRole: isAdmin
                          ? "admin"
                          : isTreasury
                          ? "treasury"
                          : isFinance
                          ? "finance"
                          : "requester",
                        onRefresh: handleRefresh,
                      }}
                      allocationListProps={{
                        isLoading: false,
                        userRole: isAdmin
                          ? "admin"
                          : isTreasury
                          ? "treasury"
                          : isFinance
                          ? "finance"
                          : "board",
                        onRefresh: handleRefresh,
                      }}
                    />

                    {/* Monthly Budget Summary for Admins */}
                    <MonthlyBudgetSummary
                      allocations={allocationRequests || []}
                      title="Monthly Budget Summary"
                      description="Consolidated view of all ministry monthly budget requests"
                    />
                  </>
                )}

                {/* Contributor Flag Notification */}
                {isContributor && myMinistryFlags.length > 0 && (
                  <Card className="border-[#FECDCA] bg-bad-bg">
                    <CardHeader className="pb-3">
                      <div className="flex items-center gap-2">
                        <ShieldAlert className="h-4 w-4 text-bad" />
                        <CardTitle className="text-[#912018]">
                          Ministry Flagged
                        </CardTitle>
                      </div>
                      <CardDescription className="text-[#912018]/80">
                        Your ministry has been flagged. New expense submissions
                        are blocked until the issue is resolved.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-3">
                        {myMinistryFlags.map((flag) => (
                          <div
                            key={flag.id}
                            className="p-3 bg-white rounded-lg border border-[#FECDCA] space-y-1.5"
                          >
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-medium text-sm">
                                {flag.ministry?.name || "Your Ministry"}
                              </span>
                              <MinistryFlagBadge flagType={flag.flag_type} />
                            </div>
                            {flag.notes && (
                              <p className="text-xs text-muted-foreground">
                                {flag.notes}
                              </p>
                            )}
                            <div className="flex items-center gap-3 text-xs text-muted-foreground">
                              <span>
                                Flagged{" "}
                                {format(parseISO(flag.created_at), "MMM d, yyyy")}
                              </span>
                              <span>by {flag.created_by_name}</span>
                            </div>
                            <p className="text-xs text-bad font-medium">
                              Please submit the required documents to the finance
                              team to resolve this flag.
                            </p>
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Contributor View - Personal budget overview */}
                {isContributor && myExpenses && myExpenses.length > 0 && (
                  <>
                    <BudgetOverview
                      expenses={myExpenses}
                      allocations={myAllocationRequests}
                      title={`${userMinistryName} Budget Overview`}
                      description={`${userMinistryName} expense requests and budget allocations`}
                      showDetailedLists={true}
                      showMinistryBreakdown={false}
                      expenseListProps={{
                        isLoading: expensesLoading,
                        userRole: "requester",
                        onRefresh: handleRefresh,
                      }}
                      allocationListProps={{
                        isLoading: false,
                        userRole: "requester",
                        onRefresh: handleRefresh,
                      }}
                    />
                  </>
                )}

                {/* Empty state for contributors with no expenses */}
                {isContributor && myExpenses && myExpenses.length === 0 && (
                  <>
                    {/* Show unified overview even with no expenses if there are allocations */}
                    {myAllocationRequests && myAllocationRequests.length > 0 ? (
                      <BudgetOverview
                        expenses={[]}
                        allocations={myAllocationRequests}
                        title={`${userMinistryName} Budget Overview`}
                        description={`${userMinistryName} budget allocations`}
                        showDetailedLists={true}
                        showMinistryBreakdown={false}
                        expenseListProps={{
                          isLoading: expensesLoading,
                          userRole: "requester",
                          onRefresh: handleRefresh,
                        }}
                        allocationListProps={{
                          isLoading: false,
                          userRole: "requester",
                          onRefresh: handleRefresh,
                        }}
                      />
                    ) : (
                      /* Empty state card */
                      <Card>
                        <CardContent className="pt-6">
                          <div className="text-center py-12">
                            <DollarSign className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                            <h3 className="text-base font-semibold mb-1.5">
                              No Budget Activity
                            </h3>
                            <p className="text-muted-foreground mb-4">
                              Start by creating your first expense request or
                              budget allocation.
                            </p>
                            <Button onClick={() => setIsExpenseFormOpen(true)}>
                              <Plus className="mr-2 h-4 w-4" />
                              Create Expense Request
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    )}
                  </>
                )}
              </>
            )}
          </TabsContent>

          {/* Expenses Tab */}
          <TabsContent value="expenses" className="mt-0 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                {hasFullAccess
                  ? "All Organization Expenses"
                  : `${userMinistryName} Expenses`}
              </h2>
              <p className="page-sub">
                {hasFullAccess
                  ? `View and manage all expense requests across ${currentOrganization.name}`
                  : `View and manage your ${userMinistryName} expense requests`}
              </p>
            </div>
            <ExpenseList
              expenses={hasFullAccess ? activeExpenses || [] : myExpenses}
              isLoading={expensesLoading}
              userRole={
                isAdmin
                  ? "admin"
                  : isTreasury
                  ? "treasury"
                  : isFinance
                  ? "finance"
                  : "requester"
              }
              onRefresh={handleRefresh}
            />
          </TabsContent>

          {/* Allocations Tab */}
          <TabsContent value="allocations" className="mt-0">
            {hasFullAccess && allocationView === "month" ? (
              <div className="space-y-4">
                <AllocationViewSwitch value={allocationView} onChange={setAllocationView} />
                <BudgetReviewSection
                  year={
                    fiscalYears?.find((fy) => fy.id === effectiveFiscalYearId)?.year ??
                    season?.fiscal_year ??
                    currentYear
                  }
                  organizationIds={[currentOrganization.id]}
                  onRefresh={handleRefresh}
                />
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-foreground">
                      {hasFullAccess
                        ? "All Organization Allocations"
                        : `${userMinistryName} Allocations`}
                    </h2>
                    <p className="page-sub">
                      {hasFullAccess
                        ? `View and manage all allocation requests across ${currentOrganization.name}`
                        : `View and manage your ${userMinistryName} allocation requests`}
                    </p>
                  </div>
                  {hasFullAccess && (
                    <AllocationViewSwitch value={allocationView} onChange={setAllocationView} />
                  )}
                </div>
                <AllocationRequestList
                  requests={
                    hasFullAccess
                      ? activeAllocationRequests || []
                      : myAllocationRequests
                  }
                  isLoading={false}
                  userRole={
                    isAdmin
                      ? "admin"
                      : isTreasury
                      ? "treasury"
                      : isFinance
                      ? "finance"
                      : isBoard
                      ? "board"
                      : "requester"
                  }
                  onRefresh={handleRefresh}
                />
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* New Expense Form Dialog */}
      <ExpenseRequestForm
        open={isExpenseFormOpen}
        onOpenChange={setIsExpenseFormOpen}
        onSuccess={handleRefresh}
      />

      {/* New Allocation Request Form Dialog */}
      <AllocationRequestForm
        open={isAllocationFormOpen}
        onOpenChange={setIsAllocationFormOpen}
        onSuccess={handleRefresh}
      />
    </DashboardLayout>
  );
};

/**
 * A login that is only the Board gets its own cut-down page, so the staff
 * queries (expenses, metrics, flags) are never made for it.
 */
const BudgetDashboard = () => {
  const { userOrganizations, loading } = useOrganization();
  const roles = userOrganizations.map((m) => m.role);
  const boardOnly = roles.includes("board") && roles.every((r) => r === "board" || r === "member");
  if (loading) return null;
  return boardOnly ? <BoardBudgetPage /> : <StaffBudgetDashboard />;
};

export default BudgetDashboard;
