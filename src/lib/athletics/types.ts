import type { Officials } from "../officials";
import type { CombinedKey } from "./combined";

/**
 * Athletics: one document per event, not per match.
 *
 * Every other sport here is two sides scoring against each other. A 100 metres is not — it is N
 * athletes, each producing a mark, ranked against each other and against the clock. So athletics
 * gets its own document, its own collection, and deliberately does *not* project into the two-sided
 * ledger the team sports share (see `src/lib/athletics/career.ts` for why).
 *
 * Marks are an append-only log, as everywhere else in this app: a result is always derived, so an
 * undo can never leave a placing that disagrees with the attempts behind it.
 */

/**
 * What is being measured, which decides everything else: how a mark is entered, how it is written,
 * and which way "better" points.
 *
 *  - `track`     a time, lower is better. Sprints and hurdles carry a wind reading.
 *  - `road`      a time over a distance not run on a track; no wind, no lanes.
 *  - `horizontal` a distance, higher is better, over a fixed number of attempts: the jumps along
 *                the ground and every throw.
 *  - `vertical`  a height, cleared or not, with three attempts at each. Ranked by the bar, not by a
 *                number — which is why it needs countback rather than a simple sort.
 *  - `relay`     a time for a team rather than a person.
 *  - `combined`  a decathlon or heptathlon: several events scored to points.
 */
export type Discipline = "track" | "road" | "horizontal" | "vertical" | "relay" | "combined";

/** Lower is better for a clock, higher for a tape. */
export const lowerIsBetter = (d: Discipline) => d === "track" || d === "road" || d === "relay";

export interface Athlete {
  id: string;
  /** The number pinned to the vest. How an official calls an athlete, so it is not optional in practice. */
  bib: string;
  name: string;
  club?: string;
  /** Their player card. A mobile number is never kept here: an event can be read by anybody. */
  cardId?: string;
  /** For a relay: the names of the four, in running order. */
  legs?: string[];
}

/**
 * A round of the event: a heat, a semi-final, or the final. A small event has exactly one.
 *
 * Lanes belong to the round rather than the athlete, because an athlete in lane 4 of heat 1 may be
 * in lane 7 of the final, and recording the lane on the athlete would quietly overwrite the first.
 */
export interface Round {
  id: string;
  name: string;
  /** Heat 1 is 1. Used for ordering and for "Heat 2 of 3". */
  number: number;
  kind: "heat" | "semi" | "final" | "qualifying";
  /** athleteId → lane, for a track event. */
  lanes: Record<string, number>;
  /** Who is in this round. A heat holds some of the field; a final holds the qualifiers. */
  athleteIds: string[];
  status: "scheduled" | "live" | "closed";
  /** Reading in metres a second, positive with the athlete. Only legal to record on some events. */
  wind?: number;
  scheduledAt?: string;
}

/** How a performance ended, when it was not simply a mark. */
export type MarkStatus = "ok" | "dnf" | "dns" | "dq";

export const MARK_STATUS_NAME: Record<MarkStatus, string> = {
  ok: "Finished",
  dnf: "Did not finish",
  dns: "Did not start",
  dq: "Disqualified",
};

/** A finishing time, in milliseconds so a photo-finish thousandth survives. */
export interface TimeMark {
  id: string;
  kind: "time";
  order: number;
  by: string;
  at: string;
  roundId: string;
  athleteId: string;
  /** Null when they did not produce a time: a DNF has no clock reading. */
  ms: number | null;
  status: MarkStatus;
  /** Reaction time in milliseconds, from the blocks. Rarely available outside a big meet. */
  reactionMs?: number;
  /** The rule they were disqualified under, e.g. "TR 16.8 false start". */
  reason?: string;
}

/** One attempt in a horizontal event: a jump along the ground, or a throw. */
export interface AttemptMark {
  id: string;
  kind: "attempt";
  order: number;
  by: string;
  at: string;
  roundId: string;
  athleteId: string;
  /** 1 to the number of attempts the event allows. */
  attempt: number;
  /** Centimetres. Null for a foul or a pass, which have no measurement by definition. */
  cm: number | null;
  result: "mark" | "foul" | "pass";
  /** Metres a second, for the jumps along the ground. Throws have no wind reading. */
  wind?: number;
}

/**
 * One attempt at one height, in a vertical event.
 *
 * Three failures at the same height ends that athlete's competition, and a tie is broken by who
 * failed least — which is why every attempt is recorded rather than just the best height.
 */
export interface HeightMark {
  id: string;
  kind: "height";
  order: number;
  by: string;
  at: string;
  roundId: string;
  athleteId: string;
  heightCm: number;
  /** 1, 2 or 3 at this height. */
  attempt: number;
  result: "clear" | "fail" | "pass";
}

/** A status recorded without a performance: a withdrawal, or a disqualification in a field event. */
export interface StatusMark {
  id: string;
  kind: "status";
  order: number;
  by: string;
  at: string;
  roundId: string;
  athleteId: string;
  status: MarkStatus;
  reason?: string;
}

/** One event of a decathlon, heptathlon or pentathlon, for one athlete. */
export interface CombinedMark {
  id: string;
  kind: "combined";
  order: number;
  by: string;
  at: string;
  roundId: string;
  athleteId: string;
  /** Which of the events: "100m", "long_jump". */
  event: string;
  /** Milliseconds for a race, centimetres for a jump or throw. Null when they had no mark in it. */
  value: number | null;
}

/** Undo. The mark stays in the log and the one it names is skipped. */
export interface AthleticsUndo {
  id: string;
  kind: "undo";
  order: number;
  by: string;
  at: string;
  targetId: string;
}

export type AthleticsMark = TimeMark | AttemptMark | HeightMark | StatusMark | CombinedMark | AthleticsUndo;

export interface AthleticsRules {
  discipline: Discipline;
  /** Metres. 100, 1500, 42195 for a marathon. Zero for a field event. */
  distanceMetres: number;
  /** Attempts in a horizontal event. Six is standard; eight at some school meets. */
  attempts: number;
  /**
   * How many go through to the final rounds of a horizontal event.
   *
   * At a championship the field is cut to the best eight after three attempts, and only those eight
   * take a fourth. Zero means everybody takes every attempt, which is how a school meet is run.
   */
  cutTo: number;
  /** Failures at one height that end a vertical competition. Three everywhere. */
  failuresAllowed: number;
  /** A wind reading is legal on sprints up to 200m, the hurdles, long jump and triple jump. */
  windLegal: boolean;
  /** Over this, a mark stands but cannot be a record. +2.0 m/s. */
  windLimit: number;
  /** Lanes on the track, for assigning them. Zero for a field or road event. */
  lanes: number;
  /** How many from each heat go through on place, before the fastest losers. */
  qualifyByPlace: number;
  /** How many more go through on time across all heats. */
  qualifyByTime: number;
  /** Which set of events and points tables, for a combined event. */
  combined?: CombinedKey;
}

export interface AthleticsEvent {
  id: string;
  version: number;
  sport: "athletics";
  /** "Men's 100m", "U16 Girls' Shot Put". Written by the organiser, shown everywhere. */
  name: string;
  venue: string;
  status: "scheduled" | "live" | "closed";
  /** Nobody closed it: nothing changed for an hour. See match/autoclose.ts. */
  autoClosed?: true;
  createdAt: string;
  updatedAt: string;
  organiser: string;
  scorers: string[];
  rules: AthleticsRules;
  athletes: Athlete[];
  rounds: Round[];
  marks: AthleticsMark[];
  officials?: Officials;
  schedule?: { date?: string; time?: string; court?: string };
  meet?: { id: string; label: string };
  /** The heights the bar goes to, in order, for a vertical event. */
  heights?: number[];
  /** Who won the jump-off, when a tie for first was settled by one rather than shared. */
  jumpOffWinnerId?: string;
  livestreamUrl: string;
}
