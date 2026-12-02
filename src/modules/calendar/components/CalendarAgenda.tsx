/**
 * Phone presentation of the Day and Week views: a week strip and an agenda
 * list of the SAME events the grid shows. Tapping an event calls the same
 * onEventClick the grid uses; "Add" on a day calls the same onDateClick a
 * time-slot tap does (9 AM on that day).
 */
import {
  addDays,
  endOfDay,
  format,
  isBefore,
  isSameDay,
  parseISO,
  setHours,
  setMinutes,
  startOfDay,
  startOfWeek,
} from "date-fns";
import { Plus } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { cn } from "@/shared/lib/utils";

interface AgendaEvent {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string;
  status: string;
  created_by: string;
  room: { id: string; name: string; color: string } | null;
}

interface CalendarAgendaProps {
  events: AgendaEvent[];
  view: "week" | "day";
  currentWeek: Date;
  selectedDate: Date;
  onEventClick: (eventId: string) => void;
  onDateClick?: (date: Date) => void;
  /** Day view: tapping a day in the strip shows that day (same as ‹ ›). */
  onSelectDay?: (date: Date) => void;
  currentUserId?: string;
}

const STATUS: Record<string, { label: string; variant: "warn" | "ok" | "info" | "bad" | "neu" }> = {
  pending_review: { label: "Pending", variant: "warn" },
  approved: { label: "Approved", variant: "ok" },
  published: { label: "Published", variant: "info" },
  rejected: { label: "Rejected", variant: "bad" },
  draft: { label: "Draft", variant: "neu" },
};

const CalendarAgenda = ({
  events,
  view,
  currentWeek,
  selectedDate,
  onEventClick,
  onDateClick,
  onSelectDay,
  currentUserId,
}: CalendarAgendaProps) => {
  const today = new Date();
  const anchor = view === "day" ? selectedDate : currentWeek;
  const weekStart = startOfWeek(anchor, { weekStartsOn: 0 });
  const stripDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const listDays = view === "day" ? [selectedDate] : stripDays;

  const eventsOn = (day: Date) =>
    events
      .filter((e) => isSameDay(parseISO(e.starts_at), day))
      .sort((a, b) => parseISO(a.starts_at).getTime() - parseISO(b.starts_at).getTime());

  const isPast = (day: Date) => isBefore(endOfDay(day), startOfDay(today));
  const sectionId = (day: Date) => `agenda-${format(day, "yyyy-MM-dd")}`;

  const handleStripTap = (day: Date) => {
    if (view === "day") {
      onSelectDay?.(day);
      return;
    }
    document.getElementById(sectionId(day))?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const daysWithEvents = listDays.filter((d) => eventsOn(d).length > 0);
  // Week view lists only the days that have something; day view always shows its day.
  const sections = view === "day" ? listDays : daysWithEvents;

  return (
    <div className="flex flex-col gap-4">
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
        {stripDays.map((day) => {
          const isToday = isSameDay(day, today);
          const isSelected = view === "day" && isSameDay(day, selectedDate);
          const highlighted = view === "day" ? isSelected : isToday;
          const has = eventsOn(day).length > 0;
          return (
            <button
              key={day.toISOString()}
              type="button"
              onClick={() => handleStripTap(day)}
              aria-label={format(day, "EEEE, MMMM d")}
              aria-current={isToday ? "date" : undefined}
              className={cn(
                "flex min-w-[42px] flex-1 flex-col items-center gap-0.5 rounded-xl py-2",
                highlighted
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-card text-foreground",
                !highlighted && isToday && "border-primary text-primary"
              )}
            >
              <span className="text-[11px] font-semibold uppercase">{format(day, "EEE")}</span>
              <span className="text-[17px] font-bold leading-tight">{format(day, "d")}</span>
              <span
                className={cn(
                  "h-[5px] w-[5px] rounded-full",
                  has ? (highlighted ? "bg-primary-foreground" : "bg-primary") : "bg-transparent"
                )}
              />
            </button>
          );
        })}
      </div>

      {sections.length === 0 && (
        <div className="rounded-xl border border-dashed border-border bg-card px-4 py-8 text-center text-sm text-muted-foreground">
          No events this week
        </div>
      )}

      {sections.map((day) => {
        const dayEvents = eventsOn(day);
        const isToday = isSameDay(day, today);
        const past = isPast(day);
        return (
          <section key={day.toISOString()} id={sectionId(day)} className="flex scroll-mt-4 flex-col gap-2">
            <div className="flex items-center justify-between">
              <h2 className="m-0 text-[13px] font-bold uppercase tracking-[0.04em] text-text-secondary">
                {isToday ? `Today · ${format(day, "EEE MMM d")}` : format(day, "EEE MMM d")}
              </h2>
              {onDateClick && !past && (
                <button
                  type="button"
                  onClick={() => onDateClick(setMinutes(setHours(day, 9), 0))}
                  className="inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[13px] font-semibold text-primary"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              )}
            </div>
            {dayEvents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
                No events on this day
              </div>
            ) : (
              dayEvents.map((event) => {
                const isOwn = currentUserId && event.created_by === currentUserId;
                const pendingFromOther = event.status === "pending_review" && !isOwn;
                const status = STATUS[event.status] ?? { label: event.status, variant: "neu" as const };
                return (
                  <button
                    key={event.id}
                    type="button"
                    onClick={() => onEventClick(event.id)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2.5 rounded-xl border border-border bg-card px-3.5 py-3 text-left shadow-xs",
                      pendingFromOther && "border-dashed opacity-80"
                    )}
                    style={{ borderLeft: `4px solid ${event.room?.color || "#98A2B3"}` }}
                  >
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-[15px] font-semibold text-foreground">{event.title}</span>
                      <span className="text-[13px] text-text-secondary">
                        {format(parseISO(event.starts_at), "h:mm a")} – {format(parseISO(event.ends_at), "h:mm a")}
                        {event.room?.name ? ` · ${event.room.name}` : ""}
                      </span>
                    </span>
                    <Badge variant={status.variant} className="flex-none">
                      {status.label}
                    </Badge>
                  </button>
                );
              })
            )}
          </section>
        );
      })}
    </div>
  );
};

export default CalendarAgenda;
