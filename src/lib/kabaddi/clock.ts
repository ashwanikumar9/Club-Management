import type { KabaddiMatch, KabaddiRules } from "./types";

/**
 * The match clock.
 *
 * The clock is a log of start and pause stamps, not a number counted down in the browser. A scorer
 * reloads the page mid-half, a second person opens the same match on another phone, the app sleeps
 * in a pocket between raids — in every one of those the running total has to come out the same, and
 * it only does if the time is worked out from the stamps each time it is shown. A stored "seconds
 * remaining" would drift apart on two devices within a minute and could not be undone.
 *
 * Each half keeps its own stamps, so ending a half never needs the previous half's total subtracted.
 */
export interface KabaddiClockEvent {
  id: string;
  half: number;
  action: "start" | "pause";
  /** When the clock was started or paused. */
  at: string;
  by: string;
}

export interface KabaddiClockState {
  running: boolean;
  /** Time played in this half. */
  elapsedMs: number;
  /** Time left in this half, never below zero. */
  remainingMs: number;
  /** The half is over on the clock. Play is not stopped: the scorer ends the half. */
  expired: boolean;
  /** No start has ever been recorded for this half. */
  unstarted: boolean;
}

export function halfLengthMs(rules: KabaddiRules): number {
  return Math.max(0, rules.halfMinutes) * 60_000;
}

/**
 * Work out where the clock stands for one half.
 *
 * `asOf` is passed in rather than read from the system clock so that tests, replays and the public
 * view all agree, and so a render is a pure function of its inputs.
 */
export function kabaddiClock(
  events: KabaddiClockEvent[],
  rules: KabaddiRules,
  half: number,
  asOf: number,
): KabaddiClockState {
  const mine = events.filter((e) => e.half === half).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const length = halfLengthMs(rules);
  if (mine.length === 0) {
    return { running: false, elapsedMs: 0, remainingMs: length, expired: false, unstarted: true };
  }

  let elapsed = 0;
  let startedAt: number | null = null;
  for (const e of mine) {
    const at = Date.parse(e.at);
    if (e.action === "start") {
      // A second start while already running is not an error worth throwing over at a noisy mat;
      // the earlier one stands, so the clock cannot be made to count twice as fast.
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

/** The clock for the half currently in play. */
export function matchClock(match: KabaddiMatch, asOf: number): KabaddiClockState {
  return kabaddiClock(match.clock ?? [], match.rules, match.half, asOf);
}

/** mm:ss, counting down. Minutes are not padded, because a 20-minute half never needs three digits. */
export function formatClock(ms: number): string {
  const total = Math.ceil(Math.max(0, ms) / 1000);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}
