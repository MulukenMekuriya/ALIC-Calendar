/**
 * The SMT report: for each batch, how many now serve here and anywhere, where,
 * and the "assigned now" cross-check against the real team rosters.
 */
import { useQuery } from "@tanstack/react-query";
import { BarChart3 } from "lucide-react";
import { Badge } from "@/shared/components/ui/badge";
import { smtService } from "../../services/smtService";
import { crossCheck, servingWhereByBatch } from "../../utils/smt";
import { formatDay, pct } from "../../utils/labels";
import { Empty, ErrorNote, Loading, Section } from "../common";
import { useSmtBatches } from "./SmtBatches";
import type { CareWorkspace } from "../../types";

function Bar({ value, tone }: { value: number | null; tone: "here" | "any" }) {
  const v = Math.max(0, Math.min(100, Number(value ?? 0)));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
      <div className={tone === "here" ? "h-full bg-primary" : "h-full bg-primary/40"} style={{ width: `${v}%` }} />
    </div>
  );
}

export function SmtReport({ workspace }: { workspace: CareWorkspace }) {
  const batches = useSmtBatches(workspace.ministry_id);
  const ids = (batches.data ?? []).map((b) => b.batch_id!).filter(Boolean);
  const where = useQuery({
    queryKey: ["ministry", "smt-where", ...ids],
    queryFn: () => smtService.servingWhere(ids),
    enabled: ids.length > 0,
  });
  const byBatch = servingWhereByBatch(where.data ?? []);

  return (
    <Section title="Where each batch serves now" icon={<BarChart3 className="h-4 w-4 text-muted-foreground" />}>
      {batches.error ? (
        <div className="p-4">
          <ErrorNote error={batches.error} what="the report" />
        </div>
      ) : batches.isLoading ? (
        <Loading />
      ) : (batches.data ?? []).length === 0 ? (
        <Empty>No batches yet.</Empty>
      ) : (
        <ul className="divide-y divide-row-border">
          {batches.data!.map((b) => {
            const check = crossCheck(b);
            const lines = byBatch.get(b.batch_id!) ?? [];
            return (
              <li key={b.batch_id} className="grid gap-4 px-4 py-4 sm:px-5 lg:grid-cols-[1fr_1fr]">
                <div className="space-y-3">
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      Batch {b.batch_number}
                      {b.name ? <span className="font-normal text-text-secondary"> · {b.name}</span> : null}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {b.participants ?? 0} people
                      {b.ends_on ? ` · finished ${formatDay(b.ends_on)}` : b.starts_on ? ` · started ${formatDay(b.starts_on)}` : ""}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span>Serving here</span>
                      <span className="font-semibold tabular-nums">
                        {pct(b.pct_serving_here)} <span className="font-normal text-muted-foreground">({b.serving_here ?? 0})</span>
                      </span>
                    </div>
                    <Bar value={b.pct_serving_here} tone="here" />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-sm">
                      <span>Serving anywhere</span>
                      <span className="font-semibold tabular-nums">
                        {pct(b.pct_serving_any)}{" "}
                        <span className="font-normal text-muted-foreground">
                          ({Number(b.serving_here ?? 0) + Number(b.serving_elsewhere ?? 0)})
                        </span>
                      </span>
                    </div>
                    <Bar value={b.pct_serving_any} tone="any" />
                  </div>
                  <p className={check.warn ? "text-xs text-warn" : "text-xs text-muted-foreground"}>Cross-check: {check.text}</p>
                </div>
                <div>
                  {lines.length === 0 ? (
                    <p className="text-sm text-muted-foreground">Nobody recorded as serving yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {lines.map((l) => (
                        <li key={`${l.here}-${l.label}`} className="flex items-center justify-between gap-2 text-sm">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="truncate">{l.label}</span>
                            {!l.here && <Badge variant="info">elsewhere</Badge>}
                          </span>
                          <span className="tabular-nums font-semibold">{l.people}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
