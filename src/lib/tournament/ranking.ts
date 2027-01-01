
import type { PointsConfig } from "./types";
import type { AnySport } from "../sports";

/**
 * How a group table is ordered:
 * - "bwf": BWF General Competition Regulations 16 — matches (ties) won, head-to-head for two, game and
 *   point difference for three or more; a player who retires or gives a walkover has all group results deleted
 * - "ittf": ITTF Regulations 3.7.5 — 2 match points for a win, 1 for a played loss, 0 for an unplayed or
 *   unfinished loss; level entries are separated using only the matches between them
 * - "fivb": FIVB pool ranking — wins, then match points (3-0 / 3-1 → 3:0, 3-2 → 2:1, forfeit → 3:0 with
 *   0-25 sets), sets ratio, points ratio, head-to-head
 * - "football": the near-universal football table — points (3 for a win, 1 for a draw by default),
 *   then goal difference, then goals scored, then head-to-head
 * - "cricket": the standard limited-overs table — points (2 for a win, 1 for a tie or no result by
 *   default), then net run rate, then head-to-head. NRR is the real thing — runs per over scored
 *   minus runs per over conceded, across the group — which is why a cricket outcome carries the
 *   balls faced on each side as well as the runs
 * - "custom": the organiser's own points for a win, a draw and a loss, then head-to-head, set
 *   difference, point difference
 */
export type RankingKey = "bwf" | "ittf" | "fivb" | "football" | "cricket" | "custom";

export interface RankingInfo {
  key: RankingKey;
  label: string;
  /** Short description of the order of tie-breaks, shown under tables. */
  order: string;
  /** Points awarded, in words. */
  points: string;
}

export const RANKINGS: Record<RankingKey, RankingInfo> = {
  bwf: {
    key: "bwf",
    label: "Official BWF",
    order: "Wins → head-to-head (2 level) → game difference → point difference (3+ level)",
    points: "Ranked by matches won (ties won in team events). Retiring or a walkover deletes all of that entry's group results.",
  },
  ittf: {
    key: "ittf",
    label: "Official ITTF",
    order: "Match points → only the matches between level entries: match points, game ratio, point ratio",
    points: "2 for a win, 1 for a played loss, 0 for a walkover or retirement.",
  },
  fivb: {
    key: "fivb",
    label: "Official FIVB",
    order: "Wins → match points → sets ratio → points ratio → head-to-head",
    points: "3 for a 3-0 or 3-1 win, 2 / 1 for a 3-2 result, 0 for the loser; a forfeit counts 3-0 with 25-0 sets.",
  },
  football: {
    key: "football",
    label: "Football",
    order: "Points → goal difference → goals scored → head-to-head (2 level)",
    points: "3 for a win, 1 for a draw, 0 for a loss by default; editable.",
  },
  cricket: {
    key: "cricket",
    label: "Cricket",
    order: "Points → net run rate → head-to-head (2 level)",
    points: "2 for a win, 1 for a tie or no result, 0 for a loss by default; editable.",
  },
  custom: {
    key: "custom",
    label: "Custom",
    order: "Points → head-to-head (2 level) → set difference → point difference",
    points: "Your own points for a win, a draw and a loss.",
  },
};

/** The ranking each sport's governing body uses. */
export const OFFICIAL_RANKING: Record<AnySport, RankingKey> = {
  badminton: "bwf",
  table_tennis: "ittf",
  volleyball: "fivb",
  // Neither kabaddi nor kho-kho has an equivalent of a BWF or FIVB group-ranking regulation that
  // applies at this level, so the organiser's own points decide the table. Inventing one would be
  // worse than asking.
  kabaddi: "custom",
  kho_kho: "custom",
  // Football is the one non-rally sport here that does have a near-universal table convention —
  // points, goal difference, goals scored — so it gets its own ranking rather than the organiser's
  // own points. The point values stay editable.
  football: "football",
  // Cricket's table convention is as settled as football's — points, then net run rate — so it gets
  // its own ranking too. The point values stay the organiser's to set.
  cricket: "cricket",
  // Athletics has no group table: an event ranks its own field on the clock or the tape, and there
  // is no fixture between two entries for a table to be built from. The value is here only because
  // every sport needs one; nothing reads it.
  athletics: "custom",
};

/** One finished group fixture between entries `a` (side A) and `b` (side B). */
export interface GroupResult {
  a: string;
  b: string;
  /** The side that won, or null for a draw. Football draws constantly; kabaddi and kho-kho can. */
  winner: "A" | "B" | null;
  /** Sets won (single matches) or individual matches won (team ties). */
  score: { A: number; B: number };
  /** Games won: the same as sets for single matches, games across all matches for ties. */
  games: { A: number; B: number };
  /** Rally points won, or runs in cricket and goals in football. */
  points: { A: number; B: number };
  /**
   * Legal balls faced by each side, for cricket only.
   *
   * Net run rate cannot be worked out from runs alone, and no other sport needs it, so it is its own
   * optional field rather than runs smuggled through `games`.
   */
  balls?: { A: number; B: number };
  /** How a single match ended early, if it did. */
  kind?: "retired" | "walkover";
  /** The fixture was a team tie. */
  team: boolean;
  /** Sets needed to win the match, and points of a normal set (for FIVB forfeits). */
  setsToWin: number;
  setPoints: number;
}

export interface StandingRow {
  entryId: string;
  played: number;
  won: number;
  /** Drawn. Always 0 in sports that cannot draw. */
  drawn: number;
  lost: number;
  /** Table points (matches won for BWF). */
  points: number;
  /** Sets (or tie matches) won and lost. */
  setsFor: number;
  setsAgainst: number;
  /** Games won and lost (tie games for team events; equal to sets otherwise). */
  gamesFor: number;
  gamesAgainst: number;
  /** Rally points won and lost. */
  pointsFor: number;
  pointsAgainst: number;
  /** Legal balls faced and bowled, for cricket's net run rate. Zero in every other sport. */
  ballsFor: number;
  ballsAgainst: number;
  /** BWF: results deleted after retiring or giving a walkover. Ranked last. */
  withdrawn?: boolean;
}

type Side = "A" | "B";
const other = (s: Side): Side => (s === "A" ? "B" : "A");

/** FIVB records a forfeit as straight sets won 25-0 (to the set's points); an incomplete team loses the sets still needed. */
function fivbAdjusted(r: GroupResult): GroupResult {
  // A drawn volleyball match does not exist, so there is nothing to adjust and no winner to read.
  if (r.team || !r.kind || r.winner === null) return r;
  const w: Side = r.winner;
  const l = other(w);
  if (r.kind === "walkover") {
    return {
      ...r,
      score: { [w]: r.setsToWin, [l]: 0 } as GroupResult["score"],
      games: { [w]: r.setsToWin, [l]: 0 } as GroupResult["games"],
      points: { [w]: r.setsToWin * r.setPoints, [l]: 0 } as GroupResult["points"],
    };
  }
  const score = { ...r.score, [w]: r.setsToWin };
  return { ...r, score, games: { ...score } };
}

function tablePoints(ranking: RankingKey, r: GroupResult, side: Side, config: PointsConfig): number {
  const won = r.winner === side;
  const drew = r.winner === null;
  switch (ranking) {
    case "bwf":
      return won ? 1 : 0;
    case "ittf":
      return won ? 2 : r.kind ? 0 : 1;
    case "fivb": {
      // Badminton, table tennis and volleyball cannot be drawn, so a null winner here would be a bug
      // upstream rather than a result to score. Guarding keeps it from reading as a win.
      if (drew) return 0;
      if (r.team) return won ? 3 : 0;
      const close = !r.kind && r.score[other(r.winner as Side)] === r.setsToWin - 1 && r.setsToWin > 1;
      if (won) return close ? 2 : 3;
      return close ? 1 : 0;
    }
    case "football":
      // Football's 3-1-0 is near-universal but still the organiser's to set, so it comes from the
      // config with the conventional values as the default.
      return won ? (config.win ?? 3) : drew ? (config.draw ?? 1) : (config.loss ?? 0);
    case "cricket":
      // 2 for a win and 1 for a tie or an abandoned match is the limited-overs standard, and like
      // football's it stays editable.
      return won ? (config.win ?? 2) : drew ? (config.draw ?? 1) : (config.loss ?? 0);
    default:
      return won ? config.win : drew ? (config.draw ?? 1) : config.loss;
  }
}

function emptyRow(entryId: string): StandingRow {
  return {
    entryId,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    points: 0,
    setsFor: 0,
    setsAgainst: 0,
    gamesFor: 0,
    gamesAgainst: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    ballsFor: 0,
    ballsAgainst: 0,
  };
}

function tally(ids: string[], results: GroupResult[], ranking: RankingKey, config: PointsConfig): Map<string, StandingRow> {
  const rows = new Map(ids.map((id) => [id, emptyRow(id)]));
  for (const r of results) {
    for (const side of ["A", "B"] as const) {
      const row = rows.get(side === "A" ? r.a : r.b);
      if (!row) continue;
      const o = other(side);
      const won = r.winner === side;
      const drew = r.winner === null;
      row.played += 1;
      row.won += won ? 1 : 0;
      row.drawn += drew ? 1 : 0;
      // A draw is not a loss. Counting it as one was invisible while no sport in the table could
      // draw, and would understate every football side's record by the width of its draw column.
      row.lost += !won && !drew ? 1 : 0;
      row.points += tablePoints(ranking, r, side, config);
      row.setsFor += r.score[side];
      row.setsAgainst += r.score[o];
      row.gamesFor += r.games[side];
      row.gamesAgainst += r.games[o];
      row.pointsFor += r.points[side];
      row.pointsAgainst += r.points[o];
      row.ballsFor += r.balls?.[side] ?? 0;
      row.ballsAgainst += r.balls?.[o] ?? 0;
    }
  }
  return rows;
}

type Criterion = (row: StandingRow) => number;

const ratio = (won: number, lost: number) => (lost === 0 ? (won > 0 ? Number.POSITIVE_INFINITY : 0) : won / lost);

/** Splits rows into runs of equal value, best first (higher is better). */
function split(rows: StandingRow[], criterion: Criterion): StandingRow[][] {
  const sorted = [...rows].sort((p, q) => {
    const a = criterion(p);
    const b = criterion(q);
    return a === b ? 0 : b > a ? 1 : -1;
  });
  const runs: StandingRow[][] = [];
  for (const row of sorted) {
    const last = runs.at(-1);
    if (last && criterion(last[0]) === criterion(row)) last.push(row);
    else runs.push([row]);
  }
  return runs;
}

/** Winner between two entries over their matches (both legs in a double round-robin); undefined when even or unplayed. */
function headToHead(results: GroupResult[], p: string, q: string): string | undefined {
  let wins = 0;
  for (const r of results) {
    if (!((r.a === p && r.b === q) || (r.a === q && r.b === p))) continue;
    if (r.winner === null) continue; // a draw separates nobody
    wins += (r.winner === "A" ? r.a : r.b) === p ? 1 : -1;
  }
  return wins > 0 ? p : wins < 0 ? q : undefined;
}

function pairByHeadToHead(pair: StandingRow[], results: GroupResult[]): StandingRow[] | undefined {
  const winner = headToHead(results, pair[0].entryId, pair[1].entryId);
  if (!winner) return undefined;
  return winner === pair[0].entryId ? pair : [pair[1], pair[0]];
}

/**
 * Orders rows by each criterion in turn. Two rows left level after a criterion are settled by their own
 * match(es) straight away when `twoByHeadToHead` is set, otherwise only once every criterion is used up.
 */
function rankBy(rows: StandingRow[], criteria: Criterion[], results: GroupResult[], twoByHeadToHead: boolean): StandingRow[] {
  if (rows.length <= 1) return rows;
  if (criteria.length === 0) return (rows.length === 2 && pairByHeadToHead(rows, results)) || rows; // else drawn by lot
  const [first, ...rest] = criteria;
  return split(rows, first).flatMap((run) => {
    if (run.length === 2 && twoByHeadToHead) {
      const settled = pairByHeadToHead(run, results);
      if (settled) return settled;
    }
    return rankBy(run, rest, results, twoByHeadToHead);
  });
}

/**
 * ITTF 3.7.5.2–3: level entries are compared using only the matches between them — match points, then
 * (team events) individual match ratio, game ratio and point ratio. As soon as some are separated, the
 * remaining level ones start again with only the matches among themselves.
 */
function ittfResolve(ids: string[], results: GroupResult[], config: PointsConfig, team: boolean, order: string[]): string[] {
  if (ids.length <= 1) return ids;
  const among = results.filter((r) => ids.includes(r.a) && ids.includes(r.b));
  const rows = [...tally(ids, among, "ittf", config).values()];
  const criteria: Criterion[] = [
    (r) => r.points,
    ...(team ? [(r: StandingRow) => ratio(r.setsFor, r.setsAgainst)] : []),
    (r) => ratio(r.gamesFor, r.gamesAgainst),
    (r) => ratio(r.pointsFor, r.pointsAgainst),
  ];
  for (const criterion of criteria) {
    const runs = split(rows, criterion);
    if (runs.length > 1) {
      return runs.flatMap((run) => ittfResolve(run.map((r) => r.entryId), results, config, team, order));
    }
  }
  return [...ids].sort((p, q) => order.indexOf(p) - order.indexOf(q)); // drawn by lot
}

/**
 * Net run rate: runs per over scored less runs per over conceded.
 *
 * Null for a side that has neither faced nor bowled a ball. It has no rate at all, and showing or
 * sorting it as zero would put it above a side that has played and lost.
 */
export function netRunRate(r: StandingRow, ballsPerOver = 6): number | null {
  if (r.ballsFor === 0 && r.ballsAgainst === 0) return null;
  const scored = r.ballsFor > 0 ? r.pointsFor / r.ballsFor : 0;
  const conceded = r.ballsAgainst > 0 ? r.pointsAgainst / r.ballsAgainst : 0;
  return (scored - conceded) * ballsPerOver;
}

/** The ordered table for one group from its finished fixtures. `ids` is the group's entry order (used for lots). */
export function rankGroup(ids: string[], allResults: GroupResult[], config: PointsConfig, ranking: RankingKey = "custom"): StandingRow[] {
  let results = allResults.filter((r) => ids.includes(r.a) && ids.includes(r.b));
  const team = results.some((r) => r.team);

  // BWF 16.2.5: retiring or not turning up deletes every group result of that player / pair.
  const withdrawn = new Set<string>();
  if (ranking === "bwf") {
    for (const r of results) if (!r.team && r.kind && r.winner) withdrawn.add(r.winner === "A" ? r.b : r.a);
    results = results.filter((r) => !withdrawn.has(r.a) && !withdrawn.has(r.b));
  }
  if (ranking === "fivb") results = results.map(fivbAdjusted);

  const rows = tally(ids, results, ranking, config);
  for (const id of withdrawn) rows.get(id)!.withdrawn = true;
  const active = ids.filter((id) => !withdrawn.has(id)).map((id) => rows.get(id)!);
  const out = ids.filter((id) => withdrawn.has(id)).map((id) => rows.get(id)!);

  const setDiff: Criterion = (r) => r.setsFor - r.setsAgainst;
  const gameDiff: Criterion = (r) => r.gamesFor - r.gamesAgainst;
  const pointDiff: Criterion = (r) => r.pointsFor - r.pointsAgainst;
  const byRunRate: Criterion = (r) => netRunRate(r) ?? Number.NEGATIVE_INFINITY;
  let ordered: StandingRow[];
  switch (ranking) {
    case "bwf":
      // 16.2 / 16.3: wins; two level → their match; three or more → (ties: match difference) game difference, point difference.
      ordered = rankBy(active, [(r) => r.won, ...(team ? [setDiff] : []), gameDiff, pointDiff], results, true);
      break;
    case "ittf":
      ordered = split(active, (r) => r.points).flatMap((run) =>
        ittfResolve(run.map((r) => r.entryId), results, config, team, ids).map((id) => rows.get(id)!),
      );
      break;
    case "fivb":
      ordered = rankBy(
        active,
        [(r) => r.won, (r) => r.points, (r) => ratio(r.setsFor, r.setsAgainst), (r) => ratio(r.pointsFor, r.pointsAgainst)],
        results,
        false,
      );
      break;
    case "football":
      // Points, goal difference, goals scored, and only then the match between two level sides: two
      // sides level on points are separated by goals first, which is the order printed under the table. `pointsFor`
      // carries goals for football (see the fixture outcome), so goal difference is pointDiff and
      // goals scored is pointsFor.
      ordered = rankBy(active, [(r) => r.points, pointDiff, (r) => r.pointsFor], results, false);
      break;
    case "cricket":
      // Points, then net run rate, then the match between two level sides — the limited-overs order.
      ordered = rankBy(active, [(r) => r.points, byRunRate], results, false);
      break;
    default:
      ordered = rankBy(active, [(r) => r.points, setDiff, pointDiff], results, true);
  }
  return [...ordered, ...out];
}
