"use client";

/**
 * The paperwork an organiser has to hand in.
 *
 * Everything in the app lives on a screen, and an event does not: a draw goes on a notice board,
 * an order of play goes to the officials' table, and a result sheet goes to whoever is keeping the
 * records. All of it is already in the tournament; this is the page that prints it.
 *
 * Built as one page with print CSS rather than a PDF library, because a browser's own Print →
 * Save as PDF is better at paper than anything shipped in a bundle, and it works on the phone the
 * organiser is already holding.
 */
import { useState } from "react";
import {
  fixtureOutcome,
  shownScore,
  isByeFixture,
  resolveSides,
  standings,
  type Data,
} from "@/lib/tournament/engine";
import { findClashes } from "@/lib/tournament/clashes";
import { formatReferees, formatSchedule, scheduleKey } from "@/lib/tournament/schedule";
import { SPORT_LABEL } from "@/lib/sports";
import type { Fixture, Tournament } from "@/lib/tournament/types";

export type SheetKind = "order" | "results" | "standings";

const SHEETS: { key: SheetKind; label: string; hint: string }[] = [
  { key: "order", label: "Order of play", hint: "Every fixture by day and time, with court and referee." },
  { key: "results", label: "Result sheet", hint: "The same fixtures with a space to write the score in." },
  { key: "standings", label: "Standings", hint: "The table for each group as it stands." },
];

const name = (t: Tournament, id?: string) => t.entries.find((e) => e.id === id)?.name;

function byDay(fixtures: Fixture[]): Map<string, Fixture[]> {
  const days = new Map<string, Fixture[]>();
  for (const f of [...fixtures].sort((a, b) => scheduleKey(a.schedule).localeCompare(scheduleKey(b.schedule)))) {
    const key = f.schedule?.date ?? "Not scheduled";
    days.set(key, [...(days.get(key) ?? []), f]);
  }
  return days;
}

function Heading({ t, sheet }: { t: Tournament; sheet: SheetKind }) {
  const label = SHEETS.find((s) => s.key === sheet)!.label;
  return (
    <header className="sheet-head">
      <h1>{t.name}</h1>
      <p>
        {SPORT_LABEL[t.sport]}
        {t.venue ? ` · ${t.venue}` : ""}
        {t.startDate ? ` · ${formatSchedule({ date: t.startDate })}` : ""}
      </p>
      <p className="sheet-kind">{label}</p>
    </header>
  );
}

function OrderOfPlay({ t, data, blank }: { t: Tournament; data: Data; blank: boolean }) {
  const fixtures = t.fixtures.filter((f) => !isByeFixture(f));
  if (fixtures.length === 0) {
    return <p className="empty">No fixtures have been added yet, so there is nothing to print.</p>;
  }

  return (
    <>
      {[...byDay(fixtures).entries()].map(([day, list]) => (
        <section key={day} className="day">
          <h2>{/^\d{4}-/.test(day) ? formatSchedule({ date: day }) : day}</h2>
          <table>
            <thead>
              <tr>
                <th className="w-time">Time</th>
                <th className="w-where">Court</th>
                <th>Match</th>
                <th className="w-ref">Referee</th>
                <th className="w-score">{blank ? "Score" : "Result"}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((f) => {
                const { a, b } = resolveSides(f, t.fixtures, data);
                const outcome = fixtureOutcome(f, data);
                const done = outcome.status === "closed";
                const shown = shownScore(outcome);
                const score = done ? `${shown.A}–${shown.B}` : "";
                const winner = done && outcome.winner ? name(t, outcome.winner === "A" ? a : b) : "";
                return (
                  <tr key={f.id}>
                    <td className="tnum">{f.schedule?.time ?? "—"}</td>
                    <td>
                      {[f.schedule?.venue, f.schedule?.court].filter(Boolean).join(" · ") || "—"}
                    </td>
                    <td>
                      <span className="side">{name(t, a) ?? "TBD"}</span>
                      <span className="vs"> v </span>
                      <span className="side">{name(t, b) ?? "TBD"}</span>
                    </td>
                    <td>{formatReferees(f.schedule) || (blank ? "" : "—")}</td>
                    <td className="tnum">
                      {blank ? "" : score || "—"}
                      {!blank && winner ? <span className="won"> {winner}</span> : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      ))}
    </>
  );
}

function Standings({ t, data }: { t: Tournament; data: Data }) {
  const groups = [...t.groups, ...(t.stages ?? []).flatMap((s) => s.groups)];
  if (groups.length === 0) {
    return <p className="empty">This tournament has no group tables — the draw sheet is the record.</p>;
  }
  const canDraw = t.points.draw !== undefined;

  return (
    <>
      {groups.map((g) => {
        const rows = standings(g, t.fixtures, data, t.points, t.ranking);
        return (
          <section key={g.id} className="day">
            <h2>{g.name}</h2>
            <table>
              <thead>
                <tr>
                  <th className="w-pos">#</th>
                  <th>Team</th>
                  <th className="tnum">P</th>
                  <th className="tnum">W</th>
                  {canDraw && <th className="tnum">D</th>}
                  <th className="tnum">L</th>
                  <th className="tnum">For</th>
                  <th className="tnum">Against</th>
                  <th className="tnum">Pts</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.entryId}>
                    <td className="tnum">{i + 1}</td>
                    <td>{name(t, r.entryId) ?? "—"}</td>
                    <td className="tnum">{r.played}</td>
                    <td className="tnum">{r.won}</td>
                    {canDraw && <td className="tnum">{r.drawn}</td>}
                    <td className="tnum">{r.lost}</td>
                    <td className="tnum">{r.pointsFor}</td>
                    <td className="tnum">{r.pointsAgainst}</td>
                    <td className="tnum bold">{r.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        );
      })}
    </>
  );
}

export function PrintSheets({ t, data }: { t: Tournament; data: Data }) {
  const [sheet, setSheet] = useState<SheetKind>("order");
  const clashes = findClashes(t, data);

  return (
    <div className="print-root">
      {/* The chooser and the button are the only things that do not print. */}
      <div className="no-print space-y-3">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Which sheet">
          {SHEETS.map((s) => (
            <button
              key={s.key}
              type="button"
              role="tab"
              aria-selected={sheet === s.key}
              onClick={() => setSheet(s.key)}
              data-testid={`sheet-${s.key}`}
              className={`rounded-lg px-3 py-2 text-sm font-semibold ${
                sheet === s.key ? "btn-grad text-white" : "border border-border bg-surface-2"
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">{SHEETS.find((s) => s.key === sheet)!.hint}</p>

        {sheet === "order" && clashes.length > 0 && (
          <p className="rounded-lg border border-danger/40 bg-danger/5 p-2 text-xs text-danger" data-testid="print-clashes">
            This schedule has {clashes.length === 1 ? "a clash" : `${clashes.length} clashes`} in it. Printing it will
            print them too.
          </p>
        )}

        <button
          type="button"
          onClick={() => window.print()}
          data-testid="print-now"
          className="btn-grad w-full rounded-xl py-3 font-bold text-white"
        >
          Print, or save as PDF
        </button>
        <p className="text-xs text-muted">
          Your browser&rsquo;s print dialog can save this as a PDF, which is usually what gets emailed or put on a
          notice board.
        </p>
      </div>

      <article className="sheet" data-testid={`sheet-body-${sheet}`}>
        <Heading t={t} sheet={sheet} />
        {sheet === "standings" ? (
          <Standings t={t} data={data} />
        ) : (
          <OrderOfPlay t={t} data={data} blank={sheet === "results"} />
        )}
        <footer className="sheet-foot">
          <span>{t.name}</span>
          <span>Signed: ______________________</span>
        </footer>
      </article>
    </div>
  );
}
