/**
 * My Church > My children: "Check in on my phone" (NEW, 20260322442900).
 *
 * Shown only while today's service is open. The parent ticks who is coming
 * (and confirms an allergy on file); at the lobby kiosk, scanning their pass
 * then prints the labels at once, with no taps. Nothing is checked in until
 * the pass is scanned: this is a request, and it is cancelled by sending an
 * empty list.
 */
import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Loader2, Smartphone } from "lucide-react";
import { toast } from "sonner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { passService } from "@/modules/kids/services/passService";
import { errorMessage } from "@/modules/kids/services/rpcError";

const keys = {
  session: ["church", "portal", "kids-session-today"] as const,
  children: (id: string) => ["church", "portal", "pre-check-in", id] as const,
};

export function PreCheckInCard({ enabled = true }: { enabled?: boolean }) {
  const qc = useQueryClient();
  const session = useQuery({
    queryKey: keys.session,
    queryFn: () => passService.myKidsSessionToday(),
    enabled,
    staleTime: 60_000,
    retry: false,
  });
  const sid = session.data?.kids_session_id;
  const kids = useQuery({
    queryKey: keys.children(sid ?? ""),
    queryFn: () => passService.myPreCheckInChildren(sid!),
    enabled: !!sid,
    retry: false,
  });
  const [picked, setPicked] = useState<string[]>([]);
  const [allergyOk, setAllergyOk] = useState<string[]>([]);
  useEffect(() => {
    if (!kids.data) return;
    const pre = kids.data.filter((k) => k.pre_checked).map((k) => k.child_person_id);
    setPicked(pre.length ? pre : kids.data.filter((k) => !k.already_checked_in).map((k) => k.child_person_id));
    setAllergyOk(kids.data.filter((k) => k.allergy_confirmed).map((k) => k.child_person_id));
  }, [kids.data]);

  const save = useMutation({
    mutationFn: (ids: string[]) => passService.setPreCheckIn(sid!, ids, allergyOk.filter((x) => ids.includes(x))),
    onSuccess: (n) => {
      void qc.invalidateQueries({ queryKey: keys.children(sid ?? "") });
      toast.success(n > 0 ? "Ready: scan your pass at the kiosk" : "Cancelled");
    },
    onError: (e) => toast.error("Could not save", { description: errorMessage(e) }),
  });

  if (!enabled || !sid || !kids.data || kids.data.length === 0) return null;
  const waiting = kids.data.filter((k) => k.pre_checked);
  const needsAllergy = picked.filter((id) => {
    const k = kids.data!.find((x) => x.child_person_id === id);
    return k?.allergy_label && !allergyOk.includes(id);
  });

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Smartphone className="h-4 w-4" />
          Check in on my phone
        </CardTitle>
        <CardDescription>
          {session.data?.session_label} is open. Choose who is coming, then scan your pass at the lobby kiosk: the
          labels print straight away.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {waiting.length > 0 && (
          <p className="flex items-center gap-2 rounded-md bg-ok-bg p-2.5 text-sm text-ok" role="status">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
            Ready for the kiosk: {waiting.map((k) => k.child_name.split(" ")[0]).join(", ")}
          </p>
        )}
        <ul className="space-y-2">
          {kids.data.map((k) => {
            const id = k.child_person_id;
            const on = picked.includes(id);
            return (
              <li key={id} className="rounded-md border p-2.5">
                <label className="flex items-center gap-3">
                  <Checkbox
                    checked={on}
                    disabled={k.already_checked_in}
                    onCheckedChange={(c) => setPicked((p) => (c ? [...p, id] : p.filter((x) => x !== id)))}
                  />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="font-medium">{k.child_name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {k.already_checked_in ? "Already checked in" : k.grade_name ?? "Grade not on file"}
                    </span>
                  </span>
                </label>
                {on && k.allergy_label && (
                  <label className="mt-2 flex items-start gap-3 rounded bg-warn-bg p-2 text-sm text-warn">
                    <Checkbox
                      checked={allergyOk.includes(id)}
                      onCheckedChange={(c) => setAllergyOk((p) => (c ? [...p, id] : p.filter((x) => x !== id)))}
                    />
                    <span>
                      <AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden />
                      Allergy on file: <strong>{k.allergy_label}</strong>. Tick if this is still right.
                    </span>
                  </label>
                )}
              </li>
            );
          })}
        </ul>
        {needsAllergy.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Without the tick, the kiosk will ask you about the allergy before it prints.
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => save.mutate(picked)} disabled={save.isPending || picked.length === 0}>
            {save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Check in on my phone
          </Button>
          {waiting.length > 0 && (
            <Button variant="ghost" onClick={() => save.mutate([])} disabled={save.isPending}>
              Cancel
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
