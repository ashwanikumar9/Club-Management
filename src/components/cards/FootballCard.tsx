"use client";

import { SportGlyph } from "@/components/SportGlyph";
import type { FootballCareer } from "@/lib/ledger/football-career";

/**
 * The football panel on a player card.
 *
 * Goals and assists lead, because they are what a footballer is known by and — unlike kabaddi's
 * Super 10 or kho-kho's absent equivalent — there is no threshold to invent here. The numbers
 * themselves are already the thing everyone quotes.
 *
 * The hat-trick is the one named milestone football has, so it appears only when there is one.
 */
function Figure({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="flex-1 px-2 py-2 text-center">
      <p className="text-xl font-bold tabular-nums">{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}

export function FootballCard({ career }: { career: FootballCareer }) {
  if (career.matches === 0) return null;

  return (
    <section data-testid="football-career">
      <h2 className="t-label mb-2 flex items-center gap-2">
        <SportGlyph sport="football" className="h-4 w-4" /> Football
      </h2>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="flex divide-x divide-border border-b border-border">
          <Figure value={career.matches} label="Matches" />
          <Figure value={career.goals} label="Goals" />
          <Figure value={career.assists} label="Assists" />
          {career.hatTricks > 0 && <Figure value={career.hatTricks} label="Hat-tricks" />}
        </div>

        <div className="grid grid-cols-2 divide-x divide-border">
          <div className="p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Scoring</p>
            <dl className="mt-1.5 space-y-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Best in a match</dt>
                <dd className="font-semibold tabular-nums">{career.bestMatch || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Matches scored in</dt>
                <dd className="tabular-nums">{career.scoringMatches || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Penalties</dt>
                <dd className="tabular-nums">{career.penalties || "—"}</dd>
              </div>
              {career.ownGoals > 0 && (
                <div className="flex justify-between">
                  <dt className="text-muted">Own goals</dt>
                  <dd className="tabular-nums">{career.ownGoals}</dd>
                </div>
              )}
            </dl>
          </div>

          {(career.shots > 0 || career.saves > 0 || career.dribbles > 0 || career.keyPasses > 0) && (
            <div className="p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted">In open play</p>
              <dl className="mt-1.5 space-y-1 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">Shots (on target)</dt>
                  <dd className="tabular-nums">
                    {career.shots ? `${career.shots} (${career.shotsOnTarget})` : "—"}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Key passes</dt>
                  <dd className="tabular-nums">{career.keyPasses || "—"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Dribbles</dt>
                  <dd className="tabular-nums">{career.dribbles || "—"}</dd>
                </div>
                {career.saves > 0 && (
                  <div className="flex justify-between">
                    <dt className="text-muted">Saves</dt>
                    <dd className="tabular-nums">{career.saves}</dd>
                  </div>
                )}
                <div className="flex justify-between">
                  <dt className="text-muted">Fouls</dt>
                  <dd className="tabular-nums">{career.fouls || "—"}</dd>
                </div>
              </dl>
            </div>
          )}

          <div className="p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Discipline & shootouts</p>
            <dl className="mt-1.5 space-y-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Yellow cards</dt>
                <dd className="tabular-nums">{career.yellows || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Red cards</dt>
                <dd className="tabular-nums">{career.reds || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Shootout kicks</dt>
                <dd className="tabular-nums">
                  {career.shootoutTaken ? `${career.shootoutScored}/${career.shootoutTaken}` : "—"}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      <p className="mt-1.5 text-xs text-muted">
        Shootout kicks are counted apart from goals, because a penalty in a shootout is not a goal —
        the match it settles is still recorded as a draw.
      </p>
    </section>
  );
}
