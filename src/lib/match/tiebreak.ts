/**
 * Who goes through when a knockout match finishes level.
 *
 * A level score is a result: it goes on both players' records and into a table as a draw, and none of
 * that changes here. But a bracket needs somebody in the next round, so a knockout match also records
 * who that is and how it was settled. Without it a tied semi-final left the final empty for good.
 */
import { MutationError } from "../errors/mutation";
import type { AnySport } from "../sports";

export interface TieBreak {
  winner: "A" | "B";
  /** "Golden raid", "Super over", "Toss". Shown with the result. */
  how: string;
  by: string;
  at: string;
}

/** The ways each sport settles a level match, the usual one first. */
export const TIEBREAK_WAYS: Partial<Record<AnySport, string[]>> = {
  kabaddi: ["Tie-break raids", "Golden raid", "Extra time", "Toss"],
  kho_kho: ["Minimum chase", "Extra innings", "Toss"],
  football: ["Penalties", "Replay", "Toss"],
  cricket: ["Super over", "Boundary count", "Toss"],
};

interface Settleable {
  organiser: string;
  scorers: (string | { user: string })[];
  tieBreak?: TieBreak;
}

/** Records who goes through, or clears it when passed null. Returns a message when it is refused. */
export function withTieBreak<T extends Settleable>(match: T, by: string, choice: { winner: "A" | "B"; how: string } | null): T {
  const allowed = match.organiser === by || match.scorers.some((s) => (typeof s === "string" ? s : s.user) === by);
  if (!allowed) throw new MutationError("Only the organiser or a scorer of this match can say who goes through.");
  if (!choice) return { ...match, tieBreak: undefined };
  return { ...match, tieBreak: { ...choice, by, at: new Date().toISOString() } };
}
