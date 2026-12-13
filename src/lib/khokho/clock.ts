import { turnsInMatch } from "./rules";
import type { KhoKhoMatch, KhoKhoRules } from "./types";

/**
 * The turn clock.
 *
 * Same design as the kabaddi clock and for the same reasons: a log of start and pause stamps, with
 * the elapsed time worked out from them whenever it is shown, rather than a countdown held in the
 * browser. Two scorers on two phones, a page reloaded mid-turn, an app asleep in a pocket — all of
 * them have to agree, and they only do if the number is derived.
 *
 * It matters more in kho-kho than in kabaddi, because here the clock is not just a container for
 * play: a Dream Run is awarded for surviving a measured length of time, so the clock is part of the
 * scoring. Each turn keeps its own stamps, so a turn's time never needs the previous turn subtracted.
 */
export interface KhoKhoClockEvent {
  id: string;
  /** Turn, 1-based across the match. */
  turn: number;
  action: "start" | "pause";
  at: string;
  by: string;
}

export interface KhoKhoClockState {
  running: boolean;
  /** Time played in this turn. */
  elapsedMs: number;
  /** Time left in this turn, never below zero. */
  remainingMs: number;
  /** The turn is over on the clock. Play is not stopped: the scorer ends the turn. */
  expired: boolean;
  /** No start has ever been recorded for this turn. */
  unstarted: boolean;
}

export function turnLengthMs(rules: KhoKhoRules): number {
  return Math.max(0, rules.turnMinutes) * 60_000;
}

/**
 * Where the clock stands for one turn.
 *
 * `asOf` is passed in rather than read from the system clock so that a render is a pure function of
 * its inputs, and so tests, replays and the public view all agree.
 */
export function khoKhoClock(
  events: KhoKhoClockEvent[],
  rules: KhoKhoRules,
  turn: number,
  asOf: number,
): KhoKhoClockState {
  const mine = events.filter((e) => e.turn === turn).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const length = turnLengthMs(rules);
  if (mine.length === 0) {
    return { running: false, elapsedMs: 0, remainingMs: length, expired: false, unstarted: true };
  }

  let elapsed = 0;
  let startedAt: number | null = null;
  for (const e of mine) {
    const at = Date.parse(e.at);
    if (e.action === "start") {
      // A second start while already running is not worth throwing over at a noisy ground; the
      // earlier one stands, so the clock can never be made to count twice as fast.
      if (startedAt === null) startedAt = at;
    } else if (startedAt !== null) {
      elapsed += Math.max(0, at - startedAt);
      startedAt = null;
    }
  }

  const running = startedAt !== null;
  if (startedAt !== null) elapsed += Math.max(0, asOf - startedAt);
  const remaining = Math.max(0, length - elapsed);
  return { running, elapsedMs: elapsed, remainingMs: remaining, expired: remaining === 0, unstarted: false };
}

/** The clock for the turn currently in play. */
export function matchClock(match: KhoKhoMatch, asOf: number): KhoKhoClockState {
  return khoKhoClock(match.clock ?? [], match.rules, match.turn, asOf);
}

/** Whether this is the last turn of the match. */
export const isLastTurn = (match: KhoKhoMatch): boolean => match.turn >= turnsInMatch(match.rules);

/** mm:ss, counting down. */
export function formatClock(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** m:ss counting up, for how long a batch has been surviving. */
export function formatElapsed(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}
