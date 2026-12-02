/**
 * The January job.
 *
 * Nothing loads on mount. Every call to church.giving_statement_recipients
 * writes a row to church.giving_access_audit, and an audit trail that fills up
 * with page loads nobody asked for is an audit trail nobody reads.
 */

import { useState } from "react";
import { Card } from "@/shared/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Badge } from "@/shared/components/ui/badge";
import {
  Loader2,
  Printer,
  Download,
  FileText,
  AlertTriangle,
} from "lucide-react";
import { useToast } from "@/shared/hooks/use-toast";
import { useOrganization } from "@/shared/contexts/OrganizationContext";
import { CHURCH_BRANDING } from "@/shared/constants/branding";
import { useStatementRecipients } from "../hooks";
import { givingService, printStatements, recipientsToCsv, downloadCsv } from "../services";
import { formatMoney, parseMoneyToCents } from "../utils/money";
import type { StatementChurchInfo } from "../utils/statementTemplate";
import type { StatementRecipient } from "../types";

interface StatementsTabProps {
  organizationId: string;
  year: number;
}

export function StatementsTab({ organizationId, year }: StatementsTabProps) {
  const { toast } = useToast();
  const { currentOrganization } = useOrganization();
  const [minimum, setMinimum] = useState("0.01");
  const [loaded, setLoaded] = useState(false);
  const [printing, setPrinting] = useState(false);

  const minCents = Math.max(parseMoneyToCents(minimum) ?? 1, 1);
  const { data: recipients, isFetching, isError, error, refetch } =
    useStatementRecipients(organizationId, year, minCents, loaded);

  // The church's own details on the statement come from branding plus the
  // branch in context, so Springfield's statements do not carry Silver
  // Spring's address.
  const churchInfo: StatementChurchInfo = {
    name: CHURCH_BRANDING.name,
    addressLines: [currentOrganization?.name ?? ""].filter(Boolean),
    ein: null,
    email: CHURCH_BRANDING.contact.email,
  };

  const noAddress = (recipients ?? []).filter(
    (r) => !r.address_line1 && !r.city
  ).length;

  const printFor = async (subset: StatementRecipient[]) => {
    if (subset.length === 0) return;
    setPrinting(true);
    try {
      const statements = [];
      for (const recipient of subset) {
        statements.push(
          await givingService.statement(
            organizationId,
            year,
            recipient.household_id,
            recipient.person_id
          )
        );
      }
      const result = await printStatements(statements, churchInfo);
      if (!result.submitted) {
        toast({
          title: "Could not print",
          description: result.error ?? "The print job was not accepted.",
          variant: "destructive",
        });
      }
    } catch (err) {
      toast({
        title: "Could not build the statements",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setPrinting(false);
    }
  };

  const hasRecipients = (recipients?.length ?? 0) > 0;

  return (
    <div className="space-y-4">
      <div className="max-w-[760px]">
        <h2 className="sr-only">Year-end contribution statements</h2>
        <p className="page-sub">
          One statement per household, or per person where they have no
          household. Anonymous gifts count toward the fund totals but cannot
          be receipted, so they never appear here. Every run is recorded in
          the giving access log.
        </p>
      </div>

      <Card className="px-5 py-[18px]">
        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="stmt-min">Minimum total</Label>
            <Input
              id="stmt-min"
              className="w-36 tabular-nums"
              inputMode="decimal"
              value={minimum}
              onChange={(e) => setMinimum(e.target.value)}
            />
          </div>
          <Button
            onClick={() => {
              setLoaded(true);
              void refetch();
            }}
            disabled={isFetching}
          >
            {isFetching ? (
              <Loader2 className="h-4 w-4 mr-1 animate-spin" />
            ) : (
              <FileText className="h-4 w-4 mr-1" />
            )}
            Find recipients for {year}
          </Button>
          <span className="min-w-0 flex-[1_1_200px] pb-2.5 text-[13px] text-muted-foreground">
            Then print the statements or download the address list.
          </span>
        </div>

        {noAddress > 0 && (
          <p className="mt-4 flex items-start gap-2 rounded-lg bg-warn-bg px-3 py-2.5 text-sm text-warn">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>
              {noAddress} recipient{noAddress === 1 ? " has" : "s have"} no
              postal address on record. Their statement will print without
              one — fill the address in on the household first if you are
              posting these.
            </span>
          </p>
        )}
      </Card>

      {isError && (
        <p className="text-sm text-destructive">
          {error instanceof Error ? error.message : "Could not load recipients."}
        </p>
      )}

      {loaded && !isFetching && !hasRecipients && !isError && (
        <p className="py-8 text-center text-sm text-muted-foreground">
          Nobody gave a receiptable gift in {year} above that minimum.
        </p>
      )}

      {hasRecipients && (
        <Card className="overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-row-border px-4 py-3">
            <h3 className="text-base font-semibold text-foreground">
              Recipients · <span className="tabular-nums">{recipients!.length}</span>
            </h3>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  downloadCsv(
                    `statement-recipients-${year}.csv`,
                    recipientsToCsv(recipients!)
                  )
                }
              >
                <Download className="h-4 w-4 mr-1" />
                Address list (CSV)
              </Button>
              <Button
                size="sm"
                onClick={() => void printFor(recipients!)}
                disabled={printing}
              >
                {printing ? (
                  <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                ) : (
                  <Printer className="h-4 w-4 mr-1" />
                )}
                Print all {recipients!.length}
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto max-md:p-3">
            <Table className="stack-table">
              <TableHeader>
                <TableRow>
                  <TableHead>Household or person</TableHead>
                  <TableHead>Address</TableHead>
                  <TableHead className="text-right">Gifts</TableHead>
                  <TableHead className="text-right">Deductible</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="w-24" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {recipients!.map((recipient) => (
                  <TableRow key={recipient.household_id ?? recipient.person_id ?? recipient.recipient_name}>
                    <TableCell data-label="Household or person">
                      <div className="min-w-0">
                        <span className="font-semibold text-foreground">{recipient.recipient_name}</span>
                        {!recipient.household_id && (
                          <Badge variant="neu" className="ml-2">individual</Badge>
                        )}
                        {recipient.email && (
                          <span className="block text-xs font-normal text-muted-foreground">
                            {recipient.email}
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell data-label="Address" className="text-sm text-text-secondary">
                      {recipient.address_line1 || recipient.city ? (
                        <span>
                          {recipient.address_line1}
                          {recipient.city && (
                            <span className="block">
                              {[recipient.city, recipient.state].filter(Boolean).join(", ")}{" "}
                              {recipient.postal_code}
                            </span>
                          )}
                        </span>
                      ) : (
                        <Badge variant="warn">no address</Badge>
                      )}
                    </TableCell>
                    <TableCell data-label="Gifts" className="text-right tabular-nums">
                      {recipient.gift_count}
                    </TableCell>
                    <TableCell data-label="Deductible" className="text-right whitespace-nowrap tabular-nums">
                      {formatMoney(recipient.deductible_cents)}
                    </TableCell>
                    <TableCell
                      data-label="Total"
                      className="text-right font-semibold text-foreground whitespace-nowrap tabular-nums"
                    >
                      {formatMoney(recipient.total_cents)}
                    </TableCell>
                    <TableCell data-label="" className="text-right">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={printing}
                        onClick={() => void printFor([recipient])}
                      >
                        <Printer className="h-4 w-4" />
                        <span className="ml-1 md:sr-only">Print this statement</span>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}
    </div>
  );
}
