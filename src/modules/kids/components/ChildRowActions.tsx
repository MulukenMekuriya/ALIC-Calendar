/**
 * The actions on a child's row (Mulu, 2 Dec), the same in the Live tab's
 * "Still here", the classroom roster sheet and the volunteer's room:
 *
 *   [Page parent] [call icon] [Check out]
 *
 * "Page parent" opens the "Text <child>'s parents" dialog. It is disabled
 * with a "No phone to text" tooltip when nobody can be texted, and counts
 * down ("Page again in 4:04") through the cooldown after a page.
 *
 * The call button is icon-only; its tooltip and aria-label say who and which
 * number. Under 640px (Tailwind sm) it moves into a "⋯" menu so the row
 * keeps one line.
 */

import type { ReactNode } from "react";
import { BellRing, MoreHorizontal, Phone, PhoneOff } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/shared/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useNow } from "../hooks/useChildrenSms";
import {
  NO_PHONE_TEXT_TOOLTIP,
  callLabel,
  cooldownRemaining,
  formatCountdown,
  pageButtonLabel,
  type PageStatusRow,
} from "../utils/parentPage";

export function PageParentButton({
  status,
  childName,
  onClick,
  disabled,
  size = "sm",
  className,
}: {
  status: PageStatusRow | null | undefined;
  childName: string;
  onClick: () => void;
  /** Offline, at the station. */
  disabled?: boolean;
  size?: "sm" | "lg";
  className?: string;
}) {
  const coolingAt = status?.next_allowed_at ?? null;
  const now = useNow(!!coolingAt);
  const left = cooldownRemaining(coolingAt, now);
  const noPhone = !!status && !status.can_page;
  const label = pageButtonLabel(left);
  const tip = noPhone ? NO_PHONE_TEXT_TOOLTIP : left > 0 ? label : undefined;
  return (
    // A disabled button gets no pointer events, so the tooltip sits on a wrapper.
    <span title={tip} className={cn("inline-flex shrink-0", className)}>
      <Button
        variant="outline"
        size={size}
        disabled={noPhone || left > 0 || !!disabled}
        aria-label={left > 0 ? `${label}: ${childName}` : `Page ${childName}'s parent`}
        onClick={onClick}
        className={cn(
          "border-primary/60 text-primary hover:bg-primary/5 hover:text-primary tabular-nums",
          size === "sm" && "h-8 px-2 text-xs sm:h-9 sm:px-3 sm:text-sm"
        )}
      >
        <BellRing className={size === "lg" ? "h-5 w-5" : "h-4 w-4"} aria-hidden />
        {left > 0 ? (
          <>
            {/* Under sm the countdown alone: the words are under the name
                ("Paged … · Page again in 4:04"), and the row keeps one line. */}
            <span className="sm:hidden">{formatCountdown(left)}</span>
            <span className="hidden sm:inline" data-testid="page-label">{label}</span>
          </>
        ) : (
          <span data-testid="page-label">{label}</span>
        )}
      </Button>
      {tip && <span className="sr-only">{tip}</span>}
    </span>
  );
}

/** Icon-only call button. Hidden under sm when `collapse`; the ⋯ menu has it there. */
export function CallButton({
  name,
  phone,
  collapse = true,
}: {
  name: string | null | undefined;
  phone: string | null | undefined;
  collapse?: boolean;
}) {
  const hide = collapse ? "hidden sm:inline-flex" : "inline-flex";
  if (!phone) {
    return (
      <span title="No number" className={cn(hide, "shrink-0")}>
        <Button variant="ghost" size="icon" className="h-9 w-9" disabled aria-label="No number">
          <PhoneOff className="h-4 w-4" />
        </Button>
      </span>
    );
  }
  const label = callLabel(name, phone);
  return (
    <Button
      variant="outline"
      size="icon"
      className={cn(hide, "h-9 w-9 shrink-0")}
      title={label}
      aria-label={label}
      asChild
    >
      <a href={`tel:${phone}`}>
        <Phone className="h-4 w-4" />
      </a>
    </Button>
  );
}

export interface OverflowItem {
  key: string;
  label: string;
  icon?: ReactNode;
  href?: string;
  onSelect?: () => void;
  disabled?: boolean;
}

/** The "⋯" menu, under sm only. */
export function RowOverflowMenu({ items, label }: { items: OverflowItem[]; label: string }) {
  if (items.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 shrink-0 sm:hidden"
          aria-label={label}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {items.map((item) =>
          item.href ? (
            <DropdownMenuItem key={item.key} asChild disabled={item.disabled}>
              <a href={item.href}>
                {item.icon}
                {item.label}
              </a>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem key={item.key} disabled={item.disabled} onSelect={item.onSelect}>
              {item.icon}
              {item.label}
            </DropdownMenuItem>
          )
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The ⋯ menu's call item for one row: the number, or "No number". */
export function callMenuItem(name: string | null | undefined, phone: string | null | undefined): OverflowItem {
  return phone
    ? { key: "call", label: callLabel(name, phone), href: `tel:${phone}`, icon: <Phone className="h-4 w-4" /> }
    : { key: "call", label: "No number", disabled: true, icon: <PhoneOff className="h-4 w-4" /> };
}
