/**
 * Prayer requests. A private one reaches pastors and its writer only: the
 * database leaves it out for everyone else, so this list never has to.
 */
import { useState } from "react";
import { HandHeart, Loader2, Lock, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Textarea } from "@/shared/components/ui/textarea";
import { Switch } from "@/shared/components/ui/switch";
import { Label } from "@/shared/components/ui/label";
import { errorMessage } from "@/shared/lib/errorMessage";
import { useAuth } from "@/shared/contexts/AuthContext";
import { visitationService } from "../../services/visitationService";
import { usePrayerRequests } from "../../hooks/useVisitation";
import { useMe, useRefresh } from "../../hooks/useMinistryData";
import { formatDay } from "../../utils/labels";
import { Empty, ErrorNote, Loading, Section } from "../common";
import { TargetField, targetIds, type TargetRef } from "./fields";
import type { CareWorkspace } from "../../types";

export function PrayerPanel({ workspace }: { workspace: CareWorkspace }) {
  const { user } = useAuth();
  const { data, isLoading, error } = usePrayerRequests(workspace.organization_id);
  const me = useMe(workspace.organization_id);
  const refresh = useRefresh();
  const [adding, setAdding] = useState(false);
  const [target, setTarget] = useState<TargetRef | null>(null);
  const [text, setText] = useState("");
  const [isPrivate, setIsPrivate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showAnswered, setShowAnswered] = useState(false);

  const rows = (data ?? []).filter((r) => showAnswered || !r.answered_at);

  const save = async () => {
    if (!target || !text.trim()) return;
    setSaving(true);
    try {
      await visitationService.addPrayerRequest({
        organization_id: workspace.organization_id,
        ...targetIds(target),
        request: text,
        is_private: isPrivate,
        created_by_name: me.data?.name ?? "Unknown",
      });
      toast.success(isPrivate ? "Private prayer request saved for pastors" : "Prayer request saved");
      setAdding(false);
      setTarget(null);
      setText("");
      setIsPrivate(false);
      refresh();
    } catch (e) {
      toast.error("That did not save", { description: errorMessage(e) });
    } finally {
      setSaving(false);
    }
  };

  const answer = async (id: string, answered: boolean) => {
    try {
      await visitationService.setAnswered(id, answered);
      refresh();
    } catch (e) {
      toast.error("That did not save", { description: errorMessage(e) });
    }
  };

  return (
    <Section
      title="Prayer requests"
      icon={<HandHeart className="h-4 w-4 text-muted-foreground" />}
      count={rows.length}
      actions={
        <>
          <Button size="sm" variant="outline" onClick={() => setShowAnswered((s) => !s)}>
            {showAnswered ? "Hide answered" : "Show answered"}
          </Button>
          {!adding && (
            <Button size="sm" onClick={() => setAdding(true)}>
              <Plus className="h-4 w-4" /> New request
            </Button>
          )}
        </>
      }
    >
      {adding && (
        <div className="space-y-3 border-b border-row-border bg-table-head px-4 py-4 sm:px-5">
          <TargetField organizationId={workspace.organization_id} value={target} onChange={setTarget} />
          <Textarea aria-label="Prayer request" rows={3} placeholder="The request" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Switch id="pr-private" checked={isPrivate} onCheckedChange={setIsPrivate} />
              <Label htmlFor="pr-private" className="flex items-center gap-1.5 text-sm font-normal">
                <Lock className="h-3.5 w-3.5" /> Private: pastors only
              </Label>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setAdding(false)}>
                Cancel
              </Button>
              <Button size="sm" disabled={saving || !target || !text.trim()} onClick={() => void save()}>
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save
              </Button>
            </div>
          </div>
        </div>
      )}
      {error ? (
        <div className="p-4">
          <ErrorNote error={error} what="prayer requests" />
        </div>
      ) : isLoading ? (
        <Loading />
      ) : rows.length === 0 ? (
        <Empty>No prayer requests{showAnswered ? "" : " waiting"}.</Empty>
      ) : (
        <ul className="divide-y divide-row-border">
          {rows.map((r) => {
            const mineOrPastor = r.created_by === user?.id;
            return (
              <li key={r.id} className="flex flex-wrap items-start gap-2 px-4 py-3 sm:px-5">
                <div className="min-w-0 flex-[1_1_260px] space-y-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-foreground">{r.target_name}</span>
                    {r.is_private && (
                      <Badge variant="warn" className="gap-1">
                        <Lock className="h-3 w-3" /> Private: pastors only
                      </Badge>
                    )}
                    {r.answered_at && <Badge variant="ok">Answered</Badge>}
                  </p>
                  <p className="whitespace-pre-line text-sm text-text-secondary">{r.request}</p>
                  <p className="text-xs text-muted-foreground">
                    {formatDay(r.created_at.slice(0, 10))}
                    {r.created_by_name ? ` · ${r.created_by_name}` : ""}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  title={mineOrPastor ? undefined : "Only the writer or a pastor can change it"}
                  onClick={() => void answer(r.id, !r.answered_at)}
                >
                  {r.answered_at ? "Reopen" : "Mark answered"}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}
