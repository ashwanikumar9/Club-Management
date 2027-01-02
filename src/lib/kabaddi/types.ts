import type { TakeoverRequest } from "../rally/types";
import type { Officials } from "../officials";
/**
 * Kabaddi: a timed, raid-based sport, and the first in this app that is not scored rally by rally.
 *
 * The rally family asks one question per point: who won it. Kabaddi asks several per raid — how many
 * defenders were touched, was a bonus taken, was the raider tackled — and the answers change how many
 * players are standing, which changes what the next raid is worth. So the unit of entry here is a
 * raid, not a point, and everything else is derived from the raid log.
 *
 * Rules follow the modern (Pro Kabaddi / AKFI) standard. Every number is editable, because grassroots
 * events shorten halves for weather and daylight exactly as they do in the other sports.
 */
import type { KabaddiClockEvent } from "./clock";
import type { TieBreak } from "../match/tiebreak";

export type KabaddiSide = "A" | "B";

export interface KabaddiRules {
  /** Players on the mat per side at the start. */
  playersPerSide: number;
  /** Minutes in each half. */
  halfMinutes: number;
  halves: number;
  /** Points for putting the whole opposing side out. */
  allOutPoints: number;
  /** Defenders remaining at or below which a tackle becomes a super tackle. */
  superTackleAt: number;
  superTacklePoints: number;
  /** Revivals granted by a super tackle. The extra point is a bonus, not a second revival. */
  superTackleRevives: number;
  /** Minimum defenders on the mat for a bonus point to be available. */
  bonusMinDefenders: number;
  /** Consecutive empty raids by one side before the next is do-or-die. */
  doOrDieAfter: number;
  /** A raid scoring at least this many touch points is a super raid (a label, not extra points). */
  superRaidTouches: number;
  /** Whether the bonus-line rule is enforced at all (off for local variants that ignore it). */
  bonusEnabled: boolean;
}

/**
 * What happened in one raid.
 *
 * `touches` counts defenders put out by the raider. `raiderOut` covers every way the raider does not
 * make it back: tackled, caught, or sent off for a failed do-or-die raid.
 */
export interface Raid {
  id: string;
  order: number;
  /** The side that raided. */
  side: KabaddiSide;
  touches: number;
  bonus: boolean;
  raiderOut: boolean;
  /**
   * Out because a do-or-die raid scored nothing, not because anybody made a tackle.
   *
   * Worked out by the engine and never stored: it depends on the raids before it, and those can be undone.
   */
  declaredOut?: boolean;
  /** Player who raided, when the scorer recorded one. */
  raiderId?: string;
  /** Defenders credited with the tackle. */
  tacklerIds?: string[];
  half: number;
  createdAt: string;
  createdBy: string;
  undoneAt?: string;
  undoneBy?: string;
  deletedAt?: string;
  note?: string;
}

/** A point awarded outside a raid: an opponent stepping out, a card, a penalty. */
export interface KabaddiTechnical {
  id: string;
  order: number;
  /** The side receiving the point. */
  side: KabaddiSide;
  points: number;
  reason: string;
  half: number;
  createdAt: string;
  createdBy: string;
  undoneAt?: string;
  undoneBy?: string;
  deletedAt?: string;
}

export type KabaddiEvent = ({ kind: "raid" } & Raid) | ({ kind: "technical" } & KabaddiTechnical);

export interface KabaddiPlayer {
  id: string;
  name: string;
  jersey?: string;
  cardId?: string;
}

export interface KabaddiTeam {
  name: string;
  players: KabaddiPlayer[];
}

export interface KabaddiMatch {
  id: string;
  sport: "kabaddi";
  title: string;
  venue: string;
  livestreamUrl: string;
  rules: KabaddiRules;
  sides: Record<KabaddiSide, KabaddiTeam>;
  /** Side raiding first, from the toss. */
  firstRaider?: KabaddiSide;
  /**
   * Who ran the match and what the toss decided — shown on the match's Info tab and on a result
   * sheet. Separate from the field above, which records only what the toss produced.
   */
  officials?: Officials;
  tossWonBy?: KabaddiSide;
  /** The tournament fixture this match is being played for, when it belongs to one. */
  tournament?: { id: string; fixtureId: string; label: string };
  /** Who goes through when a knockout match finishes level. The score itself stays a draw. */
  tieBreak?: TieBreak;
  /** Tournament entry on each side, so a points table can attribute the result. */
  entryIds?: Partial<Record<KabaddiSide, string>>;
  /** Planned date, time and court. */
  schedule?: { date?: string; time?: string; court?: string };
  organiser: string;
  scorers: { user: string; addedBy: string; addedAt: string }[];
  activeScorer?: string;
  /** Somebody waiting to take over from `activeScorer`. */
  takeoverRequest?: TakeoverRequest;
  status: "scheduled" | "live" | "closed";
  /** Nobody closed it: nothing changed for an hour. See match/autoclose.ts. */
  autoClosed?: true;
  /** Half in play, 1-based. */
  half: number;
  events: KabaddiEvent[];
  /**
   * Clock start and pause stamps, kept apart from `events` on purpose: undo, commentary and the
   * ledger all walk `events`, and none of them should have to step over a pause.
   */
  clock?: KabaddiClockEvent[];
  history: { id: string; at: string; by: string; kind: string; summary: string }[];
  createdAt: string;
  startedAt?: string;
  closedAt?: string;
  closedBy?: string;
  outcome?: { type: "forfeit" | "no_result"; winner?: KabaddiSide };
  version: number;
}
