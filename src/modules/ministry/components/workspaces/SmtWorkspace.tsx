/**
 * SMT: batches, participants and their follow-ups, and the report.
 */
import { useState } from "react";
import { Tabs, TabsContent } from "@/shared/components/ui/tabs";
import { TopBarTabsList, TopBarTabsTrigger } from "@/shared/components/layout/PageTabs";
import { SmtBatches } from "../smt/SmtBatches";
import { SmtReport } from "../smt/SmtReport";
import type { CareWorkspace } from "../../types";

export function SmtWorkspace({ workspace }: { workspace: CareWorkspace }) {
  const [tab, setTab] = useState("batches");
  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TopBarTabsList aria-label="SMT views">
        <TopBarTabsTrigger value="batches">Batches</TopBarTabsTrigger>
        <TopBarTabsTrigger value="report">Report</TopBarTabsTrigger>
      </TopBarTabsList>
      <TabsContent value="batches" className="mt-0">
        <SmtBatches workspace={workspace} />
      </TabsContent>
      <TabsContent value="report" className="mt-0">
        <SmtReport workspace={workspace} />
      </TabsContent>
    </Tabs>
  );
}
