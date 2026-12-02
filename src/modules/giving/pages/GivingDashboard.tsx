/**
 * Giving — the donor ledger.
 *
 * Layout: DashboardLayout wrapper; the shell's top bar carries the module
 * title and the Overview | Gifts | Batches | Statements | Funds tabs; the
 * page keeps the Year / Import / Record a gift controls.
 *
 * The route is gated on giving.read, NOT on a staff app_role tier. A counter
 * who is otherwise a plain member holds giving_admin additively, exactly as a
 * check-in volunteer holds kids_volunteer, and gating on the tier would lock
 * out the people this screen is for.
 */

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import DashboardLayout from "@/shared/components/layout/DashboardLayout";
import { Tabs, TabsContent } from "@/shared/components/ui/tabs";
import { TopBarTabsList, TopBarTabsTrigger } from "@/shared/components/layout/PageTabs";
import { Card } from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { Plus, Search, FileSpreadsheet, X } from "lucide-react";
import { useOrganization } from "@/shared/contexts/OrganizationContext";
import { useCapabilities } from "@/shared/hooks/useCapabilities";
import {
  GivingOverviewTab,
  DonationsTable,
  BatchesTab,
  StatementsTab,
  FundsTab,
  RecordGiftDialog,
} from "../components";
import { useGivingFunds } from "../hooks";
import type { DonationFilters } from "../types";

const ALL = "__all__";

/** Two years back is enough for a statement re-run without a date picker. */
function recentYears(): number[] {
  const now = new Date().getFullYear();
  return [now, now - 1, now - 2];
}

export default function GivingDashboard() {
  const navigate = useNavigate();
  const { currentOrganization } = useOrganization();
  const { can } = useCapabilities();
  const orgId = currentOrganization?.id;
  const canWrite = can("giving.write");

  const [tab, setTab] = useState("overview");
  const [year, setYear] = useState(() => new Date().getFullYear());
  const [search, setSearch] = useState("");
  const [fundId, setFundId] = useState<string>(ALL);
  const [onlyUnmatched, setOnlyUnmatched] = useState(false);
  const [batchId, setBatchId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);

  const { data: funds } = useGivingFunds(orgId);

  if (!orgId) {
    return (
      <DashboardLayout>
        <p className="text-muted-foreground">No organization in context.</p>
      </DashboardLayout>
    );
  }

  const filters: DonationFilters = {
    year,
    search,
    fund_id: fundId === ALL ? null : fundId,
    batch_id: batchId,
    only_unmatched: onlyUnmatched,
  };

  const showUnmatched = () => {
    setOnlyUnmatched(true);
    setBatchId(null);
    setTab("gifts");
  };

  const showBatch = (id: string) => {
    setBatchId(id);
    setOnlyUnmatched(false);
    setTab("gifts");
  };

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <p className="page-sub max-w-[680px]">
            {tab === "gifts"
              ? "Every recorded gift. Online gifts arrive automatically; cash and cheques come in through batches."
              : tab === "overview"
                ? `Gifts, counting batches, funds and year-end statements${
                    currentOrganization?.name ? ` for ${currentOrganization.name}` : ""
                  }.`
                : null}
          </p>

          <div className="flex flex-wrap gap-2">
            <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
              <SelectTrigger className="w-24" aria-label="Year">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {recentYears().map((y) => (
                  <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {canWrite && (
              <>
                <Button variant="outline" onClick={() => navigate("/giving/import")}>
                  <FileSpreadsheet className="h-4 w-4 mr-1" />
                  Import
                </Button>
                <Button onClick={() => setRecording(true)}>
                  <Plus className="h-4 w-4 mr-1" />
                  Record a gift
                </Button>
              </>
            )}
          </div>
        </div>

        <Tabs value={tab} onValueChange={setTab}>
          <TopBarTabsList aria-label="Giving sections">
            <TopBarTabsTrigger value="overview">Overview</TopBarTabsTrigger>
            <TopBarTabsTrigger value="gifts">Gifts</TopBarTabsTrigger>
            <TopBarTabsTrigger value="batches">Batches</TopBarTabsTrigger>
            <TopBarTabsTrigger value="statements">Statements</TopBarTabsTrigger>
            <TopBarTabsTrigger value="funds">Funds</TopBarTabsTrigger>
          </TopBarTabsList>

          <TabsContent value="overview" className="mt-0">
            <GivingOverviewTab
              organizationId={orgId}
              year={year}
              onShowUnmatched={showUnmatched}
            />
          </TabsContent>

          <TabsContent value="gifts" className="mt-0">
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center gap-2 border-b border-row-border px-4 py-3">
                <div className="relative min-w-0 flex-[1_1_300px]">
                  <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    className="pl-8"
                    aria-label="Search gifts"
                    placeholder="Search donor, household, cheque number or reference…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
                <Select value={fundId} onValueChange={setFundId}>
                  <SelectTrigger className="w-full sm:w-48" aria-label="Fund">
                    <SelectValue placeholder="All funds" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All funds</SelectItem>
                    {(funds ?? []).map((fund) => (
                      <SelectItem key={fund.id} value={fund.id}>{fund.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <label className="flex h-10 cursor-pointer items-center gap-2 px-1 text-sm text-body">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[hsl(var(--primary))]"
                    checked={onlyUnmatched}
                    onChange={() => setOnlyUnmatched((v) => !v)}
                  />
                  Unmatched only
                </label>
                {batchId && (
                  <Button variant="ghost" size="sm" onClick={() => setBatchId(null)}>
                    <X className="h-4 w-4 mr-1" />
                    Clear batch filter
                  </Button>
                )}
              </div>
              <DonationsTable
                organizationId={orgId}
                filters={filters}
                canWrite={canWrite}
              />
            </Card>
          </TabsContent>

          <TabsContent value="batches" className="mt-0">
            <BatchesTab
              organizationId={orgId}
              canWrite={canWrite}
              onViewBatch={showBatch}
            />
          </TabsContent>

          <TabsContent value="statements" className="mt-0">
            <StatementsTab organizationId={orgId} year={year} />
          </TabsContent>

          <TabsContent value="funds" className="mt-0">
            <FundsTab organizationId={orgId} canWrite={canWrite} />
          </TabsContent>
        </Tabs>
      </div>

      <RecordGiftDialog
        open={recording}
        onOpenChange={setRecording}
        organizationId={orgId}
      />
    </DashboardLayout>
  );
}
