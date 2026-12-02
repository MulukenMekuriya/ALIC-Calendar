/**
 * A membership status as a pill, in the directory's colours: members green,
 * regular attendees blue, visitors amber. Statuses that mean someone has gone
 * (inactive, moved, deceased) and no status at all are neutral grey.
 */

import { cn } from "@/lib/utils";

const TONE: Record<string, string> = {
  member: "bg-ok-bg text-ok",
  regular_attendee: "bg-tint text-[hsl(var(--primary-hover))]",
  visitor: "bg-warn-bg text-warn",
};

const PILL = "inline-flex items-center whitespace-nowrap rounded-full px-[9px] py-0.5 text-xs font-semibold";

export function StatusBadge({
  code,
  name,
  className,
}: {
  code: string | null | undefined;
  name: string | null | undefined;
  className?: string;
}) {
  if (!code || !name) {
    return <span className={cn(PILL, "bg-muted text-text-secondary", className)}>No status</span>;
  }
  return <span className={cn(PILL, TONE[code] ?? "bg-muted text-text-secondary", className)}>{name}</span>;
}
