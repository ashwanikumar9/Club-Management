/**
 * Matches that end without anybody saying so.
 *
 * A match stayed "Live" until somebody pressed Close, and at a real event the scorer hands the phone back and
 * walks off. So two things are worked out here, for every sport:
 *
 *  - whether play is over although the match is still open, so that no list calls it live; and
 *  - when a match that nobody has touched for an hour closes by itself, and with what result.
 *
 * Everything is a function of the record and the time, so every phone comes to the same answer whether or not
 * it is the one that writes it down.
 */
import { athleticsState } from "../athletics/engine";
import type { AthleticsEvent } from "../athletics/types";
import { cricketState } from "../cricket/engine";
import type { CricketMatch } from "../cricket/types";
import { periodHasClock, matchClock as footballClock } from "../football/clock";
import { footballState } from "../football/engine";
import { periodKind } from "../football/rules";
import type { FootballMatch } from "../football/types";
import { matchClock as kabaddiClock } from "../kabaddi/clock";
import type { KabaddiMatch } from "../kabaddi/types";
import { isLastTurn, matchClock as khoKhoClock, turnLengthMs } from "../khokho/clock";
import type { KhoKhoMatch } from "../khokho/types";
import { matchState } from "../rally/engine";
import type { Match } from "../rally/types";
import { voidTakeover } from "./access";

export interface Played {
  matches: Match;
  kabaddi: KabaddiMatch;
  khokho: KhoKhoMatch;
  football: FootballMatch;
  cricket: CricketMatch;
  athletics: AthleticsEvent;
}
export type PlayedCollection = keyof Played;
type AnyPlayed = Played[PlayedCollection];

const HOUR = 60 * 60 * 1000;
/** How long a match may go without a change before it closes by itself. */
export const IDLE_MS = HOUR;
/** Heats in the morning, the final in the afternoon: an athletics event waits longer between its rounds. */
export const BETWEEN_ROUNDS_MS = 12 * HOUR;

/** Who the change log says closed it. Not a person, so it is never shown as one. */
export const AUTO = "auto";

const WHEN = new Set(["at", "createdAt", "startedAt", "updatedAt", "undoneAt", "addedAt", "requestedAt", "decidedAt", "deletedAt", "editedAt"]);
const changes = new WeakMap<object, number>();

/** When anything in this record was last done, by the clock of whoever did it. */
export function lastChange(doc: object): number {
  const known = changes.get(doc);
  if (known !== undefined) return known;
  let latest = 0;
  const walk = (value: unknown, key: string) => {
    if (typeof value === "string") {
      if (WHEN.has(key)) latest = Math.max(latest, Date.parse(value) || 0);
    } else if (Array.isArray(value)) for (const v of value) walk(v, key);
    else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) walk(v, k);
  };
  walk(doc, "");
  changes.set(doc, latest);
  return latest;
}

/** The heats have been run and nobody has made the final yet. */
const finalToCome = (event: AthleticsEvent): boolean => event.rounds.some((r) => r.kind !== "final") && !event.rounds.some((r) => r.kind === "final");

/** Play is over, and the match is only waiting to be closed. */
export function isFinished<K extends PlayedCollection>(kind: K, doc: Played[K], now: number): boolean {
  if (doc.status !== "live") return false;
  switch (kind) {
    case "matches":
      return !!matchState(doc as Match).winner;
    case "cricket":
      return cricketState(doc as CricketMatch).complete;
    case "athletics": {
      const event = doc as AthleticsEvent;
      const state = athleticsState(event);
      return state.complete && !finalToCome(event) && state.overall.some((p) => p.place !== null);
    }
    case "kabaddi": {
      const match = doc as KabaddiMatch;
      return match.half >= match.rules.halves && kabaddiClock(match, now).expired;
    }
    case "khokho": {
      const match = doc as KhoKhoMatch;
      return isLastTurn(match) && khoKhoClock(match, now).expired;
    }
    default: {
      // Football has no end but the referee's whistle: past ninety minutes it may well still be going.
      const match = doc as FootballMatch;
      return periodKind(match.rules, match.period) === "shootout" && !!footballState(match).shootoutWinner;
    }
  }
}

/**
 * Whether the score as it stands is a result.
 *
 * In a sport played to the clock nobody can tell from the record that the last second was played, so reaching
 * the last half with play in it counts. A match left before that was not finished, and nobody is given it.
 */
function hasResult(kind: PlayedCollection, doc: AnyPlayed): boolean {
  switch (kind) {
    case "matches":
    case "cricket":
      return isFinished(kind, doc as Match & CricketMatch, 0);
    case "athletics":
      return true;
    case "kabaddi": {
      const m = doc as KabaddiMatch;
      return m.half >= m.rules.halves && (m.clock ?? []).some((c) => c.half === m.half) && m.events.length > 0;
    }
    case "khokho": {
      const m = doc as KhoKhoMatch;
      return isLastTurn(m) && ((m.clock ?? []).some((c) => c.turn === m.turn) || m.events.some((e) => e.turn === m.turn));
    }
    default: {
      const m = doc as FootballMatch;
      return m.period >= Math.max(1, m.rules.halves) && ((m.clock ?? []).some((c) => c.period === m.period) || m.events.some((e) => e.kind === "shootout" || e.period === m.period));
    }
  }
}

/**
 * When the clock that is running now runs out, or 0. A goalless half has nothing to record for 45 minutes, and
 * is not a match that has been forgotten.
 */
function clockRunsOut(kind: PlayedCollection, doc: AnyPlayed, from: number): number {
  if (kind === "kabaddi") {
    const c = kabaddiClock(doc as KabaddiMatch, from);
    return c.running ? from + c.remainingMs : 0;
  }
  if (kind === "khokho") {
    const m = doc as KhoKhoMatch;
    const c = khoKhoClock(m, from);
    return c.running ? from + Math.max(0, turnLengthMs(m.rules) - c.elapsedMs) : 0;
  }
  if (kind === "football") {
    const m = doc as FootballMatch;
    const c = footballClock(m, from);
    return c.running && periodHasClock(m.rules, m.period) ? from + Math.max(0, c.lengthMs - c.elapsedMs) : 0;
  }
  return 0;
}

/** When play last showed a sign of life: a change, or the end of the clock that was left running. */
function quietSince(kind: PlayedCollection, doc: AnyPlayed): number {
  const changed = lastChange(doc);
  return Math.max(changed, clockRunsOut(kind, doc, changed));
}

/**
 * When this match closes by itself unless something happens first, or null if it is not being played.
 *
 * `seen` is when this phone or the database last saw it change. The times inside a record come from the phone
 * that did the scoring, and that phone's clock may be wrong.
 */
export function closesAt<K extends PlayedCollection>(kind: K, doc: Played[K], seen = 0): number | null {
  if (doc.status !== "live") return null;
  let wait = IDLE_MS;
  if (kind === "athletics") {
    const event = doc as AthleticsEvent;
    const state = athleticsState(event);
    const last = state.rounds.at(-1);
    if (finalToCome(event) || !last?.placings.some((p) => p.place !== null)) wait = BETWEEN_ROUNDS_MS;
  }
  return Math.max(quietSince(kind, doc), seen) + wait;
}

/** What the sports played to a clock have on top of a rally match, as far as closing one goes. */
interface Timed {
  clock?: object[];
  half?: number;
  turn?: number;
  period?: number;
}

/** The match as it closes by itself: with its result if it had reached one, and with no result if it had not. */
export function closeIdle<K extends PlayedCollection>(kind: K, doc: Played[K], due: number): Played[K] {
  const ended = quietSince(kind, doc);
  const at = new Date(ended).toISOString();
  const result = hasResult(kind, doc);
  const closed = { status: "closed" as const, autoClosed: true as const };

  if (kind === "athletics") return { ...doc, ...closed };
  if (kind === "cricket") return { ...doc, ...closed, outcome: result ? (doc as CricketMatch).outcome : { type: "no_result" as const } };

  // The four of these keep the same log and, but for rally, the same kind of clock.
  const match = (kind === "matches" ? voidTakeover(doc as Match, new Date(ended)) : doc) as Match & Timed;
  const summary = result ? "Closed automatically: nothing changed for an hour" : "Closed automatically with no result: it was not finished, and nothing changed for an hour";
  const running =
    (kind === "kabaddi" && kabaddiClock(doc as KabaddiMatch, ended).running) ||
    (kind === "khokho" && khoKhoClock(doc as KhoKhoMatch, ended).running) ||
    (kind === "football" && footballClock(doc as FootballMatch, ended).running);
  return {
    ...match,
    ...closed,
    ...(running ? { clock: [...(match.clock ?? []), { id: `auto-${ended}`, half: match.half, turn: match.turn, period: match.period, action: "pause" as const, at, by: AUTO }] } : {}),
    closedAt: at,
    closedBy: undefined,
    activeScorer: undefined,
    outcome: result ? undefined : { type: "no_result" as const },
    history: [...match.history, { id: `auto-${ended}`, at: new Date(due).toISOString(), by: AUTO, kind: "close", summary }],
  } as unknown as Played[K];
}

/** The record as everybody should see it at this moment, whether or not anybody has written that down yet. */
export function settled<K extends PlayedCollection>(kind: K, doc: Played[K], now: number, seen = 0): Played[K] {
  const due = closesAt(kind, doc, seen);
  return due !== null && due <= now ? closeIdle(kind, doc, due) : doc;
}

const PLAYED: Record<PlayedCollection, true> = { matches: true, kabaddi: true, khokho: true, football: true, cricket: true, athletics: true };
export const isPlayed = (collection: string): collection is PlayedCollection => collection in PLAYED;

/** The same for a row straight from the database, of any collection. Used where the app is not running to do it. */
export function settledRow<T>(collection: string, row: { data: T; updated_at?: string }, now = Date.now()): T {
  if (!isPlayed(collection)) return row.data;
  try {
    return settled(collection, row.data as never, now, Date.parse(row.updated_at ?? "") || 0) as T;
  } catch {
    return row.data; // Malformed. Whoever reads it already copes with that.
  }
}
