/**
 * A workspace's groups: list, create, edit, archive / restore, and each
 * group's roster. Used by Home cell, Youth (classes) and True Vine.
 */
import { useState } from "react";
import { Layers, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { Switch } from "@/shared/components/ui/switch";
import { Label } from "@/shared/components/ui/label";
import { errorMessage } from "@/shared/lib/errorMessage";
import { groupService } from "../../services/groupService";
import { useBranchMinistries, useRefresh, useRooms } from "../../hooks/useMinistryData";
import { Empty, ErrorNote, Loading, Section } from "../common";
import { GroupsTable } from "./GroupsTable";
import { GroupDialog } from "./GroupDialog";
import { GroupRosterSheet } from "./GroupRosterSheet";
import { useWorkspaceGroups } from "./useWorkspaceGroups";
import type { CareWorkspace, GroupWithPeople } from "../../types";

export function GroupsPanel({ workspace }: { workspace: CareWorkspace }) {
  const [archived, setArchived] = useState(false);
  const { mode, types, roles, groups, isLoading, error, canEdit } = useWorkspaceGroups(workspace, archived);
  const ministries = useBranchMinistries(workspace.organization_id);
  const rooms = useRooms(workspace.organization_id, mode.withRoom);
  const refresh = useRefresh();

  const [editing, setEditing] = useState<GroupWithPeople | "new" | null>(null);
  const [rosterId, setRosterId] = useState<string | null>(null);
  const roster = groups.find((g) => g.id === rosterId) ?? null;

  const archive = async (g: GroupWithPeople, active: boolean) => {
    try {
      await groupService.update(g.id, { is_active: active });
      toast.success(active ? `${g.name} restored` : `${g.name} archived`, {
        description: active ? undefined : "Its people and history are kept. Restore it any time.",
      });
      refresh();
    } catch (e) {
      toast.error("That did not save", { description: errorMessage(e) });
    }
  };

  const own = groups.filter((g) => canEdit(g)).length;

  return (
    <Section
      title={mode.plural}
      icon={<Layers className="h-4 w-4 text-muted-foreground" aria-hidden />}
      count={groups.length}
      actions={
        <>
          <div className="flex items-center gap-2">
            <Switch id={`arch-${workspace.ministry_id}`} checked={archived} onCheckedChange={setArchived} />
            <Label htmlFor={`arch-${workspace.ministry_id}`} className="text-[13px] font-normal text-text-secondary">
              Show archived
            </Label>
          </div>
          <Button size="sm" onClick={() => setEditing("new")} disabled={types.length === 0}>
            <Plus className="h-4 w-4" /> New {mode.noun}
          </Button>
        </>
      }
    >
      {error ? (
        <div className="p-4">
          <ErrorNote error={error} what="the groups" />
        </div>
      ) : isLoading ? (
        <Loading />
      ) : groups.length === 0 ? (
        <Empty>
          No {mode.plural.toLowerCase()} yet. Add the first one with &ldquo;New {mode.noun}&rdquo;.
        </Empty>
      ) : (
        <>
          {!mode.ownOnly && own < groups.length && (
            <p className="border-b border-row-border px-4 py-2 text-xs text-muted-foreground sm:px-5">
              Every home cell and Bible study in the branch is listed. You manage the {own} that belong to{" "}
              {workspace.name}; the rest are read-only.
            </p>
          )}
          <GroupsTable
            groups={groups}
            canEdit={canEdit}
            ministries={ministries.data ?? []}
            rooms={rooms.data ?? []}
            withHost={mode.withHost}
            withRoom={mode.withRoom}
            withTeachers={mode.withTeachers}
            onRoster={(g) => setRosterId(g.id)}
            onEdit={(g) => setEditing(g)}
            onArchive={archive}
          />
        </>
      )}

      <GroupDialog
        workspace={workspace}
        types={types}
        rooms={rooms.data}
        withHost={mode.withHost}
        withRoom={mode.withRoom}
        noun={mode.noun}
        group={editing === "new" ? null : editing}
        host={editing && editing !== "new" ? editing.host : null}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        onSaved={refresh}
      />

      <GroupRosterSheet
        workspace={workspace}
        group={roster}
        roles={roles}
        canEdit={roster ? canEdit(roster) : false}
        withTeachers={mode.withTeachers}
        onOpenChange={(o) => !o && setRosterId(null)}
        onChanged={refresh}
      />
    </Section>
  );
}
