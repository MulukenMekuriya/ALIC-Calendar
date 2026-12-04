/**
 * Visitation.
 *
 * Simple Visitation (Mulu, 2 Dec): top tabs in the app's usual style.
 *
 *   Who needs a visit (default) | Assign a visit | I made a visit | More ▾
 *
 * The list's Assign / Visited buttons switch to the matching tab, prefilled.
 * The office views are unchanged and all still here, under "More": the
 * coverage board, assignments, my visits, visits and follow-ups, prayer
 * requests, and keeping member records up to date. Pastors (the Pastoral
 * care grant) get this workspace too.
 */
import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { Tabs, TabsContent } from "@/shared/components/ui/tabs";
import { TOP_TAB_CLASS, TopBarTabsList, TopBarTabsTrigger } from "@/shared/components/layout/PageTabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/shared/lib/utils";
import { CoverageBoard } from "../visitation/CoverageBoard";
import { AssignmentsPanel } from "../visitation/AssignmentsPanel";
import { VisitsPanel } from "../visitation/VisitsPanel";
import { PrayerPanel } from "../visitation/PrayerPanel";
import { PersonCareSheet } from "../visitation/PersonCareSheet";
import { AssignmentDialog } from "../visitation/AssignmentDialog";
import { LogVisitDialog } from "../visitation/LogVisitDialog";
import { NeedsVisitList } from "../visitation/simple/NeedsVisitList";
import { AssignVisitScreen } from "../visitation/simple/AssignVisitScreen";
import { MadeVisitScreen } from "../visitation/simple/MadeVisitScreen";
import type { TargetRef } from "../visitation/fields";
import type { CareWorkspace } from "../../types";

/** The leader's three tabs. "Who needs a visit" is the default. */
export const SIMPLE_TABS = [
  { value: "needs", label: "Who needs a visit" },
  { value: "assign", label: "Assign a visit" },
  { value: "visited", label: "I made a visit" },
] as const;

/** The office views under "More", exactly the tabs Visitation had before. */
export const OFFICE_TABS = [
  { value: "board", label: "Coverage board" },
  { value: "assignments", label: "Assignments" },
  { value: "mine", label: "My visits" },
  { value: "visits", label: "Visits & follow-ups" },
  { value: "prayer", label: "Prayer requests" },
] as const;

type Tab = (typeof SIMPLE_TABS)[number]["value"] | (typeof OFFICE_TABS)[number]["value"];
const isOffice = (t: Tab) => OFFICE_TABS.some((o) => o.value === t);

export function VisitationWorkspace({ workspace }: { workspace: CareWorkspace }) {
  const [tab, setTab] = useState<Tab>("needs");
  // Who the Assign / I made a visit forms start with, and a key so each
  // prefill (or each finished form) starts fresh.
  const [prefill, setPrefill] = useState<TargetRef | null>(null);
  const [formKey, setFormKey] = useState(0);

  // Office views' own sheet and dialogs, as before.
  const [personId, setPersonId] = useState<string | null>(null);
  const [assignFor, setAssignFor] = useState<TargetRef | null>(null);
  const [logFor, setLogFor] = useState<TargetRef | null>(null);

  const go = (t: Tab, target: TargetRef | null = null) => {
    setPrefill(target);
    setFormKey((k) => k + 1);
    setTab(t);
  };
  const done = () => go("needs");
  const officeLabel = OFFICE_TABS.find((o) => o.value === tab)?.label;

  return (
    <>
      <Tabs value={tab} onValueChange={(v) => go(v as Tab)}>
        <TopBarTabsList aria-label="Visitation views">
          {SIMPLE_TABS.map((t) => (
            <TopBarTabsTrigger key={t.value} value={t.value}>
              {t.label}
            </TopBarTabsTrigger>
          ))}
          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                TOP_TAB_CLASS,
                // Looks like the active tab while an office view is open.
                isOffice(tab) &&
                  "bg-primary text-primary-foreground md:border-primary md:bg-transparent md:text-primary",
              )}
            >
              {officeLabel ? `More: ${officeLabel}` : "More"}
              <ChevronDown className="h-4 w-4" aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" aria-label="More: the office views">
              {OFFICE_TABS.map((o) => (
                <DropdownMenuItem key={o.value} onSelect={() => go(o.value)} className="min-h-11">
                  {o.label}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </TopBarTabsList>

        <TabsContent value="needs" className="mt-0">
          <NeedsVisitList
            workspace={workspace}
            onAssign={(t) => go("assign", t)}
            onVisited={(t) => go("visited", t)}
          />
        </TabsContent>
        <TabsContent value="assign" className="mt-0">
          <AssignVisitScreen key={formKey} workspace={workspace} target={prefill} onDone={done} />
        </TabsContent>
        <TabsContent value="visited" className="mt-0">
          <MadeVisitScreen key={formKey} workspace={workspace} target={prefill} onDone={done} />
        </TabsContent>

        <TabsContent value="board" className="mt-0">
          <CoverageBoard
            workspace={workspace}
            actions={{
              openPerson: (r) => setPersonId(r.person_id),
              assign: setAssignFor,
              logVisit: setLogFor,
            }}
          />
        </TabsContent>
        <TabsContent value="assignments" className="mt-0">
          <AssignmentsPanel workspace={workspace} />
        </TabsContent>
        <TabsContent value="mine" className="mt-0">
          <AssignmentsPanel workspace={workspace} mine />
        </TabsContent>
        <TabsContent value="visits" className="mt-0">
          <VisitsPanel workspace={workspace} />
        </TabsContent>
        <TabsContent value="prayer" className="mt-0">
          <PrayerPanel workspace={workspace} />
        </TabsContent>
      </Tabs>

      <PersonCareSheet
        workspace={workspace}
        personId={personId}
        onOpenChange={(o) => !o && setPersonId(null)}
        onAssign={setAssignFor}
        onLogVisit={setLogFor}
      />
      <AssignmentDialog
        workspace={workspace}
        open={!!assignFor}
        onOpenChange={(o) => !o && setAssignFor(null)}
        target={assignFor}
      />
      <LogVisitDialog workspace={workspace} open={!!logFor} onOpenChange={(o) => !o && setLogFor(null)} target={logFor} />
    </>
  );
}
