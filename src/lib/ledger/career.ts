/**
 * Career aggregates from projected rows (requirements B3-B4).
 *
 * B3 moves this computation out of the browser: the existing `playerStats` takes the whole data
 * collection and recomputes from match documents, which is fine at ten matches and impossible at ten
 * thousand. Everything here works from projected rows alone, so the same logic can be pushed into SQL
 * later without changing what it means.
 *
 * B4 is the part that matters commercially: a career spans every organiser, season and tournament, and
 * that accumulated record is what makes a player's profile hard to walk away from.
 */
import type { LedgerRows } from "./projection";

/** D is a draw: kabaddi allows a tie outside knockouts. */
export type FormResult = "W" | "L" | "D";

export interface SportSplit {
  played: number;
  won: number;
}

export interface TournamentSplit {
  tournamentId: string | null;
  played: number;
  won: number;
}

export interface Career {
  cardId: string;
  played: number;
  won: number;
  lost: number;
  winRate: number;
  form: FormResult[];
  pointsFor: number;
  pointsAgainst: number;
  bySport: Record<string, SportSplit>;
  byTournament: TournamentSplit[];
  headToHead(opponentCardId: string): { played: number; won: number };
}

export interface CareerOptions {
  /** Keeps only rows this predicate admits, e.g. the integrity tier filter. */
  filter?: (rows: LedgerRows) => boolean;
}

/**
 * Most recent first, by close time.
 *
 * Ties are broken by position in the input, treating later entries as more recent. Two matches can
 * genuinely close within the same millisecond — a tournament where an organiser closes several
 * fixtures at once will do it — and without an explicit tiebreak the five most recent results come
 * back in an arbitrary order. Undated rows sort last so they never masquerade as current form.
 */
function orderMostRecent(rows: LedgerRows[]): LedgerRows[] {
  return rows
    .map((value, index) => ({ value, index }))
    .sort((a, b) => {
      const at = a.value.match.closedAt ?? "";
      const bt = b.value.match.closedAt ?? "";
      if (at !== bt) {
        if (!at) return 1;
        if (!bt) return -1;
        return at < bt ? 1 : -1;
      }
      return b.index - a.index;
    })
    .map((entry) => entry.value);
}

export function careerFromRows(rowsList: LedgerRows[], cardId: string, options: CareerOptions = {}): Career {
  const considered = options.filter ? rowsList.filter(options.filter) : rowsList;

  // A no-result match was abandoned: it is not a win, not a loss, and not a game played. Counting it
  // would quietly inflate every abandoned tournament's records.
  const mine = considered.filter(
    (rows) =>
      rows.match.outcomeType !== "no_result" &&
      rows.sides.some((side) => side.cardIds.includes(cardId)),
  );

  const sideOf = (rows: LedgerRows) => rows.sides.find((s) => s.cardIds.includes(cardId))!;

  let won = 0;
  let pointsFor = 0;
  let pointsAgainst = 0;
  const bySport: Record<string, SportSplit> = {};
  const tournaments = new Map<string | null, TournamentSplit>();

  for (const rows of mine) {
    const side = sideOf(rows);
    if (side.won) won += 1;
    pointsFor += side.pointsFor;
    pointsAgainst += side.pointsAgainst;

    const sport = (bySport[rows.match.sport] ??= { played: 0, won: 0 });
    sport.played += 1;
    if (side.won) sport.won += 1;

    const key = rows.match.tournamentId;
    const split = tournaments.get(key) ?? { tournamentId: key, played: 0, won: 0 };
    split.played += 1;
    if (side.won) split.won += 1;
    tournaments.set(key, split);
  }

  const played = mine.length;

  return {
    cardId,
    played,
    won,
    lost: played - won,
    winRate: played === 0 ? 0 : won / played,
    form: orderMostRecent(mine)
      .slice(0, 5)
      .map((rows): FormResult => (sideOf(rows).won ? "W" : rows.match.winnerSide ? "L" : "D")),
    pointsFor,
    pointsAgainst,
    bySport,
    byTournament: [...tournaments.values()],
    headToHead(opponentCardId: string) {
      const against = mine.filter((rows) =>
        rows.sides.some((s) => !s.cardIds.includes(cardId) && s.cardIds.includes(opponentCardId)),
      );
      return {
        played: against.length,
        won: against.filter((rows) => sideOf(rows).won).length,
      };
    },
  };
}
