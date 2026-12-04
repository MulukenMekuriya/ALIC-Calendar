/**
 * The groups list: name, kind, host / room, where, when, leaders, size.
 * Groups another ministry runs are shown read-only and marked as such.
 */
import { Archive, ArchiveRestore, Lock, Pencil, Users } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { splitMemberships } from "../../services/groupService";
import { personLabel } from "../PersonPicker";
import { displayMeeting } from "../../utils/labels";
import type { GroupWithPeople, MinistryRef, RoomRef } from "../../types";

interface Props {
  groups: GroupWithPeople[];
  canEdit: (g: GroupWithPeople) => boolean;
  ministries: MinistryRef[];
  rooms: RoomRef[];
  withHost: boolean;
  withRoom: boolean;
  withTeachers: boolean;
  onRoster: (g: GroupWithPeople) => void;
  onEdit: (g: GroupWithPeople) => void;
  onArchive: (g: GroupWithPeople, active: boolean) => void;
}

export function GroupsTable({
  groups,
  canEdit,
  ministries,
  rooms,
  withHost,
  withRoom,
  withTeachers,
  onRoster,
  onEdit,
  onArchive,
}: Props) {
  const ministryName = (id: string | null) =>
    (id && ministries.find((m) => m.id === id)?.name) || "no ministry";
  const roomName = (id: string | null) => (id && rooms.find((r) => r.id === id)?.name) || null;

  return (
    <div className="p-3 md:p-0">
      <Table className="stack-table">
        <TableHeader>
          <TableRow>
            <TableHead>Group</TableHead>
            <TableHead>Kind</TableHead>
            {withHost && <TableHead>Host</TableHead>}
            <TableHead>Where</TableHead>
            <TableHead>Meets</TableHead>
            <TableHead>{withTeachers ? "Teachers" : "Leaders"}</TableHead>
            <TableHead className="text-right">{withTeachers ? "Students" : "Members"}</TableHead>
            <TableHead className="text-right">Action</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {groups.map((g) => {
            const editable = canEdit(g);
            const { leaders, teachers, members } = splitMemberships(g);
            const heads = withTeachers ? teachers : leaders;
            const host = g.host;
            const where = withRoom ? roomName(g.room_id) : g.location;
            return (
              <TableRow key={g.id} className={g.is_active ? undefined : "text-muted-foreground"}>
                <TableCell data-label="Group" className="font-semibold text-foreground">
                  <span className="flex flex-wrap items-center gap-1.5">
                    {g.name}
                    {!g.is_active && <Badge variant="neu">Archived</Badge>}
                    {!editable && (
                      <Badge variant="neu" className="gap-1 font-medium" title="Run by another ministry">
                        <Lock className="h-3 w-3" /> Read-only · {ministryName(g.ministry_id)}
                      </Badge>
                    )}
                  </span>
                </TableCell>
                <TableCell data-label="Kind">{g.type_name}</TableCell>
                {withHost && <TableCell data-label="Host">{host ? personLabel(host) : "—"}</TableCell>}
                <TableCell data-label="Where" className="max-w-[220px] md:truncate" title={where ?? undefined}>
                  {where || "—"}
                </TableCell>
                <TableCell data-label="Meets" className="whitespace-nowrap">
                  {displayMeeting(g.meeting_day, g.meeting_time) || "—"}
                </TableCell>
                <TableCell data-label={withTeachers ? "Teachers" : "Leaders"}>
                  {heads.length ? heads.map((m) => (m.person ? personLabel(m.person) : "?")).join(", ") : "—"}
                </TableCell>
                <TableCell data-label={withTeachers ? "Students" : "Members"} className="text-right tabular-nums">
                  {members.length}
                </TableCell>
                <TableCell data-label="" className="text-right">
                  <div className="flex w-full justify-end gap-1.5">
                    <Button size="sm" variant="outline" className="flex-1 md:flex-none" onClick={() => onRoster(g)}>
                      <Users className="h-3.5 w-3.5" /> {editable ? "Roster" : "View"}
                    </Button>
                    {editable && (
                      <>
                        <Button size="sm" variant="outline" aria-label={`Edit ${g.name}`} onClick={() => onEdit(g)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={g.is_active ? `Archive ${g.name}` : `Restore ${g.name}`}
                          title={g.is_active ? "Archive" : "Restore"}
                          onClick={() => onArchive(g, !g.is_active)}
                        >
                          {g.is_active ? <Archive className="h-3.5 w-3.5" /> : <ArchiveRestore className="h-3.5 w-3.5" />}
                        </Button>
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
