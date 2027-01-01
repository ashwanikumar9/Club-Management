"use client";

import { SportGlyph } from "@/components/SportGlyph";
import { formatOvers } from "@/lib/cricket/rules";
import type { CricketCareer } from "@/lib/ledger/cricket-career";

/**
 * The cricket panel on a player card.
 *
 * Laid out the way a cricketer reads their own record: batting on one side, bowling on the other,
 * fielding under them. The three headline figures are matches, runs and wickets, because that is
 * what anyone asks first and it suits a batter, a bowler and an all-rounder equally.
 *
 * An average, a strike rate and an economy are each undefined until the thing they divide by has
 * happened, and they are shown as a dash rather than as zero — a batter who has never been out does
 * not average nothing, and showing 0.00 would say exactly the wrong thing about them.
 */
function Figure({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="flex-1 px-2 py-2 text-center">
      <p className="text-xl font-bold tabular-nums">{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}

const dash = (n: number | null, places = 2) => (n === null ? "—" : n.toFixed(places));

export function CricketCard({ career }: { career: CricketCareer }) {
  if (career.matches === 0) return null;

  const fielding = career.catches + career.stumpings + career.runOuts;
  const batted = career.innings > 0;
  const bowled = career.ballsBowled > 0 || career.wickets > 0;

  return (
    <section data-testid="cricket-career">
      <h2 className="t-label mb-2 flex items-center gap-2">
        <SportGlyph sport="cricket" className="h-4 w-4" /> Cricket
      </h2>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="flex divide-x divide-border border-b border-border">
          <Figure value={career.matches} label="Matches" />
          <Figure value={career.runs} label="Runs" />
          <Figure value={career.wickets} label="Wickets" />
          {career.hundreds > 0 && <Figure value={career.hundreds} label="Hundreds" />}
        </div>

        <div className="grid grid-cols-2 divide-x divide-border">
          {batted && (
            <div className="p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Batting</p>
              <dl className="mt-1.5 space-y-1 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">Innings</dt>
                  <dd className="tabular-nums">
                    {career.innings}
                    {career.notOuts > 0 && <span className="text-muted"> ({career.notOuts} no)</span>}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Average</dt>
                  <dd className="font-semibold tabular-nums">{dash(career.average)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Strike rate</dt>
                  <dd className="tabular-nums">{dash(career.strikeRate, 1)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Best</dt>
                  <dd className="font-semibold tabular-nums">
                    {career.best}
                    {career.bestNotOut ? "*" : ""}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">50s / 100s</dt>
                  <dd className="tabular-nums">
                    {career.fifties} / {career.hundreds}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Fours / sixes</dt>
                  <dd className="tabular-nums">
                    {career.fours} / {career.sixes}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {bowled && (
            <div className="p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Bowling</p>
              <dl className="mt-1.5 space-y-1 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">Overs</dt>
                  <dd className="tabular-nums">{formatOvers(career.ballsBowled, 6)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Average</dt>
                  <dd className="font-semibold tabular-nums">{dash(career.bowlingAverage)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Economy</dt>
                  <dd className="tabular-nums">{dash(career.economy)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Best</dt>
                  <dd className="font-semibold tabular-nums">
                    {career.bestWickets > 0 ? `${career.bestWickets}-${career.bestRuns}` : "—"}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">3 / 5 wickets</dt>
                  <dd className="tabular-nums">
                    {career.threeFors} / {career.fiveFors}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Wides / no balls</dt>
                  <dd className="tabular-nums">
                    {career.wides} / {career.noBalls}
                  </dd>
                </div>
              </dl>
            </div>
          )}

          {fielding > 0 && (
            <div className="p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">Fielding</p>
              <dl className="mt-1.5 space-y-1 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">Catches</dt>
                  <dd className="tabular-nums">{career.catches || "—"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Stumpings</dt>
                  <dd className="tabular-nums">{career.stumpings || "—"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Run outs</dt>
                  <dd className="tabular-nums">{career.runOuts || "—"}</dd>
                </div>
              </dl>
            </div>
          )}
        </div>
      </div>

      <p className="mt-1.5 text-xs text-muted">
        An average is runs per dismissal and a strike rate is runs per hundred balls, so both are
        shown as a dash until there is something to divide by. A star marks a best score made not out.
      </p>
    </section>
  );
}
