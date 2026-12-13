/**
 * Projection from a match document to relational rows (requirements B1-B2).
 *
 * The app stores matches as JSON documents, which is right for live scoring and useless for asking
 * questions across a season. This function is the bridge: it turns one closed match into the rows of a
 * read model that SQL can aggregate.
 *
 * Two properties matter more than the schema itself, because the schema will change:
 *   - Pure. No clock, no randomness, no I/O. The same document always yields the same rows.
 *   - Re-runnable. The whole archive can be re-projected whenever the read model changes, so getting
 *     the columns wrong today is cheap.
 */
import { activeEvents, matchState } from "../rally/engine";
import type { AnySport } from "../sports";
import type { Match, SideKey } from "../rally/types";

export interface MatchRow {
  matchId: string;
  sport: AnySport;
  format: Match["format"];
  status: Match["status"];
  title: string;
  venue: string;
  organiser: string;
  tournamentId: string | null;
  tournamentLabel: string | null;
  tieId: string | null;
  winnerSide: SideKey | null;
  setsWonA: number;
  setsWonB: number;
  outcomeType: Match["outcome"] extends infer O ? (O extends { type: infer T } ? T : never) | null : never;
  corrected: boolean;
  createdAt: string;
  startedAt: string | null;
  closedAt: string | null;
}

export interface MatchSideRow {
  matchId: string;
  side: SideKey;
  name: string;
  entryId: string | null;
  cardIds: string[];
  playerNames: string[];
  won: boolean;
  pointsFor: number;
  pointsAgainst: number;
  setsWon: number;
}

export interface PointRow {
  matchId: string;
  eventId: string;
  /** 1-based position in the match, counting only points that stood. */
  ordinal: number;
  setIndex: number;
  side: SideKey;
  points: number;
  scoreA: number;
  scoreB: number;
  actionKey: string | null;
  actionCredit: "winner" | "error" | null;
  actorCardId: string | null;
  actorName: string | null;
  createdAt: string;
  createdBy: string;
}

export interface PlayerRow {
  cardId: string;
  name: string;
  matchId: string;
  side: SideKey;
}

export interface LedgerRows {
  match: MatchRow;
  sides: MatchSideRow[];
  points: PointRow[];
  players: PlayerRow[];
}

const SIDES: SideKey[] = ["A", "B"];

/**
 * Projects a closed match.
 *
 * Only closed matches project. A live match's rows would be wrong within seconds, and a read model that
 * is sometimes stale is worse than one that is simply incomplete: nobody can tell which rows to trust.
 */
export function projectMatch(match: Match): LedgerRows {
  if (match.status !== "closed") {
    throw new Error(`Only a closed match can be projected (match ${match.id} is ${match.status}).`);
  }

  const state = matchState(match);
  // activeEvents drops points that were undone during play or deleted by the organiser after close, so
  // the read model shows what the scoreboard showed rather than every keystroke.
  const live = activeEvents(match.events);
  const byId = new Map(match.events.map((e) => [e.id, e]));
  void byId;

  const playerName = (side: SideKey, actorId?: string) =>
    match.sides[side].players.find((p) => p.id === actorId)?.name ?? null;

  // Walk the points once, tracking the running score so each row carries the scoreboard at that moment.
  const points: PointRow[] = [];
  let setIndex = 0;
  let a = 0;
  let b = 0;
  const target = (index: number) => state.sets[index] ?? null;

  for (const [i, event] of live.entries()) {
    if (event.side === "A") a += event.points;
    else b += event.points;

    const actorSide: SideKey = event.action?.credit === "error" ? (event.side === "A" ? "B" : "A") : event.side;

    points.push({
      matchId: match.id,
      eventId: event.id,
      ordinal: i + 1,
      setIndex,
      side: event.side,
      points: event.points,
      scoreA: a,
      scoreB: b,
      actionKey: event.action?.key ?? null,
      actionCredit: event.action?.credit ?? null,
      actorCardId: match.sides[actorSide].players.find((p) => p.id === event.actorId)?.cardId ?? null,
      actorName: playerName(actorSide, event.actorId),
      createdAt: event.createdAt,
      createdBy: event.createdBy,
    });

    // A completed set resets the running score. The engine already decided where the set boundaries
    // are, so the boundary is read from its result rather than recomputed from the rules here.
    const set = target(setIndex);
    if (set && a === set.A && b === set.B && setIndex < state.sets.length - 1) {
      setIndex += 1;
      a = 0;
      b = 0;
    }
  }

  const totals = (side: SideKey) =>
    state.sets.reduce((sum, set) => sum + (side === "A" ? set.A : set.B), 0);

  const winner = state.winner ?? match.outcome?.winner ?? null;

  const sides: MatchSideRow[] = SIDES.map((side) => ({
    matchId: match.id,
    side,
    name: match.sides[side].name,
    entryId: match.sides[side].entryId ?? null,
    cardIds: match.sides[side].players.map((p) => p.cardId).filter((id): id is string => !!id),
    playerNames: match.sides[side].players.map((p) => p.name),
    won: winner === side,
    pointsFor: totals(side),
    pointsAgainst: totals(side === "A" ? "B" : "A"),
    setsWon: state.setsWon[side],
  }));

  const players: PlayerRow[] = SIDES.flatMap((side) =>
    match.sides[side].players
      .filter((p) => p.cardId)
      .map((p) => ({ cardId: p.cardId as string, name: p.name, matchId: match.id, side })),
  );

  const matchRow: MatchRow = {
    matchId: match.id,
    sport: match.sport,
    format: match.format,
    status: match.status,
    title: match.title,
    venue: match.venue,
    organiser: match.organiser,
    tournamentId: match.tournament?.id ?? null,
    tournamentLabel: match.tournament?.label ?? null,
    tieId: match.tie?.id ?? null,
    winnerSide: winner,
    setsWonA: state.setsWon.A,
    setsWonB: state.setsWon.B,
    outcomeType: (match.outcome?.type ?? null) as MatchRow["outcomeType"],
    // A corrected result stays usable but is flagged, the same way the public match page marks it.
    corrected: match.history.some((h) => h.kind === "edit" || h.kind === "insert" || h.kind === "delete"),
    createdAt: match.createdAt,
    startedAt: match.startedAt ?? null,
    closedAt: match.closedAt ?? null,
  };

  return { match: matchRow, sides, points, players };
}
