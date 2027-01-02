import type { TakeoverRequest } from "../rally/types";
import type { Officials } from "../officials";
/**
 * Football: the fourth scoring family, and the first where the clock counts up.
 *
 * The other three sports in this app all answer "who scored" repeatedly. Football barely scores at
 * all — a match averages under three goals — so almost everything interesting is somewhere else:
 * who set it up, who was booked, who came off, who was on the pitch when it happened. A scorer who
 * can only record goals produces a result; a scorer who records those produces a player card.
 *
 * Three things here are deliberately unlike the other sports:
 *
 *   - The clock counts up and keeps going past the period length, because that is what stoppage time
 *     is. A countdown that hits zero and stops cannot express "45+3".
 *   - A draw is an ordinary result, not an edge case. That is why the tournament table needed a
 *     points value for a draw before this sport could exist at all.
 *   - A sending-off for two yellows is derived, never recorded. A scorer who books the same player
 *     twice should not also have to remember to record a red.
 *
 * Rules follow the IFA/FIFA Laws of the Game, with the numbers that vary by competition — period
 * length, substitutions allowed, whether extra time and penalties are played — as editable rules,
 * because youth and grassroots football changes all of them.
 */
import type { FootballClockEvent } from "./clock";
import type { TieBreak } from "../match/tiebreak";

export type FootballSide = "A" | "B";

/** How a goal was scored. A label for the feed and the player card, not a different point value. */
export type GoalKind = "open_play" | "header" | "free_kick" | "penalty" | "own_goal";

export const GOAL_KINDS: GoalKind[] = ["open_play", "header", "free_kick", "penalty", "own_goal"];

export const GOAL_LABEL: Record<GoalKind, string> = {
  open_play: "Open play",
  header: "Header",
  free_kick: "Free kick",
  penalty: "Penalty",
  own_goal: "Own goal",
};

export type CardColour = "yellow" | "red";

/**
 * A player action that is not a goal, a card or a substitution.
 *
 * What is here and what is not was decided by what one person can actually count while watching. A
 * football match contains eight hundred or more passes: a scorer who tried to tally them would miss
 * the goals, so there is no "pass" action. What there is instead is the **key pass** — the pass that
 * set up a shot — which is the statistic the professional game publishes for exactly this reason:
 * there are a handful a match and each one is a moment somebody noticed.
 *
 * The rest are the countable ones: shots and whether they were on target, saves, dribbles past an
 * opponent, fouls, corners and offsides. All optional — a scorer recording only goals still gets a
 * complete scoresheet, and these add detail rather than being required for one.
 */
export type ActionKind =
  /** A shot on target that did not score. A shot that scored is a goal. */
  | "shot_on"
  /** A shot off target or blocked. */
  | "shot_off"
  /** A goalkeeper save. */
  | "save"
  /** Beat an opponent with the ball. */
  | "dribble"
  /** The pass that set up a shot. Football's answer to counting passes. */
  | "key_pass"
  /** Conceded a foul. */
  | "foul"
  /** Won a corner. */
  | "corner"
  /** Caught offside. */
  | "offside";

export const ACTION_KINDS: ActionKind[] = [
  "shot_on",
  "shot_off",
  "save",
  "dribble",
  "key_pass",
  "foul",
  "corner",
  "offside",
];

export const ACTION_LABEL: Record<ActionKind, string> = {
  shot_on: "Shot on target",
  shot_off: "Shot off target",
  save: "Save",
  dribble: "Dribble",
  key_pass: "Key pass",
  foul: "Foul",
  corner: "Corner",
  offside: "Offside",
};

/** Short label for a crowded button grid. */
export const ACTION_SHORT: Record<ActionKind, string> = {
  shot_on: "Shot ✓",
  shot_off: "Shot ✗",
  save: "Save",
  dribble: "Dribble",
  key_pass: "Key pass",
  foul: "Foul",
  corner: "Corner",
  offside: "Offside",
};

/**
 * A period of play, 1-based across the match.
 *
 * Periods are numbered rather than named so the clock, the events and the commentary can all key off
 * one number: 1 and 2 are the halves, 3 and 4 extra time, and the shootout is its own period after
 * those. `periodKind` in ./rules.ts turns a number back into what it is.
 */
export type PeriodKind = "regular" | "extra" | "shootout";

export interface FootballRules {
  /** Players a side starts with, including the goalkeeper. */
  playersPerSide: number;
  /** Halves of normal time. */
  halves: number;
  /** Minutes in each half of normal time. */
  halfMinutes: number;
  /** Substitutions each side may make. */
  substitutions: number;
  /** Whether a level knockout match goes to extra time. */
  extraTime: boolean;
  /** Minutes in each half of extra time. */
  extraHalfMinutes: number;
  /** Whether a level match is settled by penalties. */
  penaltyShootout: boolean;
  /** Kicks each side takes in the shootout before it becomes sudden death. */
  shootoutKicks: number;
  /** Yellow cards in one match that add up to a sending-off. */
  yellowsForRed: number;
}

/** A goal. */
export interface Goal {
  id: string;
  order: number;
  /**
   * The side the goal counts for.
   *
   * For an own goal this is the side that benefits, not the side of the player who scored it. The
   * two come apart only here, which is exactly why it is worth saying: `side` is always "who is a
   * goal better off", and `scorerId` is always "who kicked it", on the other team when `ownGoal`.
   */
  side: FootballSide;
  /** How it was scored. Named `how` rather than `kind`, which the event union uses. */
  how: GoalKind;
  /** The player who kicked it, on the opposing side when this is an own goal. */
  scorerId?: string;
  /** The player who set it up. Never recorded for an own goal or a penalty. */
  assistId?: string;
  period: number;
  /** Clock reading within the period, in milliseconds. Drives the "45+2" in the feed. */
  atMs?: number;
  createdAt: string;
  createdBy: string;
  undoneAt?: string;
  undoneBy?: string;
  deletedAt?: string;
  note?: string;
}

/** A booking. A second yellow is still a yellow: the sending-off is derived, never recorded. */
export interface Card {
  id: string;
  order: number;
  side: FootballSide;
  playerId?: string;
  colour: CardColour;
  reason?: string;
  period: number;
  atMs?: number;
  createdAt: string;
  createdBy: string
  undoneAt?: string;
  undoneBy?: string;
  deletedAt?: string;
}

/** A substitution. */
export interface Substitution {
  id: string;
  order: number;
  side: FootballSide;
  /** Player coming off. */
  offId?: string;
  /** Player coming on. */
  onId?: string;
  period: number;
  atMs?: number;
  createdAt: string;
  createdBy: string;
  undoneAt?: string;
  undoneBy?: string;
  deletedAt?: string;
}

/** A player action that does not change the score. */
export interface PlayerAction {
  id: string;
  order: number;
  side: FootballSide;
  how: ActionKind;
  playerId?: string;
  period: number;
  atMs?: number;
  createdAt: string;
  createdBy: string;
  undoneAt?: string;
  undoneBy?: string;
  deletedAt?: string;
}

/** One kick of a penalty shootout. */
export interface ShootoutKick {
  id: string;
  order: number;
  side: FootballSide;
  playerId?: string;
  scored: boolean;
  createdAt: string;
  createdBy: string;
  undoneAt?: string;
  undoneBy?: string;
  deletedAt?: string;
}

export type FootballEvent =
  | ({ kind: "goal" } & Goal)
  | ({ kind: "card" } & Card)
  | ({ kind: "substitution" } & Substitution)
  | ({ kind: "action" } & PlayerAction)
  | ({ kind: "shootout" } & ShootoutKick);

export interface FootballPlayer {
  id: string;
  name: string;
  jersey?: string;
  cardId?: string;
  /** In the starting eleven. Everyone else is a substitute. */
  starting?: boolean;
  /** Goalkeeper, which is the only position the engine needs to know for clean sheets. */
  keeper?: boolean;
}

export interface FootballTeam {
  name: string;
  players: FootballPlayer[];
}

export interface FootballMatch {
  id: string;
  sport: "football";
  title: string;
  venue: string;
  livestreamUrl: string;
  rules: FootballRules;
  sides: Record<FootballSide, FootballTeam>;
  /** Side kicking off, from the toss. Recorded because the feed and the scoresheet both report it. */
  kickOff?: FootballSide;
  /**
   * Who ran the match and what the toss decided — shown on the match's Info tab and on a result
   * sheet. Separate from the field above, which records only what the toss produced.
   */
  officials?: Officials;
  tossWonBy?: FootballSide;
  tournament?: { id: string; fixtureId: string; label: string };
  /** Who goes through when a knockout match finishes level. The score itself stays a draw. */
  tieBreak?: TieBreak;
  entryIds?: Partial<Record<FootballSide, string>>;
  schedule?: { date?: string; time?: string; court?: string };
  organiser: string;
  scorers: { user: string; addedBy: string; addedAt: string }[];
  activeScorer?: string;
  /** Somebody waiting to take over from `activeScorer`. */
  takeoverRequest?: TakeoverRequest;
  status: "scheduled" | "live" | "closed";
  /** Nobody closed it: nothing changed for an hour. See match/autoclose.ts. */
  autoClosed?: true;
  /** Period in play, 1-based. */
  period: number;
  events: FootballEvent[];
  /** Clock start and pause stamps, kept apart from `events` so undo never steps over a pause. */
  clock?: FootballClockEvent[];
  history: { id: string; at: string; by: string; kind: string; summary: string }[];
  createdAt: string;
  startedAt?: string;
  closedAt?: string;
  closedBy?: string;
  outcome?: { type: "forfeit" | "no_result" | "abandoned"; winner?: FootballSide };
  version: number;
}
