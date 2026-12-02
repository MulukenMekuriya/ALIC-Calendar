/**
 * AllocationRequestStatusBadge - Visual status indicator for allocation requests
 */

import { Badge } from "@/shared/components/ui/badge";
import { FileEdit, Clock, CheckCircle, XCircle, Ban, History, Users } from "lucide-react";
import type { AllocationRequestStatus } from "../types";
import { ALLOCATION_REQUEST_STATUS_CONFIG } from "../types";

interface AllocationRequestStatusBadgeProps {
  status: AllocationRequestStatus;
  className?: string;
}

const iconMap = {
  FileEdit,
  Clock,
  CheckCircle,
  XCircle,
  Ban,
  Users,
};

/** Design-system tone for each status; the label text is unchanged. */
const STATUS_VARIANT: Record<AllocationRequestStatus, "ok" | "warn" | "bad" | "info" | "neu"> = {
  draft: "neu",
  pending: "neu",
  under_review: "info",
  conditionally_approved: "warn",
  board_review: "warn",
  approved: "ok",
  partially_approved: "ok",
  denied: "bad",
  cancelled: "neu",
};

export function AllocationRequestStatusBadge({
  status,
  className = "",
}: AllocationRequestStatusBadgeProps) {
  const config = ALLOCATION_REQUEST_STATUS_CONFIG[status];
  const IconComponent = iconMap[config.icon as keyof typeof iconMap] || Clock;

  return (
    <Badge
      variant={STATUS_VARIANT[status] ?? "neu"}
      className={`gap-1 whitespace-nowrap ${className}`}
    >
      <IconComponent className="h-3 w-3 shrink-0" />
      {config.label}
    </Badge>
  );
}

/**
 * Shown beside the status of a request copied from last year's because the
 * ministry submitted nothing by 1 November.
 */
export function CarriedOverBadge({ className = "" }: { className?: string }) {
  return (
    <Badge
      variant="neu"
      title="Nothing was submitted by the deadline, so last year's budget was carried over."
      className={`gap-1 whitespace-nowrap ${className}`}
    >
      <History className="h-3 w-3 shrink-0" />
      Carried over
    </Badge>
  );
}
