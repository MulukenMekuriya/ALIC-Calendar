/**
 * My Church — the member-facing side of the app.
 *
 * Until now a signed-in member could edit their phone number and see their
 * ministry assignments, and that was the whole of it. Everything else the
 * church knew about them was reachable only by telephoning the office.
 *
 * WHAT THIS DELIBERATELY DOES NOT SHOW
 * ------------------------------------
 *  - A household giving total. The portal shows what THIS PERSON gave; the
 *    household figure belongs on the statement the treasurer issues, which the
 *    household receives together. Putting a spouse's total behind one login
 *    turns a shared document into something one spouse can look up about the
 *    other.
 *  - Where a child is right now. The kids history is history: finished
 *    Sundays, and who collected them. Live room location is a question asked
 *    of a person standing at the check-in desk, not of any login that can be
 *    phished.
 *
 * THE OVERVIEW IS NO LONGER A RECEIPT
 * -----------------------------------
 * It used to be six numbers about the past and a button. It now leads with
 * what is happening next and what is waiting on the member, and every number
 * on it opens the thing it counts. The composition lives in
 * components/OverviewTab, which carries its own reasoning; this file keeps the
 * tabs, the routing and the data the tabs share.
 *
 * AND IT IS NO LONGER READ-ONLY
 * -----------------------------
 * Four things a member knows better than the office does are now theirs to
 * change: their household's address and telephone number, the children of
 * that household, the ministries they serve in, and the group they attend.
 * Each tab's component carries the argument for its own boundary, and the
 * boundaries themselves are drawn in the database — see the header of
 * supabase/migrations/20260322080000, which is the one place to read if the
 * question is "why can a member do THAT but not THIS".
 *
 * The short version: a member may correct facts about themselves and their own
 * household. They may not add an adult to a household (it decides who may
 * collect a child), remove anybody (removal is not discoverable), touch
 * medical or custody records (those are read at the desk with the child
 * standing there), or give themselves a leadership role (the leadership
 * reports are the church's account of who runs what, not a self-description).
 */

import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import DashboardLayout from "@/shared/components/layout/DashboardLayout";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Tabs, TabsContent } from "@/shared/components/ui/tabs";
import { TopBarTabsList, TopBarTabsTrigger } from "@/shared/components/layout/PageTabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  Loader2,
  HandCoins,
  Info,
  Route,
  Phone,
} from "lucide-react";
import { useAuth } from "@/shared/contexts/AuthContext";
import { useOrganization } from "@/shared/contexts/OrganizationContext";
import { MyInformation } from "@/modules/members/components/MyInformation";
import { useMyGiving, useMyGivingYears } from "@/modules/giving/hooks";
import { formatMoney, METHOD_LABELS } from "@/modules/giving/utils/money";
import { greeting } from "../utils/whenIsIt";
import { ConsentCard } from "../components/ConsentCard";
import { MyPassCard } from "../components/MyPassCard";
import { PreCheckInCard } from "../components/PreCheckInCard";
import {
  OverviewTab,
  MyStatementButton,
  GiveButton,
  WhatsOnCard,
  MyGroupsCard,
  MyServingCard,
  MyRecordCard,
  HouseholdTab,
  ChildrenTab,
  GivingByYearCard,
  BudgetSmsCard,
} from "../components";
import { useMyWorkflowCards } from "@/modules/workflows/hooks";
import {
  usePortalSummary,
  useMyHouseholdMembers,
  useMyChildren,
  useMyChildrenCheckIns,
  useMyUpcomingEvents,
} from "../hooks";

export default function MyChurchPage() {
  const { user } = useAuth();
  const { currentOrganization } = useOrganization();
  const orgId = currentOrganization?.id;
  /*
   * The tab lives in the URL so a section survives a reload and can be linked
   * to directly. No sidebar item points here any more — "My Children" was a
   * second entry for a tab this page already had, and was removed — but the
   * tab strip is still the only way in, so the URL has to carry it. Derived
   * rather than held in state: `children` and `myCards` arrive asynchronously,
   * and a useState seeded before they load would keep whichever tab was legal
   * at mount and ignore the one actually asked for.
   */
  const [searchParams, setSearchParams] = useSearchParams();
  const setTab = (next: string) =>
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next === "overview") p.delete("tab");
        else p.set("tab", next);
        return p;
      },
      // A tab is not a place you want to press Back through six times.
      { replace: true }
    );

  /*
   * The consent reminder email links to ?tab=children&consent=1, which opens
   * the form at once. Cleared as soon as it has, so a reload does not open it
   * again over whatever the parent went on to do.
   */
  const openConsent = searchParams.get("consent") === "1";
  const consentOpened = useCallback(
    () =>
      setSearchParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          p.delete("consent");
          return p;
        },
        { replace: true }
      ),
    [setSearchParams]
  );

  const { data: summary, isLoading } = usePortalSummary(orgId);
  const linked = summary?.linked === true;

  const { data: household } = useMyHouseholdMembers(linked);
  const { data: children } = useMyChildren(linked);
  const { data: checkIns } = useMyChildrenCheckIns(30, linked);
  const { data: givingYears } = useMyGivingYears();
  const [givingYear, setGivingYear] = useState<number | null>(null);
  const { data: gifts } = useMyGiving(givingYear);
  const { data: myCards } = useMyWorkflowCards(orgId);
  /*
   * Fetched here rather than inside OverviewTab, because the unlinked panel
   * shows the same list and OverviewTab never renders for an unlinked login.
   * React Query dedupes the two readers on the shared key, so this is one
   * request either way.
   */
  const { data: unlinkedEvents } = useMyUpcomingEvents(orgId, 4);

  /*
   * ONE instant for the whole render.
   *
   * The overview asks the clock four separate questions — is this event on
   * now, is last year's statement ready, whose birthday is this month, is it
   * morning — and if each one called `new Date()` they could land either side
   * of midnight and contradict each other. Memoised on mount rather than
   * ticking: this is a page somebody reads for thirty seconds, and a heading
   * that changes itself while being read is a distraction, not a feature.
   */
  const now = useMemo(() => new Date(), []);

  // Years a statement can honestly be issued for: everything before the one
  // being lived. Newest first, because that is the one anybody asks for.
  const closedGivingYears = (givingYears ?? [])
    .filter((year) => year.tax_year < now.getFullYear())
    .sort((a, b) => b.tax_year - a.tax_year);

  const hasCards = (myCards?.length ?? 0) > 0;

  // Only tabs that are actually rendered; anything else falls back rather than
  // showing a tab strip with nothing selected.
  const TABS = ["overview", "household", "giving", "children", "details"];
  const requested = searchParams.get("tab") ?? "overview";
  const tab = TABS.includes(requested) || (requested === "followups" && hasCards)
    ? requested
    : "overview";

  if (isLoading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center py-20 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin mr-2" />
          Loading your details…
        </div>
      </DashboardLayout>
    );
  }

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            {/*
              The greeting is keyed to the reader's own clock, and the standing
              of the person reading it sits directly under their name.

              "You are recorded as Member since 2019" used to be a sentence
              stranded at the bottom of the overview, below a giving card,
              under everything else — which is a strange place to put the one
              line on the page that says what this person is to the church.
            */}
            <div>
              <h1 className="page-title">
                {summary?.display_name
                  ? `${greeting(now)}, ${summary.display_name.split(" ")[0]}`
                  : "My Church"}
              </h1>
              <div className="page-sub mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span>{currentOrganization?.name ?? ""}</span>
                {summary?.membership_status && (
                  <>
                    <span aria-hidden>·</span>
                    <Badge variant="info">{summary.membership_status}</Badge>
                  </>
                )}
                {summary?.member_since && (
                  <>
                    <span aria-hidden>·</span>
                    <span>Member since {summary.member_since}</span>
                  </>
                )}
              </div>
            </div>
          </div>
          <GiveButton className="w-full sm:w-auto" />
        </div>

        {!linked ? (
          /*
           * An account waiting to be linked is not a dead end.
           *
           * It cannot be shown a household, a gift or a child, because there
           * is no member record to read any of those from. It CAN be shown
           * what is on at church — that calendar is published to anonymous
           * visitors already — and it can still be used to give and to correct
           * a phone number. What was here before was the apology alone.
           */
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <Info className="h-4 w-4" />
                  Your login is not linked to a member record yet
                </CardTitle>
                <CardDescription>
                  Until an administrator links them, we cannot show your
                  household, your giving or your children's check-ins here. You
                  can still update your own contact details below, and giving
                  online works either way.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <MyInformation userId={user?.id} />
              </CardContent>
            </Card>
            <WhatsOnCard events={unlinkedEvents} now={now} />
          </div>
        ) : (
          <Tabs value={tab} onValueChange={setTab}>
            {/*
              The tabs live in the shell's top bar (pills on a phone, an
              underline strip from md up). Only the list moves, through a
              portal; the value and ?tab= sync are unchanged.
            */}
            <TopBarTabsList aria-label="My Church">
              <TopBarTabsTrigger value="overview">Overview</TopBarTabsTrigger>
              <TopBarTabsTrigger value="household">My household</TopBarTabsTrigger>
              <TopBarTabsTrigger value="giving">My giving</TopBarTabsTrigger>
              <TopBarTabsTrigger value="children">My children</TopBarTabsTrigger>
              {hasCards && (
                <TopBarTabsTrigger value="followups">My follow-ups</TopBarTabsTrigger>
              )}
              <TopBarTabsTrigger value="details">My details</TopBarTabsTrigger>
            </TopBarTabsList>

            {/* ------------------------------------------------------------ */}
            <TabsContent value="overview" className="mt-0">
              <OverviewTab
                organizationId={orgId}
                summary={summary}
                household={household}
                myChildren={children}
                givingYears={givingYears}
                myCards={myCards}
                onOpenTab={setTab}
                now={now}
              />
            </TabsContent>

            {/* ------------------------------------------------------------ */}
            {/* The roster comes down with the page, because the overview reads
                it too; the address and the edit buttons are HouseholdTab's own
                business and are fetched when the tab is opened. */}
            <TabsContent value="household" className="mt-0 space-y-4">
              {/* The check-in and pickup pass (20260322442800). */}
              <MyPassCard enabled={linked} />
              <HouseholdTab
                household={household}
                organizationId={orgId}
                enabled={linked}
              />
            </TabsContent>

            {/* ------------------------------------------------------------ */}
            <TabsContent value="giving" className="mt-0 space-y-4">
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <HandCoins className="h-4 w-4" />
                        My giving
                      </CardTitle>
                      <CardDescription>
                        Gifts recorded against your own name. Your household's
                        year-end statement comes from the church office and may
                        include more than this.
                      </CardDescription>
                    </div>
                    <GiveButton variant="outline" size="sm" />
                  </div>
                </CardHeader>
                <CardContent>
                  {(givingYears?.length ?? 0) === 0 ? (
                    <p className="text-sm text-muted-foreground">
                      Nothing recorded yet. Gifts show up here once the finance
                      team has entered or imported them, which is usually within
                      a week.
                    </p>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant={givingYear === null ? "default" : "outline"}
                          size="sm"
                          onClick={() => setGivingYear(null)}
                        >
                          All years
                        </Button>
                        {givingYears!.map((year) => (
                          <Button
                            key={year.tax_year}
                            variant={givingYear === year.tax_year ? "default" : "outline"}
                            size="sm"
                            onClick={() => setGivingYear(year.tax_year)}
                          >
                            {year.tax_year} · {formatMoney(year.total_cents)}
                          </Button>
                        ))}
                      </div>

                      {/*
                        Statements for finished years only.

                        A contribution statement is a document about a closed
                        year — it is what somebody attaches to a tax return.
                        Offering one for the year still running would produce a
                        piece of paper headed "2026 Contribution Statement"
                        that stops in September and is wrong the moment the
                        next gift is recorded. The running year's total is on
                        the button above, where a running total belongs.
                      */}
                      {closedGivingYears.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                          <span className="text-sm text-muted-foreground mr-1">
                            Statements:
                          </span>
                          {closedGivingYears.map((year) => (
                            <MyStatementButton
                              key={year.tax_year}
                              organizationId={orgId}
                              year={year.tax_year}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>

              <GivingByYearCard years={givingYears} now={now} />

              {(gifts?.length ?? 0) > 0 && (
                <Card>
                  <CardContent className="p-0">
                    <Table className="stack-table">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Date</TableHead>
                          <TableHead>Fund</TableHead>
                          <TableHead>Method</TableHead>
                          <TableHead className="text-right">Amount</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {gifts!.map((gift) => (
                          <TableRow key={gift.id}>
                            <TableCell data-label="Date" className="whitespace-nowrap">{gift.received_on}</TableCell>
                            <TableCell data-label="Fund">
                              {gift.fund_name}
                              {!gift.is_tax_deductible && (
                                <Badge variant="secondary" className="ml-1.5">
                                  not deductible
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell data-label="Method">{METHOD_LABELS[gift.method] ?? gift.method}</TableCell>
                            <TableCell data-label="Amount" className="text-right font-medium tabular-nums whitespace-nowrap">
                              {formatMoney(gift.amount_cents)}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* ------------------------------------------------------------ */}
            {/* Always rendered, never gated on hasChildren: `children` arrives
                asynchronously, so gating would pop the tab into the strip a
                beat after the page settled, and a household that gains a child
                should not have to hunt for where its history went. The empty
                state inside says plainly when there is nothing to show — and
                now offers to add the first one. */}
            <TabsContent value="children" className="mt-0 space-y-4">
              {/* Only while today's service is open (20260322442900). */}
              <PreCheckInCard enabled={linked} />
              <ConsentCard
                enabled={linked}
                autoOpen={openConsent}
                onAutoOpened={consentOpened}
              />
              <ChildrenTab
                children={children}
                checkIns={checkIns}
                organizationId={orgId}
                enabled={linked}
              />
            </TabsContent>

            {/* ------------------------------------------------------------ */}
            {hasCards && (
              <TabsContent value="followups" className="mt-0">
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-base flex items-center gap-2">
                      <Route className="h-4 w-4" />
                      People you are following up
                    </CardTitle>
                    <CardDescription>
                      Open the Follow-up screen to add a note or move a card on.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-0">
                    <Table className="stack-table">
                      <TableHeader>
                        <TableRow>
                          <TableHead>Person</TableHead>
                          <TableHead>Step</TableHead>
                          <TableHead>Due</TableHead>
                          <TableHead>Phone</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {myCards!.map((card) => (
                          <TableRow key={card.card_id}>
                            <TableCell data-label="Person" className="font-medium">{card.person_name}</TableCell>
                            <TableCell data-label="Step">{card.step_name ?? "—"}</TableCell>
                            <TableCell data-label="Due">
                              {card.is_overdue ? (
                                <span className="font-medium text-bad">
                                  {card.due_on}
                                </span>
                              ) : (
                                (card.due_on ?? "—")
                              )}
                            </TableCell>
                            <TableCell data-label="Phone">
                              {card.person_phone ? (
                                <a
                                  href={`tel:${card.person_phone}`}
                                  className="inline-flex items-center gap-1 hover:underline"
                                >
                                  <Phone className="h-3.5 w-3.5" />
                                  {card.person_phone}
                                </a>
                              ) : (
                                "—"
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              </TabsContent>
            )}

            {/* ------------------------------------------------------------ */}
            {/*
              Everything the church has on record ABOUT THIS PERSON, and every
              part of it they may correct themselves: their own contact
              details, where they serve, and which group they are in.

              Drawn from the portal's own components rather than from
              members/MyInformation, which used to be rendered here whole. Two
              of its three cards were wrong in this context — its household
              card duplicated the tab next door, and its serving card resolved
              ministry names through budget.ministries, which a member cannot
              read, so it showed "Unknown ministry". MyRecordCard says why at
              greater length.
            */}
            <TabsContent value="details" className="mt-0 space-y-4">
              <MyRecordCard userId={user?.id} />
              {/* Budget SMS: only for logins that get budget emails. */}
              <BudgetSmsCard enabled={linked} />
              <MyServingCard organizationId={orgId} enabled={linked} />
              <MyGroupsCard organizationId={orgId} enabled={linked} />
            </TabsContent>
          </Tabs>
        )}
      </div>
    </DashboardLayout>
  );
}
