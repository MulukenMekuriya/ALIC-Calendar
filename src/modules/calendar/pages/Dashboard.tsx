import { useState } from "react";
import DashboardLayout from "@/shared/components/layout/DashboardLayout";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Plus, ChevronLeft, ChevronRight, Download } from "lucide-react";
import { GoogleCalendarView, CalendarViewSwitcher, CalendarAgenda, EventDialog, ExportDialog } from "../components";
import type { CalendarView } from "../components";
import { useEvents } from "../hooks";
import { useAuth } from "@/shared/contexts";
import { useOrganization } from "@/shared/contexts";
import {
  addWeeks,
  subWeeks,
  addDays,
  addMonths,
  subMonths,
  format,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  isSameDay,
  isSameMonth,
  isSameYear,
  isWithinInterval,
} from "date-fns";

const Dashboard = () => {
  const { user, isAdmin } = useAuth();
  const { currentOrganization, isOrgAdmin } = useOrganization();
  const [isEventDialogOpen, setIsEventDialogOpen] = useState(false);
  const [isExportDialogOpen, setIsExportDialogOpen] = useState(false);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(null);
  const [currentWeek, setCurrentWeek] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [calendarView, setCalendarView] = useState<CalendarView>("week");
  const [dayViewDate, setDayViewDate] = useState(new Date());

  const { data: events, refetch } = useEvents(currentOrganization?.id);

  const handleEventClick = (eventId: string) => {
    setSelectedEventId(eventId);
    setSelectedDate(null);
    setIsEventDialogOpen(true);
  };

  const handleCreateEvent = () => {
    setSelectedEventId(null);
    setSelectedDate(null);
    setIsEventDialogOpen(true);
  };

  const handleDateClick = (date: Date) => {
    // If in month view, switch to day view for the clicked date
    if (calendarView === "month") {
      setDayViewDate(date);
      setCurrentWeek(date);
      setCalendarView("day");
    } else {
      // For week and day views, open event dialog
      setSelectedEventId(null);
      setSelectedDate(date);
      setIsEventDialogOpen(true);
    }
  };

  const goPrev = () => {
    if (calendarView === "day") {
      setDayViewDate(addDays(dayViewDate, -1));
    } else if (calendarView === "month") {
      setCurrentWeek(subMonths(currentWeek, 1));
    } else {
      setCurrentWeek(subWeeks(currentWeek, 1));
    }
  };

  const goNext = () => {
    if (calendarView === "day") {
      setDayViewDate(addDays(dayViewDate, 1));
    } else if (calendarView === "month") {
      setCurrentWeek(addMonths(currentWeek, 1));
    } else {
      setCurrentWeek(addWeeks(currentWeek, 1));
    }
  };

  const goToday = () => {
    const today = new Date();
    setCurrentWeek(today);
    setDayViewDate(today);
  };

  // Screen heading: the range on screen, long on desktop, short on phones.
  const now = new Date();
  const weekStart = startOfWeek(currentWeek, { weekStartsOn: 0 });
  const weekEnd = endOfWeek(currentWeek, { weekStartsOn: 0 });
  const yearSuffix = (d: Date) => (isSameYear(d, now) ? "" : `, ${format(d, "yyyy")}`);
  let heading: string;
  let shortHeading: string;
  let currentBadge: string | null = null;
  if (calendarView === "day") {
    heading = format(dayViewDate, "EEEE, MMMM d") + yearSuffix(dayViewDate);
    shortHeading = format(dayViewDate, "EEE, MMM d") + yearSuffix(dayViewDate);
    if (isSameDay(dayViewDate, now)) currentBadge = "Today";
  } else if (calendarView === "month") {
    heading = format(currentWeek, "MMMM yyyy");
    shortHeading = heading;
    if (isSameMonth(currentWeek, now)) currentBadge = "This month";
  } else {
    heading = `${format(weekStart, "MMMM d")} – ${format(weekEnd, isSameMonth(weekStart, weekEnd) ? "d" : "MMMM d")}${yearSuffix(weekEnd)}`;
    shortHeading = `${format(weekStart, "MMM d")} – ${format(weekEnd, isSameMonth(weekStart, weekEnd) ? "d" : "MMM d")}${yearSuffix(weekEnd)}`;
    if (isWithinInterval(now, { start: weekStart, end: weekEnd })) currentBadge = "This week";
  }

  const prevLabel = calendarView === "day" ? "Previous day" : calendarView === "month" ? "Previous month" : "Previous week";
  const nextLabel = calendarView === "day" ? "Next day" : calendarView === "month" ? "Next month" : "Next week";

  const handleViewChange = (view: CalendarView) => {
    setCalendarView(view);
    if (view === "day") {
      setDayViewDate(currentWeek);
    }
  };

  const dateNav = (
    <div className="flex items-center gap-1.5 md:gap-2">
      <Button variant="outline" size="icon" className="h-9 w-9" aria-label={prevLabel} onClick={goPrev}>
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <Button variant="outline" size="sm" className="h-9 px-3" onClick={goToday}>
        Today
      </Button>
      <Button variant="outline" size="icon" className="h-9 w-9" aria-label={nextLabel} onClick={goNext}>
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  );

  return (
    <DashboardLayout>
      <div className="flex flex-col gap-4 md:gap-5">
        {/* Desktop header: range + badge, then view, date nav, Export, New event */}
        <div className="hidden flex-wrap items-center justify-between gap-3 md:flex">
          <div className="flex items-center gap-3">
            <h1 className="page-title">{heading}</h1>
            {currentBadge && <Badge variant="info">{currentBadge}</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <CalendarViewSwitcher currentView={calendarView} onViewChange={handleViewChange} />
            {dateNav}
            <Button variant="outline" size="sm" className="h-9 gap-2" onClick={() => setIsExportDialogOpen(true)}>
              <Download className="h-4 w-4" />
              Export
            </Button>
            <Button size="sm" className="h-9 gap-1.5" onClick={handleCreateEvent}>
              <Plus className="h-4 w-4" />
              New event
            </Button>
          </div>
        </div>

        {/* Phone header: short range + date nav, then view switcher + Export */}
        <div className="flex flex-col gap-3 md:hidden">
          <div className="flex items-center justify-between gap-2">
            <h1 className="m-0 truncate text-lg font-bold text-foreground">{shortHeading}</h1>
            {dateNav}
          </div>
          <div className="flex items-center gap-2">
            <CalendarViewSwitcher
              currentView={calendarView}
              onViewChange={handleViewChange}
              className="flex-1"
            />
            <Button
              variant="outline"
              size="icon"
              className="h-[38px] w-[38px] flex-none"
              aria-label="Export"
              onClick={() => setIsExportDialogOpen(true)}
            >
              <Download className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Grid: always at md+, and for Month on phones too. */}
        <div className={calendarView === "month" ? undefined : "hidden md:block"}>
          <GoogleCalendarView
            events={events || []}
            currentWeek={currentWeek}
            onEventClick={handleEventClick}
            onDateClick={handleDateClick}
            currentUserId={user?.id}
            view={calendarView}
            selectedDate={dayViewDate}
            startHour={0}
            endHour={23}
            scrollToHour={9}
            visibleHours={10}
          />
        </div>

        {/* Day and Week on phones: week strip + agenda of the same events. */}
        {calendarView !== "month" && (
          <div className="md:hidden">
            <CalendarAgenda
              events={events || []}
              view={calendarView}
              currentWeek={currentWeek}
              selectedDate={dayViewDate}
              onEventClick={handleEventClick}
              onDateClick={handleDateClick}
              onSelectDay={(day) => setDayViewDate(day)}
              currentUserId={user?.id}
            />
          </div>
        )}

        {/* Phone: New event floats above the tab bar. */}
        <div className="pointer-events-none sticky bottom-[88px] z-20 -mt-2 flex justify-end md:hidden">
          <Button
            onClick={handleCreateEvent}
            className="pointer-events-auto h-auto gap-1.5 rounded-full px-5 py-3.5 shadow-[0_8px_20px_rgba(27,77,168,0.35)]"
          >
            <Plus className="h-4 w-4" />
            New event
          </Button>
        </div>

        <EventDialog
          open={isEventDialogOpen}
          onOpenChange={setIsEventDialogOpen}
          eventId={selectedEventId}
          initialDate={selectedDate}
          onSuccess={() => {
            refetch();
            setIsEventDialogOpen(false);
          }}
          allEvents={events || []}
          onEventSelect={(eventId) => {
            setSelectedEventId(eventId);
            setSelectedDate(null);
          }}
        />

        <ExportDialog
          open={isExportDialogOpen}
          onOpenChange={setIsExportDialogOpen}
          events={events || []}
          organizationName={currentOrganization?.name || "Calendar"}
          organizationSlug={currentOrganization?.slug}
          timezone={currentOrganization?.timezone}
          userId={user?.id}
          isAdmin={isAdmin || isOrgAdmin}
          dateRange={
            calendarView === "month"
              ? {
                  start: startOfMonth(currentWeek),
                  end: endOfMonth(currentWeek),
                }
              : calendarView === "week"
              ? {
                  start: startOfWeek(currentWeek, { weekStartsOn: 0 }),
                  end: endOfWeek(currentWeek, { weekStartsOn: 0 }),
                }
              : undefined
          }
        />
      </div>
    </DashboardLayout>
  );
};

export default Dashboard;
