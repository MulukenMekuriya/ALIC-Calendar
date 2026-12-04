/**
 * A teacher's main screen: "Still here" for THEIR classroom(s) (Mulu, 2 Dec).
 *
 * A kids_volunteer holds kids.checkin and not kids.read, so the Live tab
 * shows them this and nothing else: no branch-wide numbers, no other rooms.
 * church.kids_still_here returns only the children in the room(s) they are
 * serving in right now (20260322442400, section 4).
 *
 * Their rooms are station_session_rooms with `_for_roster`, the same scoped
 * list the station's room view uses. Empty = not serving yet, and then the
 * station's own "Choose your room" panel (StationRoomsPanel, reused, not
 * copied) is shown right here so they can start a shift; once they do, the
 * view switches to their list.
 *
 * Each row is the approved design: [Page parent] [call] [Check out], and
 * Check out goes to the ordinary checkout at /checkout (code / QR / override).
 */

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/shared/components/ui/card";
import { Loader2, DoorClosed } from "lucide-react";
import { kidsSessionService } from "../services/kidsSessionService";
import { kidsStationService } from "../services/kidsStationService";
import { kidsLeaderKeys } from "../hooks/useKidsLeader";
import { childrenSmsKeys } from "../hooks/useChildrenSms";
import { StillHerePanel } from "./StillHerePanel";
import { StationRoomsPanel } from "./StationRoomsPanel";
import { joinAnd } from "../utils/parentPage";

const volunteerKeys = {
  session: (orgId: string) => ["church", "kids", "volunteer", "session", orgId] as const,
  rooms: (sessionId: string) => ["church", "kids", "volunteer", "rooms", sessionId] as const,
};

/** "Still here in Blossom 3rd Grade (4)", "Still here in A and B (7)". */
export function volunteerStillHereTitle(roomNames: string[], count: number): string {
  const where = joinAnd(roomNames);
  if (count === 0) return `Nobody is still in ${where || "your room"} right now.`;
  return `Still here in ${where || "your room"} (${count})`;
}

export function VolunteerLive({
  organizationId,
  timeZone,
}: {
  organizationId: string | undefined;
  timeZone?: string;
}) {
  const queryClient = useQueryClient();
  const session = useQuery({
    queryKey: volunteerKeys.session(organizationId ?? ""),
    queryFn: () => kidsSessionService.currentForDesk(organizationId!),
    enabled: !!organizationId,
    staleTime: 60_000,
  });
  const sessionId = session.data?.id;
  const rooms = useQuery({
    queryKey: volunteerKeys.rooms(sessionId ?? ""),
    queryFn: () => kidsStationService.sessionRooms(sessionId!, null, true),
    enabled: !!sessionId,
    staleTime: 15_000,
  });

  if (session.isLoading || (sessionId && rooms.isLoading)) {
    return (
      <div className="flex justify-center py-16 text-muted-foreground">
        <Loader2 className="h-6 w-6 animate-spin" />
      </div>
    );
  }

  if (!sessionId) {
    return (
      <Card>
        <CardContent className="flex items-center gap-3 px-[18px] py-6">
          <DoorClosed className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
          <p className="text-sm">No service is open right now.</p>
        </CardContent>
      </Card>
    );
  }

  const mine = rooms.data ?? [];

  // Not serving anywhere yet: the station's room picker, right here.
  if (mine.length === 0) {
    return (
      <StationRoomsPanel
        sessionId={sessionId}
        online
        onShiftChange={() => {
          void queryClient.invalidateQueries({ queryKey: volunteerKeys.rooms(sessionId) });
          void queryClient.invalidateQueries({ queryKey: kidsLeaderKeys.stillHere(organizationId ?? "") });
          void queryClient.invalidateQueries({ queryKey: childrenSmsKeys.all });
        }}
      />
    );
  }

  const names = mine.map((r) => r.room_name);
  return (
    <StillHerePanel
      organizationId={organizationId}
      sessionIds={[sessionId]}
      timeZone={timeZone}
      title={(n) => volunteerStillHereTitle(names, n)}
      checkoutPath="/checkout"
    />
  );
}
