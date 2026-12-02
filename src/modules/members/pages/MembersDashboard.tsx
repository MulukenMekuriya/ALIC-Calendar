/**
 * Members Dashboard — the church directory.
 *
 * For a reader of the whole directory: the headline numbers, then tabs for
 * the directory itself, what needs fixing in it, likely duplicates, birthdays
 * and (for admins) who may use the modules. Everyone else sees their own
 * record. The view tabs (All people, Data health, Duplicates, Birthdays) are
 * an underline row inside the page, under the module's route tabs; the
 * headline numbers and the setup cards belong to the "All people" view.
 *
 * The directory is read whole (church.directory_people) and filtered in the
 * browser, so the Data health counts, the table and the export always agree.
 */

import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import DashboardLayout from "@/shared/components/layout/DashboardLayout";
import { Card, CardContent } from "@/shared/components/ui/card";
import { Tabs, TabsContent } from "@/shared/components/ui/tabs";
import { TabCount, TopBarTabsList, TopBarTabsTrigger } from "@/shared/components/layout/PageTabs";
import { Button } from "@/shared/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Plus, Cake, Loader2, FileSpreadsheet } from "lucide-react";
import { useAuth } from "@/shared/contexts/AuthContext";
import { useOrganization } from "@/shared/contexts/OrganizationContext";
import { useCapabilities } from "@/shared/hooks/useCapabilities";
import { MyInformation } from "../components/MyInformation";
import { PersonAvatar } from "../components/PersonAvatar";
import { useMemberStats, useBirthdays } from "../hooks/useMembers";
import { useServingTotals } from "../hooks/useServing";
import { useMembershipStatuses } from "../hooks/useReference";
import { useDirectoryPeople, useDuplicateDismissals } from "../hooks/useDirectory";
import { DirectoryTable } from "../components/DirectoryTable";
import { DataHealthPanel } from "../components/DataHealthPanel";
import { DuplicatesReview } from "../components/DuplicatesReview";
import { ProfileBackfillCard } from "../components/ProfileBackfillCard";
import { MONTH_NAMES } from "../types";
import { displayName } from "../utils/normalize";
import { formatBirthday } from "../utils/age";
import {
  ATTENTION,
  NO_FILTERS,
  duplicateGroups,
  duplicateIds,
  health as directoryHealth,
  type Attention,
  type DirectoryFilters,
} from "../utils/directory";

export default function MembersDashboard() {
  const navigate = useNavigate();
  const { user, isAdmin } = useAuth();
  const { currentOrganization } = useOrganization();
  const { can } = useCapabilities();
  const orgId = currentOrganization?.id;

  // Same split as BudgetDashboard: one route, two very different views.
  // An admin (or someone explicitly granted members.read) gets the whole
  // directory; everyone else gets only their own record. RLS enforces the
  // same boundary server-side, so this is presentation, not protection.
  const hasFullAccess = isAdmin || can("members.read");

  const [tab, setTab] = useState("directory");

  const [filters, setFilters] = useState<DirectoryFilters>(NO_FILTERS);
  const [birthdayMonth, setBirthdayMonth] = useState(new Date().getMonth() + 1);

  const directory = useDirectoryPeople(hasFullAccess ? orgId : undefined);
  const dismissals = useDuplicateDismissals(hasFullAccess ? orgId : undefined);
  const statusesQuery = useMembershipStatuses(orgId);
  const statsQuery = useMemberStats(orgId);
  const servingQuery = useServingTotals(orgId);
  const birthdaysQuery = useBirthdays(orgId, birthdayMonth);

  const people = useMemo(() => directory.data ?? [], [directory.data]);
  const groups = useMemo(() => duplicateGroups(people, dismissals.data ?? []), [people, dismissals.data]);
  const dupes = useMemo(() => duplicateIds(groups), [groups]);
  const health = useMemo(() => directoryHealth(people, groups), [people, groups]);
  const headline = useMemo(() => {
    const adults = people.filter((p) => p.is_active && !p.is_child);
    return {
      members: adults.filter((p) => p.membership_code === "member").length,
      visitors: adults.filter((p) => p.membership_code === "visitor").length,
      adults: adults.length,
    };
  }, [people]);
  const needsWork = ATTENTION.filter((a) => health.counts[a.key] > 0).length;

  const stats = statsQuery.data;
  const serving = servingQuery.data;
  const canWrite = can("members.write");
  const loadingPeople = directory.isLoading;

  // From Data health: the directory filtered to exactly those people, or the
  // duplicates side by side.
  function review(attention: Attention) {
    if (attention === "duplicate") {
      setTab("duplicates");
      return;
    }
    const who = ATTENTION.find((a) => a.key === attention)?.who;
    setFilters({
      ...NO_FILTERS,
      attention,
      type: who === "adults" ? "adults" : who === "children" ? "children" : "all",
    });
    setTab("directory");
  }

  return (
    <DashboardLayout>
      <div className="space-y-5">
        {!hasFullAccess ? (
          <>
            <div>
              <h1 className="page-title">My Information</h1>
              <p className="page-sub mt-1">Your record in the church directory</p>
            </div>
            <MyInformation userId={user?.id} />
          </>
        ) : (
        <>
        {/* Import and Add member sit above the views, so they are on every
            view as they were on main, not only on "All people". */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="page-sub max-w-2xl">
            Everyone the church knows
            {currentOrganization?.name ? ` at ${currentOrganization.name}` : ""} — members, regular
            attendees, visitors and children.
          </p>
          {canWrite && (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => navigate("/members/import")}>
                <FileSpreadsheet className="h-4 w-4" />
                Import
              </Button>
              <Button onClick={() => navigate("/members/new")}>
                <Plus className="h-4 w-4" />
                Add member
              </Button>
            </div>
          )}
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          {/* The module's route tabs (Directory · Households · Follow-up) are
              in the top bar and "Directory" is active for this whole page, so
              these views sit in their own underline row inside the page:
              only one tab in each row ever looks active. */}
          <TopBarTabsList inPage aria-label="Directory views">
            <TopBarTabsTrigger value="directory">All people</TopBarTabsTrigger>
            <TopBarTabsTrigger value="health">
              Data health
              {needsWork > 0 && <TabCount>{needsWork}</TabCount>}
            </TopBarTabsTrigger>
            <TopBarTabsTrigger value="duplicates">
              Duplicates
              {groups.length > 0 && <TabCount>{groups.length}</TabCount>}
            </TopBarTabsTrigger>
            <TopBarTabsTrigger value="birthdays">Birthdays</TopBarTabsTrigger>
          </TopBarTabsList>

          <TabsContent value="directory" className="mt-0 space-y-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <StatCard
                label="People"
                value={health.adults + health.children}
                loading={loadingPeople}
                hint={`${health.adults.toLocaleString("en-US")} adults · ${health.children.toLocaleString("en-US")} children`}
              />
              <StatCard
                label="Members"
                value={headline.members}
                loading={loadingPeople}
                hint={headline.adults ? `${Math.round((headline.members / headline.adults) * 100)}% of adults` : undefined}
              />
              <StatCard
                label="Visitors"
                value={headline.visitors}
                loading={loadingPeople}
                warn={health.counts.no_status > 0}
                hint={
                  health.counts.no_status > 0
                    ? `${health.counts.no_status.toLocaleString("en-US")} adults have no status`
                    : undefined
                }
              />
              <StatCard
                label="Households"
                value={stats?.households}
                loading={statsQuery.isLoading}
                hint={hasFullAccess ? "See them all in Households" : undefined}
                onClick={() => navigate("/members/households")}
              />
              <StatCard
                label="Serving"
                value={serving?.unique_serving_members}
                loading={servingQuery.isLoading}
                /* Distinct people, not assignment rows — a person serving in two
                   ministries counts once here (spec 9.3). */
                hint={
                  serving
                    ? `${serving.assignment_count} assignments · ${serving.members_in_multiple_ministries} in 2+`
                    : undefined
                }
              />
            </div>

            {/* Module access ("Who can use these modules") moved to
                Administration > Users & roles. */}
            <div className="empty:hidden">
              {canWrite && (
                <ProfileBackfillCard
                  organizationId={orgId}
                  memberCount={stats?.active ?? 0}
                  onDone={() => {
                    void statsQuery.refetch();
                    void directory.refetch();
                  }}
                />
              )}
            </div>

            {directory.isError ? (
              <ErrorCard error={directory.error} />
            ) : (
              <DirectoryTable
                organizationId={orgId}
                people={people}
                statuses={statusesQuery.data ?? []}
                duplicates={dupes}
                filters={filters}
                onFiltersChange={setFilters}
                canWrite={canWrite}
                isLoading={loadingPeople}
              />
            )}
          </TabsContent>

          <TabsContent value="health" className="mt-0">
            {loadingPeople ? (
              <div className="flex justify-center py-16">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <DataHealthPanel health={health} onReview={review} />
            )}
          </TabsContent>

          <TabsContent value="duplicates" className="mt-0">
            <DuplicatesReview organizationId={orgId} groups={groups} canWrite={canWrite} />
          </TabsContent>

          <TabsContent value="birthdays" className="mt-0 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="page-sub max-w-2xl">
                Who has a birthday this month. ALIC records the year and month of birth but not the
                day, so people are grouped by month.
              </p>
              <Select
                value={String(birthdayMonth)}
                onValueChange={(v) => setBirthdayMonth(Number(v))}
              >
                <SelectTrigger className="w-[160px]" aria-label="Month">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MONTH_NAMES.map((m, i) => (
                    <SelectItem key={m} value={String(i + 1)}>
                      {m}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="overflow-hidden rounded-xl border bg-card shadow-xs">
              <div className="flex items-center justify-between gap-3 border-b border-row-border px-5 py-3.5">
                <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                  <Cake className="h-4 w-4 text-muted-foreground" aria-hidden />
                  Birthdays in {MONTH_NAMES[birthdayMonth - 1]}
                </h2>
                {!birthdaysQuery.isLoading && (birthdaysQuery.data?.length ?? 0) > 0 && (
                  <span className="text-[13px] text-text-secondary">
                    {birthdaysQuery.data!.length.toLocaleString("en-US")}{" "}
                    {birthdaysQuery.data!.length === 1 ? "person" : "people"}
                  </span>
                )}
              </div>
              {birthdaysQuery.isLoading ? (
                <div className="flex justify-center py-10">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : (birthdaysQuery.data?.length ?? 0) === 0 ? (
                <p className="py-10 text-center text-sm text-muted-foreground">
                  Nobody on file with a birthday in {MONTH_NAMES[birthdayMonth - 1]}.
                </p>
              ) : (
                <ul className="-mb-px -mr-px grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))]">
                  {birthdaysQuery.data!.map((m) => (
                    <li
                      key={m.id}
                      className="flex items-center gap-3 border-b border-r border-row-border px-5 py-3.5"
                    >
                      <PersonAvatar name={displayName(m)} size="md" className="h-8 w-8" />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate font-semibold text-foreground">{displayName(m)}</span>
                        <span className="text-xs text-muted-foreground">{formatBirthday(m)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </TabsContent>
        </Tabs>
        </>
        )}
      </div>
    </DashboardLayout>
  );
}

function StatCard({
  label,
  value,
  loading,
  hint,
  warn,
  onClick,
}: {
  label: string;
  value: number | undefined;
  loading: boolean;
  hint?: string;
  warn?: boolean;
  onClick?: () => void;
}) {
  const body = (
    <>
      <span className="kpi-label">{label}</span>
      <span className="text-2xl font-bold tabular-nums text-foreground">
        {loading ? <Loader2 className="my-1 h-5 w-5 animate-spin text-muted-foreground" /> : (value?.toLocaleString("en-US") ?? "—")}
      </span>
      {hint && <span className={warn ? "text-xs text-warn" : "text-xs text-muted-foreground"}>{hint}</span>}
    </>
  );
  const tile = "flex flex-col gap-0.5 rounded-xl border bg-card px-4 py-3.5 text-left shadow-xs";
  return onClick ? (
    <button type="button" className={`${tile} transition-colors hover:border-tint-border hover:bg-tint/40`} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className={tile}>{body}</div>
  );
}

function ErrorCard({ error }: { error: unknown }) {
  const message = error instanceof Error ? error.message : "Unknown error";
  return (
    <Card className="border-[#FECDCA] bg-bad-bg">
      <CardContent className="p-4">
        <p className="text-sm font-semibold text-bad">Could not load members</p>
        <p className="mt-1 text-xs text-bad/80">{message}</p>
      </CardContent>
    </Card>
  );
}
