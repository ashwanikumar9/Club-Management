/**
 * Export of tournament and player data (requirement B7).
 *
 * This is the cheapest credibility signal the product has. A federation deciding whether to use it,
 * or anyone evaluating the archive, asks for the data; being able to hand over a clean CSV and a
 * documented JSON endpoint answers the question in a way a screenshot cannot.
 *
 * Contacts never appear in an export, for the same reason they never appear in a share card: an
 * export is a file that gets emailed on.
 */
import type { Career } from "../ledger/career";
import type { LedgerRows } from "../ledger/projection";

/** RFC 4180 quoting: wrap when the value contains a comma, quote or newline, and double the quotes. */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = Array.isArray(value) ? value.join(" | ") : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function toCsv(headers: string[], rows: unknown[][]): string {
  return [headers.join(","), ...rows.map((row) => row.map(csvCell).join(","))].join("\n");
}

export const MATCH_CSV_HEADERS = [
  "match_id",
  "sport",
  "format",
  "tier",
  "tournament_id",
  "tournament_label",
  "closed_at",
  "side_a",
  "side_b",
  "sets_a",
  "sets_b",
  "points_a",
  "points_b",
  "winner",
  "outcome",
  "corrected",
];

/** One row per match: the shape someone opens in Excel to check the archive is real. */
export function matchesCsv(rowsList: LedgerRows[]): string {
  const rows = rowsList.map((rows) => {
    const a = rows.sides.find((s) => s.side === "A");
    const b = rows.sides.find((s) => s.side === "B");
    const m = rows.match;
    return [
      m.matchId,
      m.sport,
      m.format,
      (m as { tier?: string }).tier ?? "casual",
      m.tournamentId,
      m.tournamentLabel,
      m.closedAt,
      a?.name,
      b?.name,
      m.setsWonA,
      m.setsWonB,
      a?.pointsFor ?? 0,
      b?.pointsFor ?? 0,
      m.winnerSide ? (m.winnerSide === "A" ? a?.name : b?.name) : "",
      m.outcomeType ?? "",
      m.corrected,
    ];
  });
  return toCsv(MATCH_CSV_HEADERS, rows);
}

export const POINT_CSV_HEADERS = [
  "match_id",
  "event_id",
  "ordinal",
  "set_index",
  "side",
  "points",
  "score_a",
  "score_b",
  "action_key",
  "action_credit",
  "actor_name",
];

/** Point-by-point, which is the part no other source of Indian grassroots data has. */
export function pointsCsv(rowsList: LedgerRows[]): string {
  const rows = rowsList.flatMap((rows) =>
    rows.points.map((p) => [
      p.matchId,
      p.eventId,
      p.ordinal,
      p.setIndex,
      p.side,
      p.points,
      p.scoreA,
      p.scoreB,
      p.actionKey ?? "",
      p.actionCredit ?? "",
      p.actorName ?? "",
    ]),
  );
  return toCsv(POINT_CSV_HEADERS, rows);
}

export interface ExportEnvelope<T> {
  /** Bumped when the shape changes, so a consumer can tell which contract it is reading. */
  version: 1;
  generatedAt: string;
  count: number;
  data: T;
}

export function envelope<T>(data: T, count: number, now = new Date()): ExportEnvelope<T> {
  return { version: 1, generatedAt: now.toISOString(), count, data };
}

export interface PublicCareer {
  cardId: string;
  played: number;
  won: number;
  lost: number;
  winRate: number;
  form: string[];
  pointsFor: number;
  pointsAgainst: number;
  bySport: Record<string, { played: number; won: number }>;
}

/**
 * A career as JSON.
 *
 * Built field by field rather than by spreading the Career, so that adding something private to the
 * internal type never silently publishes it. `headToHead` is a function and is dropped here.
 */
export function careerJson(career: Career): PublicCareer {
  return {
    cardId: career.cardId,
    played: career.played,
    won: career.won,
    lost: career.lost,
    winRate: Number(career.winRate.toFixed(4)),
    form: [...career.form],
    pointsFor: career.pointsFor,
    pointsAgainst: career.pointsAgainst,
    bySport: Object.fromEntries(
      Object.entries(career.bySport).map(([sport, split]) => [sport, { played: split.played, won: split.won }]),
    ),
  };
}
