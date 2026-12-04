/**
 * "Who is in which group" (search, with a group filter) and "Not in any
 * group" (with a quick "add to" for the groups this team runs).
 */
import { useMemo, useState } from "react";
import { Search, UserX, Users } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/shared/components/ui/input";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { errorMessage } from "@/shared/lib/errorMessage";
import { groupService } from "../../services/groupService";
import { useRefresh } from "../../hooks/useMinistryData";
import { personLabel } from "../PersonPicker";
import { Empty, Loading, Section } from "../common";
import { formatDay } from "../../utils/labels";
import type { CareWorkspace, GroupWithPeople, PersonLite, RoleRef } from "../../types";

const selectClass = "flex h-10 rounded-md border border-input bg-background px-3 text-sm";
const PAGE = 60;

const matches = (p: PersonLite | null, q: string) => {
  if (!q) return true;
  if (!p) return false;
  const hay = `${p.first_name} ${p.last_name} ${p.preferred_name ?? ""} ${p.email ?? ""} ${p.phone ?? ""}`.toLowerCase();
  return q.split(/\s+/).every((t) => hay.includes(t));
};

export function WhoIsWhere({ groups, isLoading }: { groups: GroupWithPeople[]; isLoading: boolean }) {
  const [q, setQ] = useState("");
  const [groupId, setGroupId] = useState("");
  const [shown, setShown] = useState(PAGE);

  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    return groups
      .filter((g) => !groupId || g.id === groupId)
      .flatMap((g) => g.memberships.map((m) => ({ ...m, group: g })))
      .filter((r) => matches(r.person, query))
      .sort((a, b) => (a.person?.last_name ?? "").localeCompare(b.person?.last_name ?? ""));
  }, [groups, q, groupId]);

  return (
    <Section title="Who is in which group" icon={<Users className="h-4 w-4 text-muted-foreground" aria-hidden />} count={rows.length}>
      <div className="flex flex-wrap gap-2.5 border-b border-row-border px-4 py-3 sm:px-5">
        <label className="flex min-w-0 flex-[1_1_240px] items-center gap-2 rounded-md border border-input bg-background px-3">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input
            className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none"
            placeholder="Search a name, phone or email"
            aria-label="Search people in groups"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
        <select
          aria-label="Filter by group"
          className={`${selectClass} min-w-0 flex-[1_1_200px]`}
          value={groupId}
          onChange={(e) => setGroupId(e.target.value)}
        >
          <option value="">Every group</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      </div>
      {isLoading ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Empty>{q || groupId ? "Nobody matches." : "Nobody is in a group yet."}</Empty>
      ) : (
        <div className="p-3 md:p-0">
          <Table className="stack-table">
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead>Group</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Since</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.slice(0, shown).map((r) => (
                <TableRow key={r.id}>
                  <TableCell data-label="Person" className="font-semibold text-foreground">
                    {r.person ? personLabel(r.person) : "Unknown"}
                  </TableCell>
                  <TableCell data-label="Group">{r.group.name}</TableCell>
                  <TableCell data-label="Role">
                    <Badge variant={r.role?.code === "member" ? "neu" : "info"}>{r.role?.display_name ?? "Member"}</Badge>
                  </TableCell>
                  <TableCell data-label="Since">{formatDay(r.start_date)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {rows.length > shown && (
            <div className="flex justify-center py-3">
              <Button variant="outline" size="sm" onClick={() => setShown((s) => s + PAGE)}>
                Show more ({rows.length - shown} left)
              </Button>
            </div>
          )}
        </div>
      )}
    </Section>
  );
}

export function NotInAnyGroup({
  workspace,
  title,
  people,
  groups,
  roles,
  canEdit,
  isLoading,
  emptyText,
}: {
  workspace: CareWorkspace;
  title: string;
  /** Everyone who could be in a group (adults of the branch, or the roster). */
  people: PersonLite[];
  groups: GroupWithPeople[];
  roles: RoleRef[];
  canEdit: (g: GroupWithPeople) => boolean;
  isLoading: boolean;
  emptyText: string;
}) {
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const refresh = useRefresh();
  const editable = groups.filter((g) => g.is_active && canEdit(g));
  const memberRole = roles.find((r) => r.code === "member");

  const outside = useMemo(() => {
    const inGroup = new Set(groups.filter((g) => g.is_active).flatMap((g) => g.memberships.map((m) => m.person_id)));
    const query = q.trim().toLowerCase();
    return people.filter((p) => !inGroup.has(p.id) && matches(p, query));
  }, [people, groups, q]);

  const addTo = async (p: PersonLite, groupId: string) => {
    const g = groups.find((x) => x.id === groupId);
    if (!g || !memberRole) return;
    try {
      await groupService.addMember(workspace.organization_id, g.id, p.id, memberRole.id);
      toast.success(`${personLabel(p)} added to ${g.name}`);
      refresh();
    } catch (e) {
      toast.error("That did not save", { description: errorMessage(e) });
    }
  };

  return (
    <Section title={title} icon={<UserX className="h-4 w-4 text-muted-foreground" aria-hidden />} count={isLoading ? undefined : outside.length}>
      <div className="border-b border-row-border px-4 py-3 sm:px-5">
        <Input placeholder="Search" aria-label={`Search ${title.toLowerCase()}`} value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {isLoading ? (
        <Loading />
      ) : outside.length === 0 ? (
        <Empty>{q ? "Nobody matches." : emptyText}</Empty>
      ) : (
        <>
          <ul className="divide-y divide-row-border">
            {outside.slice(0, shown).map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5 sm:px-5">
                <span className="min-w-0 flex-[1_1_180px]">
                  <span className="block truncate text-sm font-semibold text-foreground">{personLabel(p)}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    {[p.phone, p.email].filter(Boolean).join(" · ") || "No contact on file"}
                  </span>
                </span>
                {editable.length > 0 && memberRole && (
                  <select
                    aria-label={`Add ${personLabel(p)} to a group`}
                    className="h-9 max-w-full rounded-md border border-input bg-background px-2 text-sm"
                    value=""
                    onChange={(e) => e.target.value && void addTo(p, e.target.value)}
                  >
                    <option value="">Add to…</option>
                    {editable.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                )}
              </li>
            ))}
          </ul>
          {outside.length > shown && (
            <div className="flex justify-center py-3">
              <Button variant="outline" size="sm" onClick={() => setShown((s) => s + PAGE)}>
                Show more ({outside.length - shown} left)
              </Button>
            </div>
          )}
        </>
      )}
    </Section>
  );
}
