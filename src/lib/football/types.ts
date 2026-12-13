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
  tournament?: { id: string; fixtureId: string; label: string };
  entryIds?: Partial<Record<FootballSide, string>>;
  schedule?: { date?: string; time?: string; court?: string };
  organiser: string;
  scorers: { user: string; addedBy: string; addedAt: string }[];
  activeScorer?: string;
  scorerCode?: string;
  status: "scheduled" | "live" | "closed";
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
