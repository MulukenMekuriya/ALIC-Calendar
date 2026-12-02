/**
 * The published church calendar, as a member sees it.
 *
 * Its own component because it is the one card on the portal that works for a
 * login with NO member record behind it yet. public.events publishes to
 * anonymous visitors — that is what /public is — so an account waiting to be
 * linked can be told what is on at church this week without being told
 * anything about anybody. Showing that account an apology and a blank page,
 * while a stranger on the website reads the same calendar, would be the portal
 * being worse than the front door.
 */

import { Card } from "@/shared/components/ui/card";
import { CalendarDays, MapPin } from "lucide-react";
import { describeWhen } from "../utils/whenIsIt";
import type { UpcomingEvent } from "../types";

interface WhatsOnCardProps {
  events: UpcomingEvent[] | undefined;
  now: Date;
  /**
   * The overview shows the soonest event in its own hero card above this one,
   * so it asks this card to skip it rather than print it twice. The unlinked
   * panel has no hero and lists everything.
   */
  skipFirst?: boolean;
}

export function WhatsOnCard({ events, now, skipFirst = false }: WhatsOnCardProps) {
  const all = events ?? [];
  const shown = skipFirst ? all.slice(1) : all;

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-row-border px-5 py-3.5">
        <h2 className="flex items-center gap-2 text-base font-semibold">
          <CalendarDays className="h-4 w-4 text-muted-foreground" />
          What's on
        </h2>
        <p className="mt-0.5 text-xs text-muted-foreground">
          The published church calendar — the same one on the public site.
        </p>
      </div>
      {all.length === 0 ? (
        <p className="px-5 py-4 text-sm text-text-secondary">
          Nothing on the calendar yet. Events appear here once the office
          publishes them.
        </p>
      ) : shown.length === 0 ? (
        <p className="px-5 py-4 text-sm text-text-secondary">
          {all[0].title} is the only thing currently published.
        </p>
      ) : (
        shown.map((event) => {
          const when = describeWhen(event.starts_at, event.ends_at, now);
          const start = new Date(event.starts_at);
          return (
            <div
              key={event.id}
              className="flex items-center gap-3.5 border-b border-row-border px-5 py-3 last:border-b-0"
            >
              <span
                aria-hidden
                className="flex w-11 shrink-0 flex-col items-center rounded-[10px] border py-1 leading-tight"
              >
                <span className="text-[10px] font-bold uppercase text-cross">
                  {start.toLocaleDateString(undefined, { month: "short" })}
                </span>
                <span className="text-lg font-bold tabular-nums">{start.getDate()}</span>
              </span>
              <div className="min-w-0">
                <p className="truncate font-semibold">{event.title}</p>
                <p className="flex flex-wrap items-center gap-x-1 text-xs text-text-secondary">
                  <span className={when.isNow ? "font-medium text-primary" : undefined}>
                    {when.label}
                  </span>
                  {event.room_name && (
                    <>
                      <span aria-hidden>·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-3 w-3 shrink-0" />
                        {event.room_name}
                      </span>
                    </>
                  )}
                </p>
              </div>
            </div>
          );
        })
      )}
    </Card>
  );
}
