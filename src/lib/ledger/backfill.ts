/**
 * Re-projecting the archive into the read model (requirement B2).
 *
 * The read model is derived, never authoritative, so this is designed to be run again and again:
 * after a schema change, after a merge, after fixing a projection bug. Running it twice must leave
 * the same result as running it once, which is why every write is an upsert keyed on ids the
 * documents already carry.
 *
 * The statements are returned rather than executed so the same code can be tested against PGlite and
 * run against the live project, and so a dry run can be read before anything is written.
 */
import type { Tier } from "../integrity/integrity";
import type { LedgerRows } from "./projection";

export interface Statement {
  text: string;
  values: unknown[];
}

export interface BackfillOptions {
  /** Tier for these matches, decided by the caller from the tournament context. */
  tier?: Tier;
}

/** The statements that write one match's rows. Ordered so foreign keys are satisfied. */
export function statementsFor(rows: LedgerRows, options: BackfillOptions = {}): Statement[] {
  const m = rows.match;
  const tier = options.tier ?? "casual";
  const out: Statement[] = [];

  out.push({
    text: `insert into public.fact_match (
        match_id, sport, format, status, title, venue, organiser, tournament_id, tournament_label,
        tie_id, winner_side, sets_won_a, sets_won_b, outcome_type, tier, corrected,
        created_at, started_at, closed_at, projected_at
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19, now())
      on conflict (match_id) do update set
        sport = excluded.sport, format = excluded.format, status = excluded.status,
        title = excluded.title, venue = excluded.venue, organiser = excluded.organiser,
        tournament_id = excluded.tournament_id, tournament_label = excluded.tournament_label,
        tie_id = excluded.tie_id, winner_side = excluded.winner_side,
        sets_won_a = excluded.sets_won_a, sets_won_b = excluded.sets_won_b,
        outcome_type = excluded.outcome_type, tier = excluded.tier, corrected = excluded.corrected,
        created_at = excluded.created_at, started_at = excluded.started_at,
        closed_at = excluded.closed_at, projected_at = now()`,
    values: [
      m.matchId, m.sport, m.format, m.status, m.title, m.venue, m.organiser, m.tournamentId,
      m.tournamentLabel, m.tieId, m.winnerSide, m.setsWonA, m.setsWonB, m.outcomeType, tier,
      m.corrected, m.createdAt, m.startedAt, m.closedAt,
    ],
  });

  // Rows are deleted before being rewritten because a correction can remove points, and an upsert
  // alone would leave the deleted ones behind.
  out.push({ text: `delete from public.fact_point where match_id = $1`, values: [m.matchId] });
  out.push({ text: `delete from public.fact_match_side where match_id = $1`, values: [m.matchId] });
  out.push({ text: `delete from public.fact_match_player where match_id = $1`, values: [m.matchId] });

  for (const side of rows.sides) {
    out.push({
      text: `insert into public.fact_match_side
        (match_id, side, name, entry_id, card_ids, player_names, won, points_for, points_against, sets_won)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      values: [
        side.matchId, side.side, side.name, side.entryId, side.cardIds, side.playerNames,
        side.won, side.pointsFor, side.pointsAgainst, side.setsWon,
      ],
    });
  }

  for (const point of rows.points) {
    out.push({
      text: `insert into public.fact_point
        (match_id, event_id, ordinal, set_index, side, points, score_a, score_b,
         action_key, action_credit, actor_card_id, actor_name, created_at, created_by)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
      values: [
        point.matchId, point.eventId, point.ordinal, point.setIndex, point.side, point.points,
        point.scoreA, point.scoreB, point.actionKey, point.actionCredit, point.actorCardId,
        point.actorName, point.createdAt, point.createdBy,
      ],
    });
  }

  for (const player of rows.players) {
    out.push({
      text: `insert into public.dim_player (card_id, name, last_seen_at) values ($1,$2, now())
        on conflict (card_id) do update set name = excluded.name, last_seen_at = now()`,
      values: [player.cardId, player.name],
    });
    out.push({
      text: `insert into public.fact_match_player (match_id, card_id, side) values ($1,$2,$3)
        on conflict (match_id, card_id) do update set side = excluded.side`,
      values: [player.matchId, player.cardId, player.side],
    });
  }

  return out;
}

export interface BackfillResult {
  matches: number;
  points: number;
  statements: number;
}

/** Runs the backfill with whatever can execute a parameterised statement. */
export async function backfill(
  rowsList: LedgerRows[],
  execute: (statement: Statement) => Promise<unknown>,
  options: BackfillOptions = {},
): Promise<BackfillResult> {
  let statements = 0;
  let points = 0;
  for (const rows of rowsList) {
    for (const statement of statementsFor(rows, options)) {
      await execute(statement);
      statements += 1;
    }
    points += rows.points.length;
  }
  return { matches: rowsList.length, points, statements };
}
