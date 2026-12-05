/**
 * "Scan to release" on the teacher's Still here screen (20260322443000).
 *
 * The back camera reads a parent's pass. The children of that family who are
 * in THIS teacher's room(s) light up, all ticked; one tap releases them,
 * recorded as picked up by the scanned adult. Anything that is not a clean
 * yes is a big red STOP: a cancelled pass, a person a restriction names,
 * someone not on the pickup list, children in another room. The STOP never
 * offers an override: that stays where it is, on /checkout, for a leader.
 *
 * The ordinary pickup code / slip QR at /checkout is unchanged and remains
 * the fallback.
 */
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Loader2, OctagonX, ScanLine, SwitchCamera } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { cn } from "@/lib/utils";
import { QrScannerView } from "./QrScannerView";
import { classifyScan } from "../utils/qrScanner";
import { passService, type ReleasePreviewRow } from "../services/passService";
import { errorMessage, isDbError } from "../services/rpcError";

type Phase =
  | { kind: "scanning" }
  | { kind: "checking" }
  | { kind: "ready"; token: string; holder: string; rows: ReleasePreviewRow[] }
  | { kind: "stop"; title: string; body: string; rows?: ReleasePreviewRow[] }
  | { kind: "done"; holder: string; names: string[] };

/** What a preview means for the screen. Pure, for tests. */
export function releaseOutcome(rows: ReleasePreviewRow[]):
  | { kind: "ready"; ids: string[] }
  | { kind: "stop"; title: string; body: string } {
  const status = rows[0]?.pass_status ?? "unknown";
  if (status === "revoked")
    return { kind: "stop", title: "STOP — this pass was cancelled", body: "Do not release. It has been replaced or cancelled. Ask for the pickup code, or get a leader." };
  if (status !== "ok")
    return { kind: "stop", title: "STOP — not a valid pass", body: "Do not release. Ask for the pickup code, or get a leader." };
  const kids = rows.filter((r) => r.check_in_id);
  if (kids.some((r) => r.verdict === "restricted"))
    return { kind: "stop", title: "STOP — do not release", body: "This person may not collect a child here. Keep the children in the room and get a leader now." };
  const ok = kids.filter((r) => r.verdict === "ok");
  if (kids.some((r) => r.verdict === "not_approved"))
    return { kind: "stop", title: "STOP — not on the pickup list", body: "This person is not approved to collect these children. Get a leader." };
  if (ok.length === 0) {
    const elsewhere = kids.filter((r) => r.verdict === "not_your_room");
    return elsewhere.length > 0
      ? {
          kind: "stop",
          title: "STOP — not in your room",
          body: `${elsewhere.map((r) => `${r.child_name} is in ${r.room_name ?? "another room"}`).join(". ")}. Release them from that room.`,
        }
      : { kind: "stop", title: "STOP — no children here for this pass", body: "None of this family's children are checked in to your room." };
  }
  return { kind: "ready", ids: ok.map((r) => r.check_in_id as string) };
}

export function ScanToReleaseButton({
  sessionId,
  className,
  size = "sm",
  label = "Scan to release",
}: {
  sessionId: string | undefined;
  className?: string;
  /** "lg" is the big primary button at the top of /checkout. */
  size?: "sm" | "lg";
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  if (!sessionId) return null;
  return (
    <>
      <Button size={size} className={cn("shrink-0", className)} onClick={() => setOpen(true)}>
        <ScanLine className={size === "lg" ? "h-6 w-6" : "h-4 w-4"} aria-hidden />
        {label}
      </Button>
      {open && <ScanToReleaseDialog sessionId={sessionId} onClose={() => setOpen(false)} />}
    </>
  );
}

export function ScanToReleaseDialog({ sessionId, onClose }: { sessionId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [phase, setPhase] = useState<Phase>({ kind: "scanning" });
  const [picked, setPicked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  // Back camera first: the teacher points the device at the parent's phone.
  const [facing, setFacing] = useState<"environment" | "user">("environment");

  async function scanned(text: string) {
    if (phase.kind !== "scanning") return;
    const s = classifyScan(text);
    if (s.kind !== "pass") {
      setPhase({
        kind: "stop",
        title: s.kind === "pickup_slip" ? "That's a pickup slip, not a pass" : "STOP — not a valid pass",
        body:
          s.kind === "pickup_slip"
            ? "Use Check out (the pickup code / slip) for a slip."
            : "Do not release. Ask for the pickup code, or get a leader.",
      });
      return;
    }
    setPhase({ kind: "checking" });
    try {
      const rows = await passService.releasePreview(sessionId, s.value);
      const out = releaseOutcome(rows);
      if (out.kind === "stop") {
        setPhase({ kind: "stop", title: out.title, body: out.body, rows: rows.filter((r) => r.check_in_id) });
        return;
      }
      setPicked(out.ids);
      setPhase({ kind: "ready", token: s.value, holder: rows[0]?.holder_name ?? "", rows });
    } catch (err) {
      setPhase({ kind: "stop", title: "Could not check the pass", body: errorMessage(err) });
    }
  }

  async function release() {
    if (phase.kind !== "ready" || picked.length === 0) return;
    setBusy(true);
    try {
      const out = await passService.release(phase.token, picked);
      if (out.length === 0) {
        setPhase({ kind: "stop", title: "STOP — nobody was released", body: "Do NOT hand the children over. Get a leader." });
        return;
      }
      setPhase({ kind: "done", holder: phase.holder, names: out.map((r) => r.child_name) });
      void queryClient.invalidateQueries({ queryKey: ["church", "kids"] });
      toast.success(`Released to ${phase.holder}`);
    } catch (err) {
      setPhase({
        kind: "stop",
        title: isDbError(err, "not_your_classroom") ? "STOP — not in your room" : "STOP — not released",
        body: isDbError(err, "not_your_classroom")
          ? "You can release only children in the room you are serving in."
          : errorMessage(err),
      });
    } finally {
      setBusy(false);
    }
  }

  const again = () => {
    setPicked([]);
    setPhase({ kind: "scanning" });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className={cn(
          "max-w-md gap-4 p-4 sm:p-6",
          phase.kind === "stop" && "border-4 border-destructive bg-destructive text-destructive-foreground",
        )}
      >
        {phase.kind !== "stop" && (
          <DialogHeader>
            <DialogTitle>Scan to release</DialogTitle>
            <DialogDescription>
              Scan the parent's pass from My Church. Only children in your room can be released here.
            </DialogDescription>
          </DialogHeader>
        )}

        {(phase.kind === "scanning" || phase.kind === "checking") && (
          <div className="relative">
            <QrScannerView
              facingMode={facing}
              mirror={facing === "user"}
              active={phase.kind === "scanning"}
              onScan={(t) => void scanned(t)}
              hint="Point at the parent's pass"
              className="aspect-square w-full"
            />
            <Button
              type="button"
              variant="secondary"
              size="icon"
              className="absolute right-3 top-3 h-11 w-11 rounded-full bg-black/60 text-white hover:bg-black/75"
              aria-label={facing === "environment" ? "Use the front camera" : "Use the back camera"}
              onClick={() => setFacing((f) => (f === "environment" ? "user" : "environment"))}
            >
              <SwitchCamera className="h-5 w-5" aria-hidden />
            </Button>
            {phase.kind === "checking" && (
              <div className="absolute inset-0 flex items-center justify-center rounded-xl bg-black/50 text-white">
                <Loader2 className="h-10 w-10 animate-spin" aria-label="Checking the pass" />
              </div>
            )}
          </div>
        )}

        {phase.kind === "ready" && (
          <div className="space-y-3">
            <p className="text-base">
              <span className="font-semibold">{phase.holder}</span> is collecting:
            </p>
            <ul className="space-y-2">
              {phase.rows.filter((r) => r.check_in_id).map((r) => {
                const id = r.check_in_id as string;
                const ok = r.verdict === "ok";
                const on = picked.includes(id);
                return (
                  <li key={id}>
                    <button
                      type="button"
                      disabled={!ok}
                      aria-pressed={on}
                      onClick={() => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))}
                      className={cn(
                        "flex w-full items-center gap-3 rounded-lg border-2 p-3 text-left",
                        ok && on && "border-ok bg-ok/15",
                        ok && !on && "border-muted",
                        !ok && "border-dashed border-muted opacity-70",
                      )}
                    >
                      <CheckCircle2 className={cn("h-6 w-6 shrink-0", on ? "text-ok" : "text-muted-foreground")} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block text-lg font-semibold truncate">{r.child_name}</span>
                        <span className="block text-sm text-muted-foreground">
                          {ok ? `#${r.tag_number} · ${r.room_name ?? ""}` : `In ${r.room_name ?? "another room"}, not yours`}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <Button className="h-14 w-full text-lg" disabled={busy || picked.length === 0} onClick={() => void release()}>
              {busy && <Loader2 className="h-5 w-5 animate-spin" aria-hidden />}
              Release {picked.length} to {phase.holder.split(" ")[0]}
            </Button>
            <Button variant="ghost" className="w-full" onClick={again}>
              Scan a different pass
            </Button>
          </div>
        )}

        {phase.kind === "stop" && (
          <div role="alert" className="space-y-4 py-4 text-center">
            <OctagonX className="mx-auto h-24 w-24" aria-hidden />
            <DialogTitle className="text-3xl font-black uppercase leading-tight">{phase.title}</DialogTitle>
            <DialogDescription className="text-lg text-destructive-foreground">{phase.body}</DialogDescription>
            {phase.rows && phase.rows.length > 0 && (
              <ul className="text-base">
                {phase.rows.map((r) => (
                  <li key={r.check_in_id}>{r.child_name}</li>
                ))}
              </ul>
            )}
            <div className="flex flex-col gap-2 pt-2">
              <Button variant="secondary" className="h-12 text-base" onClick={again}>
                Scan again
              </Button>
              <Button variant="ghost" className="h-12 text-base text-destructive-foreground" onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        )}

        {phase.kind === "done" && (
          <div className="space-y-4 py-4 text-center" role="status">
            <CheckCircle2 className="mx-auto h-20 w-20 text-ok" aria-hidden />
            <p className="text-2xl font-bold">Released to {phase.holder}</p>
            <p className="text-lg">{phase.names.join(", ")}</p>
            <div className="flex flex-col gap-2">
              <Button className="h-12" onClick={again}>
                Scan the next pass
              </Button>
              <Button variant="ghost" onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
