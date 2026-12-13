/**
 * Projecting a kho-kho match into the same relational rows as a rally match.
 *
 * The point of doing it this way — the same reason kabaddi does — is that nothing downstream has to
 * know kho-kho exists. Career records, the level-split player card, search, CSV export and the read
 * model all consume `LedgerRows`, so a kho-kho match that projects into that shape works everywhere
 * a badminton match does, with no second code path in any of them.
 *
 * Three mappings need stating, because kho-kho has neither sets nor simultaneous scoring:
 *   - `setsWon` is 1 for the winner and 0 otherwise, so a "sets" column reads as "matches won".
 *   - `pointsFor` is the match score, which is the number that means something here.
 *   - `setIndex` carries the turn, zero-based. A turn is the closest thing kho-kho has to a set and
 *     it is the division a reader actually needs, since a kho-kho score is unreadable without
 *     knowing which turn the points came in.
 *
 * Each out becomes one point row, and each Dream Run becomes one too. A Dream Run is the only way the
 * defending side scores, so dropping it would make every defensive record in the app read as zero.
 */
import { khoKhoState, otherSide } from "../khokho/engine";
import type { KhoKhoMatch, KhoKhoSide } from "../khokho/types";
import type { LedgerRows, MatchRow, MatchSideRow, PlayerRow, PointRow } from "./projection";

const SIDES: KhoKhoSide[] = ["A", "B"];

/** Outs nobody chased down, so no chaser is credited; see src/lib/khokho/stats.ts. */
const UNCREDITED = new Set(["boundary", "self_out"]);

export function projectKhoKhoMatch(match: KhoKhoMatch): LedgerRows {
  if (match.status !== "closed") {
    throw new Error(`Only a closed match can be projected (match ${match.id} is ${match.status}).`);
  }

  const state = khoKhoState(match);
  const winner = state.winner;

  const matchRow: MatchRow = {
    matchId: match.id,
    sport: "kho_kho",
    // Kho-kho is nine a side; "team" is the only format it has.
    format: "team",
    status: match.status,
    title: match.title,
    venue: match.venue,
    organiser: match.organiser,
    tournamentId: null,
    tournamentLabel: null,
    tieId: null,
    winnerSide: winner,
    setsWonA: winner === "A" ? 1 : 0,
    setsWonB: winner === "B" ? 1 : 0,
    outcomeType: (match.outcome?.type === "no_result" ? "no_result" : null) as MatchRow["outcomeType"],
    corrected: match.events.some((e) => e.deletedAt),
    createdAt: match.createdAt,
    startedAt: match.startedAt ?? null,
    closedAt: match.closedAt ?? null,
  };

  const sides: MatchSideRow[] = SIDES.map((side) => ({
    matchId: match.id,
    side,
    name: match.sides[side].name,
    entryId: match.entryIds?.[side] ?? null,
    cardIds: match.sides[side].players.map((p) => p.cardId).filter((id): id is string => !!id),
    playerNames: match.sides[side].players.map((p) => p.name),
    won: winner === side,
    pointsFor: state.score[side],
    pointsAgainst: state.score[otherSide(side)],
    setsWon: winner === side ? 1 : 0,
  }));

  // Rows are collected turn by turn for two kinds of event, then put back into the order they were
  // recorded in. The event's own `order` is what sorts them, not `createdAt`: a scorer tapping twice
  // in the same millisecond is ordinary, and the whole point of `order` is to settle that.
  const collected: { row: PointRow; order: number }[] = [];

  for (const turn of state.turns) {
    for (const result of turn.outs) {
      const { out } = result;
      const credited = out.chaserId && !UNCREDITED.has(out.how) ? out.chaserId : undefined;
      const player = credited ? match.sides[turn.chasing].players.find((p) => p.id === credited) : undefined;
      collected.push({ order: out.order, row: {
        matchId: match.id,
        eventId: out.id,
        ordinal: 0,
        setIndex: turn.turn - 1,
        side: turn.chasing,
        points: result.points,
        scoreA: result.scoreAfter.A,
        scoreB: result.scoreAfter.B,
        actionKey: result.allOut ? "all_out" : out.how,
        // "winner" means the scoring side made it happen; a runner who walked off is the defending
        // side's own doing, which is the distinction `actionCredit` already draws for rally errors.
        actionCredit: UNCREDITED.has(out.how) ? "error" : "winner",
        actorCardId: player?.cardId ?? null,
        actorName: player?.name ?? null,
        createdAt: out.createdAt,
        createdBy: out.createdBy,
      } });
    }
  }

  for (const turn of state.turns) {
    for (const result of turn.dreamRuns) {
      const { event } = result;
      // A Dream Run is earned by the batch, so the row names the first runner the scorer listed and
      // the rest are left out rather than each getting a full row — the same choice kabaddi makes for
      // a shared tackle, and for the same reason: rows that each claim the whole award would not add
      // up to the team's score.
      const first = (event.runnerIds ?? [])
        .map((id) => match.sides[turn.defending].players.find((p) => p.id === id))
        .find((p) => !!p);
      collected.push({ order: event.order, row: {
        matchId: match.id,
        eventId: event.id,
        ordinal: 0,
        setIndex: turn.turn - 1,
        side: turn.defending,
        points: result.points,
        scoreA: result.scoreAfter.A,
        scoreB: result.scoreAfter.B,
        actionKey: "dream_run",
        actionCredit: "winner",
        actorCardId: first?.cardId ?? null,
        actorName: first?.name ?? null,
        createdAt: event.createdAt,
        createdBy: event.createdBy,
      } });
    }
  }

  collected.sort((x, y) => x.order - y.order);
  // `ordinal` reads as "the nth point of the match", so it is assigned after the sort.
  const points: PointRow[] = collected.map(({ row }, i) => ({ ...row, ordinal: i + 1 }));

  const players: PlayerRow[] = SIDES.flatMap((side) =>
    match.sides[side].players
      .filter((p) => p.cardId)
      .map((p) => ({ cardId: p.cardId as string, name: p.name, matchId: match.id, side })),
  );

  return { match: matchRow, sides, points, players };
}
