import type { Officials } from "../officials";
import type { TieBreak } from "../match/tiebreak";

/**
 * Cricket, stored the way it is scored: one record per ball, and nothing else.
 *
 * Everything a scorecard shows — a batter's strike rate, a bowler's economy, the fall of wickets,
 * who was on strike — is worked out from the ball log. None of it is stored, because a stored
 * total and a stored ball list disagree the moment anybody undoes anything, and at a ground
 * somebody undoes something every over.
 */

export type CricketSide = "A" | "B";

export const otherSide = (s: CricketSide): CricketSide => (s === "A" ? "B" : "A");

export interface CricketPlayer {
  id: string;
  name: string;
  jersey?: string;
  /** Their player card. A mobile number is never kept here: a match can be read by anybody. */
  cardId?: string;
  /** Marked by the scorer; shown on the card and the team sheet. */
  captain?: boolean;
  keeper?: boolean;
}

export interface CricketSideState {
  name: string;
  players: CricketPlayer[];
}

/**
 * How this match is played.
 *
 * The defaults are a twenty-over club game. Everything here changes between a school fifty-over
 * match, a tape-ball tournament and a ten-over corporate event, and all three are scored on the
 * same app, so none of it is hard-coded in the engine.
 */
export interface CricketRules {
  oversPerInnings: number;
  playersPerSide: number;
  ballsPerOver: number;
  /** 0 means no limit, which is how most social cricket is played. */
  maxOversPerBowler: number;
  /** Runs the fielding side concedes for a wide, before anything run off it. */
  wideRuns: number;
  noBallRuns: number;
  /** A no-ball is followed by a free hit, on which only a run-out can dismiss the batter. */
  freeHitAfterNoBall: boolean;
  /**
   * The last batter carries on alone.
   *
   * Gully and tape-ball cricket play this way: when ten are out the eleventh bats on, scoring only
   * in even numbers so they keep the strike. Without it the innings ends at the last wicket.
   */
  lastManStands: boolean;
  /** Fielding restrictions for the first N overs. Shown, never enforced. */
  powerplayOvers: number;
}

/** How a batter was out. The ones the bowler takes credit for are listed in BOWLER_WICKETS. */
export type DismissalKind =
  | "bowled"
  | "caught"
  | "lbw"
  | "run_out"
  | "stumped"
  | "hit_wicket"
  | "retired_out"
  | "obstructing"
  | "timed_out"
  | "hit_twice";

export interface Dismissal {
  how: DismissalKind;
  /** Who was out. Usually the striker, but a run-out can take the non-striker. */
  playerId?: string;
  /** The catcher, the fielder who threw, or the keeper who stumped. */
  fielderId?: string;
}

export type ExtraKind = "wide" | "no_ball" | "bye" | "leg_bye";

/**
 * One delivery.
 *
 * `batRuns` is what came off the bat, and is zero on a wide, a bye or a leg-bye — those runs go in
 * `extraRuns`, which is what was run *in addition to* the automatic penalty for a wide or a
 * no-ball. So a wide that went to the boundary is `{ extra: "wide", extraRuns: 4 }` and costs
 * five; a no-ball hit for six is `{ extra: "no_ball", batRuns: 6 }` and costs seven.
 */
export interface CricketBall {
  id: string;
  kind: "ball";
  order: number;
  by: string;
  at: string;
  innings: number;
  batRuns: number;
  extra?: ExtraKind;
  extraRuns: number;
  wicket?: Dismissal;
  /** Set by the scorer when a boundary was hit along the ground or over the rope. */
  boundary?: "four" | "six";
}

/** Who is batting, at the start of an innings and after each wicket. */
export interface BattersEvent {
  id: string;
  kind: "batters";
  order: number;
  by: string;
  at: string;
  innings: number;
  strikerId: string;
  nonStrikerId?: string;
}

/** Who bowls the next over. Recorded before the over, the way a scorebook does it. */
export interface BowlerEvent {
  id: string;
  kind: "bowler";
  order: number;
  by: string;
  at: string;
  innings: number;
  bowlerId: string;
}

/** A batter who walks off without being dismissed, and may come back. */
export interface RetireEvent {
  id: string;
  kind: "retire";
  order: number;
  by: string;
  at: string;
  innings: number;
  playerId: string;
  /** Retired out cannot return; retired hurt can. */
  out: boolean;
}

/** Penalty runs awarded by the umpire, which belong to a side rather than to a batter. */
export interface PenaltyEvent {
  id: string;
  kind: "penalty";
  order: number;
  by: string;
  at: string;
  innings: number;
  side: CricketSide;
  runs: number;
  note?: string;
}

/** The innings is over: overs bowled, all out, target passed, or the captain declared. */
export interface InningsEndEvent {
  id: string;
  kind: "innings_end";
  order: number;
  by: string;
  at: string;
  innings: number;
  reason: "overs" | "all_out" | "target" | "declared" | "stopped";
}

/** Undo. The event stays in the log and the one it names is skipped, so nothing is ever lost. */
export interface CricketUndo {
  id: string;
  kind: "undo";
  order: number;
  by: string;
  at: string;
  targetId: string;
}

export type CricketEvent =
  | CricketBall
  | BattersEvent
  | BowlerEvent
  | RetireEvent
  | PenaltyEvent
  | InningsEndEvent
  | CricketUndo;

export interface CricketToss {
  wonBy: CricketSide;
  /** What they chose with it. */
  chose: "bat" | "bowl";
}

export interface CricketMatch {
  id: string;
  version: number;
  sport: "cricket";
  title: string;
  venue: string;
  livestreamUrl: string;
  status: "scheduled" | "live" | "closed";
  /** Nobody closed it: nothing changed for an hour. See match/autoclose.ts. */
  autoClosed?: true;
  createdAt: string;
  updatedAt: string;
  organiser: string;
  scorers: string[];
  rules: CricketRules;
  sides: Record<CricketSide, CricketSideState>;
  /** Which side batted first. Set at the toss, and the whole match reads from it. */
  battingFirst?: CricketSide;
  toss?: CricketToss;
  officials?: Officials;
  schedule?: { date?: string; time?: string; court?: string };
  tournament?: { id: string; fixtureId: string; label: string };
  /** Who goes through when a knockout match finishes level. The score itself stays a draw. */
  tieBreak?: TieBreak;
  /** Which tournament entry each side is, so a result finds its way into the table. */
  entryIds?: Partial<Record<CricketSide, string>>;
  /** 1 or 2; a super over is innings 3 and 4. */
  innings: number;
  events: CricketEvent[];
  /** Filled in when the match is closed without being played out. */
  outcome?: { type: "no_result" | "forfeit" | "abandoned"; winner?: CricketSide; note?: string };
}

/** Dismissals the bowler takes the wicket for. Everything else is the fielding side's. */
export const BOWLER_WICKETS: DismissalKind[] = ["bowled", "caught", "lbw", "stumped", "hit_wicket"];

/** How each dismissal reads on a scorecard. */
export const DISMISSAL_LABEL: Record<DismissalKind, string> = {
  bowled: "b",
  caught: "c",
  lbw: "lbw",
  run_out: "run out",
  stumped: "st",
  hit_wicket: "hit wicket",
  retired_out: "retired out",
  obstructing: "obstructing the field",
  timed_out: "timed out",
  hit_twice: "hit the ball twice",
};

/** The words a scorer taps. */
export const DISMISSAL_NAME: Record<DismissalKind, string> = {
  bowled: "Bowled",
  caught: "Caught",
  lbw: "LBW",
  run_out: "Run out",
  stumped: "Stumped",
  hit_wicket: "Hit wicket",
  retired_out: "Retired out",
  obstructing: "Obstructing the field",
  timed_out: "Timed out",
  hit_twice: "Hit the ball twice",
};

export const EXTRA_NAME: Record<ExtraKind, string> = {
  wide: "Wide",
  no_ball: "No ball",
  bye: "Bye",
  leg_bye: "Leg bye",
};
