/**
 * The office's view of one person's check-in pass, on the member profile
 * (20260322442800): whether they have one, when it was issued and last used,
 * and two actions. Reissue (the old one dies, the new one is printed for the
 * person in front of you) and Revoke.
 *
 * For an org admin, members.write or kids.override: the same people who keep
 * the pickup list.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Ban, Loader2, QrCode, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { passService, type PickupPass } from "../services/passService";
import { errorMessage } from "../services/rpcError";
import { PassFaceView, PrintPassButton } from "./PickupPassCard";

const when = (iso: string | null) => (iso ? format(new Date(iso), "d MMM yyyy, h:mm a") : "never");

export function OfficePassCard({ personId }: { personId: string }) {
  const qc = useQueryClient();
  const key = ["church", "kids", "office-pass", personId];
  const status = useQuery({ queryKey: key, queryFn: () => passService.officeStatus(personId), retry: false });
  const [issued, setIssued] = useState<PickupPass | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [reason, setReason] = useState("");

  const reissue = useMutation({
    mutationFn: () => passService.officeReissue(personId),
    onSuccess: (p) => {
      setIssued(p);
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error("Could not issue the pass", { description: errorMessage(e) }),
  });
  const revoke = useMutation({
    mutationFn: () => passService.officeRevoke(personId, reason.trim() || undefined),
    onSuccess: () => {
      setRevoking(false);
      setReason("");
      toast.success("Pass revoked", { description: "It stopped working at once." });
      void qc.invalidateQueries({ queryKey: key });
    },
    onError: (e) => toast.error("Could not revoke the pass", { description: errorMessage(e) }),
  });

  const s = status.data;
  if (status.isError || (s && !s.eligible && !s.has_pass)) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <QrCode className="h-4 w-4" />
          Check-in pass
          {s && (
            <Badge variant={s.has_pass ? "ok" : "neu"} className="ml-1">
              {s.has_pass ? "active" : "none"}
            </Badge>
          )}
        </CardTitle>
        <CardDescription>
          The personal QR for the kiosk and the classroom door. Reissue if it is lost; the old one stops working at
          once.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {status.isLoading && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        {s && (
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            {s.has_pass ? (
              <>
                <dt className="text-muted-foreground">Issued</dt>
                <dd>
                  {when(s.issued_at)} by {s.issued_by_name} ({s.issued_via === "my_church" ? "My Church" : s.issued_via})
                </dd>
                <dt className="text-muted-foreground">Last used</dt>
                <dd>
                  {when(s.last_used_at)} · {s.use_count} {s.use_count === 1 ? "scan" : "scans"}
                </dd>
              </>
            ) : (
              <>
                <dt className="text-muted-foreground">Pass</dt>
                <dd>None yet. They get one the first time they open My Church, or issue one here.</dd>
              </>
            )}
            {s.last_revoked_at && (
              <>
                <dt className="text-muted-foreground">Last revoked</dt>
                <dd>
                  {when(s.last_revoked_at)} by {s.last_revoked_by_name} · {s.last_revoked_reason}
                </dd>
              </>
            )}
          </dl>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => reissue.mutate()} disabled={reissue.isPending}>
            {reissue.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            {s?.has_pass ? "Reissue and print" : "Issue and print"}
          </Button>
          {s?.has_pass && (
            <Button size="sm" variant="outline" className="text-destructive" onClick={() => setRevoking(true)}>
              <Ban className="h-4 w-4" />
              Revoke
            </Button>
          )}
        </div>
      </CardContent>

      <Dialog open={!!issued} onOpenChange={(o) => !o && setIssued(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>New pass for {issued?.holder_name}</DialogTitle>
            <DialogDescription>Any older pass has stopped working. Print this one for them now.</DialogDescription>
          </DialogHeader>
          {issued && (
            <>
              <PassFaceView pass={{ holderName: issued.holder_name, token: issued.token, kind: issued.kind }} />
              <DialogFooter>
                <PrintPassButton pass={{ holderName: issued.holder_name, token: issued.token, kind: issued.kind }} />
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={revoking} onOpenChange={setRevoking}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Revoke this pass?</DialogTitle>
            <DialogDescription>
              It stops working at the kiosk and the classroom door at once. They can still use their phone number and
              pickup code.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="pass-revoke-reason">Reason (kept in the log)</Label>
            <Input id="pass-revoke-reason" value={reason} onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Phone lost" />
          </div>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRevoking(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={() => revoke.mutate()} disabled={revoke.isPending}>
              {revoke.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Revoke pass
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
