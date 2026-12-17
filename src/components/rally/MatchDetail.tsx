"use client";

/**
 * Badminton, table tennis and volleyball: Info, Summary, Commentary, Points, Players.
 *
 * The tab set is the rally sports' own. There is no lineup to show — two or four players, already
 * on screen — so that tab does not exist; instead Points carries the set-by-set breakdown, which
 * is how a rally scoreline is actually read ("21–19, 18–21, 21–16").
 */
import { CommentaryFeed } from "@/components/match-ui";
import { InfoTab } from "@/components/match/InfoTab";
import { MatchTabs, TabEmpty, TabSection } from "@/components/match/MatchTabs";
import { ScorecardTable, type ScorecardColumn } from "@/components/match/ScorecardTable";
import { SummaryTab } from "@/components/match/Summary";
import { TeamStats } from "@/components/match/TeamStats";
import { buildCommentary } from "@/lib/rally/commentary";
import { matchState } from "@/lib/rally/engine";
import { describeRules } from "@/lib/rally/rules";
import { SPORTS } from "@/lib/rally/sports";
import {
  rallyInsights,
  rallyKeyMoments,
  rallyPlayerLines,
  rallyResultText,
  rallySetLines,
  rallyTeamStats,
} from "@/lib/rally/summary";
import type { Match, SideKey } from "@/lib/rally/types";

const COLUMNS: ScorecardColumn[] = [
  { key: "winners", label: "W", title: "points won" },
  { key: "errors", label: "E", title: "errors given away" },
];

export function RallyMatchDetail({ match }: { match: Match }) {
  const state = matchState(match);
  const sport = SPORTS[match.sport];
  const names = { A: match.sides.A.name, B: match.sides.B.name };
  const team = rallyTeamStats(match, state);
  const sets = rallySetLines(match, state);
  const players = rallyPlayerLines(match, state);
  const commentary = buildCommentary(match, state);

  const rowsFor = (side: SideKey) =>
    players
      .filter((p) => p.side === side)
      .map((p) => ({
        id: p.id,
        name: p.name,
        jersey: p.jersey,
        values: { winners: p.winners, errors: p.errors },
      }));

  const toss = match.toss
    ? `${names[match.toss.firstServer]} served first, ${names[match.toss.left]} starting on the left`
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
              sport={sport.name}
              status={match.status}
              venue={match.venue}
              schedule={match.schedule}
              officials={match.officials}
              officialLabels={{ referee: "Umpire", assistants: "Line umpires", tableOfficial: "Scorer at the table" }}
              toss={toss}
              format={describeRules(match.rules, match.sport)}
              extra={[
                { label: "Match type", value: match.format },
                { label: sport.setLabel, value: `${state.currentSet + 1} · first to ${state.setsToWin}` },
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
              result={match.status === "closed" ? rallyResultText(match) : undefined}
              insights={rallyInsights(match, state)}
              periods={sets.filter((s) => s.points > 0).map((s) => ({ label: s.label, score: s.score }))}
              events={rallyKeyMoments(match, state)}
              emptyHint={`${sport.setLabel}s won, and ${sport.setLabel.toLowerCase()} points saved, appear here as they happen.`}
            />
          ),
        },
        {
          key: "commentary",
          label: "Commentary",
          content:
            commentary.length === 0 ? (
              <TabEmpty>Nothing yet. Each point is described here as it is scored.</TabEmpty>
            ) : (
              <CommentaryFeed match={match} lines={commentary} limit={100} />
            ),
        },
        {
          key: "points",
          label: "Points",
          content: (
            <div>
              <TabSection title={`${sport.setLabel} by ${sport.setLabel.toLowerCase()}`}>
                {sets.filter((s) => s.points > 0).length === 0 ? (
                  <TabEmpty>No points have been scored yet.</TabEmpty>
                ) : (
                  <ul className="divide-y divide-border rounded-xl border border-border bg-surface" data-testid="set-list">
                    {sets
                      .filter((s) => s.points > 0)
                      .map((s) => (
                        <li key={s.index} className="flex items-start gap-3 px-3 py-2.5 text-sm">
                          <span className="w-16 shrink-0 text-muted">{s.label}</span>
                          <span className="min-w-0 flex-1">
                            <span className="block font-semibold tabular-nums">{s.score}</span>
                            <span className="block text-xs text-muted">
                              {s.points} rallies · biggest lead {s.biggestLead}
                            </span>
                          </span>
                          {s.winner && (
                            <span
                              className={`shrink-0 text-xs font-semibold ${s.winner === "A" ? "text-side-a" : "text-side-b"}`}
                            >
                              {names[s.winner]}
                            </span>
                          )}
                        </li>
                      ))}
                  </ul>
                )}
              </TabSection>

              <TabSection title="Team by team">
                <TeamStats
                  names={names}
                  rows={[
                    { label: `${sport.setLabel}s won`, a: team.A.sets, b: team.B.sets },
                    { label: "Points", a: team.A.points, b: team.B.points },
                    { label: "Winners", a: team.A.winners, b: team.B.winners },
                    { label: "Points from their errors", a: team.A.opponentErrors, b: team.B.opponentErrors },
                    { label: "Longest run", a: team.A.longestRun, b: team.B.longestRun },
                  ]}
                />
              </TabSection>
            </div>
          ),
        },
        {
          key: "players",
          label: "Players",
          content:
            players.length === 0 ? (
              <TabEmpty>No players were named for this match.</TabEmpty>
            ) : (
              <TabSection
                title="Winners and errors"
                hint="Only points where the scorer named someone are counted, so these will not add up to the score."
              >
                <div className="space-y-3">
                  <ScorecardTable side="a" name={names.A} columns={COLUMNS} rows={rowsFor("A")} testid="players-A" />
                  <ScorecardTable side="b" name={names.B} columns={COLUMNS} rows={rowsFor("B")} testid="players-B" />
                </div>
              </TabSection>
            ),
        },
      ]}
    />
  );
}
