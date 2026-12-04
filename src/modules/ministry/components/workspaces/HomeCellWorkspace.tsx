/**
 * Home cell / Bible study: the branch's groups (own ones editable), rosters,
 * who is in which group, and adults in no group.
 */
import { useState } from "react";
import { Tabs, TabsContent } from "@/shared/components/ui/tabs";
import { TabCount, TopBarTabsList, TopBarTabsTrigger } from "@/shared/components/layout/PageTabs";
import { useEveryone } from "../../hooks/useMinistryData";
import { GroupsPanel } from "../groups/GroupsPanel";
import { NotInAnyGroup, WhoIsWhere } from "../groups/GroupLookups";
import { useWorkspaceGroups } from "../groups/useWorkspaceGroups";
import type { CareWorkspace } from "../../types";

export function HomeCellWorkspace({ workspace }: { workspace: CareWorkspace }) {
  const [tab, setTab] = useState("groups");
  const active = useWorkspaceGroups(workspace, false);
  const everyone = useEveryone(workspace.organization_id, tab === "outside");
  const adults = (everyone.data ?? []).filter((p) => !p.is_child);

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TopBarTabsList aria-label="Home cell views">
        <TopBarTabsTrigger value="groups">
          Groups {active.groups.length > 0 && <TabCount>{active.groups.length}</TabCount>}
        </TopBarTabsTrigger>
        <TopBarTabsTrigger value="who">Who is where</TopBarTabsTrigger>
        <TopBarTabsTrigger value="outside">Not in a group</TopBarTabsTrigger>
      </TopBarTabsList>
      <TabsContent value="groups" className="mt-0">
        <GroupsPanel workspace={workspace} />
      </TabsContent>
      <TabsContent value="who" className="mt-0">
        <WhoIsWhere groups={active.groups} isLoading={active.isLoading} />
      </TabsContent>
      <TabsContent value="outside" className="mt-0">
        <NotInAnyGroup
          workspace={workspace}
          title="Adults not in any group"
          people={adults}
          groups={active.groups}
          roles={active.roles}
          canEdit={active.canEdit}
          isLoading={everyone.isLoading || active.isLoading}
          emptyText="Every adult in the branch is in a home cell or Bible study."
        />
      </TabsContent>
    </Tabs>
  );
}
