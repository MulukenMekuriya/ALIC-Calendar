/**
 * Assignments: who should visit whom, by when. "My visits" is the same list,
 * narrowed to the ones where I am a visitor.
 */
import { useMemo, useState } from "react";
import { CalendarCheck, ClipboardList, Loader2, Pencil, Plus, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Textarea } from "@/shared/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { errorMessage } from "@/shared/lib/errorMessage";
import { visitationService } from "../../services/visitationService";
import { useAssignments } from "../../hooks/useVisitation";
import { useMe, useRefresh } from "../../hooks/useMinistryData";
import { ASSIGNMENT_STATUS, formatDay } from "../../utils/labels";
import { describeWindow } from "../../utils/visitWindow";
import { isOpen } from "../../utils/coverage";
import { personLabel } from "../../utils/person";
import { Empty, ErrorNote, Loading, Section } from "../common";
import { AssignmentDialog } from "./AssignmentDialog";
import { LogVisitDialog } from "./LogVisitDialog";
import type { AssignmentStatus, AssignmentView, CareWorkspace } from "../../types";

const STATUS_ORDER: AssignmentStatus[] = ["overdue", "unassigned", "assigned", "scheduled", "visited", "cancelled"];

export function AssignmentsPanel({ workspace, mine = false }: { workspace: CareWorkspace; mine?: boolean }) {
  const { data, isLoading, error } = useAssignments(workspace.ministry_id);
  const me = useMe(workspace.organization_id);
  const refresh = useRefresh();
  const [showClosed, setShowClosed] = useState(false);
  const [editing, setEditing] = useState<AssignmentView | "new" | null>(null);
  const [logging, setLogging] = useState<AssignmentView | null>(null);
  const [cancelling, setCancelling] = useState<AssignmentView | null>(null);

  const myId = me.data?.person?.id;
  const rows = useMemo(() => {
    let list = data ?? [];
    if (mine) list = list.filter((a) => a.visitors.some((v) => v.id === myId));
    if (!showClosed) list = list.filter(isOpen);
    return [...list].sort(
      (a, b) =>
        STATUS_ORDER.indexOf(a.status as AssignmentStatus) - STATUS_ORDER.indexOf(b.status as AssignmentStatus) ||
        (a.window_end ?? "").localeCompare(b.window_end ?? ""),
    );
  }, [data, mine, myId, showClosed]);

  const title = mine ? "My visits" : "Assignments";

  return (
    <Section
      title={title}
      icon={(mine ? <CalendarCheck className="h-4 w-4 text-muted-foreground" /> : <ClipboardList className="h-4 w-4 text-muted-foreground" />)}
      count={rows.length}
      actions={
        <>
          <Button size="sm" variant="outline" onClick={() => setShowClosed((s) => !s)}>
            {showClosed ? "Open only" : "Include closed"}
          </Button>
          {!mine && (
            <Button size="sm" onClick={() => setEditing("new")}>
              <Plus className="h-4 w-4" /> New assignment
            </Button>
          )}
        </>
      }
    >
      {mine && !me.isLoading && !myId ? (
        <Empty>Your login is not linked to a member record in this branch, so no visit can be assigned to you yet. The church office can link it.</Empty>
      ) : error ? (
        <div className="p-4">
          <ErrorNote error={error} what="assignments" />
        </div>
      ) : isLoading ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Empty>{mine ? "No visits are assigned to you right now." : "No open assignments. Make one from here or from the coverage board."}</Empty>
      ) : (
        <div className="p-3 md:p-0">
          <Table className="stack-table">
            <TableHeader>
              <TableRow>
                <TableHead>Visit</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>When</TableHead>
                <TableHead>Visitors</TableHead>
                <TableHead>Note</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((a) => {
                const chip = ASSIGNMENT_STATUS[a.status as AssignmentStatus] ?? ASSIGNMENT_STATUS.assigned;
                const open = isOpen(a);
                return (
                  <TableRow key={a.id}>
                    <TableCell data-label="Visit" className="font-semibold text-foreground">
                      {a.target_name}
                    </TableCell>
                    <TableCell data-label="Status">
                      <Badge variant={chip.variant}>{chip.label}</Badge>
                    </TableCell>
                    <TableCell data-label="When" className="whitespace-nowrap">
                      {describeWindow(a.window_kind, a.window_start, a.window_end)}
                      {a.scheduled_on && (
                        <span className="block text-xs text-muted-foreground">Booked {formatDay(a.scheduled_on)}</span>
                      )}
                    </TableCell>
                    <TableCell data-label="Visitors">
                      {a.visitors.length ? a.visitors.map(personLabel).join(", ") : <span className="text-warn">Nobody yet</span>}
                    </TableCell>
                    <TableCell data-label="Note" className="max-w-[240px] text-text-secondary md:truncate" title={a.note ?? undefined}>
                      {a.cancelled_reason ? `Cancelled: ${a.cancelled_reason}` : a.note || "—"}
                    </TableCell>
                    <TableCell data-label="" className="text-right">
                      {open && (
                        <div className="flex w-full justify-end gap-1.5">
                          <Button size="sm" className="flex-1 md:flex-none" onClick={() => setLogging(a)}>
                            Log visit
                          </Button>
                          <Button size="sm" variant="outline" aria-label={`Change the assignment for ${a.target_name}`} onClick={() => setEditing(a)}>
                            <Pencil className="h-3.5 w-3.5" />
                          </Button>
                          <Button size="sm" variant="outline" aria-label={`Cancel the assignment for ${a.target_name}`} onClick={() => setCancelling(a)}>
                            <XCircle className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      <AssignmentDialog
        workspace={workspace}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
        assignment={editing === "new" ? null : editing}
      />
      <LogVisitDialog
        workspace={workspace}
        open={!!logging}
        onOpenChange={(o) => !o && setLogging(null)}
        assignmentId={logging?.id}
        visitors={logging?.visitors.length ? logging.visitors : undefined}
        target={
          logging
            ? {
                kind: logging.person_id ? "person" : "household",
                id: (logging.person_id ?? logging.household_id)!,
                label: logging.target_name,
              }
            : null
        }
      />
      <CancelDialog
        assignment={cancelling}
        onClose={() => setCancelling(null)}
        onDone={() => {
          setCancelling(null);
          refresh();
        }}
      />
    </Section>
  );
}

function CancelDialog({ assignment, onClose, onDone }: { assignment: AssignmentView | null; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  return (
    <Dialog open={!!assignment} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Cancel this assignment?</DialogTitle>
          <DialogDescription>
            The visit to {assignment?.target_name} is taken off the list. It stays on record with the reason.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          aria-label="Reason"
          placeholder="Why? For example: moved away, visited by the pastor"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>
            Keep it
          </Button>
          <Button
            variant="destructive"
            disabled={saving || !reason.trim()}
            onClick={async () => {
              if (!assignment?.id) return;
              setSaving(true);
              try {
                await visitationService.cancelAssignment(assignment.id, reason);
                toast.success("Assignment cancelled");
                setReason("");
                onDone();
              } catch (e) {
                toast.error("That did not save", { description: errorMessage(e) });
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Cancel assignment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
