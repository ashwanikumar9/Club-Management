/**
 * Projecting a kabaddi match into the same relational rows as a rally match.
 *
 * The point of doing it this way is that nothing downstream has to know kabaddi exists. Career
 * records, the level-split player card, search, CSV export and the read model all consume
 * `LedgerRows`, so a kabaddi match that projects into that shape works everywhere a badminton match
 * does, without a second code path in any of them.
 *
 * Two mappings need stating, because kabaddi has no sets:
 *   - `setsWon` is 1 for the winner and 0 otherwise, so "sets" reads as "matches won" in a table.
 *   - `pointsFor` is the raid score, which is the number that actually means something here.
 *
 * Each raid becomes one point row, not one row per point scored. A raid is the unit a scorer
 * records and the unit a reader asks about; splitting a four-touch raid into four rows would lose
 * the fact that they happened together, which is the whole story of that raid.
 */
import { kabaddiState, otherSide } from "../kabaddi/engine";
import type { KabaddiMatch, KabaddiSide } from "../kabaddi/types";
import type { LedgerRows, MatchRow, MatchSideRow, PlayerRow, PointRow } from "./projection";

const SIDES: KabaddiSide[] = ["A", "B"];

export function projectKabaddiMatch(match: KabaddiMatch): LedgerRows {
  if (match.status !== "closed") {
    throw new Error(`Only a closed match can be projected (match ${match.id} is ${match.status}).`);
  }

  const state = kabaddiState(match);
  const winner = state.winner;

  const matchRow: MatchRow = {
    matchId: match.id,
    sport: "kabaddi",
    // Kabaddi is seven a side; "team" is the only format it has.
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
    entryId: null,
    cardIds: match.sides[side].players.map((p) => p.cardId).filter((id): id is string => !!id),
    playerNames: match.sides[side].players.map((p) => p.name),
    won: winner === side,
    pointsFor: state.score[side],
    pointsAgainst: state.score[otherSide(side)],
    setsWon: winner === side ? 1 : 0,
  }));

  const points: PointRow[] = state.raids.map((result, index) => {
    const { raid } = result;
    // The side credited with the raid row is the side that gained from it. A tackled raid is the
    // defence's point, so attributing it to the raider would read as the raider scoring.
    const gainedBy: KabaddiSide = result.points[raid.side] >= result.points[otherSide(raid.side)] ? raid.side : otherSide(raid.side);
    const actorSide = gainedBy === raid.side ? raid.side : otherSide(raid.side);
    const actorId = gainedBy === raid.side ? raid.raiderId : raid.tacklerIds?.[0];

    return {
      matchId: match.id,
      eventId: raid.id,
      ordinal: index + 1,
      // There are no sets; the half is the closest equivalent and keeps the column meaningful.
      setIndex: raid.half - 1,
      side: gainedBy,
      points: result.points[gainedBy],
      scoreA: result.scoreAfter.A,
      scoreB: result.scoreAfter.B,
      actionKey: actionKeyFor(result),
      actionCredit: gainedBy === raid.side ? "winner" : "error",
      actorCardId: match.sides[actorSide].players.find((p) => p.id === actorId)?.cardId ?? null,
      actorName: match.sides[actorSide].players.find((p) => p.id === actorId)?.name ?? null,
      createdAt: raid.createdAt,
      createdBy: raid.createdBy,
    };
  });

  const players: PlayerRow[] = SIDES.flatMap((side) =>
    match.sides[side].players
      .filter((p) => p.cardId)
      .map((p) => ({ cardId: p.cardId as string, name: p.name, matchId: match.id, side })),
  );

  return { match: matchRow, sides, points, players };
}

/** The kabaddi vocabulary, so "winning shots" on a player card reads correctly for the sport. */
function actionKeyFor(result: ReturnType<typeof kabaddiState>["raids"][number]): string | null {
  if (result.allOut) return "all_out";
  if (result.superTackle) return "super_tackle";
  if (result.superRaid) return "super_raid";
  if (result.raid.raiderOut) return "tackle";
  if (result.raid.touches > 0) return "raid_touch";
  if (result.raid.bonus) return "bonus";
  return null;
}
