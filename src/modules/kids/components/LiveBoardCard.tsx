/**
 * One classroom tile on the live board.
 *
 * Capacity and ratio breaches are shown as amber warnings, never as blocks:
 * a church cannot turn a child away at the door, so the leader's job is to
 * see the breach and move a volunteer, not to be stopped by the software.
 */

import { Card } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { AlertTriangle, ShieldAlert, Users, Baby } from "lucide-react";
import { cn } from "@/lib/utils";
import type { LiveBoardRoom } from "../services/kidsLeaderService";

interface LiveBoardCardProps {
  room: LiveBoardRoom;
  onOpenRoster: (room: LiveBoardRoom) => void;
}

export function LiveBoardCard({ room, onOpenRoster }: LiveBoardCardProps) {
  const breached = room.over_capacity || room.over_ratio;
  const fillPct =
    room.capacity && room.capacity > 0
      ? Math.min(100, Math.round((room.checked_in_count / room.capacity) * 100))
      : null;

  return (
    <Card
      className={cn(
        "flex flex-col gap-2 px-4 py-3.5 transition-colors",
        breached && "border-[#FEDF89] bg-[#FFFCF5]"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-semibold text-foreground">
            {room.label_room_name || room.room_name}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {room.grade_name ?? room.age_band_name ?? "No grade set"}
          </p>
        </div>
        <div className="flex shrink-0 items-baseline gap-1">
          {room.restriction_count > 0 && (
            <Badge variant="bad" className="mr-1 gap-1 self-center">
              <ShieldAlert className="h-3 w-3" />
              {room.restriction_count}
            </Badge>
          )}
          <span className="text-[22px] font-bold tabular-nums text-foreground">
            {room.checked_in_count}
          </span>
          {room.capacity != null && (
            <span className="text-xs text-muted-foreground">/ {room.capacity}</span>
          )}
        </div>
      </div>

      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-muted">
        {fillPct != null && (
          <div
            className={cn(
              "h-full rounded-full transition-all",
              room.over_capacity
                ? "bg-[#D92D20]"
                : fillPct >= 85
                  ? "bg-[#F79009]"
                  : "bg-[#12B76A]"
            )}
            style={{ width: `${fillPct}%` }}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-secondary">
        <span className="inline-flex items-center gap-1">
          <Users className="h-3.5 w-3.5" />
          {room.volunteer_count} volunteer{room.volunteer_count === 1 ? "" : "s"}
        </span>
        <span>{room.checked_out_count} out</span>
        {room.misplaced_count > 0 && (
          <span className="inline-flex items-center gap-1 text-warn">
            <AlertTriangle className="h-3.5 w-3.5" />
            {room.misplaced_count} to check
          </span>
        )}
        {room.allergy_count > 0 && (
          <span className="inline-flex items-center gap-1 text-warn">
            <Baby className="h-3.5 w-3.5" />
            {room.allergy_count} allergy
          </span>
        )}
      </div>

      {breached && (
        <Badge variant="warn" className="self-start whitespace-normal">
          {room.over_capacity && "Over capacity"}
          {room.over_capacity && room.over_ratio && " · "}
          {room.over_ratio &&
            (room.volunteer_count === 0
              ? "No volunteer assigned"
              : `Over ratio (1 per ${room.ratio_children_per_volunteer})`)}
        </Badge>
      )}

      <Button
        variant="outline"
        size="sm"
        className="mt-auto self-start"
        onClick={() => onOpenRoster(room)}
      >
        View roster
      </Button>
    </Card>
  );
}
