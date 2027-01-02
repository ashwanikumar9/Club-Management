"use client";

import Link from "next/link";
import { sideBg } from "@/components/match-ui";
import { matchState } from "@/lib/rally/engine";
import { SPORTS } from "@/lib/rally/sports";
import {
  fixtureOutcome,
  shownScore,
  fixtureWinner,
  isByeFixture,
  resolveSides,
  roundName,
  tableFor,
  type Data,
} from "@/lib/tournament/engine";
import { fixtureLabel } from "@/lib/tournament/mutations";
import { formatReferees, formatSchedule } from "@/lib/tournament/schedule";
import { netRunRate, RANKINGS, type StandingRow } from "@/lib/tournament/ranking";
import type { Fixture, Group, Tournament } from "@/lib/tournament/types";
import { fixtureDoc } from "@/lib/tournament/links";
import { isRallySport } from "@/lib/sports";

export const entryName = (t: Tournament, id?: string) => (id ? (t.entries.find((e) => e.id === id)?.name ?? "?") : undefined);

/** Points table for one group; the qualifying places are highlighted. */
export function PointsTable({
  t,
  group,
  data,
  qualify,
}: {
  t: Tournament;
  group: Group;
  data: Data;
  qualify: number;
}) {
  const rows = tableFor(t, group, data);
  const ranking = RANKINGS[t.ranking ?? "custom"];
  const showPoints = ranking.key !== "bwf"; // BWF ranks on wins alone
  const ties = !!t.tieMatchCount;
  const setLabel = isRallySport(t.sport) ? SPORTS[t.sport].setLabel : "Match";
  // A D column only where a draw is possible: in badminton or table tennis it would be a column of
  // zeroes. Football draws about a quarter of its matches, so there it is one of the main columns.
  const canDraw = !isRallySport(t.sport);
  const difference = differenceColumn(t, ties, setLabel);
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface">
      <div className="flex items-center justify-between bg-surface-2 px-4 py-2">
        <h3 className="font-semibold">{group.name}</h3>
        {qualify > 0 && <span className="text-xs text-muted">Top {qualify} qualify</span>}
      </div>
      <table className="tabular w-full table-fixed text-sm">
        <thead className="text-xs text-muted">
          <tr>
            <th className="w-9 py-2 pl-4 text-left font-medium">#</th>
            <th className="py-2 text-left font-medium">Team</th>
            <th className="w-8 font-medium" title="Played">P</th>
            <th className="w-8 font-medium" title="Won">W</th>
            {canDraw && (
              <th className="w-8 font-medium" title="Drawn">
                D
              </th>
            )}
            <th className="w-8 font-medium" title="Lost">L</th>
            <th className="w-14 font-medium" title={difference.title}>
              {difference.label}
            </th>
            {showPoints && (
              <th className="w-12 pr-4 text-right font-medium" title="Points">
                Pts
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r.entryId} className={`border-t border-border ${i < qualify && !r.withdrawn ? "bg-accent/10" : ""} ${r.withdrawn ? "text-muted" : ""}`}>
              <td className="py-2 pl-4 text-muted">{i + 1}</td>
              <td className="truncate py-2 font-medium">
                {entryName(t, r.entryId)}
                {r.withdrawn && <span className="block text-xs font-normal">Withdrew: results deleted</span>}
              </td>
              <td className="text-center">{r.played}</td>
              <td className="text-center">{r.won}</td>
              {canDraw && <td className="text-center">{r.drawn}</td>}
              <td className="text-center">{r.lost}</td>
              <td className="text-center">{difference.of(r)}</td>
              {showPoints && <td className="pr-4 text-right font-bold">{r.points}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-border px-4 py-2 text-xs text-muted">
        {ranking.label}: {ranking.order}
      </p>
    </div>
  );
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

/**
 * The one column that differs by sport: what a table shows beside the results.
 *
 * Goals in football, net run rate in cricket, points in kabaddi and kho-kho, sets or ties in the rally
 * sports. It is also what each of them is ranked on once points are level, so showing the wrong one leaves
 * two level sides with no visible reason for the order they are in.
 */
function differenceColumn(t: Tournament, ties: boolean, setLabel: string): { label: string; title: string; of: (r: StandingRow) => string } {
  const points = (r: StandingRow) => signed(r.pointsFor - r.pointsAgainst);
  if (t.sport === "cricket") {
    const per = t.cricketRules?.ballsPerOver ?? 6;
    return {
      label: "NRR",
      title: "Net run rate: runs an over scored, less runs an over conceded",
      of: (r) => {
        const rate = netRunRate(r, per);
        return rate === null ? "–" : `${rate > 0 ? "+" : ""}${rate.toFixed(2)}`;
      },
    };
  }
  if (t.sport === "football") return { label: "GD", title: "Goal difference", of: points };
  if (!isRallySport(t.sport)) return { label: "+/–", title: "Points scored less points conceded", of: points };
  if (ties) return { label: "MD", title: "Matches won less lost", of: (r) => signed(r.setsFor - r.setsAgainst) };
  return { label: `${setLabel.slice(0, 1)}D`, title: `${setLabel}s won less lost`, of: (r) => signed(r.setsFor - r.setsAgainst) };
}

const STATUS_TEXT = { none: "Waiting", scheduled: "Upcoming", live: "Live", closed: "Final" } as const;

/** One fixture: both sides, status and score, linking to the match or tie when it exists. */
export function FixtureCard({
  t,
  fixture,
  data,
  compact = false,
  showSchedule = true,
}: {
  t: Tournament;
  fixture: Fixture;
  data: Data;
  compact?: boolean;
  /** Off where the time is already shown next to the card (the Schedule tab). */
  showSchedule?: boolean;
}) {
  const link = fixtureDoc(fixture, data)?.link;
  const match = link?.docs === "matches" ? data.matches[link.id] : undefined;
  const tie = link?.docs === "ties" ? data.ties[link.id] : undefined;
  const sides = resolveSides(fixture, t.fixtures, data);
  const winner = fixtureWinner(fixture, t.fixtures, data);
  const outcome = fixtureOutcome(fixture, data);
  const bye = isByeFixture(fixture);
  const state = match ? matchState(match) : null;
  const live = outcome.status === "live" && !outcome.finished;
  // Level on the field and settled another way: penalties, a golden raid, a super over.
  const through = outcome.status === "closed" && !outcome.winner && outcome.advances ? outcome.advances : null;
  const score = shownScore(outcome);

  const placeholder = (side: "a" | "b") => {
    const source = fixture[side];
    if (source.type === "bye") return "Bye";
    if (source.type === "winner" || source.type === "loser") {
      const from = t.fixtures.find((f) => f.id === source.fixtureId);
      if (!from) return "TBD";
      return `${source.type === "winner" ? "Winner" : "Loser"} ${fixtureLabel(t, from)}`;
    }
    return "TBD";
  };

  const row = (side: "a" | "b", matchSide: "A" | "B") => {
    const id = sides[side];
    const isWinner = !!winner && winner === id;
    return (
      <div className={`flex items-center gap-2 ${isWinner ? "font-bold" : ""} ${id ? "" : "text-muted"}`}>
        <span className={`h-4 w-1 shrink-0 rounded-full ${id ? sideBg[matchSide] : "bg-border"}`} />
        <span className="min-w-0 flex-1 truncate">{entryName(t, id) ?? placeholder(side)}</span>
        {outcome.status !== "none" && outcome.status !== "scheduled" && (
          <span className="tabular min-w-5 shrink-0 text-right">{score[matchSide]}</span>
        )}
        {live && state && !state.winner && (
          <span className="tabular w-7 text-right text-xs font-semibold text-live">{state.sets[state.currentSet][matchSide]}</span>
        )}
      </div>
    );
  };

  const label = bye ? "Bye" : fixtureLabel(t, fixture);
  const body = (
    <div className={`space-y-1 rounded-xl border border-border bg-surface ${compact ? "p-2 text-sm" : "p-3"}`}>
      {(!compact || fixture.third) && (
        <div className="mb-1 flex items-center justify-between text-xs text-muted">
          <span className="min-w-0 truncate">
            {label}
            {tie && !compact ? ` · team tie, best of ${tie.matchCount}` : ""}
          </span>
          {!compact && <span className={live ? "pill pill-live ml-2" : "ml-2 shrink-0"}>{bye ? "Advances" : outcome.finished ? "Finished" : STATUS_TEXT[outcome.status]}</span>}
        </div>
      )}
      {row("a", "A")}
      {row("b", "B")}
      {through && !outcome.shown?.A.includes("(") && (
        <div className="pt-0.5 text-[11px] font-medium text-accent">{entryName(t, outcome.entries[through])} went through on a tie-break</div>
      )}
      {/* When and where on a line of its own. Sharing one with the round name cut the ground off half-way. */}
      {showSchedule && fixture.schedule && formatSchedule(fixture.schedule) && (
        <div className={`tabular pt-0.5 text-[11px] text-muted ${compact ? "truncate" : ""}`}>{formatSchedule(fixture.schedule)}</div>
      )}
      {/* The referee is on its own line rather than strung after the court: it answers a different
          question ("who do I report to"), and on a phone the when-and-where line is already full. */}
      {showSchedule && formatReferees(fixture.schedule) && (
        <div className="truncate pt-0.5 text-[11px] text-muted" data-testid={`referee-${fixture.id}`}>
          Referee: {formatReferees(fixture.schedule)}
        </div>
      )}
    </div>
  );
  return link ? (
    <Link href={link.href} className="block">
      {body}
    </Link>
  ) : (
    body
  );
}

/** Knockout bracket: one column per round, scrolls sideways on phones. */
export function Bracket({ t, data, stageId }: { t: Tournament; data: Data; stageId?: string }) {
  const knockout = t.fixtures.filter((f) => f.stage === "knockout" && f.stageId === stageId);
  if (knockout.length === 0) return null;
  const total = Math.max(...knockout.map((f) => f.round));
  // The third-place match sits under the final.
  const rounds = Array.from({ length: total }, (_, i) =>
    knockout.filter((f) => f.round === i + 1).sort((a, b) => Number(!!a.third) - Number(!!b.third) || a.index - b.index),
  );
  return (
    <div className="-mx-4 overflow-x-auto px-4 pb-2">
      <div className="flex min-w-max gap-3">
        {rounds.map((fixtures, i) => (
          <div key={i} className="flex w-[10.5rem] flex-col sm:w-52">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{roundName(i + 1, total)}</h3>
            <div className="flex flex-1 flex-col justify-around gap-3">
              {fixtures.map((f) => (
                <FixtureCard key={f.id} t={t} fixture={f} data={data} compact />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
