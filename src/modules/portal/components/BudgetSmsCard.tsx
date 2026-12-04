/**
 * "Text me budget alerts" (budget SMS, 20260322442700), on My Church > My
 * details, for the logins that get budget emails: ministry leaders, the
 * treasury, finance and the Board. Everyone else never sees it.
 *
 * Turning it on IS the consent: the sentence under the switch (from the
 * database, with their number in it) is what is logged with the yes. Budget
 * emails are unchanged either way. This is a separate yes from Children
 * Ministry texts; a STOP reply stops both, and only START undoes it.
 */

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Switch } from "@/shared/components/ui/switch";
import { Label } from "@/shared/components/ui/label";
import { AlertTriangle, Loader2, MessageSquareText } from "lucide-react";
import { toast } from "sonner";
import {
  budgetSmsErrorMessage,
  budgetSmsService,
  budgetSmsState,
  budgetSmsStatusLine,
  budgetSmsSwitchOn,
  type BudgetSmsStatus,
} from "../services/budgetSmsService";

export const BUDGET_SMS_LABEL = "Text me budget alerts";
export const budgetSmsKey = ["church", "portal", "budget-sms"] as const;

export function useMyBudgetSms(enabled = true) {
  return useQuery({
    queryKey: budgetSmsKey,
    queryFn: () => budgetSmsService.status(),
    enabled,
  });
}

/** The card itself, given a status: kept apart so a fixture can draw it. */
export function BudgetSmsCardView({
  status,
  saving = false,
  problem = null,
  onChange,
}: {
  status: BudgetSmsStatus;
  saving?: boolean;
  problem?: string | null;
  onChange: (on: boolean) => void;
}) {
  const state = budgetSmsState(status);
  const on = budgetSmsSwitchOn(status);
  if (state === "hidden") return null;
  const warn = state === "phone_changed" || state === "stopped";

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <MessageSquareText className="h-4 w-4" />
          Budget texts
        </CardTitle>
        <CardDescription className={warn ? "flex items-start gap-1.5 text-warn" : undefined}>
          {warn && <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}
          <span>{budgetSmsStatusLine(status)}</span>
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {/* The switch shares a row with its label only, so the sentence
            keeps the card's full width on a phone. */}
        <div className="flex items-center justify-between gap-4">
          <Label htmlFor="budget-sms-switch" className="text-sm font-medium leading-snug">
            {BUDGET_SMS_LABEL}
          </Label>
          <div className="flex shrink-0 items-center gap-2">
            {saving && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
            <Switch
              id="budget-sms-switch"
              checked={on}
              disabled={saving || state === "no_phone"}
              onCheckedChange={(v) => onChange(v === true)}
              aria-describedby="budget-sms-consent budget-sms-switch-help"
            />
          </div>
        </div>
        {status.consent_text && (
          <p id="budget-sms-consent" className="text-xs leading-relaxed text-muted-foreground">
            {status.consent_text}
          </p>
        )}
        <p id="budget-sms-switch-help" className="text-xs text-muted-foreground">
          Texts for requests and expenses waiting for you, decisions on your own, and budget
          request deadlines. The emails come as always.
        </p>
        {problem && <p className="text-xs text-bad">{problem}</p>}
      </CardContent>
    </Card>
  );
}

export function BudgetSmsCard({ enabled = true }: { enabled?: boolean }) {
  const queryClient = useQueryClient();
  const { data: status, isError } = useMyBudgetSms(enabled);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  if (isError || !status) return null;

  async function change(want: boolean) {
    setSaving(true);
    setProblem(null);
    try {
      await budgetSmsService.set(want);
      toast.success(want ? "Budget texts turned on" : "Budget texts turned off");
    } catch (err) {
      setProblem(budgetSmsErrorMessage(err));
    } finally {
      setSaving(false);
      void queryClient.invalidateQueries({ queryKey: budgetSmsKey });
    }
  }

  return <BudgetSmsCardView status={status} saving={saving} problem={problem} onChange={change} />;
}
