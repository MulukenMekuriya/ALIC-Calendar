/**
 * The roster for one classroom, and the volunteer-to-parent message.
 *
 * The message is the third of the three parent notifications: check-in and
 * pick-up fire automatically from database triggers, but "please come to Room
 * 4" is a deliberate act by a person, so it lives here behind a button.
 *
 * Since 20260322442500 the button opens ParentMessageDialog: four approved
 * reasons that page (SMS to opted-in adults plus the email to everyone), and
 * the free text, which is email only. Each row says when the child was last
 * paged, by whom, and how long until the next page is allowed.
 */

import { useState } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/shared/components/ui/sheet";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Separator } from "@/shared/components/ui/separator";
import {
  AlertTriangle,
  Loader2,
  Phone,
  ShieldAlert,
} from "lucide-react";
import { useOrganization } from "@/shared/contexts/OrganizationContext";
import { useCapabilities } from "@/shared/hooks/useCapabilities";
import { useRoomRoster } from "../hooks/useKidsLeader";
import { usePageStatus } from "../hooks/useChildrenSms";
import type { LiveBoardRoom, RosterRow } from "../services/kidsLeaderService";
import { ParentMessageDialog, PagedRowNote } from "./ParentMessageDialog";
import {
  CallButton,
  PageParentButton,
  RowOverflowMenu,
  callMenuItem,
} from "./ChildRowActions";

interface RoomRosterSheetProps {
  room: LiveBoardRoom | null;
  onOpenChange: (open: boolean) => void;
}

export function RoomRosterSheet({ room, onOpenChange }: RoomRosterSheetProps) {
  const { data: roster, isLoading } = useRoomRoster(
    room?.kids_session_id,
    room?.room_id
  );
  const { currentOrganization } = useOrganization();
  const timeZone = currentOrganization?.timezone || undefined;
  const { can } = useCapabilities();
  // A reader without the desk (leadership_viewer) sees the roster but has no
  // one to page: send_parent_message needs can_check_in.
  const canMessage = can("kids.checkin");
  const pageStatus = usePageStatus([room?.kids_session_id]);
  const [messaging, setMessaging] = useState<RosterRow | null>(null);

  const roomLabel = room?.label_room_name || room?.room_name || "";
  const present = (roster ?? []).filter((r) => r.status === "checked_in");
  const gone = (roster ?? []).filter((r) => r.status !== "checked_in");

  return (
    <Sheet open={!!room} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{roomLabel}</SheetTitle>
          <SheetDescription>
            {room?.grade_name ?? room?.age_band_name ?? "No grade set"} ·{" "}
            {room?.session_label ?? ""}
          </SheetDescription>
        </SheetHeader>

        {isLoading ? (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-medium uppercase text-muted-foreground">
                In the room ({present.length})
              </p>
              {present.length === 0 && (
                <p className="text-sm text-muted-foreground">No children checked in.</p>
              )}
              {present.map((child) => (
                <div
                  key={child.check_in_id}
                  className="flex items-center gap-2 rounded-md border p-2.5 sm:gap-3"
                >
                  <span className="hidden font-mono text-xs text-muted-foreground w-10 shrink-0 sm:inline">
                    #{child.tag_number}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{child.child_name}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      <span className="sm:hidden">#{child.tag_number} · </span>
                      {child.grade_name ?? "No grade on file"} ·{" "}
                      {child.minutes_in_room} min
                      {child.guardian_phone && (
                        <>
                          {" · "}
                          <Phone className="inline h-3 w-3" /> {child.guardian_phone}
                        </>
                      )}
                    </p>
                    {/* Check-in could not place this child by grade. Shown in
                        full rather than as an icon: it is the leader's cue to
                        move them, and there is no nursery to fall back on. */}
                    {child.assignment_reason && (
                      <p className="text-xs text-warn mt-0.5">
                        {child.assignment_reason}
                      </p>
                    )}
                    <PagedRowNote
                      status={pageStatus.get(child.check_in_id)}
                      timeZone={timeZone}
                      className="mt-0.5"
                    />
                  </div>
                  {child.has_allergy && (
                    <Badge variant="warn" className="gap-1 shrink-0">
                      <AlertTriangle className="h-3 w-3" />
                    </Badge>
                  )}
                  {child.has_restriction && (
                    <Badge variant="destructive" className="gap-1 shrink-0">
                      <ShieldAlert className="h-3 w-3" />
                    </Badge>
                  )}
                  {/* One line at every width: under sm, Call is in the ⋯ menu. */}
                  {canMessage && (
                    <PageParentButton
                      status={pageStatus.get(child.check_in_id)}
                      childName={child.child_name}
                      onClick={() => setMessaging(child)}
                    />
                  )}
                  <CallButton name={null} phone={child.guardian_phone} />
                  <RowOverflowMenu
                    label={`More for ${child.child_name}`}
                    items={[callMenuItem(null, child.guardian_phone)]}
                  />
                </div>
              ))}
            </div>

            {gone.length > 0 && (
              <>
                <Separator />
                <div className="space-y-2">
                  <p className="text-xs font-medium uppercase text-muted-foreground">
                    Collected ({gone.length})
                  </p>
                  {gone.map((child) => (
                    <div
                      key={child.check_in_id}
                      className="flex items-center gap-3 rounded-md border border-dashed p-2.5 opacity-70"
                    >
                      <span className="font-mono text-xs text-muted-foreground w-10 shrink-0">
                        #{child.tag_number}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm truncate">{child.child_name}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {child.picked_up_by_name || "collected"}
                          {child.checkout_method === "operator_override" &&
                            " · override"}
                        </p>
                      </div>
                      {child.checkout_method === "operator_override" && (
                        <Badge variant="warn" className="shrink-0">
                          Override
                        </Badge>
                      )}
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        <ParentMessageDialog
          target={
            messaging
              ? { checkInId: messaging.check_in_id, childName: messaging.child_name }
              : null
          }
          status={messaging ? pageStatus.get(messaging.check_in_id) : null}
          timeZone={timeZone}
          onOpenChange={(open) => !open && setMessaging(null)}
        />
      </SheetContent>
    </Sheet>
  );
}
