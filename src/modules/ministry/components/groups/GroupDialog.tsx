/**
 * Create or edit a group of this ministry: a home cell, a Bible study, a
 * youth class or a True Vine group. The group always belongs to the workspace's
 * ministry (groups.ministry_id); RLS refuses anything else.
 */
import { useState } from "react";
import { Loader2, X } from "lucide-react";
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
import { Input } from "@/shared/components/ui/input";
import { Textarea } from "@/shared/components/ui/textarea";
import { Field } from "@/shared/components/ui/field";
import { errorMessage } from "@/shared/lib/errorMessage";
import { groupService } from "../../services/groupService";
import { PersonPicker, personLabel } from "../PersonPicker";
import { WEEKDAYS } from "../../utils/labels";
import type { CareWorkspace, GroupType, GroupWithPeople, PersonLite, RoomRef } from "../../types";

const selectClass = "flex h-10 w-full rounded-md border border-input bg-background px-3 text-sm";

export interface GroupDialogProps {
  workspace: CareWorkspace;
  types: GroupType[];
  rooms?: RoomRef[];
  /** Show the host and address fields (home cells, True Vine). */
  withHost: boolean;
  /** Show the classroom select (youth classes). */
  withRoom: boolean;
  group: GroupWithPeople | null;
  host: PersonLite | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  noun: string;
}

export function GroupDialog(props: GroupDialogProps) {
  // Keyed so each open starts from the group's current values.
  return props.open ? <GroupForm key={props.group?.id ?? "new"} {...props} /> : null;
}

function GroupForm({
  workspace,
  types,
  rooms = [],
  withHost,
  withRoom,
  group,
  host: initialHost,
  open,
  onOpenChange,
  onSaved,
  noun,
}: GroupDialogProps) {
  const [name, setName] = useState(group?.name ?? "");
  const [typeId, setTypeId] = useState(group?.group_type_id ?? types[0]?.id ?? "");
  const [description, setDescription] = useState(group?.description ?? "");
  const [day, setDay] = useState(group?.meeting_day ?? "");
  const [time, setTime] = useState((group?.meeting_time ?? "").slice(0, 5));
  const [location, setLocation] = useState(group?.location ?? "");
  const [roomId, setRoomId] = useState(group?.room_id ?? "");
  const [host, setHost] = useState<PersonLite | null>(initialHost);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError("The group needs a name.");
    if (!typeId) return setError("Choose what kind of group it is.");
    const fields = {
      name: name.trim(),
      group_type_id: typeId,
      description: description.trim() || null,
      meeting_day: day || null,
      meeting_time: time || null,
      ...(withHost ? { location: location.trim() || null, host_person_id: host?.id ?? null } : {}),
      ...(withRoom ? { room_id: roomId || null } : {}),
    };
    setSaving(true);
    try {
      if (group) {
        await groupService.update(group.id, fields);
        toast.success(`${fields.name} saved`);
      } else {
        await groupService.create({
          ...fields,
          organization_id: workspace.organization_id,
          ministry_id: workspace.ministry_id,
          is_active: true,
        });
        toast.success(`${fields.name} added`);
      }
      onSaved();
      onOpenChange(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{group ? `Edit ${group.name}` : `New ${noun}`}</DialogTitle>
          <DialogDescription>
            It belongs to {workspace.name}. Archiving keeps its history; nothing is deleted.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
          <Field id="g-name" label="Name" className="sm:col-span-2">
            <Input id="g-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </Field>
          <Field id="g-type" label="Kind">
            <select id="g-type" className={selectClass} value={typeId} onChange={(e) => setTypeId(e.target.value)}>
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.display_name}
                </option>
              ))}
            </select>
          </Field>
          {withRoom && (
            <Field id="g-room" label="Classroom">
              <select id="g-room" className={selectClass} value={roomId} onChange={(e) => setRoomId(e.target.value)}>
                <option value="">No room yet</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <Field id="g-day" label="Meets on">
            <select id="g-day" className={selectClass} value={day} onChange={(e) => setDay(e.target.value)}>
              <option value="">Not set</option>
              {WEEKDAYS.map((d) => (
                // A stored "friday" keeps its spelling (only the display is capitalised).
                <option key={d} value={day.toLowerCase() === d.toLowerCase() ? day : d}>
                  {d}
                </option>
              ))}
            </select>
          </Field>
          <Field id="g-time" label="At">
            <Input id="g-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </Field>
          {withHost && (
            <>
              <div className="space-y-1.5 sm:col-span-2">
                <span className="text-xs font-medium">Host (whose home)</span>
                {host ? (
                  <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
                    <span className="font-medium">{personLabel(host)}</span>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setHost(null)} aria-label="Remove host">
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <PersonPicker organizationId={workspace.organization_id} onPick={setHost} placeholder="Find the host" />
                )}
              </div>
              <Field id="g-loc" label="Address" className="sm:col-span-2">
                <Input
                  id="g-loc"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Where it meets"
                />
              </Field>
            </>
          )}
          <Field id="g-desc" label="Notes (optional)" className="sm:col-span-2">
            <Textarea id="g-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          {error && <p className="text-sm text-bad sm:col-span-2">{error}</p>}
          <DialogFooter className="gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {group ? "Save" : `Add ${noun}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
