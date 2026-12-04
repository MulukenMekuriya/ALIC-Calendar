/**
 * A ministry's roster (Youth, True Vine): who belongs, their status, when they
 * joined, notes, and leaving. True Vine also shows the person's household and,
 * for someone who is a child in it, the parents in the church.
 */
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2, LogOut, Pencil, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Field } from "@/shared/components/ui/field";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/components/ui/table";
import { errorMessage } from "@/shared/lib/errorMessage";
import { rosterService } from "../../services/rosterService";
import { useRefresh } from "../../hooks/useMinistryData";
import { ROSTER_STATUSES, ROSTER_STATUS_LABELS, formatDay } from "../../utils/labels";
import { personLabel } from "../../utils/person";
import { PersonPicker } from "../PersonPicker";
import { Empty, ErrorNote, Loading, Section } from "../common";
import type { CareWorkspace, RosterEntry, RosterStatus } from "../../types";

const selectClass = "h-9 rounded-md border border-input bg-background px-2 text-sm";
const STATUS_VARIANT: Record<RosterStatus, "ok" | "info" | "warn" | "neu"> = {
  member: "ok",
  regular: "info",
  visitor: "warn",
  inactive: "neu",
};

export function useRoster(ministryId: string) {
  return useQuery({
    queryKey: ["ministry", "roster", ministryId],
    queryFn: () => rosterService.list(ministryId),
  });
}

export function RosterPanel({ workspace, withFamily }: { workspace: CareWorkspace; withFamily: boolean }) {
  const roster = useRoster(workspace.ministry_id);
  const refresh = useRefresh();
  const [adding, setAdding] = useState(false);
  const [newStatus, setNewStatus] = useState<RosterStatus>(withFamily ? "visitor" : "regular");
  const [showLeft, setShowLeft] = useState(false);
  const [statusFilter, setStatusFilter] = useState<RosterStatus | "">("");
  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<RosterEntry | null>(null);

  const all = useMemo(() => roster.data ?? [], [roster.data]);
  const current = all.filter((r) => !r.left_on);
  const rows = useMemo(() => {
    const query = q.trim().toLowerCase();
    return all.filter(
      (r) =>
        (showLeft || !r.left_on) &&
        (!statusFilter || r.status === statusFilter) &&
        (!query || (r.person ? personLabel(r.person).toLowerCase().includes(query) : false)),
    );
  }, [all, showLeft, statusFilter, q]);

  const ids = rows.map((r) => r.person_id);
  const families = useQuery({
    queryKey: ["ministry", "families", ...ids],
    queryFn: () => rosterService.families(ids),
    enabled: withFamily && ids.length > 0,
  });

  const run = async (work: () => Promise<void>, done: string) => {
    try {
      await work();
      toast.success(done);
      refresh();
    } catch (e) {
      toast.error("That did not save", { description: errorMessage(e) });
    }
  };

  return (
    <Section
      title="Roster"
      icon={<Users className="h-4 w-4 text-muted-foreground" />}
      count={current.length}
      actions={
        !adding && (
          <Button size="sm" onClick={() => setAdding(true)}>
            <UserPlus className="h-4 w-4" /> Add someone
          </Button>
        )
      }
    >
      {adding && (
        <div className="space-y-2 border-b border-row-border bg-table-head px-4 py-3 sm:px-5">
          <select
            aria-label="Status"
            className={`${selectClass} h-10 w-full`}
            value={newStatus}
            onChange={(e) => setNewStatus(e.target.value as RosterStatus)}
          >
            {ROSTER_STATUSES.map((s) => (
              <option key={s} value={s}>
                Add as {ROSTER_STATUS_LABELS[s].toLowerCase()}
              </option>
            ))}
          </select>
          <PersonPicker
            organizationId={workspace.organization_id}
            excludeIds={current.map((r) => r.person_id)}
            autoFocus
            onPick={(p) => {
              setAdding(false);
              const existing = all.find((r) => r.person_id === p.id);
              void run(
                () => rosterService.add(workspace.organization_id, workspace.ministry_id, p, newStatus, existing),
                existing ? `${personLabel(p)} is back on the roster` : `${personLabel(p)} added`,
              );
            }}
          />
          <Button size="sm" variant="ghost" onClick={() => setAdding(false)}>
            Done
          </Button>
        </div>
      )}

      <div className="flex flex-wrap gap-2.5 border-b border-row-border px-4 py-3 sm:px-5">
        <Input
          className="min-w-0 flex-[1_1_220px]"
          placeholder="Search the roster"
          aria-label="Search the roster"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          aria-label="Filter by status"
          className={`${selectClass} h-10 flex-[0_1_180px]`}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as RosterStatus | "")}
        >
          <option value="">Every status</option>
          {ROSTER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {ROSTER_STATUS_LABELS[s]}
            </option>
          ))}
        </select>
        <Button size="sm" variant="outline" className="h-10" onClick={() => setShowLeft((s) => !s)}>
          {showLeft ? "Hide people who left" : "Show people who left"}
        </Button>
      </div>

      {roster.error ? (
        <div className="p-4">
          <ErrorNote error={roster.error} what="the roster" />
        </div>
      ) : roster.isLoading ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Empty>{all.length === 0 ? "Nobody on the roster yet. Add the first person with “Add someone”." : "Nobody matches."}</Empty>
      ) : (
        <div className="p-3 md:p-0">
          <Table className="stack-table">
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Joined</TableHead>
                {withFamily && <TableHead>Family</TableHead>}
                <TableHead>Notes</TableHead>
                <TableHead className="text-right">Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const fam = families.data?.get(r.person_id);
                const status = r.status as RosterStatus;
                return (
                  <TableRow key={r.id} className={r.left_on ? "text-muted-foreground" : undefined}>
                    <TableCell data-label="Name" className="font-semibold text-foreground">
                      {r.person ? personLabel(r.person) : "Unknown"}
                      {r.person?.phone && <span className="block text-xs font-normal text-muted-foreground">{r.person.phone}</span>}
                    </TableCell>
                    <TableCell data-label="Status">
                      {r.left_on ? (
                        <Badge variant="neu">Left {formatDay(r.left_on)}</Badge>
                      ) : (
                        <Badge variant={STATUS_VARIANT[status] ?? "neu"}>{ROSTER_STATUS_LABELS[status] ?? r.status}</Badge>
                      )}
                    </TableCell>
                    <TableCell data-label="Joined">{formatDay(r.joined_on)}</TableCell>
                    {withFamily && (
                      <TableCell data-label="Family">
                        {families.isLoading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                        ) : fam ? (
                          <span>
                            {fam.household_name ?? "—"}
                            {fam.parents.length > 0 && (
                              <span className="block text-xs text-muted-foreground">Parent: {fam.parents.join(", ")}</span>
                            )}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">No household</span>
                        )}
                      </TableCell>
                    )}
                    <TableCell data-label="Notes" className="max-w-[240px] text-text-secondary md:truncate" title={r.notes ?? undefined}>
                      {r.notes || "—"}
                    </TableCell>
                    <TableCell data-label="" className="text-right">
                      {!r.left_on && (
                        <div className="flex w-full justify-end gap-1.5">
                          <Button size="sm" variant="outline" className="flex-1 md:flex-none" onClick={() => setEditing(r)}>
                            <Pencil className="h-3.5 w-3.5" /> Edit
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={`${r.person ? personLabel(r.person) : "They"} left`}
                            title="Left the ministry"
                            onClick={() =>
                              void run(
                                () => rosterService.leave(r.id),
                                `${r.person ? personLabel(r.person) : "They"} left. Their record is kept.`,
                              )
                            }
                          >
                            <LogOut className="h-3.5 w-3.5" />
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
      <EditEntry entry={editing} onClose={() => setEditing(null)} onSaved={refresh} />
    </Section>
  );
}

function EditEntry({ entry, onClose, onSaved }: { entry: RosterEntry | null; onClose: () => void; onSaved: () => void }) {
  if (!entry) return null;
  return <EditForm key={entry.id} entry={entry} onClose={onClose} onSaved={onSaved} />;
}

function EditForm({ entry, onClose, onSaved }: { entry: RosterEntry; onClose: () => void; onSaved: () => void }) {
  const [status, setStatus] = useState<RosterStatus>(entry.status as RosterStatus);
  const [joined, setJoined] = useState(entry.joined_on);
  const [notes, setNotes] = useState(entry.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{entry.person ? personLabel(entry.person) : "Roster entry"}</DialogTitle>
          <DialogDescription>Their place on this ministry&rsquo;s roster.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="r-status" label="Status">
            <select id="r-status" className={`${selectClass} h-10 w-full`} value={status} onChange={(e) => setStatus(e.target.value as RosterStatus)}>
              {ROSTER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {ROSTER_STATUS_LABELS[s]}
                </option>
              ))}
            </select>
          </Field>
          <Field id="r-joined" label="Joined">
            <Input id="r-joined" type="date" value={joined} onChange={(e) => setJoined(e.target.value)} />
          </Field>
          <Field id="r-notes" label="Notes" className="sm:col-span-2">
            <Textarea id="r-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>
        </div>
        {error && <p className="text-sm text-bad">{error}</p>}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            disabled={saving}
            onClick={async () => {
              if (!joined) return setError("When did they join?");
              setSaving(true);
              try {
                await rosterService.update(entry.id, { status, joined_on: joined, notes: notes.trim() || null });
                toast.success("Saved");
                onSaved();
                onClose();
              } catch (e) {
                setError(errorMessage(e));
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
