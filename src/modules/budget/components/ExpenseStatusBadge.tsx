/**
 * ExpenseStatusBadge - Displays expense status with appropriate styling
 */

import { Badge } from "@/shared/components/ui/badge";
import {
  FileEdit,
  Clock,
  CheckCircle,
  XCircle,
  Loader,
  CheckCircle2,
  Ban,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { ExpenseStatus } from "../types";
import { EXPENSE_STATUS_CONFIG } from "../types";

interface ExpenseStatusBadgeProps {
  status: ExpenseStatus;
  showIcon?: boolean;
  size?: "sm" | "default" | "lg";
}

const iconMap = {
  FileEdit,
  Clock,
  CheckCircle,
  XCircle,
  Loader,
  CheckCircle2,
  Ban,
} as const;

/** Design-system tone for each status; the label text is unchanged. */
const STATUS_VARIANT: Record<ExpenseStatus, "ok" | "warn" | "bad" | "info" | "neu"> = {
  draft: "neu",
  pending_leader: "neu",
  leader_approved: "info",
  leader_denied: "bad",
  pending_treasury: "warn",
  treasury_approved: "info",
  treasury_denied: "bad",
  pending_finance: "warn",
  completed: "ok",
  cancelled: "neu",
};

export function ExpenseStatusBadge({
  status,
  showIcon = true,
  size = "default",
}: ExpenseStatusBadgeProps) {
  const config = EXPENSE_STATUS_CONFIG[status];
  const Icon = iconMap[config.icon as keyof typeof iconMap];

  return (
    <Badge
      variant={STATUS_VARIANT[status] ?? "neu"}
      className={cn("gap-1 whitespace-nowrap", size === "lg" && "px-3 py-1 text-sm")}
    >
      {showIcon && Icon && (
        <Icon className={cn("shrink-0", size === "lg" ? "h-4 w-4" : "h-3 w-3")} />
      )}
      {config.label}
    </Badge>
  );
}

/**
 * ExpenseStatusIndicator - A simpler dot indicator for status
 */
interface ExpenseStatusIndicatorProps {
  status: ExpenseStatus;
  showLabel?: boolean;
}

export function ExpenseStatusIndicator({
  status,
  showLabel = false,
}: ExpenseStatusIndicatorProps) {
  const config = EXPENSE_STATUS_CONFIG[status];

  const dotColors: Record<ExpenseStatus, string> = {
    draft: "bg-gray-400",
    pending_leader: "bg-yellow-400",
    leader_approved: "bg-blue-400",
    leader_denied: "bg-red-400",
    pending_treasury: "bg-orange-400",
    treasury_approved: "bg-indigo-400",
    treasury_denied: "bg-red-400",
    pending_finance: "bg-purple-400",
    completed: "bg-green-400",
    cancelled: "bg-gray-400",
  };

  return (
    <div className="flex items-center gap-2">
      <span
        className={cn("h-2 w-2 rounded-full", dotColors[status])}
        aria-label={config.label}
      />
      {showLabel && (
        <span className={cn("text-sm", config.color)}>{config.label}</span>
      )}
    </div>
  );
}
