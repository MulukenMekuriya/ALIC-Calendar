/**
 * Children Ministry texts for one adult, as the office sees them.
 *
 * OPT-OUT since 20260322443100 (Mulu, 4 Dec 2026): every active adult with a
 * mobile number is texted unless they replied STOP or the office turned texts
 * off here. Turning them back on needs a note saying how they asked
 * (office_set_sms_consent): members_admin or kids_admin only. Volunteers never
 * see it; the database refuses them anyway.
 *
 * Beneath the box is church.sms_consent_text as sms_consent_status returns it,
 * never a copy in this file.
 */

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { AlertTriangle, Loader2, MessageSquareText } from "lucide-react";
import { toast } from "sonner";
import { childrenSmsKeys, useSmsConsentStatus } from "../hooks/useChildrenSms";
import {
  SMS_STOP_WARNING_OFFICE,
  smsConsentErrorMessage,
  smsConsentService,
  smsConsentState,
  type SmsConsentStatus,
} from "../services/smsConsentService";

export const SMS_CHECKBOX_LABEL = "Send Children Ministry texts";

function formatDay(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** The office's status line. */
export function smsStatusLine(s: SmsConsentStatus | null | undefined): string {
  switch (smsConsentState(s)) {
    case "on":
      return `On. Texts go to ${s?.phone ?? "their phone"}.`;
    case "phone_changed":
      return "Their number changed, so texts are off until they say yes again.";
    case "no_phone":
      return "No mobile number on file.";
    default:
      return s?.opted_out_at
        ? `Off. They replied STOP on ${formatDay(s.opted_out_at)}.`
        : "Off. The office turned texts off.";
  }
}

/* ---------------------------------------------------------------- office */

/**
 * The office: a parent who agreed on paper or in person. A yes needs a note
 * saying how ("Signed the paper form 6 Dec"); the database refuses one
 * without.
 */
export function OfficeSmsConsentCard({ personId }: { personId: string }) {
  const queryClient = useQueryClient();
  const { data: status, isLoading, isError } = useSmsConsentStatus(personId);
  const state = smsConsentState(status);
  const on = state === "on";
  const [want, setWant] = useState(on);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [stopWarning, setStopWarning] = useState(false);

  useEffect(() => {
    setWant(on);
    setNote("");
    setProblem(null);
  }, [on, personId]);

  if (isError) return null;

  const changing = want !== on;
  const noteRequired = changing && want;
  const canSave = changing && !saving && (!noteRequired || note.trim().length > 0);

  async function save() {
    if (!canSave) return;
    setSaving(true);
    setProblem(null);
    const wasStopped = want && !!status?.opted_out_at;
    try {
      await smsConsentService.setByOffice(personId, want, note.trim());
      setStopWarning(wasStopped);
      toast.success(want ? "Texts turned on" : "Texts turned off");
    } catch (err) {
      setProblem(smsConsentErrorMessage(err));
    } finally {
      setSaving(false);
      void queryClient.invalidateQueries({ queryKey: childrenSmsKeys.consent(personId) });
    }
  }

  return (
    <Card>
      <CardHeader className="border-b border-row-border px-[18px] py-3.5">
        <CardTitle className="flex items-center gap-2">
          <MessageSquareText className="h-4 w-4" />
          Children Ministry texts
        </CardTitle>
        <CardDescription className="text-xs">
          {isLoading ? "Loading…" : smsStatusLine(status)}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 px-[18px] py-3.5">
        {isLoading ? (
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        ) : (
          <>
            <div className="flex items-start gap-3">
              <Checkbox
                id={`office-sms-consent-${personId}`}
                className="mt-0.5"
                checked={want}
                disabled={saving || state === "no_phone" || !status?.consent_text}
                onCheckedChange={(v) => setWant(v === true)}
              />
              <div className="min-w-0 space-y-1">
                <Label
                  htmlFor={`office-sms-consent-${personId}`}
                  className="text-sm font-medium leading-snug"
                >
                  {SMS_CHECKBOX_LABEL}
                </Label>
                {status?.consent_text && (
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {status.consent_text}
                  </p>
                )}
              </div>
            </div>

            {changing && (
              <div className="space-y-1.5">
                <Label htmlFor={`office-sms-note-${personId}`} className="text-sm">
                  {want ? "How did they ask to be texted again?" : "Why are texts being turned off?"}
                  {noteRequired ? "" : " (optional)"}
                </Label>
                <Input
                  id={`office-sms-note-${personId}`}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={noteRequired ? "Asked at the desk on 6 Dec" : "Asked us to stop by phone"}
                  aria-required={noteRequired}
                />
                {want && status?.opted_out_at && (
                  <StopWarning text={SMS_STOP_WARNING_OFFICE} />
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={saving}
                    onClick={() => {
                      setWant(on);
                      setNote("");
                      setProblem(null);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button size="sm" disabled={!canSave} onClick={() => void save()}>
                    {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                    Save
                  </Button>
                </div>
              </div>
            )}

            {problem && (
              <p role="alert" className="text-sm text-destructive">
                {problem}
              </p>
            )}
            {stopWarning && !changing && <StopWarning text={SMS_STOP_WARNING_OFFICE} />}
          </>
        )}
      </CardContent>
    </Card>
  );
}

function StopWarning({ text }: { text: string }) {
  return (
    <p className="flex items-start gap-2 rounded-md border border-[#FEDF89] bg-[#FFFCF5] px-3 py-2 text-sm text-warn">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>{text}</span>
    </p>
  );
}
