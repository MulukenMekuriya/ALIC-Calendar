/**
 * Kids Ministry — the leader's Sunday morning screen.
 *
 * Four things the ministry leader asked for, as four tabs: see everything
 * happening live, edit the classrooms and their age groups, assign volunteers,
 * and look back over past Sundays.
 *
 * The live tab is the one that matters during a service, so it is first and it
 * is the only one that subscribes to Realtime.
 */

import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import DashboardLayout from "@/shared/components/layout/DashboardLayout";
import { Card, CardContent } from "@/shared/components/ui/card";
import { Tabs, TabsContent } from "@/shared/components/ui/tabs";
import {
  TopBarTabsList,
  TopBarTabsTrigger,
} from "@/shared/components/layout/PageTabs";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import {
  AlertTriangle,
  Loader2,
  ScanLine,
  RefreshCw,
  DoorOpen,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import { useOrganization } from "@/shared/contexts/OrganizationContext";
import { useCapabilities } from "@/shared/hooks/useCapabilities";
import { LiveBoardCard } from "../components/LiveBoardCard";
import { RoomRosterSheet } from "../components/RoomRosterSheet";
import { StillHerePanel } from "../components/StillHerePanel";
import { VolunteerLive } from "../components/VolunteerLive";
import { ClassroomsTab } from "../components/ClassroomsTab";
import { VolunteersTab } from "../components/VolunteersTab";
import { KidsReportsTab } from "../components/KidsReportsTab";
import { FamilyMessagesTab } from "../components/FamilyMessagesTab";
import { IncidentsTab } from "../components/IncidentsTab";
import { useLiveBoard, useKidsRealtime } from "../hooks/useKidsLeader";
import { useClassroomScope } from "../hooks/useChildrenSms";
import { NOT_SERVING_MESSAGE, isNotAssigned } from "../utils/parentPage";
import { kidsSessionService } from "../services/kidsSessionService";
import type { LiveBoardRoom } from "../services/kidsLeaderService";

/**
 * Who sees what (Mulu, 2 Dec). Anyone holding kids.read or kids.write gets the
 * full page, unchanged. A teacher (kids_volunteer: kids.checkin only) gets the
 * volunteer view: Live, and on it only "Still here" for their own room(s).
 * Two components rather than one with a flag, so a volunteer's render never
 * calls the leader's queries (kids_live_board refuses them anyway).
 */
export default function KidsDashboardPage() {
  const { can, loading } = useCapabilities();
  if (loading) {
    return (
      <DashboardLayout>
        <div className="flex items-center justify-center py-16 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin" />
        </div>
      </DashboardLayout>
    );
  }
  return can("kids.read") || can("kids.write") ? <LeaderKidsDashboard /> : <VolunteerKidsDashboard />;
}

/** A teacher's Children Ministry: Live only, their own room(s) only. */
function VolunteerKidsDashboard() {
  const { currentOrganization } = useOrganization();
  return (
    <DashboardLayout>
      <div className="space-y-5">
        <Tabs defaultValue="live">
          {/* Live is the only page tab. The station, Check-out and their own
              incident reports are the module's route tabs, as before. */}
          <TopBarTabsList>
            <TopBarTabsTrigger value="live">Live</TopBarTabsTrigger>
          </TopBarTabsList>
          <TabsContent value="live" className="mt-0 space-y-5">
            <VolunteerLive
              organizationId={currentOrganization?.id}
              timeZone={currentOrganization?.timezone || undefined}
            />
          </TabsContent>
        </Tabs>
      </div>
    </DashboardLayout>
  );
}

function LeaderKidsDashboard() {
  const navigate = useNavigate();
  const { currentOrganization } = useOrganization();
  const { can } = useCapabilities();
  const orgId = currentOrganization?.id;

  const [selectedRoom, setSelectedRoom] = useState<LiveBoardRoom | null>(null);
  const [opening, setOpening] = useState(false);

  const { data: board, isLoading, refetch, isFetching } = useLiveBoard(orgId);
  useKidsRealtime(orgId);

  const canManage = can("kids.write");

  // Rooms come back grouped by session, and more than one service can be open
  // at once. Grouping here keeps two services from being read as one big room
  // list with duplicate room names.
  const sessions = useMemo(() => {
    const bySession = new Map<
      string,
      { label: string; date: string; rooms: LiveBoardRoom[] }
    >();
    for (const room of board ?? []) {
      const existing = bySession.get(room.kids_session_id);
      if (existing) {
        existing.rooms.push(room);
      } else {
        bySession.set(room.kids_session_id, {
          label: room.session_label ?? "Service",
          date: room.session_date,
          rooms: [room],
        });
      }
    }
    return [...bySession.entries()].map(([id, value]) => ({ id, ...value }));
  }, [board]);

  const totals = useMemo(() => {
    const rooms = board ?? [];
    return {
      children: rooms.reduce((sum, r) => sum + r.checked_in_count, 0),
      collected: rooms.reduce((sum, r) => sum + r.checked_out_count, 0),
      volunteers: rooms.reduce((sum, r) => sum + r.volunteer_count, 0),
      breaches: rooms.filter((r) => r.over_capacity || r.over_ratio).length,
      restrictions: rooms.reduce((sum, r) => sum + r.restriction_count, 0),
    };
  }, [board]);

  async function openSession() {
    if (!orgId) return;
    setOpening(true);
    try {
      const result = await kidsSessionService.openToday(orgId);
      // Reconciling is the reason to press this on an already-open session, so
      // say what moved rather than only "it was already open".
      const changes = [
        result.rooms_attached > 0 &&
          `${result.rooms_attached} classroom${
            result.rooms_attached === 1 ? "" : "s"
          } added`,
        result.rooms_closed > 0 &&
          `${result.rooms_closed} room${
            result.rooms_closed === 1 ? "" : "s"
          } closed`,
      ].filter(Boolean) as string[];

      toast.success(
        result.was_created
          ? `${result.service_label} is open`
          : `${result.service_label} was already open`,
        {
          description: changes.length
            ? `Classrooms brought up to date: ${changes.join(", ")}.`
            : undefined,
        }
      );
      await refetch();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      toast.error("Could not open a session", {
        description:
          message.includes("no_classrooms_configured")
            ? "No classrooms are configured yet. Set them up on the Classrooms tab first."
            : message,
      });
    } finally {
      setOpening(false);
    }
  }

  const sessionLabels = sessions.map((s) => s.label).join(" · ");
  const sessionDates = [...new Set(sessions.map((s) => s.date))].join(", ");

  return (
    <DashboardLayout>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
            {sessions.length > 0 ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-bad-bg px-2.5 py-0.5 text-xs font-semibold text-bad">
                  <span className="h-[7px] w-[7px] rounded-full bg-cross" />
                  Session open
                </span>
                <span className="font-semibold text-foreground">{sessionLabels}</span>
                <span className="text-text-secondary">
                  · {sessionDates}
                  {currentOrganization?.name ? ` · ${currentOrganization.name}` : ""}
                </span>
              </>
            ) : (
              <>
                <Badge variant="neu">No session open</Badge>
                <span className="text-text-secondary">
                  {currentOrganization?.name ?? "Children's check-in and classrooms"}
                </span>
              </>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => refetch()}
              disabled={isFetching}
            >
              <RefreshCw
                className={isFetching ? "h-4 w-4 animate-spin" : "h-4 w-4"}
              />
              Refresh
            </Button>
            {can("kids.checkin") && (
              <Button variant="outline" onClick={() => navigate("/checkin")}>
                <ScanLine className="h-4 w-4" />
                Check-in station
              </Button>
            )}
            {canManage && (
              <Button onClick={openSession} disabled={opening}>
                {opening ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <DoorOpen className="h-4 w-4" />
                )}
                Open today's session
              </Button>
            )}
          </div>
        </div>

        <Tabs defaultValue="live">
          <TopBarTabsList>
            <TopBarTabsTrigger value="live">Live</TopBarTabsTrigger>
            <TopBarTabsTrigger value="classrooms">Classrooms</TopBarTabsTrigger>
            <TopBarTabsTrigger value="volunteers">Volunteers</TopBarTabsTrigger>
            <TopBarTabsTrigger value="incidents">Incidents</TopBarTabsTrigger>
            <TopBarTabsTrigger value="reports">Reports</TopBarTabsTrigger>
            {/* Kids admins only: the database refuses anyone else. */}
            {can("kids.message") && (
              <TopBarTabsTrigger value="messages">Messages</TopBarTabsTrigger>
            )}
          </TopBarTabsList>

          <TabsContent value="live" className="mt-0 space-y-5">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <StatCard
                label="In our care"
                value={totals.children}
                hint="checked in, not yet collected"
              />
              <StatCard
                label="Collected"
                value={totals.collected}
                hint="handed back to a parent"
              />
              <StatCard
                label="Volunteers"
                value={totals.volunteers}
                hint="serving in rooms now"
              />
              <StatCard
                label="Need attention"
                value={totals.breaches}
                hint="over capacity · over ratio"
                warn={totals.breaches > 0}
              />
            </div>

            {/* The end-of-service question, above the room tiles because at
                12:40 it is the only one that matters — and because a child in
                a session that has already closed appears on no tile at all. */}
            <StillHerePanel
              organizationId={orgId}
              sessionIds={sessions.map((s) => s.id)}
              timeZone={currentOrganization?.timezone || undefined}
            />

            {totals.restrictions > 0 && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>
                  {totals.restrictions} child
                  {totals.restrictions === 1 ? " has" : "ren have"} a pickup
                  restriction in place today. They are only released to an
                  authorized person.
                </AlertDescription>
              </Alert>
            )}

            {isLoading ? (
              <div className="flex items-center justify-center py-16 text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin" />
              </div>
            ) : sessions.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center gap-3 px-6 py-12 text-center">
                  <span className="flex h-12 w-12 items-center justify-center rounded-full bg-tint text-primary">
                    <DoorOpen className="h-6 w-6" />
                  </span>
                  <div>
                    <h2 className="text-base font-semibold">No session is open</h2>
                    <p className="page-sub mx-auto max-w-md">
                      Sunday opens itself 45 minutes before the service. Open one
                      here for anything else — a second service, or a midweek
                      programme.
                    </p>
                  </div>
                  {canManage && (
                    <Button onClick={openSession} disabled={opening}>
                      Open a session now
                    </Button>
                  )}
                </CardContent>
              </Card>
            ) : (
              sessions.map((session) => (
                <section key={session.id} className="space-y-3">
                  {sessions.length > 1 && (
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold">{session.label}</h2>
                      <Badge variant="neu">{session.date}</Badge>
                    </div>
                  )}
                  <ScopedRoomTiles
                    sessionId={session.id}
                    rooms={session.rooms}
                    onOpenRoster={setSelectedRoom}
                  />
                </section>
              ))
            )}
          </TabsContent>

          <TabsContent value="classrooms" className="mt-0">
            <ClassroomsTab organizationId={orgId} canManage={canManage} />
          </TabsContent>

          <TabsContent value="volunteers" className="mt-0">
            <VolunteersTab
              organizationId={orgId}
              canManage={canManage}
              sessions={sessions}
            />
          </TabsContent>

          <TabsContent value="incidents" className="mt-0">
            <IncidentsTab organizationId={orgId} />
          </TabsContent>

          <TabsContent value="reports" className="mt-0">
            <KidsReportsTab organizationId={orgId} canReview={canManage} />
          </TabsContent>

          {can("kids.message") && (
            <TabsContent value="messages" className="mt-0">
              <FamilyMessagesTab organizationId={orgId} />
            </TabsContent>
          )}
        </Tabs>
      </div>

      <RoomRosterSheet
        room={selectedRoom}
        onOpenChange={(open) => !open && setSelectedRoom(null)}
      />
    </DashboardLayout>
  );
}

/**
 * The room tiles a person may open a roster from (20260322442400).
 *
 * The live board is already narrowed to a team lead's rooms by the database;
 * my_classroom_scope adds the volunteer case. A volunteer serving in no room
 * yet gets a way to the station's room picker ("I'm serving here", unchanged)
 * instead of tiles they could not open. A scope that cannot be read (a
 * read-only viewer, who cannot check in) leaves the board as it was.
 */
function ScopedRoomTiles({
  sessionId,
  rooms,
  onOpenRoster,
}: {
  sessionId: string;
  rooms: LiveBoardRoom[];
  onOpenRoster: (room: LiveBoardRoom) => void;
}) {
  const { data: scope } = useClassroomScope(sessionId);

  if (isNotAssigned(scope)) {
    return (
      <Card className="border-dashed">
        <CardContent className="flex items-center gap-3 px-[18px] py-6">
          <UserX className="h-5 w-5 shrink-0 text-muted-foreground" aria-hidden />
          <p className="flex-1 text-sm font-medium">{NOT_SERVING_MESSAGE}</p>
          <Button asChild size="sm" variant="outline" className="shrink-0">
            <Link to="/checkin?rooms=1">Choose your room</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const visible =
    scope?.scope_kind === "assigned"
      ? rooms.filter((r) => (scope.room_ids ?? []).includes(r.room_id))
      : rooms;

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {visible.map((room) => (
        <LiveBoardCard
          key={`${room.kids_session_id}-${room.room_id}`}
          room={room}
          onOpenRoster={onOpenRoster}
        />
      ))}
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  warn,
}: {
  label: string;
  value: number;
  hint: string;
  warn?: boolean;
}) {
  return (
    <Card className={warn ? "border-[#FEDF89] bg-[#FFFCF5]" : undefined}>
      <CardContent className="px-[18px] py-4">
        <p className={warn ? "kpi-label text-warn" : "kpi-label"}>{label}</p>
        <p className={warn ? "kpi-num mt-1 text-warn" : "kpi-num mt-1"}>{value}</p>
        <p className={warn ? "text-xs text-warn" : "text-xs text-muted-foreground"}>
          {hint}
        </p>
      </CardContent>
    </Card>
  );
}
