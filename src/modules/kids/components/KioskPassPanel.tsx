/**
 * The lobby kiosk after a pass is scanned: the 5-second countdown, and the
 * stop-and-ask screen. KioskPage owns the scan, the check-in and the printing;
 * this owns only what the parent sees and taps in between.
 *
 * NOTHING HERE PRINTS BY ITSELF EXCEPT THE COUNTDOWN, and the countdown is only
 * ever shown for a decision of kind "countdown" (kioskPassDecision), which is
 * never returned when any child has a stop reason. "Change" stops the clock
 * for good: from then on only a tap on "Check in" commits.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, Loader2, ShieldAlert, Timer } from "lucide-react";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/lib/utils";
import type { KioskPassRow, StopReason } from "../services/passService";
import type { KioskRoom } from "../services/kioskService";
import {
  COUNTDOWN_SECONDS,
  isHardStop,
  stopReasonText,
  stopTitle,
  type KioskPassDecision,
} from "../utils/kioskPassDecision";

export interface KioskPassCommit {
  childIds: string[];
  roomIds: (string | null)[];
  allergyConfirmed: string[];
}

interface KioskPassPanelProps {
  rows: KioskPassRow[];
  decision: Extract<KioskPassDecision, { kind: "countdown" | "stop" }>;
  rooms: KioskRoom[];
  busy: boolean;
  error: string | null;
  onCommit: (c: KioskPassCommit) => void;
  onCancel: () => void;
  /** For tests: seconds on the clock. */
  seconds?: number;
}

const needsRoom = (r: StopReason | null) => r === "needs_grade" || r === "room_full";

export function KioskPassPanel({
  rows,
  decision,
  rooms,
  busy,
  error,
  onCommit,
  onCancel,
  seconds = COUNTDOWN_SECONDS,
}: KioskPassPanelProps) {
  const [mode, setMode] = useState<"countdown" | "choose">(
    decision.kind === "countdown" ? "countdown" : "choose",
  );
  const [left, setLeft] = useState(seconds);
  const coming = rows.filter((r) => r.child_person_id);
  const byId = useMemo(
    () => new Map(coming.map((r) => [r.child_person_id as string, r])),
    [coming],
  );
  const [selected, setSelected] = useState<string[]>(() =>
    decision.childIds.filter((id) => !isHardStop(byId.get(id)?.stop_reason)),
  );
  const [roomChoice, setRoomChoice] = useState<Record<string, string>>({});
  const [allergyOk, setAllergyOk] = useState<string[]>([]);
  const committed = useRef(false);

  const commit = () => {
    if (committed.current) return;
    committed.current = true;
    onCommit({
      childIds: selected,
      roomIds: selected.map((id) => roomChoice[id] ?? null),
      allergyConfirmed: allergyOk.filter((id) => selected.includes(id)),
    });
  };
  // A failed commit (the database said no) lets the parent try again by tap.
  useEffect(() => {
    if (error) committed.current = false;
  }, [error]);

  // The countdown. Only in countdown mode, only while not busy.
  useEffect(() => {
    if (mode !== "countdown" || busy) return;
    if (left <= 0) {
      commit();
      return;
    }
    const t = window.setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(t);
    // commit is stable enough for this purpose: it reads the latest state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, left, busy]);

  const holder = rows[0]?.holder_name;
  const names = selected.map((id) => byId.get(id)?.child_name ?? "").filter(Boolean);

  if (mode === "countdown") {
    return (
      <div className="w-full max-w-2xl text-center" aria-live="polite">
        <p className="text-xl text-muted-foreground mb-1">Hello{holder ? `, ${holder}` : ""}</p>
        <h1 className="text-4xl font-bold mb-6">Checking in</h1>
        <ul className="mx-auto mb-8 grid max-w-xl gap-3 sm:grid-cols-2">
          {names.map((n) => (
            <li key={n} className="flex items-center gap-3 rounded-xl border-2 border-primary bg-primary/10 p-4 text-left text-xl font-semibold">
              <Check className="h-6 w-6 shrink-0 text-primary" aria-hidden />
              {n}
            </li>
          ))}
        </ul>
        <p className="flex items-center justify-center gap-3 text-3xl font-bold tabular-nums" data-testid="countdown">
          {busy ? (
            <>
              <Loader2 className="h-8 w-8 animate-spin" aria-hidden /> Printing your labels…
            </>
          ) : (
            <>
              <Timer className="h-8 w-8" aria-hidden /> Printing in {left}…
            </>
          )}
        </p>
        {!busy && (
          <div className="mt-8 flex flex-wrap justify-center gap-4">
            <Button size="lg" variant="outline" className="h-16 px-10 text-xl" onClick={() => setMode("choose")}>
              Change
            </Button>
            <Button size="lg" variant="ghost" className="h-16 px-8 text-xl" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        )}
      </div>
    );
  }

  const stops = decision.kind === "stop" ? decision.stops : [];
  const unresolved = selected.filter((id) => {
    const r = byId.get(id);
    if (!r) return true;
    if (r.stop_reason === "allergy_confirm" && !allergyOk.includes(id)) return true;
    if (needsRoom(r.stop_reason) && !roomChoice[id]) return true;
    return false;
  });

  return (
    <div className="w-full max-w-2xl">
      {decision.kind === "stop" ? (
        <div
          role="alert"
          className={cn(
            "mb-5 flex items-start gap-3 rounded-xl border-2 p-4",
            stops.some((s) => isHardStop(s.reason))
              ? "border-destructive bg-destructive/10"
              : "border-warn bg-warn/10",
          )}
        >
          <AlertTriangle className="mt-1 h-7 w-7 shrink-0" aria-hidden />
          <div>
            <h1 className="text-3xl font-bold">{stopTitle(stops)}</h1>
            <p className="text-lg text-muted-foreground">Nothing has been printed yet.</p>
          </div>
        </div>
      ) : (
        <>
          <h1 className="text-3xl font-bold mb-1">Who is here this morning?</h1>
          <p className="text-lg text-muted-foreground mb-5">Tap a child to include or leave out</p>
        </>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {rows.filter((r) => r.child_person_id).map((r) => {
          const id = r.child_person_id as string;
          const hard = isHardStop(r.stop_reason);
          const on = selected.includes(id) && !hard && !r.already_checked_in;
          const freeRooms = rooms.filter((x) => !x.is_full);
          return (
            <div
              key={id}
              className={cn(
                "rounded-xl border-2",
                on ? "border-primary bg-primary/10" : "border-muted",
                (hard || r.already_checked_in) && "opacity-90",
              )}
            >
              <button
                type="button"
                aria-pressed={on}
                disabled={hard || !!r.already_checked_in}
                onClick={() =>
                  setSelected((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
                }
                className="w-full min-h-[5rem] p-4 text-left text-xl"
              >
                <span className="font-semibold">{r.child_name}</span>
                <span className="block text-base text-muted-foreground mt-1">
                  {r.already_checked_in ? "Already checked in" : on ? "Checking in" : hard ? "Not checking in" : "Not checking in"}
                  {r.grade_name ? ` · ${r.grade_name}` : ""}
                </span>
              </button>

              {r.stop_reason && !r.already_checked_in && (
                <div className={cn("border-t px-4 py-3 text-base", hard ? "text-destructive" : "")}>
                  <p className="flex items-start gap-2">
                    {r.stop_reason === "pickup_restriction" ? (
                      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                    ) : (
                      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                    )}
                    {stopReasonText(r.stop_reason, r.allergy_label)}
                  </p>

                  {on && r.stop_reason === "allergy_confirm" && (
                    <Button
                      type="button"
                      variant={allergyOk.includes(id) ? "default" : "outline"}
                      className="mt-3 h-14 w-full text-lg"
                      aria-pressed={allergyOk.includes(id)}
                      onClick={() =>
                        setAllergyOk((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]))
                      }
                    >
                      {allergyOk.includes(id) ? <Check className="h-5 w-5" aria-hidden /> : null}
                      Yes, {r.allergy_label ?? "that"} is right
                    </Button>
                  )}

                  {on && needsRoom(r.stop_reason) && (
                    <>
                      <label htmlFor={`pass-room-${id}`} className="mt-3 block text-sm text-muted-foreground">
                        Classroom
                      </label>
                      <select
                        id={`pass-room-${id}`}
                        value={roomChoice[id] ?? ""}
                        onChange={(e) =>
                          setRoomChoice((p) => {
                            const next = { ...p };
                            if (e.target.value) next[id] = e.target.value;
                            else delete next[id];
                            return next;
                          })
                        }
                        className="mt-1 w-full min-h-[44px] rounded-lg border-2 bg-background px-3 py-2 text-base font-semibold"
                      >
                        <option value="">Choose a classroom</option>
                        {freeRooms.map((x) => (
                          <option key={x.room_id} value={x.room_id}>
                            {x.room_name}
                            {x.grade_name ? ` (${x.grade_name})` : ""}
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {error && (
        <p role="alert" className="mt-4 text-lg text-destructive">
          {error}
        </p>
      )}

      <Button
        size="lg"
        className="w-full h-20 text-2xl mt-6"
        disabled={selected.length === 0 || unresolved.length > 0 || busy}
        onClick={() => {
          committed.current = false;
          commit();
        }}
      >
        {busy && <Loader2 className="h-6 w-6 mr-2 animate-spin" aria-hidden />}
        {selected.length === 0
          ? "Please see a volunteer"
          : `Check in ${selected.length} ${selected.length === 1 ? "child" : "children"}`}
      </Button>
      <Button variant="ghost" className="w-full h-12 mt-2" onClick={onCancel}>
        Start again
      </Button>
    </div>
  );
}
