"use client";

/**
 * Football's match page below the scoreboard: Info, Summary, Commentary, Stats, Lineups.
 *
 * The tab set is football's own. Stats leads on the split bars every football page uses, because
 * "who had the better of it" is answered by the shape of the bar before any number is read; the
 * per-player table underneath is for the people who want the numbers.
 */
import { InfoTab } from "@/components/match/InfoTab";
import { LineupTab, type LineupPlayer } from "@/components/match/LineupTab";
import { MatchTabs, TabEmpty, TabSection } from "@/components/match/MatchTabs";
import { ScorecardTable, type ScorecardColumn } from "@/components/match/ScorecardTable";
import { SummaryTab } from "@/components/match/Summary";
import { TeamStats } from "@/components/match/TeamStats";
import { buildFootballCommentary } from "@/lib/football/commentary";
import { footballState } from "@/lib/football/engine";
import { footballHeadline } from "@/lib/football/result";
import { describeFootballRules, periodLabel } from "@/lib/football/rules";
import { matchPlayerStats } from "@/lib/football/stats";
import {
  footballAwards,
  footballInsights,
  footballPeriodScores,
  footballSummaryEvents,
} from "@/lib/football/summary";
import type { FootballMatch, FootballSide } from "@/lib/football/types";

const COLUMNS: ScorecardColumn[] = [
  // Six columns is what fits across a phone without the last one falling off the edge. Everything
  // left out — fouls, corners, offsides — is in the team bars above, where it reads better anyway.
  { key: "goals", label: "G", title: "goals" },
  { key: "assists", label: "A", title: "assists" },
  { key: "shots", label: "Sh", title: "shots" },
  { key: "keyPasses", label: "KP", title: "key passes" },
  { key: "saves", label: "Sv", title: "saves" },
  { key: "minutes", label: "Min", title: "minutes played" },
];

export function FootballMatchDetail({ match }: { match: FootballMatch }) {
  const state = footballState(match);
  const players = matchPlayerStats(match);
  const feed = buildFootballCommentary(match, state);
  const names = { A: match.sides.A.name, B: match.sides.B.name };

  const statsFor = (side: FootballSide) =>
    players.filter((p) => p.side === side).reduce(
      (acc, p) => ({
        shots: acc.shots + p.shots,
        onTarget: acc.onTarget + p.shotsOnTarget + p.goals,
        saves: acc.saves + p.saves,
        dribbles: acc.dribbles + p.dribbles,
        keyPasses: acc.keyPasses + p.keyPasses,
        fouls: acc.fouls + p.fouls,
        corners: acc.corners + p.corners,
        offsides: acc.offsides + p.offsides,
        yellows: acc.yellows + p.yellows,
        reds: acc.reds + p.reds,
      }),
      { shots: 0, onTarget: 0, saves: 0, dribbles: 0, keyPasses: 0, fouls: 0, corners: 0, offsides: 0, yellows: 0, reds: 0 },
    );
  const a = statsFor("A");
  const b = statsFor("B");

  const scorecard = (side: FootballSide) =>
    players
      .filter((p) => p.side === side)
      .map((p) => ({
        id: p.playerId,
        name: p.name,
        jersey: p.jersey,
        badges: [
          p.reds > 0
            ? { label: "🟥 sent off", testid: "badge-sent-off" }
            : p.yellows >= 2
              ? { label: "🟥 two yellows", testid: "badge-sent-off" }
              : p.yellows === 1
                ? { label: "🟨 booked", testid: "badge-booked" }
                : null,
          p.cameOn ? { label: "sub" } : null,
          p.cleanSheet ? { label: "clean sheet", testid: "badge-clean-sheet" } : null,
        ].filter((b) => b !== null),
        didNotPlay: !p.started && !p.cameOn,
        values: {
          goals: p.goals,
          assists: p.assists,
          shots: p.shots,
          keyPasses: p.keyPasses,
          saves: p.saves,
          minutes: p.minutes,
        },
      }));

  const lineupFor = (side: FootballSide) => {
    const onPitch = new Set(state.sides[side].onPitch);
    const sentOff = new Set(state.sides[side].sentOff);
    const mine = players.filter((p) => p.side === side);
    const describe = (p: (typeof mine)[number]): LineupPlayer => ({
      id: p.playerId,
      name: p.name,
      jersey: p.jersey,
      note: sentOff.has(p.playerId)
        ? "Sent off"
        : onPitch.has(p.playerId)
          ? p.cleanSheet
            ? "On the pitch · clean sheet"
            : "On the pitch"
          : p.cameOff
            ? "Substituted"
            : undefined,
      out: sentOff.has(p.playerId) || !onPitch.has(p.playerId),
    });
    return [
      { title: "Started", players: mine.filter((p) => p.started).map(describe) },
      { title: "Came on", players: mine.filter((p) => p.cameOn).map(describe) },
      {
        title: "Did not play",
        hint: "Named in the squad but never on the pitch.",
        players: mine.filter((p) => !p.started && !p.cameOn).map(describe),
      },
    ];
  };

  // Two separate facts: who won the toss, and who kicked off. They coincide only when the side
  // winning the toss took the kick-off rather than the ends, which is the less common choice.
  const toss = (() => {
    const kicked = match.kickOff ? `${match.sides[match.kickOff].name} kicked off` : "";
    if (!match.tossWonBy) return kicked;
    const won = match.sides[match.tossWonBy].name;
    if (!match.kickOff) return `${won} won the toss`;
    return match.tossWonBy === match.kickOff
      ? `${won} won the toss and chose to kick off`
      : `${won} won the toss and chose ends; ${kicked}`;
  })();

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
              sport="Football"
              status={match.status}
              venue={match.venue}
              schedule={match.schedule}
              officials={match.officials}
              officialLabels={{ referee: "Referee", assistants: "Assistant referees", tableOfficial: "Fourth official" }}
              toss={toss}
              format={describeFootballRules(match.rules)}
              extra={[
                { label: "Period", value: periodLabel(match.rules, match.period) },
                {
                  label: "If level",
                  value: [
                    match.rules.extraTime ? "extra time" : null,
                    match.rules.penaltyShootout ? `penalties (${match.rules.shootoutKicks} kicks)` : null,
                  ]
                    .filter(Boolean)
                    .join(", ") || "the match is drawn",
                },
              ]}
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
              result={match.status === "closed" ? footballHeadline(match, state) : undefined}
              insights={footballInsights(match, state)}
              periods={footballPeriodScores(match)}
              events={footballSummaryEvents(match)}
              awards={footballAwards(match, state)}
              emptyHint={
                match.status === "closed"
                  ? "No goals, cards or substitutions were recorded."
                  : "Goals, cards and substitutions appear here as they are recorded."
              }
            />
          ),
        },
        {
          key: "commentary",
          label: "Commentary",
          content:
            feed.length === 0 ? (
              <TabEmpty>Nothing yet. Every goal, card and substitution is described here as it happens.</TabEmpty>
            ) : (
              <ul data-testid="football-feed" className="space-y-1.5">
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
          key: "stats",
          label: "Stats",
          content: (
            <div>
              <TabSection title="Team by team" hint="Only what has actually been recorded is shown.">
                <TeamStats
                  names={names}
                  rows={[
                    { label: "Goals", a: state.score.A, b: state.score.B },
                    { label: "Shots", a: a.shots, b: b.shots },
                    { label: "On target", a: a.onTarget, b: b.onTarget },
                    { label: "Key passes", a: a.keyPasses, b: b.keyPasses },
                    { label: "Dribbles", a: a.dribbles, b: b.dribbles },
                    { label: "Saves", a: a.saves, b: b.saves },
                    { label: "Corners", a: a.corners, b: b.corners },
                    { label: "Offsides", a: a.offsides, b: b.offsides },
                    { label: "Fouls", a: a.fouls, b: b.fouls },
                    { label: "Yellow cards", a: a.yellows, b: b.yellows },
                    { label: "Red cards", a: a.reds, b: b.reds },
                  ]}
                />
              </TabSection>
              <TabSection title="Player by player" hint="Swipe the table sideways for the rest of the columns.">
                <div className="space-y-3">
                  <ScorecardTable side="a" name={names.A} columns={COLUMNS} rows={scorecard("A")} testid="scorecard-A" />
                  <ScorecardTable side="b" name={names.B} columns={COLUMNS} rows={scorecard("B")} testid="scorecard-B" />
                </div>
              </TabSection>
            </div>
          ),
        },
        {
          key: "lineups",
          label: "Lineups",
          content: (
            <LineupTab
              sides={[
                { key: "A", name: names.A, groups: lineupFor("A") },
                { key: "B", name: names.B, groups: lineupFor("B") },
              ]}
              emptyHint="No squads were entered for this match, so there is nobody to line up."
            />
          ),
        },
      ]}
    />
  );
}
