/**
 * The SMT report, worked out from smt_batch_report and smt_serving_where.
 */
import type { SmtBatchReportRow, SmtServingWhereRow } from "../types";

export interface WhereLine {
  label: string;
  people: number;
  here: boolean;
}

/** Per batch: where its people serve, biggest first; "here" before "elsewhere" on a tie. */
export function servingWhereByBatch(rows: readonly SmtServingWhereRow[]): Map<string, WhereLine[]> {
  const out = new Map<string, WhereLine[]>();
  for (const r of rows) {
    if (!r.batch_id) continue;
    const here = r.service_status === "serving";
    const label = here ? (r.ministry_name ?? "A ministry") : (r.serving_elsewhere?.trim() || "Another church");
    const list = out.get(r.batch_id) ?? [];
    const same = list.find((l) => l.here === here && l.label.toLowerCase() === label.toLowerCase());
    if (same) same.people += Number(r.people ?? 0);
    else list.push({ label, people: Number(r.people ?? 0), here });
    out.set(r.batch_id, list);
  }
  for (const list of out.values())
    list.sort((a, b) => b.people - a.people || Number(b.here) - Number(a.here) || a.label.localeCompare(b.label));
  return out;
}

/**
 * The cross-check: how many say they serve here, against how many are on a
 * team roster now (ministry_assignments). A big gap means stale statuses.
 */
export function crossCheck(b: Pick<SmtBatchReportRow, "serving_here" | "assigned_now">): {
  text: string;
  warn: boolean;
} {
  const said = Number(b.serving_here ?? 0);
  const on = Number(b.assigned_now ?? 0);
  if (said === on) return { text: `${on} on a team roster now, as recorded`, warn: false };
  return {
    text: `${on} on a team roster now, ${said} recorded as serving here`,
    warn: Math.abs(said - on) >= 2,
  };
}
