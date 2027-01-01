import type { CricketRules } from "./types";

/**
 * Formats a club scorer actually meets.
 *
 * Twenty overs is the default because it is what most local cricket is, but a school fifty-over
 * match, a tape-ball tournament and a ten-over corporate game are all scored on the same app, and
 * each differs in more than the number of overs: the tape-ball game has no bowling limit and often
 * lets the last batter carry on alone.
 */
export const CRICKET_RULES: CricketRules = {
  oversPerInnings: 20,
  playersPerSide: 11,
  ballsPerOver: 6,
  maxOversPerBowler: 4,
  wideRuns: 1,
  noBallRuns: 1,
  freeHitAfterNoBall: true,
  lastManStands: false,
  powerplayOvers: 6,
};

export interface CricketPreset {
  key: string;
  name: string;
  hint: string;
  rules: CricketRules;
}

export const CRICKET_PRESETS: CricketPreset[] = [
  {
    key: "t20",
    name: "Twenty over",
    hint: "20 overs · 11 a side · 4 overs a bowler · free hit",
    rules: CRICKET_RULES,
  },
  {
    key: "odi",
    name: "Fifty over",
    hint: "50 overs · 11 a side · 10 overs a bowler",
    rules: { ...CRICKET_RULES, oversPerInnings: 50, maxOversPerBowler: 10, powerplayOvers: 10 },
  },
  {
    key: "t10",
    name: "Ten over",
    hint: "10 overs · 11 a side · 2 overs a bowler",
    rules: { ...CRICKET_RULES, oversPerInnings: 10, maxOversPerBowler: 2, powerplayOvers: 3 },
  },
  {
    key: "eight_a_side",
    name: "Eight a side",
    hint: "12 overs · 8 a side · 3 overs a bowler",
    rules: {
      ...CRICKET_RULES,
      oversPerInnings: 12,
      playersPerSide: 8,
      maxOversPerBowler: 3,
      powerplayOvers: 3,
    },
  },
  {
    key: "tape_ball",
    name: "Tape ball / gully",
    hint: "8 overs · 6 a side · no bowling limit · last man stands",
    rules: {
      ...CRICKET_RULES,
      oversPerInnings: 8,
      playersPerSide: 6,
      maxOversPerBowler: 0,
      freeHitAfterNoBall: false,
      lastManStands: true,
      powerplayOvers: 0,
    },
  },
  {
    key: "the_hundred",
    name: "Hundred ball",
    hint: "100 balls · five-ball overs · 20 balls a bowler",
    rules: {
      ...CRICKET_RULES,
      oversPerInnings: 20,
      ballsPerOver: 5,
      maxOversPerBowler: 4,
      powerplayOvers: 5,
    },
  },
];

/** Total legal deliveries in a full innings. */
export const ballsInInnings = (r: CricketRules) => r.oversPerInnings * r.ballsPerOver;

/** "14.3" — overs bowled, in cricket's own notation rather than as a decimal. */
export function formatOvers(legalBalls: number, ballsPerOver: number): string {
  const overs = Math.floor(legalBalls / ballsPerOver);
  const balls = legalBalls % ballsPerOver;
  return balls === 0 ? `${overs}` : `${overs}.${balls}`;
}

/** Runs per over, to two places, or an em dash before a ball has been bowled. */
export function runRate(runs: number, legalBalls: number, ballsPerOver: number): string {
  if (legalBalls === 0) return "—";
  return ((runs / legalBalls) * ballsPerOver).toFixed(2);
}

/** The format in a sentence, for the Info tab and the match card. */
export function describeCricketRules(r: CricketRules): string {
  const parts = [
    `${r.oversPerInnings} over${r.oversPerInnings === 1 ? "" : "s"}`,
    `${r.playersPerSide} a side`,
    r.maxOversPerBowler > 0 ? `${r.maxOversPerBowler} over${r.maxOversPerBowler === 1 ? "" : "s"} a bowler` : "no bowling limit",
  ];
  if (r.ballsPerOver !== 6) parts.push(`${r.ballsPerOver}-ball overs`);
  if (r.freeHitAfterNoBall) parts.push("free hit");
  if (r.lastManStands) parts.push("last man stands");
  return parts.join(" · ");
}

/**
 * The rules after one of them is changed, with the ones that depend on it kept possible.
 *
 * Cutting a twenty-over match to two overs used to leave a six-over powerplay and four overs a bowler
 * behind, and the form then refused a rule nobody had touched. Shortening an innings shortens what
 * sits inside it.
 */
export function fitCricketRules(r: CricketRules): CricketRules {
  const overs = r.oversPerInnings;
  if (!Number.isFinite(overs) || overs < 1) return r;
  return {
    ...r,
    powerplayOvers: Math.min(r.powerplayOvers, overs),
    maxOversPerBowler: Math.min(r.maxOversPerBowler, overs),
  };
}

/** What a scorer may set by hand, with the bounds that keep a match scoreable. */
export function validateCricketRules(r: CricketRules): string | null {
  if (r.oversPerInnings < 1 || r.oversPerInnings > 100) return "Overs must be between 1 and 100.";
  if (r.playersPerSide < 2 || r.playersPerSide > 15) return "A side must have between 2 and 15 players.";
  if (r.ballsPerOver < 1 || r.ballsPerOver > 12) return "An over must have between 1 and 12 balls.";
  if (r.maxOversPerBowler < 0 || r.maxOversPerBowler > r.oversPerInnings) {
    return `A bowler cannot bowl more than the ${r.oversPerInnings} overs in the innings.`;
  }
  if (r.wideRuns < 0 || r.wideRuns > 5) return "A wide must cost between 0 and 5 runs.";
  if (r.noBallRuns < 0 || r.noBallRuns > 5) return "A no ball must cost between 0 and 5 runs.";
  if (r.powerplayOvers < 0 || r.powerplayOvers > r.oversPerInnings) {
    return "The powerplay cannot be longer than the innings.";
  }
  return null;
}
