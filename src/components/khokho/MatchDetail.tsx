"use client";

/**
 * Kho-kho's match page: Info, Summary, Commentary, Turns, Scorecard, Squads.
 *
 * The tab set is kho-kho's own. A kho-kho match is four turns, and inside each turn a sequence of
 * batches of three trying to survive — so Turns is the tab that carries the match, with each turn
 * folded open to its outs and dream runs. The scorecard splits chasing from defending, because a
 * player does both and the two sets of numbers mean different things.
 */
import { useState } from "react";
import { InfoTab } from "@/components/match/InfoTab";
import { LineupTab } from "@/components/match/LineupTab";
import { MatchTabs, TabEmpty, TabSection } from "@/components/match/MatchTabs";
import { ScorecardTable, type ScorecardColumn } from "@/components/match/ScorecardTable";
import { Mark, SummaryTab } from "@/components/match/Summary";
import { TeamStats } from "@/components/match/TeamStats";
import { buildKhoKhoCommentary } from "@/lib/khokho/commentary";
import { khoKhoState } from "@/lib/khokho/engine";
import { describeKhoKhoRules, turnsInMatch } from "@/lib/khokho/rules";
import { matchPlayerStats } from "@/lib/khokho/stats";
import {
  khoKhoAwards,
  khoKhoInsights,
  khoKhoResultText,
  khoKhoTeamStats,
  khoKhoTurnScores,
  khoKhoTurnSummaries,
  type TurnSummary,
} from "@/lib/khokho/summary";
import type { KhoKhoMatch, KhoKhoSide } from "@/lib/khokho/types";

const CHASING: ScorecardColumn[] = [
  { key: "chasePoints", label: "Pts", title: "chase points" },
  { key: "outs", label: "Out", title: "runners put out" },
  { key: "poleDives", label: "PD", title: "pole dives" },
  { key: "skyDives", label: "SD", title: "sky dives" },
];

const DEFENDING: ScorecardColumn[] = [
  { key: "dreamRunPoints", label: "DR", title: "dream run points" },
  { key: "dreamRuns", label: "Runs", title: "dream runs" },
  { key: "timesOut", label: "Out", title: "times put out" },
];

/** One turn, folded shut until someone wants it. Four turns open at once is a wall of text. */
function Turn({ summary, openByDefault }: { summary: TurnSummary; openByDefault: boolean }) {
  const [open, setOpen] = useState(openByDefault);
  return (
    <div className="rounded-xl border border-border bg-surface" data-testid={`turn-${summary.turn}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        data-testid={`turn-toggle-${summary.turn}`}
        className="flex w-full items-start gap-3 p-3 text-left"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">
            Turn {summary.turn} · innings {summary.innings}
          </span>
          <span className="block text-xs text-muted">
            {summary.chasing} chasing · {summary.chasePoints} from outs, {summary.dreamRunPoints} dream run
            {summary.dreamRunPoints === 1 ? "" : "s"} to {summary.defending}
            {summary.allOuts > 0 ? ` · ${summary.allOuts} all out` : ""}
          </span>
        </span>
        <span className="shrink-0 text-sm font-semibold tabular-nums">{summary.scoreAfter}</span>
      </button>

      {open && (
        <ul className="divide-y divide-border border-t border-border">
          {summary.lines.length === 0 ? (
            <li className="px-3 py-2 text-sm text-muted">Nothing recorded in this turn.</li>
          ) : (
            summary.lines.map((l) => (
              <li key={l.id} className={`flex items-start gap-2.5 px-3 py-2 text-sm ${l.big ? "font-semibold" : ""}`}>
                <span className={`mt-1 h-4 w-1 shrink-0 rounded ${l.side === "A" ? "bg-side-a" : "bg-side-b"}`} />
                <span className="w-8 shrink-0 text-xs text-muted">{l.when}</span>
                <span className="min-w-0 flex-1">
                  <Mark mark={l.mark} />
                  {l.text}
                </span>
                <span className="shrink-0 text-xs tabular-nums text-muted">{l.score}</span>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

export function KhoKhoMatchDetail({ match }: { match: KhoKhoMatch }) {
  const state = khoKhoState(match);
  const stats = matchPlayerStats(match);
  const feed = buildKhoKhoCommentary(match, state);
  const names = { A: match.sides.A.name, B: match.sides.B.name };
  const team = khoKhoTeamStats(match, state);
  const turns = khoKhoTurnSummaries(match, state);

  const rowsFor = (side: KhoKhoSide, columns: ScorecardColumn[]) =>
    stats.players
      .filter((p) => p.side === side)
      .map((p) => ({
        id: p.playerId,
        name: p.name,
        jersey: p.jersey,
        values: Object.fromEntries(columns.map((c) => [c.key, (p as unknown as Record<string, number>)[c.key] ?? 0])),
      }));

  const toss = match.tossWonBy
    ? match.tossWonBy === match.firstChaser
      ? `${match.sides[match.tossWonBy].name} won the toss and chose to chase first`
      : `${match.sides[match.tossWonBy].name} won the toss and chose to defend first`
    : match.firstChaser
      ? `${match.sides[match.firstChaser].name} chased first`
      : "";

  return (
    <MatchTabs
      // Remounted when the status changes, so a match that kicks off while someone is looking at
      // it moves from Info to Commentary rather than leaving them on a tab chosen before the toss.
      key={match.status}
      // Live opens on commentary — while a match is going on, what just happened is the thing
      // you came for. Finished opens on the summary, and one not yet started on the info.
      initial={match.status === "live" ? "commentary" : match.status === "closed" ? "summary" : "info"}
      tabs={[
        {
          key: "info",
          label: "Info",
          content: (
            <InfoTab
              sport="Kho-kho"
              status={match.status}
              venue={match.venue}
              schedule={match.schedule}
              officials={match.officials}
              officialLabels={{ referee: "Referee", assistants: "Umpires", tableOfficial: "Scorer at the table" }}
              toss={toss}
              format={describeKhoKhoRules(match.rules)}
              extra={[{ label: "Turn", value: `${match.turn} of ${turnsInMatch(match.rules)}` }]}
              tournament={match.tournament ? { id: match.tournament.id, name: match.tournament.label } : undefined}
              matchId={match.id}
            />
          ),
        },
        {
          key: "summary",
          label: "Summary",
          content: (
            <SummaryTab
              result={match.status === "closed" ? khoKhoResultText(match, state) : undefined}
              insights={khoKhoInsights(match, state)}
              periods={khoKhoTurnScores(match, state)}
              events={turns.flatMap((t) => t.lines.filter((l) => l.big))}
              awards={khoKhoAwards(match)}
              emptyHint={
                match.status === "closed"
                  ? "No all-outs or long dream runs in this match."
                  : "All-outs and the biggest dream runs appear here. Every out is in the Turns tab."
              }
            />
          ),
        },
        {
          key: "commentary",
          label: "Commentary",
          content:
            feed.length === 0 ? (
              <TabEmpty>Nothing yet. Every out and dream run is described here as it is recorded.</TabEmpty>
            ) : (
              <ul data-testid="khokho-feed" className="space-y-1.5">
                {feed.map((line) => (
                  <li
                    key={line.id}
                    className={`rounded-xl border border-border bg-surface p-3 text-sm ${line.big ? "font-semibold" : ""}`}
                  >
                    {line.text}
                    <span className="ml-2 text-xs tabular-nums text-muted">
                      ({line.scoreAfter.A}–{line.scoreAfter.B})
                    </span>
                  </li>
                ))}
              </ul>
            ),
        },
        {
          key: "turns",
          label: "Turns",
          content:
            turns.length === 0 ? (
              <TabEmpty>No turns have been played yet.</TabEmpty>
            ) : (
              <TabSection title="Turn by turn" hint="Tap a turn to see its outs and dream runs, batch by batch.">
                <div className="space-y-2">
                  {turns.map((t) => (
                    <Turn key={t.turn} summary={t} openByDefault={t.turn === match.turn} />
                  ))}
                </div>
              </TabSection>
            ),
        },
        {
          key: "scorecard",
          label: "Scorecard",
          content: (
            <div>
              <TabSection title="Team by team">
                <TeamStats
                  names={names}
                  rows={[
                    { label: "Chase points", a: team.A.chasePoints, b: team.B.chasePoints },
                    { label: "Runners out", a: team.A.outs, b: team.B.outs },
                    { label: "Pole dives", a: team.A.poleDives, b: team.B.poleDives },
                    { label: "Sky dives", a: team.A.skyDives, b: team.B.skyDives },
                    { label: "All-outs", a: team.A.allOuts, b: team.B.allOuts },
                    { label: "Dream runs", a: team.A.dreamRuns, b: team.B.dreamRuns },
                    { label: "Dream run points", a: team.A.dreamRunPoints, b: team.B.dreamRunPoints },
                  ]}
                />
              </TabSection>

              <TabSection title="Chasing" hint="Points taken while their side was on the attack.">
                <div className="space-y-3">
                  <ScorecardTable side="a" name={names.A} columns={CHASING} rows={rowsFor("A", CHASING)} testid="chasing-A" />
                  <ScorecardTable side="b" name={names.B} columns={CHASING} rows={rowsFor("B", CHASING)} testid="chasing-B" />
                </div>
              </TabSection>

              <TabSection title="Defending" hint="Dream run points are shared by the runners who were still on the mat.">
                <div className="space-y-3">
                  <ScorecardTable side="a" name={names.A} columns={DEFENDING} rows={rowsFor("A", DEFENDING)} testid="defending-A" />
                  <ScorecardTable side="b" name={names.B} columns={DEFENDING} rows={rowsFor("B", DEFENDING)} testid="defending-B" />
                </div>
              </TabSection>

              {(stats.teamChasePoints.A > 0 ||
                stats.teamChasePoints.B > 0 ||
                stats.teamDreamRunPoints.A > 0 ||
                stats.teamDreamRunPoints.B > 0) && (
                <p className="text-xs text-muted">
                  Points recorded without naming a player are counted for the side but appear against
                  nobody in these tables.
                </p>
              )}
            </div>
          ),
        },
        {
          key: "squads",
          label: "Squads",
          content: (
            <LineupTab
              sides={(["A", "B"] as KhoKhoSide[]).map((s) => ({
                key: s,
                name: names[s],
                groups: [
                  {
                    title: "Squad",
                    players: match.sides[s].players.map((p) => ({ id: p.id, name: p.name, jersey: p.jersey })),
                  },
                ],
              }))}
              emptyHint="No squads were entered for this match. Players can still be added from the scoring screen."
            />
          ),
        },
      ]}
    />
  );
}
