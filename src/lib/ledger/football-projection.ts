/**
 * Projecting a football match into the same relational rows as a rally match.
 *
 * Same purpose as the kabaddi and kho-kho projections: nothing downstream has to know football
 * exists. Career records, the player card, search, CSV export and the read model all consume
 * `LedgerRows`.
 *
 * Football needs more care than the other two in one respect: **a match won on penalties is a draw**.
 * That is the actual rule — competitions record it as a draw and the shootout decides only who
 * progresses — so `winnerSide` is null and both sides' `won` is false. The shootout is not thrown
 * away: it rides in the point rows, so a reader can still see who went through. This is why
 * `src/lib/football/result.ts` exists, and anything displaying a result should use it rather than
 * inferring one from these rows.
 *
 * Mappings, as for the other non-rally sports:
 *   - `setsWon` is 1 for a winner on goals, so a "sets" column reads as matches won.
 *   - `pointsFor` is goals, which is what makes goal difference work in the table.
 *   - `setIndex` carries the period, zero-based.
 */
import { footballState, otherSide } from "../football/engine";
import { matchMinute } from "../football/rules";
import type { FootballMatch, FootballSide } from "../football/types";
import type { LedgerRows, MatchRow, MatchSideRow, PlayerRow, PointRow } from "./projection";

const SIDES: FootballSide[] = ["A", "B"];

export function projectFootballMatch(match: FootballMatch): LedgerRows {
  if (match.status !== "closed") {
    throw new Error(`Only a closed match can be projected (match ${match.id} is ${match.status}).`);
  }

  const state = footballState(match);
  // Deliberately the leader on goals, not `state.winner`: a side that won on penalties did not win
  // the match, and a table that records it as a win would disagree with every football table there is.
  const winner = state.leader;

  const matchRow: MatchRow = {
    matchId: match.id,
    sport: "football",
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

  const points: PointRow[] = [];

  for (const result of state.goals) {
    const { goal } = result;
    // For an own goal the player is on the side that did not get the goal, so the squad to look the
    // name up in is the other one. Getting this backwards puts a goal on the wrong player's card.
    const playerSide = goal.how === "own_goal" ? otherSide(goal.side) : goal.side;
    const player = goal.scorerId ? match.sides[playerSide].players.find((p) => p.id === goal.scorerId) : undefined;
    points.push({
      matchId: match.id,
      eventId: goal.id,
      ordinal: points.length + 1,
      setIndex: goal.period - 1,
      side: goal.side,
      points: 1,
      scoreA: result.scoreAfter.A,
      scoreB: result.scoreAfter.B,
      actionKey: goal.how,
      // An own goal is the conceding side's own doing, which is the distinction actionCredit already
      // draws for rally errors — and it keeps own goals off the scorer's goal tally downstream.
      actionCredit: goal.how === "own_goal" ? "error" : "winner",
      actorCardId: player?.cardId ?? null,
      actorName: player?.name ?? null,
      createdAt: goal.createdAt,
      createdBy: goal.createdBy,
    });
  }

  // Assists get rows of their own, worth zero points. Without them a career has no assist count at
  // all, and an assist is half of what a football midfielder is judged on.
  for (const result of state.goals) {
    const { goal } = result;
    if (!goal.assistId || goal.how === "own_goal") continue;
    const player = match.sides[goal.side].players.find((p) => p.id === goal.assistId);
    if (!player) continue;
    points.push({
      matchId: match.id,
      eventId: `${goal.id}-assist`,
      ordinal: points.length + 1,
      setIndex: goal.period - 1,
      side: goal.side,
      points: 0,
      scoreA: result.scoreAfter.A,
      scoreB: result.scoreAfter.B,
      actionKey: "assist",
      actionCredit: "winner",
      actorCardId: player.cardId ?? null,
      actorName: player.name,
      createdAt: goal.createdAt,
      createdBy: goal.createdBy,
    });
  }

  // The shootout, so a reader of the rows alone can still see who progressed.
  for (const event of match.events) {
    if (event.kind !== "shootout" || event.undoneAt || event.deletedAt) continue;
    const player = event.playerId ? match.sides[event.side].players.find((p) => p.id === event.playerId) : undefined;
    points.push({
      matchId: match.id,
      eventId: event.id,
      ordinal: points.length + 1,
      setIndex: match.rules.halves + (match.rules.extraTime ? 2 : 0),
      side: event.side,
      points: 0,
      scoreA: state.score.A,
      scoreB: state.score.B,
      actionKey: event.scored ? "shootout_scored" : "shootout_missed",
      actionCredit: event.scored ? "winner" : "error",
      actorCardId: player?.cardId ?? null,
      actorName: player?.name ?? null,
      createdAt: event.createdAt,
      createdBy: event.createdBy,
    });
  }

  // Player actions, so a card can say something about a player who did not score — which in football
  // is almost everyone in almost every match. Worth zero points: they do not touch the score.
  for (const event of match.events) {
    if (event.kind !== "action" || event.undoneAt || event.deletedAt) continue;
    const player = event.playerId ? match.sides[event.side].players.find((p) => p.id === event.playerId) : undefined;
    points.push({
      matchId: match.id,
      eventId: event.id,
      ordinal: points.length + 1,
      setIndex: event.period - 1,
      side: event.side,
      points: 0,
      scoreA: state.score.A,
      scoreB: state.score.B,
      actionKey: event.how,
      actionCredit: event.how === "foul" || event.how === "offside" || event.how === "shot_off" ? "error" : "winner",
      actorCardId: player?.cardId ?? null,
      actorName: player?.name ?? null,
      createdAt: event.createdAt,
      createdBy: event.createdBy,
    });
  }

  // Cards, so a disciplinary record exists at all.
  for (const event of match.events) {
    if (event.kind !== "card" || event.undoneAt || event.deletedAt) continue;
    const player = event.playerId ? match.sides[event.side].players.find((p) => p.id === event.playerId) : undefined;
    points.push({
      matchId: match.id,
      eventId: event.id,
      ordinal: points.length + 1,
      setIndex: event.period - 1,
      side: event.side,
      points: 0,
      scoreA: state.score.A,
      scoreB: state.score.B,
      actionKey: event.colour === "yellow" ? "yellow_card" : "red_card",
      actionCredit: "error",
      actorCardId: player?.cardId ?? null,
      actorName: player?.name ?? null,
      createdAt: event.createdAt,
      createdBy: event.createdBy,
    });
  }

  points.forEach((row, i) => {
    row.ordinal = i + 1;
  });

  const players: PlayerRow[] = SIDES.flatMap((side) =>
    match.sides[side].players
      .filter((p) => p.cardId)
      .map((p) => ({ cardId: p.cardId as string, name: p.name, matchId: match.id, side })),
  );

  return { match: matchRow, sides, points, players };
}

/** The minute a goal was scored, for anything rendering the rows. */
export const goalMinute = (match: FootballMatch, period: number, atMs?: number): string =>
  matchMinute(match.rules, period, atMs ?? 0);
