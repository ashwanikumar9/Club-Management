/**
 * A player's record split by level and sport, in the shape a reader expects.
 *
 * Modelled on how cricket statistics are presented: one row per format, never a single blended
 * total, because a blended total hides the thing the reader is actually judging. Here the split is
 * by competition level, plus an "all" row for completeness.
 *
 * Every number comes from projected rows. Nothing on this card is editable, which is the whole point
 * of showing it this way.
 */
import type { EventLevel } from "../integrity/levels";
import { LEVELS, rankOf } from "../integrity/levels";
import type { AnySport } from "../sports";
import type { FormResult } from "./career";
import type { LedgerRows } from "./projection";

export interface RecordRow {
  level: EventLevel | "all";
  sport: AnySport | "all";
  played: number;
  won: number;
  lost: number;
  /** Matches that finished level. Kabaddi allows a tie outside knockouts. */
  drawn: number;
  winRate: number;
  setsWon: number;
  setsLost: number;
  pointsFor: number;
  pointsAgainst: number;
  titles: number;
  /** Most recent first, at most five. */
  form: FormResult[];
}

export interface PlayerRecord {
  cardId: string;
  /** One row per level that has any matches, highest level first, plus an "all" row last. */
  byLevel: RecordRow[];
  /** One row per sport played, for the per-sport breakdown. */
  bySport: RecordRow[];
  /** Levels the player has a verified record at, highest first. */
  verifiedLevels: EventLevel[];
}

export type LevelResolver = (rows: LedgerRows) => EventLevel;

/** Titles are counted from the tournament label, which is where a final is named. */
const isTitle = (rows: LedgerRows, won: boolean): boolean =>
  won && /final/i.test(rows.match.tournamentLabel ?? "") && !/semi|quarter|third/i.test(rows.match.tournamentLabel ?? "");

function emptyRow(level: RecordRow["level"], sport: RecordRow["sport"]): RecordRow {
  return {
    level,
    sport,
    played: 0,
    won: 0,
    lost: 0,
    drawn: 0,
    winRate: 0,
    setsWon: 0,
    setsLost: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    titles: 0,
    form: [],
  };
}

function finish(row: RecordRow): RecordRow {
  // A drawn match is not a defeat. Kabaddi allows a tie outside knockouts, and counting one as a
  // loss would quietly understate every kabaddi player's record.
  return { ...row, lost: row.played - row.won - row.drawn, winRate: row.played === 0 ? 0 : row.won / row.played };
}

/** Most recent first; ties fall back to input order so the result is never clock-dependent. */
function ordered<T extends { rows: LedgerRows }>(list: T[]): T[] {
  return list
    .map((value, index) => ({ value, index }))
    .sort((a, b) => {
      const at = a.value.rows.match.closedAt ?? "";
      const bt = b.value.rows.match.closedAt ?? "";
      if (at !== bt) {
        if (!at) return 1;
        if (!bt) return -1;
        return at < bt ? 1 : -1;
      }
      return b.index - a.index;
    })
    .map((e) => e.value);
}

export function playerRecord(rowsList: LedgerRows[], cardId: string, levelOf: LevelResolver): PlayerRecord {
  const mine = rowsList
    .filter((rows) => rows.match.outcomeType !== "no_result")
    .map((rows) => ({ rows, side: rows.sides.find((s) => s.cardIds.includes(cardId)) }))
    .filter((e): e is { rows: LedgerRows; side: NonNullable<typeof e.side> } => !!e.side)
    .map((e) => ({
      rows: e.rows,
      side: e.side,
      level: levelOf(e.rows),
      won: e.side.won,
      drawn: !e.rows.match.winnerSide,
    }));

  const accumulate = (row: RecordRow, entry: (typeof mine)[number]): RecordRow => {
    row.played += 1;
    if (entry.won) row.won += 1;
    else if (entry.drawn) row.drawn += 1;
    row.setsWon += entry.side.setsWon;
    row.setsLost += entry.rows.sides.find((s) => s.side !== entry.side.side)?.setsWon ?? 0;
    row.pointsFor += entry.side.pointsFor;
    row.pointsAgainst += entry.side.pointsAgainst;
    if (isTitle(entry.rows, entry.won)) row.titles += 1;
    return row;
  };

  const levelRows = new Map<EventLevel, RecordRow>();
  const sportRows = new Map<AnySport, RecordRow>();
  const all = emptyRow("all", "all");

  for (const entry of mine) {
    accumulate(levelRows.get(entry.level) ?? levelRows.set(entry.level, emptyRow(entry.level, "all")).get(entry.level)!, entry);
    const sport = entry.rows.match.sport;
    accumulate(sportRows.get(sport) ?? sportRows.set(sport, emptyRow("all", sport)).get(sport)!, entry);
    accumulate(all, entry);
  }

  const formFor = (predicate: (e: (typeof mine)[number]) => boolean) =>
    ordered(mine.filter(predicate).map((e) => ({ rows: e.rows, won: e.won, drawn: e.drawn })))
      .slice(0, 5)
      .map((e): FormResult => (e.won ? "W" : e.drawn ? "D" : "L"));

  const byLevel = [...levelRows.values()]
    .map((row) => finish({ ...row, form: formFor((e) => e.level === row.level) }))
    .sort((a, b) => rankOf(b.level as EventLevel) - rankOf(a.level as EventLevel));

  const bySport = [...sportRows.values()].map((row) =>
    finish({ ...row, form: formFor((e) => e.rows.match.sport === row.sport) }),
  );

  return {
    cardId,
    byLevel: [...byLevel, finish({ ...all, form: formFor(() => true) })],
    bySport,
    verifiedLevels: LEVELS.filter((l) => l !== "club" && levelRows.has(l)).reverse(),
  };
}
