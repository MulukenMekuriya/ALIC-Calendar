/**
 * MinistryFlagBadge - Red alert badge for flagged ministries
 */

import { AlertTriangle, FileWarning } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import type { MinistryFlagType } from "../types";
import { MINISTRY_FLAG_TYPE_CONFIG } from "../types";

interface MinistryFlagBadgeProps {
  flagType: MinistryFlagType;
  count?: number;
  showLabel?: boolean;
}

export function MinistryFlagBadge({
  flagType,
  count = 1,
  showLabel = true,
}: MinistryFlagBadgeProps) {
  const config = MINISTRY_FLAG_TYPE_CONFIG[flagType];
  const Icon = flagType === "missing_receipts" ? FileWarning : AlertTriangle;

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="bad" className="gap-1">
            <Icon className="h-3 w-3" />
            {showLabel && config.label}
            {count > 1 && ` (${count})`}
          </Badge>
        </TooltipTrigger>
        <TooltipContent>
          <p>{config.description}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

interface MinistryBlockedIndicatorProps {
  isBlocked: boolean;
  flagCount?: number;
}

export function MinistryBlockedIndicator({
  isBlocked,
  flagCount = 0,
}: MinistryBlockedIndicatorProps) {
  if (!isBlocked) return null;

  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex items-center">
            <AlertTriangle className="h-4 w-4 text-bad" />
          </span>
        </TooltipTrigger>
        <TooltipContent>
          <p className="font-medium text-bad">Ministry Blocked</p>
          <p className="text-xs">
            {flagCount > 0
              ? `${flagCount} unresolved flag${flagCount !== 1 ? "s" : ""} — new expense requests are blocked`
              : "Unresolved flags — new expense requests are blocked"}
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
