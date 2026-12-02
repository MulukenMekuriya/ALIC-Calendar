import { Card, CardContent } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
  format,
  startOfWeek,
  addDays,
  isSameDay,
  parseISO,
  startOfDay,
  endOfDay,
  isBefore,
  areIntervalsOverlapping,
  differenceInMinutes,
  setHours,
  setMinutes,
  addMinutes,
  getHours,
  getMinutes,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameMonth,
} from "date-fns";
import { Plus } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { Fragment, useMemo, useRef, useEffect } from "react";
import { useIsMobile } from "@/shared/hooks/use-mobile";

interface Event {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  status: string;
  created_by: string;
  room: { id: string; name: string; color: string };
  creator: { full_name: string; ministry_name?: string } | null;
}

interface GoogleCalendarViewProps {
  events: Event[];
  currentWeek: Date;
  onEventClick: (eventId: string) => void;
  onDateClick?: (date: Date) => void;
  onTimeSlotClick?: (date: Date, hour: number) => void;
  hideStatus?: boolean;
  currentUserId?: string;
  startHour?: number; // Default: 0 (midnight) - start of displayed hours
  endHour?: number; // Default: 23 (11pm) - end of displayed hours
  scrollToHour?: number; // Default: 9 - hour to scroll to on mount
  visibleHours?: number; // Number of hours visible in viewport (controls height)
  view?: "week" | "day" | "month";
  selectedDate?: Date; // For day view
  readOnly?: boolean; // Hide add event controls
}

interface PositionedEvent extends Event {
  top: number;
  height: number;
  left: number;
  width: number;
  column: number;
  totalColumns: number;
}

const GoogleCalendarView = ({
  events,
  currentWeek,
  onEventClick,
  onDateClick,
  onTimeSlotClick,
  hideStatus = false,
  currentUserId,
  startHour = 0,
  endHour = 23,
  scrollToHour = 9,
  visibleHours = 10,
  view = "week",
  selectedDate,
  readOnly = false,
}: GoogleCalendarViewProps) => {
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobile();
  const weekStart = startOfWeek(currentWeek, { weekStartsOn: 0 });
  const weekDays = view === "day" && selectedDate
    ? [selectedDate]
    : Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const today = new Date();

  const hours = Array.from(
    { length: endHour - startHour + 1 },
    (_, i) => startHour + i
  );
  const HOUR_HEIGHT = 60; // pixels per hour
  const MINUTE_HEIGHT = HOUR_HEIGHT / 60;

  const getEventsForDay = (day: Date) => {
    return events.filter((event) => {
      const eventDate = parseISO(event.starts_at);
      return isSameDay(eventDate, day);
    });
  };

  // Calculate event positions with overlapping support
  const getPositionedEvents = (dayEvents: Event[]): PositionedEvent[] => {
    if (dayEvents.length === 0) return [];

    // Sort by start time, then by duration (longer first)
    const sorted = [...dayEvents].sort((a, b) => {
      const aStart = parseISO(a.starts_at);
      const bStart = parseISO(b.starts_at);
      if (aStart.getTime() !== bStart.getTime()) {
        return aStart.getTime() - bStart.getTime();
      }
      const aDuration = differenceInMinutes(parseISO(a.ends_at), aStart);
      const bDuration = differenceInMinutes(parseISO(b.ends_at), bStart);
      return bDuration - aDuration;
    });

    const positioned: PositionedEvent[] = [];
    const columns: { start: Date; end: Date; events: PositionedEvent[] }[] = [];

    sorted.forEach((event) => {
      const eventStart = parseISO(event.starts_at);
      const eventEnd = parseISO(event.ends_at);

      // Calculate top position (minutes from start hour)
      const startMinutes =
        (getHours(eventStart) - startHour) * 60 + getMinutes(eventStart);
      const endMinutes =
        (getHours(eventEnd) - startHour) * 60 + getMinutes(eventEnd);
      const top = startMinutes * MINUTE_HEIGHT;
      const height = Math.max((endMinutes - startMinutes) * MINUTE_HEIGHT, 20);

      // Find which column this event should go in
      let columnIndex = columns.findIndex((col) =>
        col.events.every(
          (e) =>
            !areIntervalsOverlapping(
              { start: eventStart, end: eventEnd },
              { start: parseISO(e.starts_at), end: parseISO(e.ends_at) },
              { inclusive: false }
            )
        )
      );

      if (columnIndex === -1) {
        columnIndex = columns.length;
        columns.push({ start: eventStart, end: eventEnd, events: [] });
      }

      const positionedEvent: PositionedEvent = {
        ...event,
        top,
        height,
        left: 0,
        width: 100,
        column: columnIndex,
        totalColumns: columns.length,
      };

      columns[columnIndex].events.push(positionedEvent);
      positioned.push(positionedEvent);
    });

    // Calculate widths and left positions based on overlaps
    positioned.forEach((event) => {
      const eventStart = parseISO(event.starts_at);
      const eventEnd = parseISO(event.ends_at);

      // Find all columns that overlap with this event's time range
      const overlappingColumns = columns.filter((col) =>
        areIntervalsOverlapping(
          { start: eventStart, end: eventEnd },
          { start: col.start, end: col.end },
          { inclusive: true }
        )
      );

      const totalOverlapping = overlappingColumns.length;
      event.totalColumns = totalOverlapping;
      event.width = 100 / totalOverlapping;
      event.left = event.column * event.width;
    });

    return positioned;
  };

  const positionedEventsByDay = useMemo(() => {
    const map = new Map<string, PositionedEvent[]>();
    weekDays.forEach((day) => {
      const dayEvents = getEventsForDay(day);
      map.set(day.toISOString(), getPositionedEvents(dayEvents));
    });
    return map;
  }, [weekDays, events]);

  const isToday = (date: Date) => isSameDay(date, today);
  const isPast = (date: Date) => isBefore(endOfDay(date), startOfDay(today));

  const getStatusVariant = (status: string) => {
    const variants: Record<string, "neu" | "warn" | "ok" | "bad" | "info"> = {
      draft: "neu",
      pending_review: "warn",
      approved: "ok",
      rejected: "bad",
      published: "info",
    };
    return variants[status] || "neu";
  };

  const getStatusLabel = (status: string) => {
    if (status === "pending_review") return "Pending";
    return status.replace("_", " ").replace(/\b\w/g, (l) => l.toUpperCase());
  };

  const handleTimeSlotClick = (day: Date, hour: number) => {
    if (isPast(day)) return;

    const clickedDateTime = setMinutes(setHours(day, hour), 0);

    if (onTimeSlotClick) {
      onTimeSlotClick(day, hour);
    } else if (onDateClick) {
      onDateClick(clickedDateTime);
    }
  };

  // Scroll to the specified hour on mount or when scrollToHour changes
  useEffect(() => {
    if (scrollContainerRef.current && view !== "month") {
      const scrollPosition = (scrollToHour - startHour) * HOUR_HEIGHT;
      scrollContainerRef.current.scrollTop = scrollPosition;
    }
  }, [scrollToHour, startHour, view]);

  if (view === "week" || view === "day") {
    const containerHeight = visibleHours * HOUR_HEIGHT;

    return (
      <div className="space-y-2">
        {/* Time Grid */}
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          {/* Sticky Header Row */}
          <div className="sticky top-0 z-30 border-b border-border bg-table-head">
            <div className="grid overflow-x-auto" style={{ gridTemplateColumns: `64px repeat(${weekDays.length}, minmax(0, 1fr))`, minWidth: view === "week" ? "700px" : "300px" }}>
              <div></div>
              {weekDays.map((day) => {
                const isCurrentDay = isToday(day);
                const isPastDay = isPast(day);

                return (
                  <div
                    key={day.toString()}
                    className="flex items-baseline gap-1.5 border-l border-row-border px-3 py-2.5"
                    aria-current={isCurrentDay ? "date" : undefined}
                  >
                    <span className="text-xs font-semibold uppercase text-muted-foreground">
                      {format(day, view === "week" ? "EEE" : "EEEE")}
                    </span>
                    <span
                      className={cn(
                        "text-lg font-bold leading-tight",
                        isCurrentDay
                          ? "rounded-full bg-primary px-2 text-primary-foreground"
                          : isPastDay
                          ? "text-muted-foreground"
                          : "text-foreground"
                      )}
                    >
                      {format(day, "d")}
                    </span>
                    {isCurrentDay && <span className="sr-only">Today</span>}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Scrollable Time Slots Container */}
          <div
            ref={scrollContainerRef}
            className="overflow-y-auto overflow-x-auto"
            style={{ height: `${containerHeight}px` }}
          >
            <div className="grid relative" style={{ gridTemplateColumns: `64px repeat(${weekDays.length}, minmax(0, 1fr))`, minWidth: view === "week" ? "700px" : "300px" }}>

              {/* Time Slots */}
              {hours.map((hour) => (
                <Fragment key={hour}>
                  {/* Hour Label */}
                  <div
                    key={`label-${hour}`}
                    className="bg-card pr-2 pt-0.5 text-right text-[11px] text-muted-foreground"
                    style={{ height: `${HOUR_HEIGHT}px` }}
                  >
                    {format(setHours(new Date(), hour), "h a")}
                  </div>

                  {/* Day Columns */}
                  {weekDays.map((day) => {
                    const isCurrentDay = isToday(day);
                    const isPastDay = isPast(day);

                    return (
                      <div
                        key={`${day}-${hour}`}
                        className={cn(
                          "relative border-b border-l border-row-border group/timeslot",
                          isCurrentDay && "bg-[#FBFCFE] dark:bg-primary/5",
                          isPastDay && "bg-muted/20"
                        )}
                        style={{ height: `${HOUR_HEIGHT}px` }}
                        onClick={() => handleTimeSlotClick(day, hour)}
                      >
                        {/* Hover overlay for adding events */}
                        {!isPastDay && !readOnly && (
                          <div className="absolute inset-0 z-0 flex cursor-pointer items-center justify-center bg-tint/40 opacity-0 transition-opacity group-hover/timeslot:opacity-100">
                            <Plus className="h-4 w-4 text-primary" />
                          </div>
                        )}

                        {/* Render events that start in this hour */}
                        {hour === startHour && (
                          <>
                            {positionedEventsByDay.get(day.toISOString())?.map((event) => {
                              const isOwnEvent =
                                currentUserId && event.created_by === currentUserId;
                              const isPendingFromOther =
                                event.status === "pending_review" && !isOwnEvent;

                              return (
                                <div
                                  key={event.id}
                                  className={cn(
                                    "absolute overflow-hidden rounded-md border-l-[3px] cursor-pointer transition-shadow hover:z-30 hover:shadow-md",
                                    isPendingFromOther && "border border-dashed border-[#98A2B3] opacity-80"
                                  )}
                                  style={{
                                    top: `${event.top + 2}px`,
                                    height: `${Math.max(event.height - 4, 18)}px`,
                                    left: `calc(${event.left}% + 4px)`,
                                    width: `calc(${event.width}% - 8px)`,
                                    borderLeftColor: event.room?.color || "#98A2B3",
                                    backgroundColor: `color-mix(in srgb, ${event.room?.color || "#98A2B3"} 12%, hsl(var(--card)))`,
                                    zIndex: 15,
                                  }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onEventClick(event.id);
                                  }}
                                >
                                  <div className="flex h-full flex-col gap-px px-[7px] py-[5px] text-foreground">
                                    <div className="line-clamp-2 text-xs font-semibold leading-tight">
                                      {event.title}
                                    </div>
                                    <div className="truncate text-[11px] text-text-secondary">
                                      {format(parseISO(event.starts_at), "h:mm a")}
                                      {event.room ? ` · ${event.room.name}` : ""}
                                    </div>
                                    {!hideStatus && event.height > 50 && (
                                      <div className="mt-auto pt-1">
                                        <Badge
                                          variant={getStatusVariant(event.status)}
                                          className="h-auto px-1.5 py-0 text-[10px]"
                                        >
                                          {getStatusLabel(event.status)}
                                        </Badge>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </>
                        )}
                      </div>
                    );
                  })}
                </Fragment>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // Month view
  if (view === "month") {
    const monthStart = startOfMonth(currentWeek);
    const monthEnd = endOfMonth(currentWeek);
    const calendarStart = startOfWeek(monthStart, { weekStartsOn: 0 });
    const calendarEnd = startOfWeek(addDays(monthEnd, 6), { weekStartsOn: 0 });

    const allDays = eachDayOfInterval({ start: calendarStart, end: calendarEnd });
    const weeks = [];
    for (let i = 0; i < allDays.length; i += 7) {
      weeks.push(allDays.slice(i, i + 7));
    }

    const getEventsForDay = (day: Date) => {
      return events
        .filter((event) => isSameDay(parseISO(event.starts_at), day))
        .sort((a, b) => parseISO(a.starts_at).getTime() - parseISO(b.starts_at).getTime());
    };

    return (
      <div className="space-y-2">
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-xs">
          {/* Month Grid */}
          <div className="grid grid-cols-7">
            {/* Day headers */}
            {["S", "M", "T", "W", "T", "F", "S"].map((day, idx) => (
              <div
                key={idx}
                className="border-b border-border bg-table-head py-2 text-center text-[11px] font-semibold uppercase text-muted-foreground sm:py-2.5 sm:text-xs"
              >
                <span className="sm:hidden">{day}</span>
                <span className="hidden sm:inline">{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][idx]}</span>
              </div>
            ))}

            {/* Calendar days */}
            {weeks.map((week, weekIndex) =>
              week.map((day, dayIndex) => {
                const dayEvents = getEventsForDay(day);
                const isCurrentDay = isToday(day);
                const isPastDay = isPast(day);
                const isCurrentMonth = isSameMonth(day, currentWeek);

                return (
                  <div
                    key={`${weekIndex}-${dayIndex}`}
                    className={cn(
                      "min-h-[60px] sm:min-h-[100px] md:min-h-[120px] border-b border-r border-row-border p-1 sm:p-2 relative group/day cursor-pointer hover:bg-tint/30 transition-colors",
                      !isCurrentMonth && "bg-page",
                      isCurrentDay && "bg-[#FBFCFE] dark:bg-primary/5"
                    )}
                    onClick={() => onDateClick && !isPastDay && onDateClick(day)}
                  >
                    {/* Date number */}
                    <div className="flex items-center justify-between mb-1 sm:mb-2">
                      <div
                        className={cn(
                          "flex items-center justify-center w-5 h-5 sm:w-7 sm:h-7 rounded-full text-xs sm:text-sm font-semibold",
                          isCurrentDay &&
                            "bg-primary text-primary-foreground",
                          !isCurrentDay && isCurrentMonth && "text-foreground",
                          !isCurrentDay && !isCurrentMonth && "text-muted-foreground"
                        )}
                      >
                        {format(day, "d")}
                      </div>

                      {/* Add event button on hover - hidden on mobile */}
                      {onDateClick && !isPastDay && !readOnly && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-5 w-5 sm:h-6 sm:w-6 p-0 opacity-0 group-hover/day:opacity-100 transition-opacity hidden sm:flex"
                          onClick={(e) => {
                            e.stopPropagation();
                            onDateClick(day);
                          }}
                        >
                          <Plus className="h-3 w-3" />
                        </Button>
                      )}
                    </div>

                    {/* Events list - show fewer on mobile */}
                    <div className="space-y-0.5 sm:space-y-1">
                      {dayEvents.slice(0, isMobile ? 2 : 3).map((event) => {
                        const isOwnEvent =
                          currentUserId && event.created_by === currentUserId;
                        const isPendingFromOther =
                          event.status === "pending_review" && !isOwnEvent;

                        return (
                          <div
                            key={event.id}
                            className={cn(
                              "text-[9px] sm:text-xs px-1 sm:px-1.5 py-0.5 rounded truncate border-l-[3px] cursor-pointer text-foreground hover:shadow-sm transition-shadow",
                              isPendingFromOther && "border-dashed opacity-80"
                            )}
                            style={{
                              borderLeftColor: event.room?.color || "#98A2B3",
                              backgroundColor: `color-mix(in srgb, ${event.room?.color || "#98A2B3"} 12%, hsl(var(--card)))`,
                            }}
                            onClick={(e) => {
                              e.stopPropagation();
                              onEventClick(event.id);
                            }}
                          >
                            <div className="flex items-center gap-0.5 sm:gap-1">
                              <span className="font-medium shrink-0 hidden sm:inline">
                                {format(parseISO(event.starts_at), "h:mm a")}
                              </span>
                              <span className="truncate">{event.title}</span>
                            </div>
                          </div>
                        );
                      })}

                      {/* More events indicator */}
                      {dayEvents.length > (isMobile ? 2 : 3) && (
                        <div className="text-[9px] sm:text-xs text-muted-foreground font-medium px-1 sm:px-1.5">
                          +{dayEvents.length - (isMobile ? 2 : 3)} more
                        </div>
                      )}
                    </div>

                    {/* Event count dots - shown on mobile when no room for events */}
                    {dayEvents.length > 0 && (
                      <div className="absolute bottom-0.5 sm:bottom-1 right-0.5 sm:right-1 flex gap-0.5 sm:hidden">
                        {dayEvents.slice(0, 3).map((event, idx) => (
                          <div
                            key={idx}
                            className="w-1 h-1 sm:w-1.5 sm:h-1.5 rounded-full"
                            style={{ backgroundColor: event.room?.color || "#888" }}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Legend - smaller on mobile */}
        {!hideStatus && (
          <Card className="p-2 shadow-none sm:p-3">
            <div className="flex flex-wrap items-center gap-2 text-[10px] text-text-secondary sm:gap-4 sm:text-xs">
              <div className="flex items-center gap-1 sm:gap-2">
                <div className="w-2 h-2 sm:w-3 sm:h-3 rounded-full bg-gray-500" />
                <span>Draft</span>
              </div>
              <div className="flex items-center gap-1 sm:gap-2">
                <div className="w-2 h-2 sm:w-3 sm:h-3 rounded-full bg-amber-500" />
                <span>Pending</span>
              </div>
              <div className="flex items-center gap-1 sm:gap-2">
                <div className="w-2 h-2 sm:w-3 sm:h-3 rounded-full bg-green-500" />
                <span>Approved</span>
              </div>
              <div className="flex items-center gap-1 sm:gap-2">
                <div className="w-2 h-2 sm:w-3 sm:h-3 rounded-full bg-red-500" />
                <span>Rejected</span>
              </div>
              <div className="flex items-center gap-1 sm:gap-2">
                <div className="w-2 h-2 sm:w-3 sm:h-3 rounded-full bg-blue-500" />
                <span>Published</span>
              </div>
            </div>
          </Card>
        )}
      </div>
    );
  }

  return null;
};

export default GoogleCalendarView;
