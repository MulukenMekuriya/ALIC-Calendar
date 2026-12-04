/**
 * One group's people: add through the PersonPicker, remove by ending the
 * membership (never deleting it). For classes, the teachers come first, and
 * reassigning a teacher ends their membership and starts the new one, so who
 * taught when is kept.
 */
import { useState } from "react";
import { Loader2, Repeat2, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/shared/components/ui/sheet";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { errorMessage } from "@/shared/lib/errorMessage";
import { groupService, splitMemberships } from "../../services/groupService";
import { PersonPicker, personLabel } from "../PersonPicker";
import type { CareWorkspace, GroupWithPeople, PersonLite, RoleRef } from "../../types";
import { formatDay } from "../../utils/labels";

type Membership = GroupWithPeople["memberships"][number];

interface Props {
  workspace: CareWorkspace;
  group: GroupWithPeople | null;
  roles: RoleRef[];
  canEdit: boolean;
  withTeachers: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => void;
}

export function GroupRosterSheet({ workspace, group, roles, canEdit, withTeachers, onOpenChange, onChanged }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState<"member" | "teacher" | null>(null);
  const [replacing, setReplacing] = useState<Membership | null>(null);
  const memberRole = roles.find((r) => r.code === "member");
  const teacherRole = roles.find((r) => r.code === "teacher");
  // Home cells may record a leader or host as well as members.
  const roleChoices = withTeachers
    ? memberRole
      ? [memberRole]
      : []
    : roles.filter((r) => r.code === "member" || r.is_leadership_role);
  const [roleId, setRoleId] = useState<string>("");

  if (!group) return null;
  const { teachers, members, leaders } = splitMemberships(group);
  const listed = withTeachers ? members : group.memberships;
  const currentIds = group.memberships.map((m) => m.person_id);

  const run = async (key: string, work: () => Promise<void>, done: string) => {
    setBusy(key);
    try {
      await work();
      toast.success(done);
      onChanged();
    } catch (e) {
      toast.error("That did not save", { description: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const add = (p: PersonLite, kind: "member" | "teacher") => {
    const role = kind === "teacher" ? teacherRole : roles.find((r) => r.id === roleId) ?? memberRole;
    if (!role) {
      toast.error(`There is no "${kind}" role set up in this branch.`);
      return;
    }
    setAdding(null);
    void run(
      `add-${p.id}`,
      () => groupService.addMember(workspace.organization_id, group.id, p.id, role.id),
      `${personLabel(p)} added to ${group.name}`,
    );
  };

  const replace = (old: Membership, p: PersonLite) => {
    if (!teacherRole) return;
    setReplacing(null);
    void run(
      `rep-${old.id}`,
      async () => {
        await groupService.endMember(old.id);
        await groupService.addMember(workspace.organization_id, group.id, p.id, teacherRole.id);
      },
      `${personLabel(p)} now teaches ${group.name}`,
    );
  };

  const row = (m: Membership, teacher = false) => (
    <li key={m.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-foreground">
          {m.person ? personLabel(m.person) : "Unknown person"}
        </span>
        <span className="block text-xs text-muted-foreground">Since {formatDay(m.start_date)}</span>
      </span>
      {!teacher && m.role && m.role.code !== "member" && <Badge variant="info">{m.role.display_name}</Badge>}
      {canEdit && teacher && (
        <Button size="sm" variant="outline" onClick={() => setReplacing(m)} disabled={!!busy}>
          <Repeat2 className="h-3.5 w-3.5" /> Reassign
        </Button>
      )}
      {canEdit && (
        <Button
          size="sm"
          variant="ghost"
          aria-label={`Remove ${m.person ? personLabel(m.person) : "person"}`}
          disabled={!!busy}
          onClick={() =>
            void run(m.id, () => groupService.endMember(m.id), `${m.person ? personLabel(m.person) : "They"} left ${group.name}`)
          }
        >
          {busy === m.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserMinus className="h-4 w-4" />}
        </Button>
      )}
    </li>
  );

  return (
    <Sheet open={!!group} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{group.name}</SheetTitle>
          <SheetDescription>
            {group.type_name}
            {canEdit ? " · removing someone ends their membership today; the history is kept." : " · read-only: another ministry runs this group."}
          </SheetDescription>
        </SheetHeader>

        <div className="mt-5 space-y-6">
          {withTeachers && (
            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Teachers ({teachers.length})</h3>
                {canEdit && adding !== "teacher" && (
                  <Button size="sm" variant="outline" onClick={() => setAdding("teacher")}>
                    <UserPlus className="h-3.5 w-3.5" /> Assign
                  </Button>
                )}
              </div>
              {adding === "teacher" && (
                <PersonPicker
                  organizationId={workspace.organization_id}
                  excludeIds={teachers.map((t) => t.person_id)}
                  onPick={(p) => add(p, "teacher")}
                  autoFocus
                />
              )}
              {replacing && (
                <div className="space-y-2 rounded-lg border bg-table-head p-3">
                  <p className="text-sm">
                    Who takes over from {replacing.person ? personLabel(replacing.person) : "this teacher"}?
                  </p>
                  <PersonPicker
                    organizationId={workspace.organization_id}
                    excludeIds={teachers.map((t) => t.person_id)}
                    onPick={(p) => replace(replacing, p)}
                    autoFocus
                  />
                  <Button size="sm" variant="ghost" onClick={() => setReplacing(null)}>
                    Cancel
                  </Button>
                </div>
              )}
              {teachers.length === 0 ? (
                <p className="text-sm text-muted-foreground">No teacher assigned yet.</p>
              ) : (
                <ul className="divide-y rounded-md border">{teachers.map((t) => row(t, true))}</ul>
              )}
            </section>
          )}

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {withTeachers ? "Students" : "People"} ({listed.length})
                {!withTeachers && leaders.length > 0 && (
                  <span className="ml-1 font-normal text-muted-foreground">· {leaders.length} leading</span>
                )}
              </h3>
              {canEdit && adding !== "member" && (
                <Button size="sm" variant="outline" onClick={() => setAdding("member")}>
                  <UserPlus className="h-3.5 w-3.5" /> Add
                </Button>
              )}
            </div>
            {adding === "member" && (
              <div className="space-y-2">
                {roleChoices.length > 1 && (
                  <select
                    aria-label="Role in the group"
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                    value={roleId || memberRole?.id || ""}
                    onChange={(e) => setRoleId(e.target.value)}
                  >
                    {roleChoices.map((r) => (
                      <option key={r.id} value={r.id}>
                        As {r.display_name.toLowerCase()}
                      </option>
                    ))}
                  </select>
                )}
                <PersonPicker
                  organizationId={workspace.organization_id}
                  excludeIds={currentIds}
                  onPick={(p) => add(p, "member")}
                  autoFocus
                />
              </div>
            )}
            {listed.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nobody in this group yet.</p>
            ) : (
              <ul className="divide-y rounded-md border">{listed.map((m) => row(m))}</ul>
            )}
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}
