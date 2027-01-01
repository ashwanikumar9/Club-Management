"use client";

import { describePlacePoints, type MeetStandings } from "@/lib/meet/standings";

/**
 * The house points table for a sports meet.
 *
 * This is the thing a sports day is actually about — twenty races are run and somebody hands a cup
 * to a house — so it sits at the top of the meet, above the list of events.
 *
 * It counts only closed events and says how many that is out of how many, because a table that
 * silently leaves out the three races still being run looks complete when it is not, and a house
 * reading it would draw the wrong conclusion.
 */
export function HouseTable({ standings }: { standings: MeetStandings }) {
  if (standings.total === 0) return null;

  if (standings.counted === 0) {
    return (
      <section data-testid="house-table">
        <h2 className="mb-2 text-sm font-semibold">House points</h2>
        <p className="rounded-2xl border border-border bg-surface p-4 text-sm text-muted">
          Points appear here as events finish. {standings.total} event
          {standings.total === 1 ? "" : "s"} to come, scored {describePlacePoints(standings.placePoints)}.
        </p>
      </section>
    );
  }

  if (standings.noHouses) {
    return (
      <section data-testid="house-table">
        <h2 className="mb-2 text-sm font-semibold">House points</h2>
        <p className="rounded-2xl border border-border bg-surface p-4 text-sm text-muted">
          No house or club is set on the athletes, so there is nothing to add up. Put a house against
          each athlete and the table fills in by itself.
        </p>
      </section>
    );
  }

  const leader = standings.rows[0]?.points ?? 0;

  return (
    <section data-testid="house-table">
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold">House points</h2>
        <span className="text-xs text-muted">
          {standings.counted} of {standings.total} events · {describePlacePoints(standings.placePoints)}
        </span>
      </div>

      <ol className="space-y-1.5">
        {standings.rows.map((row) => (
          <li
            key={row.name}
            data-testid={`house-${row.name}`}
            className="overflow-hidden rounded-2xl border border-border bg-surface"
          >
            <div className="flex items-center gap-3 p-3">
              <span
                className={`grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-bold tabular-nums ${
                  row.place === 1
                    ? "bg-amber-100 text-amber-800"
                    : row.place === 2
                      ? "bg-slate-200 text-slate-700"
                      : row.place === 3
                        ? "bg-orange-100 text-orange-800"
                        : "bg-surface-2 text-muted"
                }`}
              >
                {row.place}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block truncate ${row.place === 1 ? "font-bold" : "font-semibold"}`}>
                  {row.name}
                </span>
                <span className="block text-xs text-muted">
                  {row.firsts} first{row.firsts === 1 ? "" : "s"} · {row.seconds} second
                  {row.seconds === 1 ? "" : "s"} · {row.thirds} third{row.thirds === 1 ? "" : "s"}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-xl font-bold tabular-nums">{row.points}</span>
                <span className="block text-[10px] uppercase tracking-wide text-muted">points</span>
              </span>
            </div>
            {/* A bar makes the gap readable at a glance, which a column of numbers does not. */}
            <div className="h-1 w-full bg-surface-2">
              <div
                className="h-full bg-accent"
                style={{ width: leader > 0 ? `${Math.max(2, (row.points / leader) * 100)}%` : "0%" }}
              />
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Who scored, for the organiser checking a house's total adds up. */
export function HouseScorers({ standings }: { standings: MeetStandings }) {
  if (standings.rows.length === 0) return null;
  return (
    <details className="rounded-2xl border border-border bg-surface p-3" data-testid="house-scorers">
      <summary className="cursor-pointer text-sm font-semibold">Where the points came from</summary>
      <div className="mt-2 space-y-3">
        {standings.rows.map((row) => (
          <div key={row.name}>
            <p className="text-xs font-semibold">{row.name}</p>
            <ul className="mt-0.5 space-y-0.5">
              {row.scorers.map((s, i) => (
                <li key={i} className="flex gap-2 text-xs text-muted">
                  <span className="w-4 shrink-0 tabular-nums">{s.place}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {s.name} — {s.event} ({s.mark})
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">+{s.points}</span>
                </li>
              ))}
              {row.scorers.length === 0 && <li className="text-xs text-muted">No scoring places yet.</li>}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}
