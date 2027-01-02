import { matchState, setsToWin } from "../rally/engine";
import type { Match } from "../rally/types";
import { tieState } from "../tie/tie";
import type { Tie } from "../tie/types";
import { rankGroup, type GroupResult, type RankingKey, type StandingRow } from "./ranking";
import type { Entry, Fixture, Group, PointsConfig, Source, Tournament } from "./types";
import { kabaddiState } from "../kabaddi/engine";
import type { KabaddiMatch } from "../kabaddi/types";
import { khoKhoState } from "../khokho/engine";
import type { KhoKhoMatch } from "../khokho/types";
import { footballState } from "../football/engine";
import { cricketState } from "../cricket/engine";
import { ballsInInnings } from "../cricket/rules";
import type { FootballMatch } from "../football/types";
import type { CricketMatch } from "../cricket/types";
import type { AthleticsEvent } from "../athletics/types";

export type { StandingRow } from "./ranking";

/**
 * Round-robin pairings using the circle method: every entry meets every other once, spread over rounds
 * so nobody plays twice in a round. With an odd count one entry rests each round.
 */
export function roundRobin(ids: string[]): [string, string][][] {
  const list: (string | null)[] = [...ids];
  if (list.length % 2 === 1) list.push(null);
  const n = list.length;
  const rounds: [string, string][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (a && b) pairs.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(pairs);
    list.splice(1, 0, list.pop()!); // rotate all but the first
  }
  return rounds;
}

/** Bracket positions for seeds 1..size so that seeds 1 and 2 can only meet in the final. e.g. 8 → [1,8,4,5,2,7,3,6] */
export function bracketOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const next = order.length * 2 + 1;
    order = order.flatMap((seed) => [seed, next - seed]);
  }
  return order;
}

/** Seeded entries by seed number, then unseeded entries in the order given. */
export function seedOrder(entries: Entry[]): Entry[] {
  const seeded = entries.filter((e) => e.seed !== undefined).sort((a, b) => a.seed! - b.seed!);
  const unseeded = entries.filter((e) => e.seed === undefined);
  return [...seeded, ...unseeded];
}

/** Whether a fixture belongs to the main structure (not an extra round). */
export const isMain = (f: Fixture) => !f.stageId;

/** Spreads entries over groups in snake order (A B C C B A …) so top seeds land in different groups. */
export function snakeAssign(orderedIds: string[], groupCount: number): string[][] {
  const groups: string[][] = Array.from({ length: groupCount }, () => []);
  orderedIds.forEach((id, i) => {
    const lap = Math.floor(i / groupCount);
    const pos = i % groupCount;
    groups[lap % 2 === 0 ? pos : groupCount - 1 - pos].push(id);
  });
  return groups;
}

/**
 * Builds a seeded single-elimination bracket. `rankedIds[0]` is the top seed. With `thirdPlace`, the
 * semi-final losers also play off for third place.
 */
export function buildKnockout(rankedIds: string[], newId: () => string, thirdPlace = false): Fixture[] {
  let size = 2;
  while (size < rankedIds.length) size *= 2;
  const order = bracketOrder(size);
  const fixtures: Fixture[] = [];
  const sourceFor = (seed: number): Source =>
    seed <= rankedIds.length ? { type: "entry", entryId: rankedIds[seed - 1] } : { type: "bye" };

  let previous: Fixture[] = [];
  for (let i = 0; i < size / 2; i++) {
    previous.push({
      id: newId(),
      stage: "knockout",
      round: 1,
      index: i,
      a: sourceFor(order[2 * i]),
      b: sourceFor(order[2 * i + 1]),
    });
  }
  fixtures.push(...previous);
  for (let round = 2; previous.length > 1; round++) {
    const current: Fixture[] = [];
    for (let i = 0; i < previous.length / 2; i++) {
      current.push({
        id: newId(),
        stage: "knockout",
        round,
        index: i,
        a: { type: "winner", fixtureId: previous[2 * i].id },
        b: { type: "winner", fixtureId: previous[2 * i + 1].id },
      });
    }
    fixtures.push(...current);
    previous = current;
  }
  const third = thirdPlaceFixture(fixtures, newId);
  if (thirdPlace && third) fixtures.push(third);
  return fixtures;
}

/** The play-off between the two semi-final losers (none when the bracket has no semi-finals). */
export function thirdPlaceFixture(fixtures: Fixture[], newId: () => string): Fixture | undefined {
  const knockout = fixtures.filter((f) => f.stage === "knockout" && !f.third);
  if (knockout.length === 0) return undefined;
  const last = Math.max(...knockout.map((f) => f.round));
  const semis = knockout.filter((f) => f.round === last - 1).sort((a, b) => a.index - b.index);
  if (semis.length !== 2) return undefined;
  return {
    id: newId(),
    stage: "knockout",
    round: last,
    index: 1,
    third: true,
    a: { type: "loser", fixtureId: semis[0].id },
    b: { type: "loser", fixtureId: semis[1].id },
  };
}

export interface MatchResult {
  winner: "A" | "B" | null;
  sets: { A: number; B: number };
  points: { A: number; B: number };
  closed: boolean;
}

export function matchResult(match: Match): MatchResult {
  const state = matchState(match);
  const points = { A: 0, B: 0 };
  for (const set of state.sets) {
    points.A += set.A;
    points.B += set.B;
  }
  return { winner: match.status === "closed" ? state.winner : null, sets: state.setsWon, points, closed: match.status === "closed" };
}

export type Matches = Record<string, Match>;
export type Ties = Record<string, Tie>;

/** Everything a tournament's results are read from. */
export interface Data {
  matches: Matches;
  ties: Ties;
  /** Kabaddi matches, which live in their own collection. */
  kabaddi?: Record<string, KabaddiMatch>;
  /** Kho-kho matches, likewise. */
  khokho?: Record<string, KhoKhoMatch>;
  /** Football matches, likewise. */
  football?: Record<string, FootballMatch>;
  /** Cricket matches, likewise. */
  cricket?: Record<string, CricketMatch>;
  /**
   * Athletics events.
   *
   * Carried so a meet can find them, never read by the fixture or table code: an athletics event
   * has no two sides and so produces no fixture outcome.
   */
  athletics?: Record<string, AthleticsEvent>;
}

/** Result of a fixture, whether it is a single match or a team tie. */
export interface FixtureOutcome {
  /** Entry on each side, as recorded on the match or tie. */
  entries: { A?: string; B?: string };
  status: "none" | "scheduled" | "live" | "closed";
  /** Play is over, by the rules, and nobody has closed the match yet. */
  finished?: boolean;
  winner: "A" | "B" | null;
  /**
   * Who goes on to the next round when that is not simply the winner: a football match level on goals
   * and settled by penalties, or a level kabaddi match settled by a golden raid. A table still counts
   * it as a draw, which is why this is not `winner`.
   */
  advances?: "A" | "B" | null;
  /** Sets won (match) or matches won (tie). */
  score: { A: number; B: number };
  /**
   * The score as people say it, where that is not the number of sets or matches won: "3" goals, "38"
   * points, "142/6". Blank for a side with nothing to show yet.
   *
   * `score` counts wins, because that is what a table adds up, and it was being shown on the bracket
   * as if it were the result: every football match read 1-0 however many goals there were.
   */
  shown?: { A: string; B: string };
  /** Games won: sets for a match, games across all matches for a tie. */
  games: { A: number; B: number };
  /** Rally points won, or runs in cricket and goals in football. */
  points: { A: number; B: number };
  /** Legal balls faced on each side, for cricket's net run rate. */
  balls?: { A: number; B: number };
  /** A single match that ended by retirement or walkover. */
  kind?: "retired" | "walkover";
  team: boolean;
  /** Sets needed to win and points of a normal set (single matches). */
  setsToWin: number;
  setPoints: number;
}

const NONE: FixtureOutcome = {
  entries: {},
  status: "none",
  winner: null,
  score: { A: 0, B: 0 },
  games: { A: 0, B: 0 },
  points: { A: 0, B: 0 },
  team: false,
  setsToWin: 1,
  setPoints: 0,
};

/**
 * A kabaddi fixture read as a tournament outcome.
 *
 * Kabaddi has no sets, so `score` and `games` are 1 for the winner: in a points table that column
 * reads as matches won, which is what a kabaddi table shows. `points` is the raid score, which is
 * the figure a kabaddi table actually ranks on after wins.
 */
function kabaddiOutcome(match: KabaddiMatch): FixtureOutcome {
  const state = kabaddiState(match);
  const win = (side: "A" | "B") => (state.winner === side ? 1 : 0);
  return {
    entries: { A: match.entryIds?.A, B: match.entryIds?.B },
    status: match.status,
    winner: match.status === "closed" ? state.winner : null,
    advances: match.status === "closed" ? match.tieBreak?.winner : null,
    score: { A: win("A"), B: win("B") },
    games: { A: win("A"), B: win("B") },
    points: state.score,
    shown: { A: String(state.score.A), B: String(state.score.B) },
    kind: match.status === "closed" && match.outcome?.type === "forfeit" ? "walkover" : undefined,
    team: false,
    setsToWin: 1,
    setPoints: 0,
  };
}

/**
 * A kho-kho fixture read as a tournament outcome.
 *
 * Same mapping as kabaddi, for the same reason: kho-kho has no sets, so `score` and `games` are 1
 * for the winner, which makes that column read as matches won. `points` is the match score, which
 * is the figure a kho-kho table ranks on after wins.
 */
function khoKhoOutcome(match: KhoKhoMatch): FixtureOutcome {
  const state = khoKhoState(match);
  const win = (side: "A" | "B") => (state.winner === side ? 1 : 0);
  return {
    entries: { A: match.entryIds?.A, B: match.entryIds?.B },
    status: match.status,
    winner: match.status === "closed" ? state.winner : null,
    advances: match.status === "closed" ? match.tieBreak?.winner : null,
    score: { A: win("A"), B: win("B") },
    games: { A: win("A"), B: win("B") },
    points: state.score,
    shown: { A: String(state.score.A), B: String(state.score.B) },
    kind: match.status === "closed" && match.outcome?.type === "forfeit" ? "walkover" : undefined,
    team: false,
    setsToWin: 1,
    setPoints: 0,
  };
}

/**
 * A football fixture read as a tournament outcome.
 *
 * The one that is not like the others: a football match can be DRAWN, so `winner` is genuinely null
 * much of the time, and a match won on penalties is still a draw here — the shootout decides who
 * progresses, not who won. `points` carries goals, which is what gives the table its goal
 * difference.
 */
function footballOutcome(match: FootballMatch): FixtureOutcome {
  const state = footballState(match);
  // A walkover has a winner without a goal being scored; otherwise the goals decide, and a shootout
  // only says who goes through. Nobody has won a match that is still being played: reading the
  // leader of a live one put half-finished games in the table and teams into the next round.
  const winner = match.status !== "closed" ? null : match.outcome ? state.winner : state.leader;
  const win = (side: "A" | "B") => (winner === side ? 1 : 0);
  return {
    entries: { A: match.entryIds?.A, B: match.entryIds?.B },
    status: match.status,
    winner,
    advances: match.status === "closed" ? (state.shootoutWinner ?? match.tieBreak?.winner) : null,
    score: { A: win("A"), B: win("B") },
    games: { A: win("A"), B: win("B") },
    points: state.score,
    shown: { A: footballShown(state, "A"), B: footballShown(state, "B") },
    kind: match.status === "closed" && match.outcome?.type === "forfeit" ? "walkover" : undefined,
    team: false,
    setsToWin: 1,
    setPoints: 0,
  };
}

/**
 * A cricket fixture read as a tournament outcome.
 *
 * `points` carries runs and `balls` the deliveries faced, because a cricket table is ordered by net
 * run rate and that cannot be recovered from runs alone. A tie is a genuine null winner, as in
 * football; an abandoned match is a no result, which is also a null winner but with no runs to show.
 */
const cricketShown = (i: ReturnType<typeof cricketState>["innings"][number] | undefined): string =>
  i ? (i.closedReason === "all_out" ? String(i.runs) : `${i.runs}/${i.wickets}`) : "";

/** Goals, with the shootout in brackets when there was one: "1 (4)". */
function footballShown(state: ReturnType<typeof footballState>, side: "A" | "B"): string {
  const kicked = state.sides.A.shootoutTaken + state.sides.B.shootoutTaken > 0;
  return kicked ? `${state.score[side]} (${state.sides[side].shootoutScore})` : String(state.score[side]);
}

function cricketOutcome(match: CricketMatch): FixtureOutcome {
  const state = cricketState(match);
  const noResult = match.outcome?.type === "no_result" || match.outcome?.type === "abandoned";
  const bySide = (pick: (i: (typeof state.innings)[number]) => number) => {
    const out = { A: 0, B: 0 };
    // Runs made in a match with no result, or won by a side not turning up, do not touch a run rate.
    if (match.outcome) return out;
    for (const innings of state.innings) out[innings.battingSide] += pick(innings);
    return out;
  };
  const closed = match.status === "closed";
  const winner = closed && !noResult ? state.winner : null;
  const win = (side: "A" | "B") => (winner === side ? 1 : 0);
  return {
    entries: { A: match.entryIds?.A, B: match.entryIds?.B },
    status: match.status,
    finished: match.status === "live" && state.complete,
    winner,
    advances: closed ? match.tieBreak?.winner : null,
    score: { A: win("A"), B: win("B") },
    games: { A: win("A"), B: win("B") },
    points: bySide((i) => i.runs),
    shown: {
      A: cricketShown(state.innings.find((i) => i.battingSide === "A")),
      B: cricketShown(state.innings.find((i) => i.battingSide === "B")),
    },
    // A side bowled out is charged its full overs. Counting only the balls it lasted would reward being
    // all out quickly: 100 in ten overs of a twenty-over match is five an over, not ten.
    balls: bySide((i) => (i.closedReason === "all_out" ? ballsInInnings(match.rules) : i.legalBalls)),
    kind: closed && match.outcome?.type === "forfeit" ? "walkover" : undefined,
    team: false,
    setsToWin: 1,
    setPoints: 0,
  };
}

/** What to print as the score: the real one where a sport has it, otherwise sets or matches won. */
export const shownScore = (o: FixtureOutcome): { A: string; B: string } => o.shown ?? { A: String(o.score.A), B: String(o.score.B) };

export function fixtureOutcome(fixture: Fixture, data: Data): FixtureOutcome {
  if (fixture.cricketId) {
    const match = data.cricket?.[fixture.cricketId];
    return match ? cricketOutcome(match) : NONE;
  }
  if (fixture.footballId) {
    const match = data.football?.[fixture.footballId];
    return match ? footballOutcome(match) : NONE;
  }
  if (fixture.khoKhoId) {
    const match = data.khokho?.[fixture.khoKhoId];
    return match ? khoKhoOutcome(match) : NONE;
  }
  if (fixture.kabaddiId) {
    const match = data.kabaddi?.[fixture.kabaddiId];
    return match ? kabaddiOutcome(match) : NONE;
  }
  if (fixture.tieId) {
    const tie = data.ties[fixture.tieId];
    if (!tie) return NONE;
    const state = tieState(tie, data.matches);
    const started = tie.slots.some((s) => s.matchId && data.matches[s.matchId]?.status !== "scheduled");
    return {
      entries: { A: tie.teams.A.entryId, B: tie.teams.B.entryId },
      status: state.complete ? "closed" : started ? "live" : "scheduled",
      winner: state.complete ? state.winner : null,
      score: state.score,
      games: state.games,
      points: state.points,
      team: true,
      setsToWin: state.needed,
      setPoints: 0,
    };
  }
  const match = fixture.matchId ? data.matches[fixture.matchId] : undefined;
  if (!match) return NONE;
  const result = matchResult(match);
  return {
    entries: { A: match.sides.A.entryId, B: match.sides.B.entryId },
    status: match.status,
    finished: match.status === "live" && !!matchState(match).winner,
    winner: result.winner,
    score: result.sets,
    games: result.sets,
    points: result.points,
    kind: match.status === "closed" && (match.outcome?.type === "retired" || match.outcome?.type === "walkover") ? match.outcome.type : undefined,
    team: false,
    setsToWin: setsToWin(match.rules),
    setPoints: match.rules.pointsPerSet,
  };
}

/** Winner entry of a fixture: from its result, or straight through when the other side is a bye. */
export function fixtureWinner(fixture: Fixture, fixtures: Fixture[], data: Data): string | undefined {
  const { a, b } = resolveSides(fixture, fixtures, data);
  if (fixture.a.type === "bye" && b) return b;
  if (fixture.b.type === "bye" && a) return a;
  const outcome = fixtureOutcome(fixture, data);
  const through = outcome.winner ?? outcome.advances;
  return through ? outcome.entries[through] : undefined;
}

export function fixtureLoser(fixture: Fixture, fixtures: Fixture[], data: Data): string | undefined {
  if (isByeFixture(fixture)) return undefined;
  const outcome = fixtureOutcome(fixture, data);
  const through = outcome.winner ?? outcome.advances;
  return through ? outcome.entries[through === "A" ? "B" : "A"] : undefined;
}

function resolveSource(source: Source, fixtures: Fixture[], data: Data): string | undefined {
  if (source.type === "entry") return source.entryId;
  if (source.type === "bye") return undefined;
  const from = fixtures.find((f) => f.id === source.fixtureId);
  if (!from) return undefined;
  return source.type === "winner" ? fixtureWinner(from, fixtures, data) : fixtureLoser(from, fixtures, data);
}

export function resolveSides(fixture: Fixture, fixtures: Fixture[], data: Data) {
  return { a: resolveSource(fixture.a, fixtures, data), b: resolveSource(fixture.b, fixtures, data) };
}

/** A fixture that will never be played because one side is a bye. */
export function isByeFixture(fixture: Fixture): boolean {
  return fixture.a.type === "bye" || fixture.b.type === "bye";
}

/** Finished results of a group's fixtures, in the form the rankings read. */
export function groupResults(group: Group, fixtures: Fixture[], data: Data): GroupResult[] {
  const results: GroupResult[] = [];
  for (const fixture of fixtures) {
    if (fixture.groupId !== group.id) continue;
    const o = fixtureOutcome(fixture, data);
    if (!o.entries.A || !o.entries.B) continue;
    // A finished match counts whether or not it produced a winner. Requiring a winner silently
    // dropped every drawn fixture from the table: both sides lost a "played" and their points, which
    // was invisible while the only sports here were ones that cannot draw, and is wrong for kabaddi
    // and kho-kho — and would be wrong for a third of football matches.
    const finished = o.status === "closed";
    if (!o.winner && !finished) continue;
    results.push({ a: o.entries.A, b: o.entries.B, winner: o.winner, score: o.score, games: o.games, points: o.points, balls: o.balls, kind: o.kind, team: o.team, setsToWin: o.setsToWin, setPoints: o.setPoints });
  }
  return results;
}

/** Points table for a group, ordered by the tournament's ranking (see ranking.ts). */
export function standings(group: Group, fixtures: Fixture[], data: Data, config: PointsConfig, ranking: RankingKey = "custom"): StandingRow[] {
  return rankGroup(group.entryIds, groupResults(group, fixtures, data), config, ranking);
}

/** The table for a group of this tournament, using its ranking. */
export function tableFor(t: Tournament, group: Group, data: Data): StandingRow[] {
  return standings(group, t.fixtures, data, t.points, t.ranking);
}

/**
 * Qualifiers from the group stage, ranked for knockout seeding: all group winners first (A1, B1, …),
 * then all runners-up, and so on. With bracketOrder this keeps a group's entries apart in round one
 * (e.g. two groups → A1 v B2 and B1 v A2).
 */
export function qualifiers(t: Tournament, data: Data): string[] {
  const tables = t.groups.map((g) => tableFor(t, g, data));
  const ranked: string[] = [];
  for (let pos = 0; pos < t.qualifiersPerGroup; pos++) {
    for (const table of tables) if (table[pos]) ranked.push(table[pos].entryId);
  }
  return ranked;
}

export function groupStageComplete(t: Tournament, data: Data): boolean {
  // Closed, not "has a winner": a drawn football match is as finished as any other, and waiting for
  // it to produce a winner left the knockout locked for good.
  const group = t.fixtures.filter((f) => f.stage === "group" && isMain(f));
  return group.length > 0 && group.every((f) => fixtureOutcome(f, data).status === "closed");
}

/**
 * Pairs in the same group who have not met as often as they should.
 *
 * Fixtures are added by hand, one at a time, so "every fixture is finished" is true after the very first
 * one. What ends a league is everybody having played everybody, and this is the list of who has not.
 */
export function missingPairings(t: Tournament): [string, string][] {
  const legs = t.legs ?? 1;
  const out: [string, string][] = [];
  for (const g of t.groups) {
    const made = t.fixtures.filter((f) => f.groupId === g.id && f.a.type === "entry" && f.b.type === "entry");
    for (let i = 0; i < g.entryIds.length; i++) {
      for (let j = i + 1; j < g.entryIds.length; j++) {
        const [p, q] = [g.entryIds[i], g.entryIds[j]];
        const met = made.filter((f) => {
          const ids = [f.a, f.b].map((s) => (s.type === "entry" ? s.entryId : ""));
          return ids.includes(p) && ids.includes(q);
        }).length;
        for (let n = met; n < legs; n++) out.push([p, q]);
      }
    }
  }
  return out;
}

/** A league is decided when every pair has met and every match is closed, or when the organiser says so. */
export const leagueDecided = (t: Tournament, data: Data): boolean =>
  t.groups.length > 0 && groupStageComplete(t, data) && (!!t.finishedEarly || missingPairings(t).length === 0);

export function finalFixture(t: Tournament, stageId?: string): Fixture | undefined {
  const knockout = t.fixtures.filter((f) => f.stage === "knockout" && !f.third && f.stageId === stageId);
  if (knockout.length === 0) return undefined;
  const last = Math.max(...knockout.map((f) => f.round));
  return knockout.find((f) => f.round === last);
}

export function champion(t: Tournament, data: Data): string | undefined {
  if (t.structure === "league") {
    if (!leagueDecided(t, data)) return undefined;
    return tableFor(t, t.groups[0], data)[0]?.entryId;
  }
  const final = finalFixture(t);
  return final ? fixtureWinner(final, t.fixtures, data) : undefined;
}

/** Top three: champion, runner-up and third place (when a third-place match was played). */
export function podium(t: Tournament, data: Data): { first?: string; second?: string; third?: string } {
  if (t.structure === "league") {
    if (!leagueDecided(t, data)) return {};
    const table = tableFor(t, t.groups[0], data);
    return { first: table[0]?.entryId, second: table[1]?.entryId, third: table[2]?.entryId };
  }
  const final = finalFixture(t);
  const third = t.fixtures.find((f) => f.third);
  return {
    first: final && fixtureWinner(final, t.fixtures, data),
    second: final && fixtureLoser(final, t.fixtures, data),
    third: third && fixtureWinner(third, t.fixtures, data),
  };
}

/** Finished when the winner is known and any third-place match is decided too. */
export function tournamentFinished(t: Tournament, data: Data): boolean {
  if (!champion(t, data)) return false;
  const third = t.fixtures.find((f) => f.third);
  return !third || !!fixtureWinner(third, t.fixtures, data);
}

export function roundName(round: number, totalRounds: number, third = false): string {
  if (third) return "Third place";
  const fromEnd = totalRounds - round;
  if (fromEnd === 0) return "Final";
  if (fromEnd === 1) return "Semi-finals";
  if (fromEnd === 2) return "Quarter-finals";
  return `Round of ${2 ** (fromEnd + 1)}`;
}
