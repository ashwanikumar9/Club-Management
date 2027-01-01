"use client";

import Link from "next/link";
import { athleticsState } from "@/lib/athletics/engine";
import type { AthleticsEvent } from "@/lib/athletics/types";

/**
 * An athletics event on a list.
 *
 * Not a TeamScoreCard: there are no two sides and no score to put on either end of a row. What a
 * reader wants from a glance is the event, who is winning it and with what — so that is the card.
 */
export function AthleticsCard({ event }: { event: AthleticsEvent }) {
  const state = athleticsState(event);
  const podium = state.overall.filter((p) => p.place !== null && p.place <= 3);
  const statusLabel = event.status === "live" ? "Live" : event.status === "closed" ? "Result" : "Upcoming";

  return (
    <Link
      href={`/athletics/${event.id}`}
      data-testid={`athletics-card-${event.id}`}
      className={`sport-athletics card card-spine block py-3 pl-4 pr-3 ${
        event.status === "live" ? "card-live" : ""
      }`}
    >
      <div className="flex items-baseline gap-2">
        <span className="min-w-0 flex-1 truncate font-semibold">{event.name}</span>
        <span
          className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
            event.status === "live" ? "bg-live/10 text-live" : "bg-surface-2 text-muted"
          }`}
        >
          {event.status === "live" && <span className="live-dot mr-1.5 align-middle" />}
          {statusLabel}
        </span>
      </div>

      {podium.length > 0 ? (
        <ul className="mt-1.5 space-y-0.5">
          {podium.map((p) => (
            <li key={p.athleteId} className="flex items-baseline gap-2 text-sm">
              <span className="w-4 shrink-0 tabular-nums text-muted">{p.place}</span>
              <span className={`min-w-0 flex-1 truncate ${p.place === 1 ? "font-bold" : ""}`}>{p.name}</span>
              <span className="shrink-0 tabular-nums">{p.mark}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-xs text-muted">
          {event.athletes.length > 0 ? `${event.athletes.length} entered` : "No entries yet"}
        </p>
      )}

      {event.venue && <p className="mt-1.5 text-xs text-muted">{event.venue}</p>}
    </Link>
  );
}
