/**
 * Page tabs that live in the top bar.
 *
 * A page keeps its own <Tabs> state exactly as before and only swaps
 * <TabsList>/<TabsTrigger> for <TopBarTabsList>/<TopBarTabsTrigger>. The list
 * is portalled into the shell's tab row; React context crosses the portal, so
 * Radix still drives selection and nothing about the tab behaviour changes.
 *
 * Outside DashboardLayout (tests, the kiosk) the list renders in place.
 */
import * as React from "react";
import { createPortal } from "react-dom";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "@/shared/lib/utils";

export const TopBarTabsSlotContext = React.createContext<HTMLElement | null>(null);

/** Shared look for route tabs (links) and page tabs (Radix triggers). Pills on phones, underline from md up. */
export const TOP_TAB_CLASS = cn(
  "inline-flex shrink-0 items-center gap-2 whitespace-nowrap font-semibold transition-colors",
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
  // phone: pill
  "rounded-full px-3 py-[7px] text-[13px] bg-muted text-body",
  "data-[state=active]:bg-primary data-[state=active]:text-primary-foreground",
  // desktop: underline
  "md:rounded-none md:bg-transparent md:px-0.5 md:pt-2.5 md:pb-3 md:text-sm md:text-muted-foreground",
  "md:border-b-2 md:border-transparent md:hover:text-body",
  "md:data-[state=active]:bg-transparent md:data-[state=active]:text-primary md:data-[state=active]:border-primary"
);

/** Count chip inside a tab ("Duplicates 83"). */
export function TabCount({ children }: { children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "rounded-full bg-white px-1.5 text-[11px] font-bold text-text-secondary",
        "[[data-state=active]_&]:bg-white/20 [[data-state=active]_&]:text-white",
        "md:bg-muted md:px-2 md:text-xs md:font-semibold md:text-text-secondary",
        "md:[[data-state=active]_&]:bg-tint md:[[data-state=active]_&]:text-[hsl(var(--primary-hover))]"
      )}
    >
      {children}
    </span>
  );
}

export const TopBarTabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List> & {
    /**
     * Render as an underline row inside the page instead of in the top bar.
     * Use it on a page whose module already has route tabs in the top bar
     * (e.g. Event requests' Pending/Approved/…), so two tabs are never
     * "active" in the same row.
     */
    inPage?: boolean;
  }
>(({ className, inPage, ...props }, ref) => {
  const ctxSlot = React.useContext(TopBarTabsSlotContext);
  const slot = inPage ? null : ctxSlot;
  const list = (
    <TabsPrimitive.List
      ref={ref}
      className={cn("contents", className)}
      {...props}
    />
  );
  return slot ? createPortal(list, slot) : (
    <div className="mb-4 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] md:gap-6 md:border-b md:pb-0">{list}</div>
  );
});
TopBarTabsList.displayName = "TopBarTabsList";

export const TopBarTabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger ref={ref} className={cn(TOP_TAB_CLASS, className)} {...props} />
));
TopBarTabsTrigger.displayName = "TopBarTabsTrigger";
