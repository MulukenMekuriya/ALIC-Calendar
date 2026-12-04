/**
 * My Church > My household: my own check-in and pickup pass, and passes for
 * the people on our pickup list (20260322442800).
 *
 * The pass is issued the first time it is opened. "Get a new pass" kills the
 * old one at once (lost phone). A pickup person's pass is shown here to share
 * or print, and can be cancelled here.
 */
import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, QrCode, RefreshCw, Share2, Users, XCircle } from "lucide-react";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { passService, type PickupPass } from "@/modules/kids/services/passService";
import { PassFaceView, PrintPassButton } from "@/modules/kids/components/PickupPassCard";
import { errorMessage } from "@/modules/kids/services/rpcError";

export const passKeys = {
  mine: ["church", "portal", "pickup-pass"] as const,
  people: ["church", "portal", "pickup-people"] as const,
};

export function MyPassCard({ enabled = true }: { enabled?: boolean }) {
  const qc = useQueryClient();
  const mine = useQuery({
    queryKey: passKeys.mine,
    queryFn: () => passService.myPass(false),
    enabled,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const people = useQuery({
    queryKey: passKeys.people,
    queryFn: () => passService.householdPickupPeople(),
    enabled: enabled && !!mine.data,
    retry: false,
  });
  const [confirmNew, setConfirmNew] = useState(false);
  const [showing, setShowing] = useState<PickupPass | null>(null);
  const reissue = useMutation({
    mutationFn: () => passService.myPass(true),
    onSuccess: (p) => {
      qc.setQueryData(passKeys.mine, p);
      toast.success("Your new pass is ready", { description: "The old one no longer works." });
    },
    onError: (e) => toast.error("Could not make a new pass", { description: errorMessage(e) }),
  });

  if (!enabled || mine.isError) return null; // not an adult in a household: no pass
  if (mine.isLoading) {
    return (
      <Card>
        <CardContent className="flex justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }
  const pass = mine.data;
  if (!pass) return null;
  const face = { holderName: pass.holder_name, token: pass.token, children: pass.children, kind: pass.kind };

  const share = async (p: PickupPass) => {
    const text = `Your ALIC Children Ministry pickup pass, ${p.holder_name}. Show this QR at the classroom door.`;
    try {
      if (navigator.share) await navigator.share({ title: "Pickup pass", text });
    } catch {
      /* the parent closed the share sheet */
    }
  };

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <QrCode className="h-4 w-4" />
          My check-in pass
        </CardTitle>
        <CardDescription>
          Show it at the lobby kiosk to check your children in, and at the classroom door to pick them up. Take a
          screenshot or print it. Keep it private: it works like a key.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <PassFaceView pass={face} />
        <div className="flex flex-wrap justify-center gap-2">
          <PrintPassButton pass={face} />
          <Button variant="ghost" size="sm" onClick={() => setConfirmNew(true)} disabled={reissue.isPending}>
            <RefreshCw className="h-4 w-4" aria-hidden />
            Get a new pass
          </Button>
        </div>

        {(people.data?.length ?? 0) > 0 && (
          <div className="border-t pt-4">
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <Users className="h-4 w-4" aria-hidden />
              Passes for your pickup list
            </p>
            <ul className="space-y-2">
              {people.data!.map((p) => (
                <PickupPersonRow key={p.person_id} personId={p.person_id} name={p.display_name}
                  childrenNames={p.children} hasPass={p.has_pass} onShow={setShowing} />
              ))}
            </ul>
            <p className="mt-2 text-xs text-muted-foreground">
              Someone not on this list cannot be given a pass here. The church office keeps the pickup list.
            </p>
          </div>
        )}
      </CardContent>

      <AlertDialog open={confirmNew} onOpenChange={setConfirmNew}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Get a new pass?</AlertDialogTitle>
            <AlertDialogDescription>
              Your current pass stops working straight away, including any screenshot or printout of it. Use this if
              your phone or a printed pass is lost.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep my pass</AlertDialogCancel>
            <AlertDialogAction onClick={() => reissue.mutate()}>Get a new pass</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!showing} onOpenChange={(o) => !o && setShowing(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{showing?.holder_name}'s pickup pass</DialogTitle>
            <DialogDescription>Share or print it for them. It works only for children on their list.</DialogDescription>
          </DialogHeader>
          {showing && (
            <>
              <PassFaceView pass={{ holderName: showing.holder_name, token: showing.token, kind: showing.kind }} />
              <div className="flex justify-center gap-2">
                <PrintPassButton pass={{ holderName: showing.holder_name, token: showing.token, kind: showing.kind }} />
                {typeof navigator !== "undefined" && "share" in navigator && (
                  <Button variant="outline" size="sm" onClick={() => void share(showing)}>
                    <Share2 className="h-4 w-4" aria-hidden />
                    Share
                  </Button>
                )}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function PickupPersonRow({
  personId,
  name,
  childrenNames,
  hasPass,
  onShow,
}: {
  personId: string;
  name: string;
  childrenNames: string[];
  hasPass: boolean;
  onShow: (p: PickupPass) => void;
}) {
  const qc = useQueryClient();
  const show = useMutation({
    mutationFn: () => passService.householdPass(personId),
    onSuccess: (p) => {
      if (p) onShow(p);
      void qc.invalidateQueries({ queryKey: passKeys.people });
    },
    onError: (e) => toast.error("Could not open the pass", { description: errorMessage(e) }),
  });
  const cancel = useMutation({
    mutationFn: () => passService.householdRevoke(personId),
    onSuccess: () => {
      toast.success(`${name}'s pass no longer works`);
      void qc.invalidateQueries({ queryKey: passKeys.people });
    },
    onError: (e) => toast.error("Could not cancel the pass", { description: errorMessage(e) }),
  });
  return (
    <li className="flex items-center gap-2 rounded-md border p-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium truncate">{name}</p>
        <p className="text-xs text-muted-foreground truncate">
          For {childrenNames.join(", ")} · {hasPass ? "has a pass" : "no pass yet"}
        </p>
      </div>
      <Button size="sm" variant="outline" onClick={() => show.mutate()} disabled={show.isPending}>
        <QrCode className="h-4 w-4" aria-hidden />
        {hasPass ? "Show" : "Make pass"}
      </Button>
      {hasPass && (
        <Button size="sm" variant="ghost" aria-label={`Cancel ${name}'s pass`} onClick={() => cancel.mutate()}
          disabled={cancel.isPending}>
          <XCircle className="h-4 w-4" aria-hidden />
        </Button>
      )}
    </li>
  );
}
