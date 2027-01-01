"use client";

/**
 * Cricket's match page below the scoreboard: Info, Commentary, Scorecard, Overs, Squads.
 *
 * Scorecard leads once there is one, because in cricket the card *is* the match — nobody asks who
 * had the better of it, they ask what the openers made and who took the wickets. The split bars
 * other sports lead on sit under the card here rather than above it.
 */
import { InfoTab } from "@/components/match/InfoTab";
import { LineupTab, type LineupPlayer } from "@/components/match/LineupTab";
import { MatchTabs, TabEmpty, TabSection } from "@/components/match/MatchTabs";
import { ScorecardTable, type ScorecardColumn, type ScorecardRow } from "@/components/match/ScorecardTable";
import { SummaryTab } from "@/components/match/Summary";
import { TeamStats } from "@/components/match/TeamStats";
import { cricketMatchCommentary } from "@/lib/cricket/commentary";
import { cricketState, type BatterCard, type InningsState } from "@/lib/cricket/engine";
import { describeCricketRules, formatOvers, runRate } from "@/lib/cricket/rules";
import {
  batterBadges,
  battingOrder,
  bowlerBadges,
  bowlingOrder,
  cricketAwards,
  cricketInsights,
  cricketScoreLines,
  cricketTeamStats,
  inningsScoreText,
} from "@/lib/cricket/summary";
import { otherSide, type CricketMatch } from "@/lib/cricket/types";

const BATTING: ScorecardColumn[] = [
  { key: "runs", label: "R", title: "runs" },
  { key: "balls", label: "B", title: "balls faced" },
  { key: "fours", label: "4s", title: "fours" },
  { key: "sixes", label: "6s", title: "sixes" },
  { key: "sr", label: "SR", title: "strike rate" },
];

const BOWLING: ScorecardColumn[] = [
  { key: "overs", label: "O", title: "overs" },
  { key: "maidens", label: "M", title: "maidens" },
  { key: "runs", label: "R", title: "runs conceded" },
  { key: "wickets", label: "W", title: "wickets" },
  { key: "econ", label: "Econ", title: "economy, runs an over" },
];

export function CricketMatchDetail({ match }: { match: CricketMatch }) {
  const state = cricketState(match);
  const per = match.rules.ballsPerOver;
  const names = { A: match.sides.A.name, B: match.sides.B.name };

  /** The batting card, in the order they came in, with the dismissal under each name. */
  const battingRows = (innings: InningsState): ScorecardRow[] =>
    battingOrder(innings.batting).map((c: BatterCard) => ({
      id: c.playerId,
      name: c.name,
      jersey: c.jersey,
      badges: [{ label: c.howOut }, ...batterBadges(c)],
      values: {
        runs: c.runs,
        balls: c.balls,
        fours: c.fours,
        sixes: c.sixes,
        sr: c.strikeRate === null ? "—" : c.strikeRate.toFixed(1),
      },
      didNotPlay: !c.batted,
    }));

  const bowlingRows = (innings: InningsState): ScorecardRow[] =>
    bowlingOrder(innings.bowling).map((c) => ({
      id: c.playerId,
      name: c.name,
      jersey: c.jersey,
      badges: bowlerBadges(c, per),
      values: {
        overs: formatOvers(c.legalBalls, per),
        maidens: c.maidens,
        runs: c.runs,
        wickets: c.wickets,
        econ: c.economy === null ? "—" : c.economy.toFixed(2),
      },
    }));

  /** Each innings, card and all. Two innings means two of everything, which is how cricket reads. */
  const scorecard = (
    <div className="space-y-6" data-testid="scorecard-tab">
      {state.innings.map((innings) => (
        <div key={innings.number} className="space-y-3" data-testid={`innings-${innings.number}`}>
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-bold">{match.sides[innings.battingSide].name}</h3>
            <span className="text-sm font-semibold tabular-nums" data-testid={`innings-score-${innings.number}`}>
              {inningsScoreText(innings)}
            </span>
          </div>
          <ScorecardTable
            side={innings.battingSide === "A" ? "a" : "b"}
            name="Batting"
            columns={BATTING}
            rows={battingRows(innings)}
            testid={`batting-${innings.number}`}
            note={`Extras ${innings.extras.total} (b ${innings.extras.byes}, lb ${innings.extras.legByes}, w ${
              innings.extras.wides
            }, nb ${innings.extras.noBalls}${innings.extras.penalty > 0 ? `, pen ${innings.extras.penalty}` : ""})`}
          />
          {innings.fallOfWickets.length > 0 && (
            <p className="text-xs text-muted" data-testid={`fow-${innings.number}`}>
              <span className="font-semibold">Fall of wickets: </span>
              {innings.fallOfWickets.map((f) => `${f.runs}-${f.wicket} (${f.name}, ${f.overs})`).join(", ")}
            </p>
          )}
          <ScorecardTable
            side={otherSide(innings.battingSide) === "A" ? "a" : "b"}
            name="Bowling"
            columns={BOWLING}
            rows={bowlingRows(innings)}
            testid={`bowling-${innings.number}`}
          />
        </div>
      ))}
      {state.innings.length === 0 && <TabEmpty>The card fills in as the match is scored.</TabEmpty>}
    </div>
  );

  /** Over by over, newest first — the strip a viewer scans to see how the last few went. */
  const overs = (
    <div className="space-y-5" data-testid="overs-tab">
      {state.innings.map((innings) => {
        const list = [...innings.overSummaries].reverse();
        if (list.length === 0) return null;
        return (
          <TabSection key={innings.number} title={`${match.sides[innings.battingSide].name} — ${innings.overs} overs`}>
            <ul className="space-y-1.5">
              {list.map((o) => (
                <li
                  key={`${innings.number}-${o.number}`}
                  className="flex items-center gap-2 rounded-lg border border-border bg-surface px-2.5 py-1.5"
                  data-testid={`over-${innings.number}-${o.number}`}
                >
                  <span className="w-7 shrink-0 text-xs font-semibold tabular-nums text-muted">{o.number}</span>
                  <span className="flex flex-wrap gap-1">
                    {o.balls.map((b, i) => (
                      <span
                        key={i}
                        className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px] font-bold ${
                          b.includes("W")
                            ? "bg-danger/15 text-danger"
                            : b === "4" || b === "6"
                              ? "bg-accent/15 text-accent"
                              : "bg-surface-2 text-muted"
                        }`}
                      >
                        {b}
                      </span>
                    ))}
                  </span>
                  <span className="ml-auto shrink-0 text-xs tabular-nums">
                    <span className="font-semibold">{o.runs}</span>
                    <span className="text-muted"> run{o.runs === 1 ? "" : "s"}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[11px] text-muted">
              Newest over first. A dot is a ball with no run; wd and nb are a wide and a no ball.
            </p>
          </TabSection>
        );
      })}
      {state.innings.every((i) => i.overSummaries.length === 0) && (
        <TabEmpty>Each over appears here once it has been bowled.</TabEmpty>
      )}
    </div>
  );

  const squadGroups = (side: "A" | "B") => {
    const innings = state.innings.find((i) => i.battingSide === side);
    const batted = new Set((innings?.batting ?? []).filter((c) => c.batted).map((c) => c.playerId));
    const describe = (p: (typeof match.sides)["A"]["players"][number]): LineupPlayer => ({
      id: p.id,
      name: p.name,
      jersey: p.jersey,
      note: [p.captain ? "Captain" : null, p.keeper ? "Keeper" : null].filter(Boolean).join(" · ") || undefined,
      out: innings ? !batted.has(p.id) : false,
    });
    const players = match.sides[side].players;
    if (!innings) return [{ title: "Squad", players: players.map(describe) }];
    return [
      { title: "Batted", players: players.filter((p) => batted.has(p.id)).map(describe) },
      {
        title: "Did not bat",
        hint: "Named in the side but never needed at the crease.",
        players: players.filter((p) => !batted.has(p.id)).map(describe),
      },
    ];
  };

  const feeds = cricketMatchCommentary(match, state.innings);
  const feed = feeds.flatMap((f) => f.lines);

  const toss = (() => {
    if (!match.toss) return "";
    const won = match.sides[match.toss.wonBy].name;
    return `${won} won the toss and chose to ${match.toss.chose === "bat" ? "bat" : "bowl"}`;
  })();

  return (
    <MatchTabs
      key={match.status}
      // Live opens on commentary, a finished match on the scorecard — in cricket the card is what
      // people come back for — and one not yet started on the info.
      initial={match.status === "live" ? "commentary" : match.status === "closed" ? "scorecard" : "info"}
      tabs={[
        {
          key: "info",
          label: "Info",
          content: (
            <InfoTab
              sport="Cricket"
              status={match.status}
              venue={match.venue}
              schedule={match.schedule}
              officials={match.officials}
              officialLabels={{ referee: "Umpire", assistants: "Umpires", tableOfficial: "Match referee" }}
              toss={toss}
              format={describeCricketRules(match.rules)}
              extra={[
                { label: "Overs", value: `${match.rules.oversPerInnings} an innings` },
                ...(match.rules.powerplayOvers > 0
                  ? [{ label: "Powerplay", value: `first ${match.rules.powerplayOvers} overs` }]
                  : []),
                ...(state.target !== null
                  ? [{ label: "Target", value: `${state.target} to win` }]
                  : []),
              ]}
              tournament={match.tournament ? { id: match.tournament.id, name: match.tournament.label } : undefined}
              matchId={match.id}
            />
          ),
        },
        {
          key: "commentary",
          label: "Commentary",
          content:
            feed.length === 0 ? (
              <TabEmpty>Every ball appears here as it is scored.</TabEmpty>
            ) : (
              <div className="space-y-5" data-testid="commentary-tab">
                {feeds.map(({ innings, lines }) => (
                  <section key={innings.number}>
                    {/* Both innings, because a chase is read against what it is chasing. */}
                    <h3 className="mb-2 flex items-baseline justify-between text-sm font-semibold">
                      <span>{match.sides[innings.battingSide].name}</span>
                      <span className="tabular-nums text-muted">{inningsScoreText(innings)}</span>
                    </h3>
                    <ul className="space-y-2">
                      {lines.map((line) => (
                        <li
                          key={line.id}
                          data-testid={line.big ? "commentary-big" : "commentary-line"}
                          className={`flex gap-2.5 rounded-xl border px-3 py-2 ${
                            line.big ? "border-accent/40 bg-accent/5" : "border-border bg-surface"
                          }`}
                        >
                          <span className="w-9 shrink-0 text-xs font-semibold tabular-nums text-muted">{line.over}</span>
                          <span className="min-w-0 flex-1">
                            <span className="text-sm">{line.text}</span>
                            <span className="mt-0.5 block text-[11px] tabular-nums text-muted">{line.score}</span>
                          </span>
                          {line.notation && (
                            <span className="h-6 min-w-6 shrink-0 rounded-full bg-surface-2 px-1.5 text-center text-[11px] font-bold leading-6">
                              {line.notation}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            ),
        },
        { key: "scorecard", label: "Scorecard", content: scorecard },
        { key: "overs", label: "Overs", content: overs },
        {
          key: "summary",
          label: "Summary",
          content: (
            <SummaryTab
              result={state.complete ? state.status : undefined}
              insights={cricketInsights(match, state)}
              periods={cricketScoreLines(match, state).map((l) => ({
                label: l.label,
                score: `${l.score} · ${l.rate} an over`,
              }))}
              events={feed
                .filter((l) => l.big)
                .slice(0, 12)
                .map((l) => ({ id: l.id, when: l.over, text: l.text, score: l.score, big: true }))}
              awards={cricketAwards(match, state).map((a) => ({
                label: a.label,
                value: `${a.name} — ${a.detail}`,
              }))}
              emptyHint={
                match.status === "closed"
                  ? "No wickets or boundaries in this match."
                  : "Wickets and boundaries appear here as the match goes on."
              }
            />
          ),
        },
        {
          key: "stats",
          label: "Stats",
          content: (
            <div className="space-y-3" data-testid="stats-tab">
              <div className="rounded-xl border border-border bg-surface p-3" data-testid="score-lines">
                {cricketScoreLines(match, state).map((l) => (
                  <div key={l.label} className="flex items-baseline justify-between py-0.5 text-sm">
                    <span className="font-semibold">{l.label}</span>
                    <span className="tabular-nums">
                      {l.score} <span className="text-muted">({l.rate} an over)</span>
                    </span>
                  </div>
                ))}
                {state.innings.length === 0 && <p className="text-sm text-muted">Nothing scored yet.</p>}
              </div>
              <TeamStats names={names} rows={cricketTeamStats(state)} />
            </div>
          ),
        },
        {
          key: "squads",
          label: "Squads",
          content: (
            <LineupTab
              sides={[
                { key: "A", name: names.A, groups: squadGroups("A") },
                { key: "B", name: names.B, groups: squadGroups("B") },
              ]}
              emptyHint="Both squads appear here once the sides are named."
            />
          ),
        },
      ]}
    />
  );
}

/** The required rate, for the scoreboard. Null when there is nothing to chase. */
export function requiredRate(match: CricketMatch): string | null {
  const state = cricketState(match);
  const chasing = state.innings[1];
  if (!chasing || state.target === null || chasing.closed) return null;
  const need = state.target - chasing.runs;
  const balls = chasing.ballsLeft ?? 0;
  if (balls <= 0 || need <= 0) return null;
  return runRate(need, balls, match.rules.ballsPerOver);
}
