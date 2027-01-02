import type { TakeoverRequest } from "../rally/types";
import type { Officials } from "../officials";
/**
 * Kho-kho: a turn-based chase, and the third scoring family in this app.
 *
 * The rally family asks one question per point (who won it) and kabaddi asks several per raid. Kho-kho
 * asks neither. Here the sides do not score against each other at the same time at all: one side
 * chases for a fixed turn and scores for every runner it puts out, then the sides swap and the other
 * does the same. Nothing the defending side does adds to its own score except surviving, so the unit
 * of entry is an "out", and the turn — not the half — is the structure everything hangs from.
 *
 * Two rule families are in use and the app has to score both:
 *
 *   - KKFI / International Kho Kho Federation, which is what state, district, school and national
 *     championships play. Two innings of two turns, nine minutes a turn, nine on the field, one point
 *     per runner out. Runners enter in batches of three.
 *   - Ultimate Kho Kho, the professional league, which most spectators now recognise. Shorter turns,
 *     two points per out, and the Dream Run: a defending batch that survives long enough starts
 *     scoring for its own side.
 *
 * Rather than pick one, every number is a rule, and the presets in ./rules.ts place each family on
 * the same engine. That is also what a grassroots event needs: a school meet plays seven-minute turns
 * with seven on the field and no rulebook in the room.
 */
import type { KhoKhoClockEvent } from "./clock";
import type { TieBreak } from "../match/tiebreak";

export type KhoKhoSide = "A" | "B";

/**
 * How a runner went out.
 *
 * These are kept apart rather than collapsed into "out" because the league scores some of them
 * differently and because a pole dive is the moment the crowd remembers. A scorer who can only
 * record "out" cannot produce a highlight reel or an honest player card afterwards.
 */
export type OutKind =
  /** An ordinary tag by the active chaser. */
  | "touch"
  /** A tag made with a hand on the pole. */
  | "pole_dive"
  /** A tag made full-stretch in the air. */
  | "sky_dive"
  /** The runner put themselves out by leaving the field. */
  | "boundary"
  /** The runner gave themselves up. */
  | "self_out";

export const OUT_KINDS: OutKind[] = ["touch", "pole_dive", "sky_dive", "boundary", "self_out"];

export const OUT_LABEL: Record<OutKind, string> = {
  touch: "Running touch",
  pole_dive: "Pole dive",
  sky_dive: "Sky dive",
  boundary: "Out of bounds",
  self_out: "Self out",
};

export interface KhoKhoRules {
  /** Players from each side on the field. Nine under KKFI rules. */
  playersOnField: number;
  /** Innings in the match. Each innings is two turns, so each side chases once per innings. */
  innings: number;
  /** Minutes in one turn. */
  turnMinutes: number;
  /** Runners entering together. The next batch comes on once this one is out. */
  batchSize: number;
  /** Points to the chasing side for putting a runner out. */
  pointsPerOut: number;
  /** Extra points on top of `pointsPerOut` for a pole dive. */
  poleDiveBonus: number;
  /** Extra points on top of `pointsPerOut` for a sky dive. */
  skyDiveBonus: number;
  /** Whether a surviving batch scores for the defending side at all. */
  dreamRunEnabled: boolean;
  /** Seconds a batch must survive before its first Dream Run point. */
  dreamRunAfterSeconds: number;
  /** Seconds between Dream Run points after the first. */
  dreamRunEverySeconds: number;
  /** Points per Dream Run award. */
  dreamRunPoints: number;
  /**
   * Points the chasing side must have scored in a first-innings turn before its captain may end it.
   *
   * KKFI allows a declaration only after more than nine points in the first innings, and freely in
   * later innings. Zero means a turn may be ended at any time.
   */
  declareAfterPoints: number;
}

/** A runner put out by the chasing side. */
export interface KhoKhoOut {
  id: string;
  order: number;
  /** The side that was chasing, and therefore scored. */
  side: KhoKhoSide;
  /** How the runner went out. Named `how` rather than `kind`, which the event union uses. */
  how: OutKind;
  /** Chaser credited with the out, when the scorer named one. */
  chaserId?: string;
  /** Runner who went out, when the scorer named one. */
  runnerId?: string;
  /** Turn, 1-based across the whole match. */
  turn: number;
  /**
   * Clock reading inside the turn when it happened, in milliseconds.
   *
   * Stored because a batch's survival time — the thing a Dream Run is awarded for — is the gap
   * between one batch going out and the next, and there is nothing else to measure it from once the
   * match is over. It is a reading, not a rule: the score never depends on it.
   */
  atMs?: number;
  createdAt: string;
  createdBy: string;
  undoneAt?: string;
  undoneBy?: string;
  deletedAt?: string;
  note?: string;
}

/** A Dream Run: points to the defending side for a batch that survived. */
export interface KhoKhoDreamRun {
  id: string;
  order: number;
  /** The defending side, which is the side receiving the points. */
  side: KhoKhoSide;
  points: number;
  /** Batch on the field, 1-based within the turn. */
  batch: number;
  /** How long the batch had survived when it was awarded, in milliseconds. */
  survivedMs?: number;
  /** Runners on the field for it, when the scorer named them. */
  runnerIds?: string[];
  turn: number;
  createdAt: string;
  createdBy: string;
  undoneAt?: string;
  undoneBy?: string;
  deletedAt?: string;
}

/** A point awarded outside play: a foul, a card, an official's penalty. */
export interface KhoKhoTechnical {
  id: string;
  order: number;
  /** The side receiving the points. */
  side: KhoKhoSide;
  points: number;
  reason: string;
  turn: number;
  createdAt: string;
  createdBy: string;
  undoneAt?: string;
  undoneBy?: string;
  deletedAt?: string;
}

export type KhoKhoEvent =
  | ({ kind: "out" } & KhoKhoOut)
  | ({ kind: "dream_run" } & KhoKhoDreamRun)
  | ({ kind: "technical" } & KhoKhoTechnical);

export interface KhoKhoPlayer {
  id: string;
  name: string;
  jersey?: string;
  cardId?: string;
}

export interface KhoKhoTeam {
  name: string;
  players: KhoKhoPlayer[];
}

export interface KhoKhoMatch {
  id: string;
  sport: "kho_kho";
  title: string;
  venue: string;
  livestreamUrl: string;
  rules: KhoKhoRules;
  sides: Record<KhoKhoSide, KhoKhoTeam>;
  /** Side chasing in turn 1, from the toss. It chases again in every odd-numbered turn. */
  firstChaser?: KhoKhoSide;
  /**
   * Who ran the match and what the toss decided — shown on the match's Info tab and on a result
   * sheet. Separate from the field above, which records only what the toss produced.
   */
  officials?: Officials;
  tossWonBy?: KhoKhoSide;
  /** The tournament fixture this match is played for, when it belongs to one. */
  tournament?: { id: string; fixtureId: string; label: string };
  /** Who goes through when a knockout match finishes level. The score itself stays a draw. */
  tieBreak?: TieBreak;
  /** Tournament entry on each side, so a points table can attribute the result. */
  entryIds?: Partial<Record<KhoKhoSide, string>>;
  schedule?: { date?: string; time?: string; court?: string };
  organiser: string;
  scorers: { user: string; addedBy: string; addedAt: string }[];
  activeScorer?: string;
  /** Somebody waiting to take over from `activeScorer`. */
  takeoverRequest?: TakeoverRequest;
  status: "scheduled" | "live" | "closed";
  /** Nobody closed it: nothing changed for an hour. See match/autoclose.ts. */
  autoClosed?: true;
  /** Turn in play, 1-based across the match. Turn 1 and 2 are innings 1, turns 3 and 4 innings 2. */
  turn: number;
  /** Turns the chasing captain ended early. Kept so the engine knows a short turn was deliberate. */
  declaredTurns?: number[];
  events: KhoKhoEvent[];
  /** Clock start and pause stamps, kept apart from `events` so undo never steps over a pause. */
  clock?: KhoKhoClockEvent[];
  history: { id: string; at: string; by: string; kind: string; summary: string }[];
  createdAt: string;
  startedAt?: string;
  closedAt?: string;
  closedBy?: string;
  outcome?: { type: "forfeit" | "no_result"; winner?: KhoKhoSide };
  version: number;
}
