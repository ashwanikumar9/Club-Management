"use client";

/**
 * Kabaddi's match page: Info, Summary, Commentary, Raids, Scorecard, Squads.
 *
 * The tab set is kabaddi's own. A kabaddi match is followed raid by raid — that is the unit the
 * sport counts in — so Raids is a tab of its own rather than something buried in commentary, and
 * the scorecard splits raiding from defending because those are two different jobs on the mat.
 */
import { InfoTab } from "@/components/match/InfoTab";
import { LineupTab } from "@/components/match/LineupTab";
import { MatchTabs, TabEmpty, TabSection } from "@/components/match/MatchTabs";
import { ScorecardTable, type ScorecardColumn } from "@/components/match/ScorecardTable";
import { SummaryTab } from "@/components/match/Summary";
import { TeamStats } from "@/components/match/TeamStats";
import { buildKabaddiCommentary } from "@/lib/kabaddi/commentary";
import { kabaddiState } from "@/lib/kabaddi/engine";
import { describeKabaddiRules } from "@/lib/kabaddi/rules";
import { matchPlayerStats } from "@/lib/kabaddi/stats";
import {
  kabaddiAwards,
  kabaddiHalfScores,
  kabaddiInsights,
  kabaddiKeyRaids,
  kabaddiRaidRows,
  kabaddiResultText,
  kabaddiTeamStats,
  type RaidAward,
  type RaidRow,
} from "@/lib/kabaddi/summary";
import type { KabaddiMatch, KabaddiSide } from "@/lib/kabaddi/types";

const RAIDING: ScorecardColumn[] = [
  { key: "raidPoints", label: "Pts", title: "raid points" },
  { key: "touchPoints", label: "T", title: "touch points" },
  { key: "bonusPoints", label: "B", title: "bonus points" },
  { key: "raids", label: "Rd", title: "raids" },
  { key: "successfulRaids", label: "Suc", title: "successful raids" },
  { key: "superRaids", label: "SR", title: "super raids" },
];

const DEFENDING: ScorecardColumn[] = [
  { key: "tacklePoints", label: "Pts", title: "tackle points" },
  { key: "successfulTackles", label: "Tck", title: "successful tackles" },
  { key: "superTackles", label: "ST", title: "super tackles" },
  { key: "assists", label: "Ast", title: "tackle assists" },
];

/**
 * One chip per team that scored on the raid.
 *
 * The chip carries the team's own colour and names it, so nothing has to be read as "plus" or
 * "minus" relative to whoever happened to be raiding.
 */
function Awards({ awards }: { awards: RaidAward[] }) {
  if (awards.length === 0) {
    return <span className="text-xs text-muted">No points</span>;
  }
  return (
    <span className="flex flex-wrap justify-end gap-1">
      {awards.map((a) => (
        <span
          key={`${a.side}-${a.kind}`}
          data-testid={`award-${a.side}`}
          className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${
            a.side === "A" ? "bg-side-a/10 text-side-a" : "bg-side-b/10 text-side-b"
          }`}
        >
          {a.points} {a.kind} to {a.team}
          {a.by ? ` (${a.by})` : ""}
        </span>
      ))}
    </span>
  );
}

function RaidList({ rows, empty }: { rows: RaidRow[]; empty: string }) {
  if (rows.length === 0) return <TabEmpty>{empty}</TabEmpty>;
  return (
    <ul className="space-y-1.5" data-testid="raid-list">
      {rows.map((r) => (
        <li key={r.id} className={`rounded-xl border border-border bg-surface p-3 text-sm ${r.big ? "font-semibold" : ""}`}>
          <span className="flex items-start gap-2.5">
            <span className={`mt-0.5 h-5 w-1 shrink-0 rounded ${r.side === "A" ? "bg-side-a" : "bg-side-b"}`} />
            <span className="w-14 shrink-0 text-xs tabular-nums text-muted">{r.when}</span>
            <span className="min-w-0 flex-1">{r.summary}</span>
            <span className="shrink-0 text-xs tabular-nums text-muted">{r.score}</span>
          </span>
          <span className="mt-1.5 flex flex-wrap items-center justify-between gap-1 pl-[4.75rem]">
            {r.tags.length > 0 && (
              <span className="flex flex-wrap gap-1">
                {r.tags.map((t) => (
                  <span key={t} className="rounded bg-accent/10 px-1.5 py-0.5 text-[10px] font-semibold text-accent">
                    {t}
                  </span>
                ))}
              </span>
            )}
            <Awards awards={r.awards} />
          </span>
        </li>
      ))}
    </ul>
  );
}

export function KabaddiMatchDetail({ match }: { match: KabaddiMatch }) {
  const state = kabaddiState(match);
  const players = matchPlayerStats(match);
  const feed = buildKabaddiCommentary(match, state);
  const names = { A: match.sides.A.name, B: match.sides.B.name };
  const team = kabaddiTeamStats(match, state);
  const raids = kabaddiRaidRows(match, state);

  // Milestones hang off the raiding table only: a player appears in both tables, and a Super 10
  // printed twice reads as two of them.
  const rowsFor = (side: KabaddiSide, columns: ScorecardColumn[], withBadges = false) =>
    players
      .filter((p) => p.side === side)
      .map((p) => ({
        id: p.playerId,
        name: p.name,
        jersey: p.jersey,
        badges: withBadges
          ? [
              p.superTen ? { label: "Super 10", testid: "badge-super-10" } : null,
              p.highFive ? { label: "High 5", testid: "badge-high-5" } : null,
            ].filter((b) => b !== null)
          : [],
        values: Object.fromEntries(columns.map((c) => [c.key, (p as unknown as Record<string, number>)[c.key] ?? 0])),
      }));

  const toss = match.tossWonBy
    ? match.tossWonBy === match.firstRaider
      ? `${match.sides[match.tossWonBy].name} won the toss and chose to raid first`
      : `${match.sides[match.tossWonBy].name} won the toss and chose court; ${match.firstRaider ? `${match.sides[match.firstRaider].name} raided first` : ""}`
    : match.firstRaider
      ? `${match.sides[match.firstRaider].name} raided first`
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
              sport="Kabaddi"
              status={match.status}
              venue={match.venue}
              schedule={match.schedule}
              officials={match.officials}
              officialLabels={{ referee: "Referee", assistants: "Umpires", tableOfficial: "Scorer at the table" }}
              toss={toss}
              format={describeKabaddiRules(match.rules)}
              extra={[
                { label: "Half", value: `${match.half} of ${match.rules.halves}` },
                { label: "On the mat", value: `${state.onMat.A} v ${state.onMat.B}` },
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
              result={match.status === "closed" ? kabaddiResultText(match, state) : undefined}
              insights={kabaddiInsights(match, state)}
              periods={kabaddiHalfScores(match, state)}
              events={kabaddiKeyRaids(match, state).map((r) => ({
                id: r.id,
                when: r.when,
                side: r.side,
                text: `${r.summary}${r.tags.length ? ` (${r.tags.join(", ")})` : ""}`,
                score: r.score,
                big: true,
              }))}
              awards={kabaddiAwards(match)}
              emptyHint={
                match.status === "closed"
                  ? "No super raids, super tackles or all-outs in this match."
                  : "Super raids, super tackles and all-outs appear here. Every raid is in the Raids tab."
              }
            />
          ),
        },
        {
          key: "commentary",
          label: "Commentary",
          content:
            feed.length === 0 ? (
              <TabEmpty>Nothing yet. Every raid is described here as it is recorded.</TabEmpty>
            ) : (
              <ul data-testid="kabaddi-feed" className="space-y-1.5">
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
          key: "raids",
          label: "Raids",
          content: (
            <TabSection title={`Every raid (${raids.length})`} hint="Oldest first, with the score after each one.">
              <RaidList rows={raids} empty="No raids recorded yet." />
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
                    { label: "Raids", a: team.A.raids, b: team.B.raids },
                    { label: "Successful raids", a: team.A.successful, b: team.B.successful },
                    { label: "Empty raids", a: team.A.empty, b: team.B.empty },
                    { label: "Touch points", a: team.A.touchPoints, b: team.B.touchPoints },
                    { label: "Bonus points", a: team.A.bonusPoints, b: team.B.bonusPoints },
                    { label: "Tackle points", a: team.A.tacklePoints, b: team.B.tacklePoints },
                    { label: "Super raids", a: team.A.superRaids, b: team.B.superRaids },
                    { label: "Super tackles", a: team.A.superTackles, b: team.B.superTackles },
                    { label: "All-outs inflicted", a: team.A.allOutsInflicted, b: team.B.allOutsInflicted },
                  ]}
                />
              </TabSection>

              <TabSection title="Raiding" hint="Touch and bonus points, and how many raids brought something back.">
                <div className="space-y-3">
                  <ScorecardTable side="a" name={names.A} columns={RAIDING} rows={rowsFor("A", RAIDING, true)} testid="raiding-A" />
                  <ScorecardTable side="b" name={names.B} columns={RAIDING} rows={rowsFor("B", RAIDING, true)} testid="raiding-B" />
                </div>
              </TabSection>

              <TabSection title="Defending" hint="Only the first defender named on a tackle takes the point; the rest are assists.">
                <div className="space-y-3">
                  <ScorecardTable side="a" name={names.A} columns={DEFENDING} rows={rowsFor("A", DEFENDING)} testid="defending-A" />
                  <ScorecardTable side="b" name={names.B} columns={DEFENDING} rows={rowsFor("B", DEFENDING)} testid="defending-B" />
                </div>
              </TabSection>
            </div>
          ),
        },
        {
          key: "squads",
          label: "Squads",
          content: (
            <LineupTab
              sides={(["A", "B"] as KabaddiSide[]).map((s) => ({
                key: s,
                name: names[s],
                groups: [
                  {
                    title: "Squad",
                    hint: `${state.onMat[s]} on the mat now.`,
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
