/**
 * What in the directory needs fixing, and a way straight to it.
 *
 * Each line is how complete one thing is (a status on every adult, a grade on
 * every child, ...), how many are missing it, and why it matters, with a
 * button that opens the directory filtered to exactly those people.
 */

import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ATTENTION, type Attention, type Health } from "../utils/directory";

interface Props {
  health: Health;
  /** Open the directory filtered to these, or the duplicates review. */
  onReview: (attention: Attention) => void;
}

/** What kind of gap each one is — a label, not a number. */
const TAG: Record<Attention, { label: string; variant: "warn" | "info" | "neu" | "bad" }> = {
  no_status: { label: "Biggest impact", variant: "warn" },
  duplicate: { label: "Biggest impact", variant: "warn" },
  no_grade: { label: "Kids", variant: "info" },
  no_email: { label: "Contact", variant: "neu" },
  no_phone: { label: "Contact", variant: "neu" },
  no_family: { label: "Safety", variant: "bad" },
};

export function DataHealthPanel({ health, onReview }: Props) {
  const outOf = (who: string) =>
    who === "adults" ? health.adults : who === "children" ? health.children : health.adults + health.children;
  const open = ATTENTION.reduce((n, a) => n + (health.counts[a.key] > 0 ? 1 : 0), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-5 rounded-xl border bg-card px-5 py-[18px] shadow-xs">
        <span
          className={cn(
            "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-lg font-bold",
            open === 0 ? "bg-ok-bg text-ok" : "bg-warn-bg text-warn",
          )}
          aria-hidden
        >
          {open === 0 ? <CheckCircle2 className="h-5 w-5" /> : open}
        </span>
        <div className="min-w-0 flex-[1_1_300px] space-y-0.5">
          <h2 className="text-base font-semibold text-foreground">
            {open === 0
              ? "Nothing is missing"
              : `${open} ${open === 1 ? "thing needs" : "things need"} attention among ${(health.adults + health.children).toLocaleString("en-US")} active people`}
          </h2>
          <p className="text-sm text-text-secondary">
            {open === 0
              ? "Every adult has a status, an email and a phone, and every child a grade."
              : "Fixing the first two makes the most difference."}
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {ATTENTION.map((a, i) => {
          const missing = health.counts[a.key];
          const total = outOf(a.who);
          // Never "100%" while anyone is still missing it.
          const complete =
            total === 0 ? 100 : Math.min(missing > 0 ? 99 : 100, Math.round(((total - missing) / total) * 100));
          const tag = TAG[a.key];
          return (
            <div
              key={a.key}
              className="flex flex-wrap items-center gap-x-[18px] gap-y-3 rounded-xl border bg-card px-5 py-4 shadow-xs"
            >
              <span
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[13px] font-bold",
                  i < 2 ? "bg-primary text-primary-foreground" : "bg-muted text-body",
                )}
                aria-hidden
              >
                {i + 1}
              </span>
              <div className="min-w-0 flex-[1_1_260px] space-y-[3px]">
                <div className="flex flex-wrap items-center gap-2.5">
                  <p className="text-[15px] font-semibold text-foreground">{a.label}</p>
                  {tag && <Badge variant={tag.variant}>{tag.label}</Badge>}
                </div>
                <p className="text-[13px] text-text-secondary">{a.why}</p>
              </div>
              <div className="w-full space-y-1.5 sm:w-[220px] sm:flex-none">
                <div className="flex justify-between gap-2 text-[13px]">
                  <span className="text-text-secondary">
                    {a.key === "duplicate"
                      ? `${health.duplicateGroups.toLocaleString("en-US")} names · ${missing.toLocaleString("en-US")} records`
                      : `${missing.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} ${a.who}`}
                  </span>
                  {a.key !== "duplicate" && (
                    <span className="font-semibold tabular-nums text-foreground">{complete}% complete</span>
                  )}
                </div>
                {a.key !== "duplicate" && (
                  <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                    <div
                      className={cn("h-full rounded-full", complete < 60 ? "bg-[#F79009]" : "bg-[#12B76A]")}
                      style={{ width: `${complete}%` }}
                    />
                  </div>
                )}
              </div>
              {missing === 0 ? (
                <span className="inline-flex min-w-[110px] items-center justify-center gap-1.5 text-sm font-semibold text-ok">
                  <CheckCircle2 className="h-4 w-4" aria-hidden /> All done
                </span>
              ) : (
                <Button size="sm" className="min-w-[110px] max-sm:w-full" onClick={() => onReview(a.key)}>
                  Review {(a.key === "duplicate" ? health.duplicateGroups : missing).toLocaleString("en-US")}
                </Button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
