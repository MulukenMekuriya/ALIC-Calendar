/**
 * Small building blocks in the redesign's look: a section card with a header
 * row, a stat tile, an empty state, a loading row, and an error note.
 */
import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { errorMessage } from "@/shared/lib/errorMessage";

export function Section({
  title,
  icon,
  count,
  actions,
  children,
  className,
  bodyClassName,
}: {
  title: string;
  icon?: ReactNode;
  count?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={cn("overflow-hidden rounded-xl border bg-card shadow-xs", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-row-border px-4 py-3 sm:px-5">
        <h2 className="flex min-w-0 items-center gap-2 text-base font-semibold text-foreground">
          {icon}
          <span className="truncate">{title}</span>
          {count !== undefined && (
            <span className="rounded-full bg-muted px-2 text-xs font-semibold text-text-secondary">{count}</span>
          )}
        </h2>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <div className={bodyClassName}>{children}</div>
    </section>
  );
}

export function StatTile({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: "warn" | "bad" | "ok";
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5 rounded-xl border bg-card px-4 py-3.5 shadow-xs">
      <span className="kpi-label truncate">{label}</span>
      <span className="text-2xl font-bold tabular-nums text-foreground">{value}</span>
      {hint && (
        <span
          className={cn(
            "text-xs",
            tone === "warn" ? "text-warn" : tone === "bad" ? "text-bad" : tone === "ok" ? "text-ok" : "text-muted-foreground",
          )}
        >
          {hint}
        </span>
      )}
    </div>
  );
}

export function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center text-sm text-muted-foreground">
      <p className="max-w-md">{children}</p>
      {action}
    </div>
  );
}

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-sm text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin" />
      {label}
    </div>
  );
}

export function ErrorNote({ error, what }: { error: unknown; what: string }) {
  return (
    <div className="rounded-lg border border-[#FECDCA] bg-bad-bg px-4 py-3 text-sm text-bad">
      <p className="font-semibold">Could not load {what}</p>
      <p className="mt-0.5 text-xs text-bad/80">{errorMessage(error, "Unknown error")}</p>
    </div>
  );
}

export const n = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : Number(v).toLocaleString("en-US");
