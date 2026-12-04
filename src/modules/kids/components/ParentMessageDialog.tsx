/**
 * "Text <child>'s parents": the one dialog behind every chat icon.
 *
 * Opened from the classroom roster (RoomRosterSheet), the volunteer's room
 * (StationRoomsPanel) and the Live tab's "Still here" rows, so the three
 * cannot drift on what a page is.
 *
 * TEXT ONLY (20260322442500, Mulu 2 Dec). A reason chip and one button: the
 * approved sentence goes by SMS to the adults who can be texted, and nothing
 * else. No email, no free-text note (send_parent_message refuses a note with a
 * reason). The dialog says who will get it, from kids_page_status.recipient_list.
 * Nobody to text: chips and button off, and the teacher is told to find the
 * parent another way. Pages have a cooldown — one per child per 5 minutes,
 * from any teacher — so the chips lock with a countdown after one.
 *
 * The sentence itself is built by the database; nothing here composes SMS.
 */

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Loader2, MessageSquareText, PhoneOff, Send, Smartphone, Timer } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { kidsStationService } from "../services/kidsStationService";
import { childrenSmsKeys, useNow } from "../hooks/useChildrenSms";
import {
  NO_PHONE_TO_TEXT,
  PAGE_DIALOG_SUBTITLE,
  PAGE_REASONS,
  cooldownRemaining,
  formatCountdown,
  pageDialogTitle,
  pageErrorMessage,
  pagedNote,
  recipientLine,
  type PageReason,
  type PageStatusRow,
} from "../utils/parentPage";

export interface ParentMessageTarget {
  checkInId: string;
  childName: string;
}

interface ParentMessageDialogProps {
  target: ParentMessageTarget | null;
  /** kids_page_status for this child, when known. */
  status?: PageStatusRow | null;
  timeZone?: string;
  token?: string | null;
  /** Tablet-sized targets, for the classroom door. */
  large?: boolean;
  /** Paging needs the network; the station passes its online flag. */
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ParentMessageDialog({
  target,
  status,
  timeZone,
  token,
  large,
  disabled,
  onOpenChange,
}: ParentMessageDialogProps) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState<PageReason | null>(null);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // A fresh form for every child.
  useEffect(() => {
    setReason(null);
    setProblem(null);
  }, [target?.checkInId]);

  const coolingAt = status?.next_allowed_at ?? null;
  const now = useNow(!!target && !!coolingAt);
  const left = cooldownRemaining(coolingAt, now);
  const cooling = left > 0;
  // Known to have nobody to text. An unknown status is not a reason to block:
  // the database answers no_phone_to_text if it comes to that.
  const noPhone = !!status && !status.can_page;
  const locked = cooling || noPhone || sending || !!disabled;

  // The cooldown started while a reason was chosen: the chip cannot be sent.
  useEffect(() => {
    if (cooling || noPhone) setReason(null);
  }, [cooling, noPhone]);

  const note = status ? pagedNote(status.last_paged_at, status.last_paged_by, timeZone) : "";
  const recipients = noPhone ? "" : recipientLine(status?.recipient_list);
  const canSend = !locked && !!reason;

  async function send() {
    if (!target || !reason || !canSend) return;
    setSending(true);
    setProblem(null);
    try {
      const rows = await kidsStationService.sendParentMessage({
        checkInId: target.checkInId,
        reason,
        token,
      });
      if (rows.length === 0) {
        // Nobody could be reached: the teacher has to go and find the parent.
        setProblem(NO_PHONE_TO_TEXT);
        return;
      }
      const names = [...new Set(rows.map((r) => r.recipient_name))].join(", ");
      toast.success(`Texted ${names}`, {
        description: `${rows.length} text${rows.length === 1 ? "" : "s"} on the way.`,
      });
      onOpenChange(false);
    } catch (err) {
      setProblem(pageErrorMessage(err, timeZone));
    } finally {
      setSending(false);
      // Mine or someone else's, the note and the countdown come from here.
      void queryClient.invalidateQueries({ queryKey: [...childrenSmsKeys.all, "page-status"] });
    }
  }

  return (
    <Dialog open={!!target} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{target ? pageDialogTitle(target.childName) : ""}</DialogTitle>
          <DialogDescription>{PAGE_DIALOG_SUBTITLE}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {(note || cooling) && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md border bg-muted/40 px-3 py-2 text-sm">
              {note && <span className="font-medium">{note}</span>}
              {cooling && (
                <span className="inline-flex items-center gap-1 text-warn">
                  <Timer className="h-3.5 w-3.5" aria-hidden />
                  Page again in {formatCountdown(left)}
                </span>
              )}
            </div>
          )}

          <fieldset className="space-y-2">
            <legend className="mb-2 text-sm font-medium">Why do they need to come?</legend>
            <div className="grid grid-cols-2 gap-2">
              {PAGE_REASONS.map((r) => {
                const on = reason === r.value;
                return (
                  <Button
                    key={r.value}
                    type="button"
                    variant={on ? "default" : "outline"}
                    aria-pressed={on}
                    disabled={locked}
                    className={cn(
                      "h-auto justify-start whitespace-normal text-left",
                      large ? "min-h-[3.5rem] py-3 text-base" : "min-h-[2.75rem] py-2 text-sm"
                    )}
                    onClick={() => setReason(on ? null : r.value)}
                  >
                    <MessageSquareText className="h-4 w-4 shrink-0" aria-hidden />
                    {r.label}
                  </Button>
                );
              })}
            </div>
          </fieldset>

          {noPhone ? (
            <p
              role="status"
              className="flex items-start gap-2 rounded-md border border-[#FEDF89] bg-[#FFFCF5] px-3 py-2 text-sm text-warn"
            >
              <PhoneOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              {NO_PHONE_TO_TEXT}
            </p>
          ) : (
            recipients && (
              <p className="flex items-start gap-2 text-sm text-muted-foreground">
                <Smartphone className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <span>{recipients}</span>
              </p>
            )
          )}

          {problem && problem !== (noPhone ? NO_PHONE_TO_TEXT : null) && (
            <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {problem}
            </p>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2">
          <Button
            variant="outline"
            size={large ? "lg" : "default"}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button size={large ? "lg" : "default"} disabled={!canSend} onClick={() => void send()}>
            {sending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
            Text parents
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The note under a child's name on a roster row: "Paged 10:42 AM by Saron ·
 * Page again in 4:12". Renders nothing for a child who has not been paged.
 */
export function PagedRowNote({
  status,
  timeZone,
  className,
}: {
  status: PageStatusRow | null | undefined;
  timeZone?: string;
  className?: string;
}) {
  const coolingAt = status?.next_allowed_at ?? null;
  const now = useNow(!!coolingAt);
  if (!status?.last_paged_at) return null;
  const note = pagedNote(status.last_paged_at, status.last_paged_by, timeZone);
  const left = cooldownRemaining(coolingAt, now);
  return (
    // Two pieces that wrap between, never inside: on a phone the countdown
    // drops to its own line instead of running under the row's buttons.
    <p className={cn("flex flex-wrap gap-x-1 text-xs text-primary", className)}>
      <span className="max-w-full truncate">{note}</span>
      {left > 0 && (
        <span className="max-w-full truncate text-warn">· Page again in {formatCountdown(left)}</span>
      )}
    </p>
  );
}

