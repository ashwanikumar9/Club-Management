/**
 * Fixtures for the specification suite.
 *
 * These build real matches through the real mutation functions in `src/lib/rally`, so a spec test is
 * never asserting against a hand-written shape that has drifted from the app. Only the module under
 * test in each spec file is hypothetical; everything here already exists and is covered by the green
 * suite.
 */
import { addPoint, closeMatch, createMatch, setToss, startMatch } from "../src/lib/rally/mutations";
import { SPORTS } from "../src/lib/rally/sports";
import type { Match, SideKey, SportKey } from "../src/lib/rally/types";

export const ORGANISER = "+919876543210";
export const SCORER = "+919000000001";

export interface MatchOptions {
  sport?: SportKey;
  format?: Match["format"];
  sideA?: { name: string; cardId?: string };
  sideB?: { name: string; cardId?: string };
}

/** A live badminton singles match with the toss recorded, ready to be scored. */
export function liveMatch(options: MatchOptions = {}): Match {
  const sport = options.sport ?? "badminton";
  const a = options.sideA ?? { name: "Riya" };
  const b = options.sideB ?? { name: "Karan" };
  const match = createMatch({
    sport,
    title: "Spec fixture",
    venue: "Court 1",
    livestreamUrl: "",
    format: options.format ?? "singles",
    rules: SPORTS[sport].rules,
    sides: {
      A: { name: a.name, players: [{ name: a.name, cardId: a.cardId }] },
      B: { name: b.name, players: [{ name: b.name, cardId: b.cardId }] },
    },
    organiser: ORGANISER,
    scorers: [SCORER],
  });
  const started = startMatch(match, ORGANISER);
  return setToss(started, ORGANISER, { winner: "A", choice: "serve", firstServer: "A", left: "A" });
}

/** Scores `points` rallies for `side` in sequence. */
export function score(match: Match, side: SideKey, points: number, by = ORGANISER): Match {
  let next = match;
  for (let i = 0; i < points; i += 1) next = addPoint(next, side, by).match;
  return next;
}

/**
 * A closed badminton match won 2-0 by side A (21-0, 21-0). Deliberately lopsided so that assertions on
 * totals are unambiguous: 42 points for A, 0 for B, 42 point events in the log.
 */
export function closedMatch(options: MatchOptions = {}): Match {
  let match = liveMatch(options);
  match = score(match, "A", 21);
  match = score(match, "A", 21);
  return closeMatch(match, ORGANISER);
}
