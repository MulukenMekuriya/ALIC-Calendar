/**
 * Youth and True Vine share a shape: a roster, the ministry's groups (youth
 * classes with rooms and teachers; True Vine groups), and who on the roster is
 * in no group. Headcount and by-status are in the Impact row above.
 */
import { useState } from "react";
import { Tabs, TabsContent } from "@/shared/components/ui/tabs";
import { TabCount, TopBarTabsList, TopBarTabsTrigger } from "@/shared/components/layout/PageTabs";
import { RosterPanel, useRoster } from "../roster/RosterPanel";
import { GroupsPanel } from "../groups/GroupsPanel";
import { NotInAnyGroup } from "../groups/GroupLookups";
import { useWorkspaceGroups } from "../groups/useWorkspaceGroups";
import type { CareWorkspace, PersonLite } from "../../types";

function RosterWorkspace({ workspace, youth }: { workspace: CareWorkspace; youth: boolean }) {
  const [tab, setTab] = useState("roster");
  const roster = useRoster(workspace.ministry_id);
  const groups = useWorkspaceGroups(workspace, false);
  const people = (roster.data ?? [])
    .filter((r) => !r.left_on && r.status !== "inactive" && r.person)
    .map((r) => r.person as PersonLite);
  const noun = youth ? "class" : "group";

  return (
    <Tabs value={tab} onValueChange={setTab}>
      <TopBarTabsList aria-label={youth ? "Youth views" : "True Vine views"}>
        <TopBarTabsTrigger value="roster">
          Roster {people.length > 0 && <TabCount>{people.length}</TabCount>}
        </TopBarTabsTrigger>
        <TopBarTabsTrigger value="groups">{youth ? "Classes" : "Groups"}</TopBarTabsTrigger>
        <TopBarTabsTrigger value="outside">Not in a {noun}</TopBarTabsTrigger>
      </TopBarTabsList>
      <TabsContent value="roster" className="mt-0">
        <RosterPanel workspace={workspace} withFamily={!youth} />
      </TabsContent>
      <TabsContent value="groups" className="mt-0">
        <GroupsPanel workspace={workspace} />
      </TabsContent>
      <TabsContent value="outside" className="mt-0">
        <NotInAnyGroup
          workspace={workspace}
          title={youth ? "Youth not in a class" : "Not in a True Vine group"}
          people={people}
          groups={groups.groups}
          roles={groups.roles}
          canEdit={groups.canEdit}
          isLoading={roster.isLoading || groups.isLoading}
          emptyText={`Everyone on the roster is in a ${noun}.`}
        />
      </TabsContent>
    </Tabs>
  );
}

export function YouthWorkspace({ workspace }: { workspace: CareWorkspace }) {
  return <RosterWorkspace workspace={workspace} youth />;
}

export function TrueVineWorkspace({ workspace }: { workspace: CareWorkspace }) {
  return <RosterWorkspace workspace={workspace} youth={false} />;
}
