/**
 * Result integrity (requirement B6).
 *
 * The moment a player profile carries weight, someone inflates it: matches that were never played,
 * scorelines that never happened. A federation's first question about this data will be which of it
 * can be trusted, and without an answer every number is equally worthless — including the true ones.
 *
 * Three tiers, decided by where a match was played and by whom, never by the match claiming it:
 *   official  a tournament run as an official competition by a verified organiser
 *   club      a real tournament or tie, but not an official competition
 *   casual    a standalone match anyone can create
 */
import type { Match } from "../rally/types";
import type { LedgerRows } from "../ledger/projection";

export type Tier = "official" | "club" | "casual";

/** The tournament context a match was played in, as the read model holds it. */
export interface TournamentContext {
  id: string;
  official?: boolean;
  verifiedOrganiser?: boolean;
}

const RANK: Record<Tier, number> = { casual: 0, club: 1, official: 2 };

/**
 * The tier of a match.
 *
 * A match is never trusted above its tournament. A document can carry any field it likes — it is
 * written by the client — so a `tier` on the match itself is treated as a claim, not a fact, and the
 * tournament has the final say.
 */
export function matchTier(match: Match, tournament?: TournamentContext): Tier {
  if (!match.tournament && !match.tie) return "casual";
  if (!tournament) return "casual";
  if (tournament.official && tournament.verifiedOrganiser) return "official";
  return "club";
}

/**
 * Whether a result can be quoted as a competitive fact.
 *
 * A walkover counts: nobody played, but the outcome is real and the points table already treats it as
 * a win. A no-result does not: the match was abandoned and nothing was decided. A live match does not,
 * because it has not finished.
 *
 * A match corrected after close stays verified. Organisers do fix genuine scoring mistakes, and
 * refusing to trust corrections would push them towards leaving errors in place. The correction is
 * flagged instead, which is what the public match page already does.
 */
export function isVerified(match: Match, tournament?: TournamentContext): boolean {
  if (match.status !== "closed") return false;
  if (match.outcome?.type === "no_result") return false;
  return matchTier(match, tournament) === "official";
}

/** A predicate admitting rows at or above `tier`, for passing to careerFromRows. */
export function careerFilter(tier: Tier): (rows: LedgerRows) => boolean {
  const floor = RANK[tier];
  return (rows) => {
    const rowTier = ((rows.match as { tier?: Tier }).tier ?? "casual") as Tier;
    return RANK[rowTier] >= floor;
  };
}
