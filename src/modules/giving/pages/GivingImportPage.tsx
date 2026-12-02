/**
 * Import a processor export into the ledger.
 *
 * Four steps, same shape as the member import: upload, map the columns, look
 * at what would happen, then commit. The look-before-you-write step is not
 * optional — a giving import that half-lands is worse than one that does not
 * land, because nobody can tell by eye which half did.
 *
 * Re-importing the same file is safe. Every row carries the processor's own
 * transaction id, and church.giving_import_commit skips any reference already
 * in the ledger — including one the Stripe webhook recorded first.
 */

import { useCallback, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import Papa from "papaparse";
import DashboardLayout from "@/shared/components/layout/DashboardLayout";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import {
  ArrowLeft,
  Upload,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  FileSpreadsheet,
} from "lucide-react";
import { useToast } from "@/shared/hooks/use-toast";
import { useOrganization } from "@/shared/contexts/OrganizationContext";
import { givingService } from "../services";
import { useGivingFunds, useGivingBatches, useImportCommit } from "../hooks";
import { formatMoney, SOURCE_LABELS, METHOD_LABELS } from "../utils/money";
import {
  autoMapGivingColumns,
  applyGivingMapping,
  missingRequired,
  localRowError,
  GIVING_TARGETS,
  GIVING_TARGET_LABELS,
  IGNORE,
  type GivingColumnMapping,
  type GivingImportRow,
} from "../utils/csvGiving";
import { PAYMENT_METHODS, type ImportPreviewRow, type ImportResult } from "../types";

/** Matches the member import's ceiling. A bigger file is a database job. */
const MAX_ROWS = 5000;
const NO_BATCH = "__none__";

type Step = "upload" | "map" | "review" | "done";

function stripBOM(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export default function GivingImportPage() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { currentOrganization } = useOrganization();
  const orgId = currentOrganization?.id;
  const fileInput = useRef<HTMLInputElement>(null);

  const { data: funds } = useGivingFunds(orgId);
  const { data: batches } = useGivingBatches(orgId);
  const commit = useImportCommit();

  const [step, setStep] = useState<Step>("upload");
  const [filename, setFilename] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<GivingColumnMapping>({});
  const [defaultFund, setDefaultFund] = useState("general");
  const [defaultMethod, setDefaultMethod] = useState("card");
  const [batchId, setBatchId] = useState<string>(NO_BATCH);
  const [preview, setPreview] = useState<ImportPreviewRow[]>([]);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  const openBatches = (batches ?? []).filter((b) => b.status === "open");

  const readFile = useCallback(
    (file: File) => {
      setFilename(file.name);
      const reader = new FileReader();
      reader.onload = () => {
        const text = stripBOM(new TextDecoder("utf-8").decode(reader.result as ArrayBuffer));
        if (text.includes("�")) {
          toast({
            title: "Encoding problem",
            description:
              "Some characters could not be read. Re-save the file as “CSV UTF-8” and try again.",
            variant: "destructive",
          });
        }

        const parsed = Papa.parse<Record<string, string>>(text, {
          header: true,
          skipEmptyLines: "greedy",
          transformHeader: (h) => h.trim(),
        });

        const rows = (parsed.data ?? []).filter((r) =>
          Object.values(r).some((v) => (v ?? "").trim() !== "")
        );

        if (rows.length === 0) {
          toast({
            title: "Nothing to import",
            description: "That file has no data rows.",
            variant: "destructive",
          });
          return;
        }
        if (rows.length > MAX_ROWS) {
          toast({
            title: "File too large",
            description: `That file has ${rows.length} rows; the limit is ${MAX_ROWS}.`,
            variant: "destructive",
          });
          return;
        }

        const cols = (parsed.meta.fields ?? []).filter(Boolean);
        setHeaders(cols);
        setRawRows(rows);
        setMapping(autoMapGivingColumns(cols));
        setStep("map");
      };
      reader.readAsArrayBuffer(file);
    },
    [toast]
  );

  /** The mapped rows, before the server has looked at them. */
  const mappedRows: GivingImportRow[] = useMemo(
    () =>
      rawRows.map((raw, index) =>
        applyGivingMapping(raw, mapping, index + 1, {
          fundCode: defaultFund,
          method: defaultMethod,
        })
      ),
    [rawRows, mapping, defaultFund, defaultMethod]
  );

  const stillMissing = missingRequired(mapping);
  const locallyBad = mappedRows.filter((r) => localRowError(r) !== null);

  const runDryRun = async () => {
    if (!orgId) return;
    setChecking(true);
    try {
      const rows = await givingService.importDryRun(orgId, mappedRows);
      setPreview(rows);
      setStep("review");
    } catch (error) {
      toast({
        title: "Could not check the file",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setChecking(false);
    }
  };

  /**
   * Only rows the server found no fault with, carrying the donor it matched.
   * An ambiguous match arrives with a null person_id on purpose — the gift is
   * imported unmatched and waits on the Unmatched list rather than being
   * credited to a guess.
   */
  const importable = useMemo(() => {
    const byNumber = new Map(preview.map((p) => [p.row_number, p]));
    return mappedRows
      .filter((row) => {
        const checked = byNumber.get(row.row_number);
        return checked && !checked.error && !checked.is_duplicate;
      })
      .map((row) => ({
        ...row,
        person_id: byNumber.get(row.row_number)?.matched_person_id ?? null,
      }));
  }, [mappedRows, preview]);

  const duplicates = preview.filter((p) => p.is_duplicate).length;
  const errored = preview.filter((p) => p.error).length;
  const willMatch = importable.filter((r) => r.person_id).length;
  const importTotal = importable.reduce((sum, r) => sum + (r.amount_cents ?? 0), 0);

  const runCommit = async () => {
    if (!orgId || importable.length === 0) return;
    try {
      const outcome = await commit.mutateAsync({
        organizationId: orgId,
        batchId: batchId === NO_BATCH ? null : batchId,
        rows: importable,
      });
      setResult(outcome);
      setStep("done");
    } catch (error) {
      toast({
        title: "Import failed",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
      });
    }
  };

  return (
    <DashboardLayout>
      <div className="space-y-5 max-w-[1240px]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-[720px]">
            <h1 className="sr-only">Import giving</h1>
            <p className="page-sub">
              A Stripe, PayPal, Zelle or Venmo export, or your own offering
              spreadsheet. Re-importing the same file adds nothing.
            </p>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate("/giving")}>
            <ArrowLeft className="h-4 w-4 mr-1" />
            Giving
          </Button>
        </div>

        {/* ---------------------------------------------------------------- */}
        {step === "upload" && (
          <div className="flex flex-wrap items-start gap-5">
            <div className="min-w-0 flex-[2_1_520px]">
              <input
                ref={fileInput}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) readFile(file);
                  e.target.value = "";
                }}
              />
              <div className="flex flex-col items-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-[#98A2B3] bg-[#FCFCFD] px-6 py-10 text-center">
                <span className="flex h-11 w-11 items-center justify-center rounded-[10px] bg-tint text-primary">
                  <Upload className="h-5 w-5" />
                </span>
                <h2 className="text-base font-semibold text-foreground">Choose a file</h2>
                <p className="text-[13px] text-muted-foreground">
                  CSV, with a header row. Up to {MAX_ROWS.toLocaleString()} rows.
                </p>
                <div className="flex flex-wrap justify-center gap-1.5">
                  {["Stripe", "PayPal", "Zelle", "Venmo", "Spreadsheet"].map((name) => (
                    <Badge key={name} variant="neu">{name}</Badge>
                  ))}
                </div>
                <Button className="mt-2" onClick={() => fileInput.current?.click()}>
                  <Upload className="h-4 w-4 mr-1" />
                  Choose CSV
                </Button>
              </div>
            </div>

            <Card className="min-w-0 flex-[1_1_300px] space-y-3 px-5 py-[18px]">
              <h2 className="text-base font-semibold text-foreground">How it works</h2>
              {[
                "Choose the file, then check which column holds the date, the amount and — if the file has one — the donor.",
                "Every row is checked before anything is written: who each gift matches, and which are already in the ledger.",
                "Gifts with no clear donor are imported unmatched and wait on the Unmatched list for you to identify.",
              ].map((text, index) => (
                <div key={index} className="flex gap-3">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-tint text-xs font-bold text-primary">
                    {index + 1}
                  </span>
                  <span className="text-sm leading-normal text-text-secondary">{text}</span>
                </div>
              ))}
            </Card>
          </div>
        )}

        {/* ---------------------------------------------------------------- */}
        {step === "map" && (
          <>
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <FileSpreadsheet className="h-4 w-4" />
                  {filename}
                </CardTitle>
                <CardDescription>
                  {rawRows.length} row{rawRows.length === 1 ? "" : "s"}. Check
                  the columns below — anything left on “Ignore” is not imported.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label>Fund for rows that do not name one</Label>
                    <Select value={defaultFund} onValueChange={setDefaultFund}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {(funds ?? []).map((fund) => (
                          <SelectItem key={fund.id} value={fund.code}>{fund.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Method for rows that do not name one</Label>
                    <Select value={defaultMethod} onValueChange={setDefaultMethod}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {PAYMENT_METHODS.map((m) => (
                          <SelectItem key={m} value={m}>{METHOD_LABELS[m] ?? m}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Add to a counting batch</Label>
                    <Select value={batchId} onValueChange={setBatchId}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_BATCH}>No batch</SelectItem>
                        {openBatches.map((batch) => (
                          <SelectItem key={batch.id} value={batch.id}>
                            {batch.name} · {SOURCE_LABELS[batch.source] ?? batch.source}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="rounded-lg border divide-y">
                  {headers.map((header) => (
                    <div key={header} className="flex flex-col gap-2 p-2.5 sm:flex-row sm:items-center sm:gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium text-sm">{header}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          e.g. {rawRows[0]?.[header] || "—"}
                        </div>
                      </div>
                      <Select
                        value={mapping[header] ?? IGNORE}
                        onValueChange={(value) =>
                          setMapping((prev) => ({
                            ...prev,
                            [header]: value as GivingColumnMapping[string],
                          }))
                        }
                      >
                        <SelectTrigger className="w-full sm:w-56"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value={IGNORE}>Ignore</SelectItem>
                          {GIVING_TARGETS.map((target) => (
                            <SelectItem key={target} value={target}>
                              {GIVING_TARGET_LABELS[target]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ))}
                </div>

                {stillMissing.length > 0 && (
                  <p className="flex items-start gap-2 text-sm text-destructive">
                    <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                    Still to map: {stillMissing.map((t) => GIVING_TARGET_LABELS[t]).join(", ")}.
                  </p>
                )}

                {stillMissing.length === 0 && locallyBad.length > 0 && (
                  <p className="text-sm text-warn">
                    {locallyBad.length} row{locallyBad.length === 1 ? "" : "s"} cannot
                    be read with this mapping. Carry on and you will see exactly
                    which.
                  </p>
                )}
              </CardContent>
            </Card>

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setStep("upload")}>Back</Button>
              <Button
                onClick={runDryRun}
                disabled={stillMissing.length > 0 || checking}
              >
                {checking && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
                Check {rawRows.length} row{rawRows.length === 1 ? "" : "s"}
              </Button>
            </div>
          </>
        )}

        {/* ---------------------------------------------------------------- */}
        {step === "review" && (
          <>
            <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
              <Card className="px-[18px] py-4">
                <p className="kpi-label">Will import</p>
                <p className="kpi-num mt-1">{importable.length}</p>
                <p className="text-xs text-muted-foreground tabular-nums">{formatMoney(importTotal)}</p>
              </Card>
              <Card className="px-[18px] py-4">
                <p className="kpi-label">Matched to a donor</p>
                <p className="kpi-num mt-1">{willMatch}</p>
                <p className="text-xs text-muted-foreground">
                  {importable.length - willMatch} will need identifying
                </p>
              </Card>
              <Card className="px-[18px] py-4">
                <p className="kpi-label">Already imported</p>
                <p className="kpi-num mt-1">{duplicates}</p>
                <p className="text-xs text-muted-foreground">skipped</p>
              </Card>
              <Card className="px-[18px] py-4">
                <p className="kpi-label">Unusable</p>
                <p className={"kpi-num mt-1 " + (errored ? "text-bad" : "")}>
                  {errored}
                </p>
                <p className="text-xs text-muted-foreground">not imported</p>
              </Card>
            </div>

            <Card className="overflow-hidden">
              <CardContent className="p-0 max-md:p-3">
                <div className="overflow-x-auto max-h-[28rem]">
                  <Table className="stack-table">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-12">#</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead>From the file</TableHead>
                        <TableHead>Matched to</TableHead>
                        <TableHead>Outcome</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {preview.map((row) => (
                        <TableRow
                          key={row.row_number}
                          className={row.error || row.is_duplicate ? "opacity-70" : undefined}
                        >
                          <TableCell data-label="#" className="text-xs text-muted-foreground tabular-nums">
                            <span className="md:hidden">Row </span>{row.row_number}
                          </TableCell>
                          <TableCell data-label="Date" className="whitespace-nowrap">
                            {row.received_on ?? "—"}
                          </TableCell>
                          <TableCell data-label="Amount" className="text-right font-semibold whitespace-nowrap tabular-nums">
                            {row.amount_cents === null ? "—" : formatMoney(row.amount_cents)}
                          </TableCell>
                          <TableCell data-label="From the file" className="max-w-[14rem] truncate max-md:max-w-none">
                            {row.donor_name ?? <span className="text-muted-foreground">no name</span>}
                          </TableCell>
                          <TableCell data-label="Matched to">
                            {row.matched_person_id ? (
                              <span>
                                {row.matched_name}
                                <Badge variant="info" className="ml-1.5">
                                  {row.match_confidence}
                                </Badge>
                              </span>
                            ) : row.match_confidence === "ambiguous" ? (
                              <Badge variant="warn">
                                more than one match
                              </Badge>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </TableCell>
                          <TableCell data-label="Outcome">
                            {row.error ? (
                              <span className="text-destructive text-sm">{row.error}</span>
                            ) : row.is_duplicate ? (
                              <Badge variant="neu">already in the ledger</Badge>
                            ) : (
                              <Badge variant="ok">
                                will import
                              </Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" onClick={() => setStep("map")}>Back to mapping</Button>
              <Button
                onClick={runCommit}
                disabled={importable.length === 0 || commit.isPending}
              >
                {commit.isPending && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
                Import {importable.length} gift{importable.length === 1 ? "" : "s"}
                {importable.length > 0 && ` · ${formatMoney(importTotal)}`}
              </Button>
            </div>
          </>
        )}

        {/* ---------------------------------------------------------------- */}
        {step === "done" && result && (
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <CheckCircle2 className="h-5 w-5 text-ok" />
                Imported
              </CardTitle>
              <CardDescription>
                {result.inserted} gift{result.inserted === 1 ? "" : "s"} worth{" "}
                {formatMoney(result.total_cents)}.
                {result.skipped_duplicates > 0 &&
                  ` ${result.skipped_duplicates} were already in the ledger and were skipped.`}
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {result.unmatched > 0 && (
                <p className="text-sm text-warn">
                  {result.unmatched} gift{result.unmatched === 1 ? "" : "s"} arrived
                  without a donor. They are waiting on the Unmatched list.
                </p>
              )}
              <div className="flex gap-2">
                <Button onClick={() => navigate("/giving")}>Back to Giving</Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    setStep("upload");
                    setPreview([]);
                    setRawRows([]);
                    setHeaders([]);
                    setResult(null);
                    setFilename("");
                  }}
                >
                  Import another file
                </Button>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
