/**
 * Children Ministry SMS: the queries behind the page-parent screens and the
 * consent checkboxes (20260322442400 / 20260322442500).
 */

import { useEffect, useMemo, useState } from "react";
import { useQueries, useQuery } from "@tanstack/react-query";
import { kidsStationService } from "../services/kidsStationService";
import { smsConsentService } from "../services/smsConsentService";
import type { ClassroomScope, PageStatusRow } from "../utils/parentPage";

export const childrenSmsKeys = {
  all: ["church", "kids", "sms"] as const,
  pageStatus: (sessionId: string) => [...childrenSmsKeys.all, "page-status", sessionId] as const,
  scope: (sessionId: string) => [...childrenSmsKeys.all, "classroom-scope", sessionId] as const,
  consent: (personId: string) => [...childrenSmsKeys.all, "consent", personId] as const,
};

/**
 * The last page and cooldown for every child in my scope, across one or more
 * sessions, keyed by check-in id. A failure (an older database, a login that
 * cannot check in) is an empty map: the screens then behave as before.
 */
export function usePageStatus(sessionIds: (string | null | undefined)[]) {
  const key = [...new Set(sessionIds.filter((x): x is string => !!x))].sort().join("|");
  const ids = useMemo(() => (key ? key.split("|") : []), [key]);
  return useQueries({
    queries: ids.map((id) => ({
      queryKey: childrenSmsKeys.pageStatus(id),
      queryFn: () => kidsStationService.pageStatus(id),
      // Pages sent by another teacher show up without a refresh.
      refetchInterval: 20_000,
      staleTime: 5_000,
      retry: false,
    })),
    combine: (results) => {
      const map = new Map<string, PageStatusRow>();
      for (const r of results) for (const row of r.data ?? []) map.set(row.check_in_id, row);
      return map;
    },
  });
}

/** my_classroom_scope for one session; null while loading or on failure. */
export function useClassroomScope(sessionId: string | null | undefined) {
  return useQuery<ClassroomScope | null>({
    queryKey: childrenSmsKeys.scope(sessionId ?? ""),
    queryFn: () => kidsStationService.classroomScope(sessionId!),
    enabled: !!sessionId,
    staleTime: 30_000,
    retry: false,
  });
}

export function useSmsConsentStatus(personId: string | null | undefined) {
  return useQuery({
    queryKey: childrenSmsKeys.consent(personId ?? ""),
    queryFn: () => smsConsentService.status(personId!),
    enabled: !!personId,
    retry: false,
  });
}

/**
 * The current time, re-read every `ms` while `active`. Drives the cooldown
 * countdown without re-rendering screens that have nothing counting down.
 */
export function useNow(active: boolean, ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(t);
  }, [active, ms]);
  return now;
}
