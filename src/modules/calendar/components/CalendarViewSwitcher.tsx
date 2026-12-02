import { cn } from "@/shared/lib/utils";

export type CalendarView = "week" | "day" | "month";

interface CalendarViewSwitcherProps {
  currentView: CalendarView;
  onViewChange: (view: CalendarView) => void;
  className?: string;
}

const VIEWS: { value: CalendarView; label: string }[] = [
  { value: "day", label: "Day" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
];

/** Day / Week / Month segmented control. */
const CalendarViewSwitcher = ({
  currentView,
  onViewChange,
  className,
}: CalendarViewSwitcherProps) => {
  return (
    <div
      role="group"
      aria-label="View"
      className={cn(
        "grid grid-cols-3 gap-0.5 rounded-[10px] border border-border bg-card p-[3px] md:inline-grid",
        className
      )}
    >
      {VIEWS.map((view) => {
        const active = currentView === view.value;
        return (
          <button
            key={view.value}
            type="button"
            aria-pressed={active}
            onClick={() => onViewChange(view.value)}
            className={cn(
              "rounded-[7px] px-3 py-[6px] text-[13px] transition-colors md:text-sm",
              "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              active
                ? "bg-tint font-semibold text-[hsl(var(--primary-hover))]"
                : "font-medium text-text-secondary hover:text-foreground"
            )}
          >
            {view.label}
          </button>
        );
      })}
    </div>
  );
};

export default CalendarViewSwitcher;
