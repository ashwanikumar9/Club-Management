import { periodKind, periodMinutes } from "./rules";
import type { FootballMatch, FootballRules } from "./types";

/**
 * The match clock.
 *
 * Same storage design as the kabaddi and kho-kho clocks — a log of start and pause stamps, with the
 * time worked out from them whenever it is shown — so two phones, a reload and a backgrounded tab
 * all agree. See src/lib/kabaddi/clock.ts for the full reasoning.
 *
 * What is different here is the direction and the end. Football's clock counts **up**, and it does
 * not stop at the end of the period: the referee plays however much stoppage time they judge, and
 * the scoreboard goes on to 45+2, 45+3. So there is no "expired" state that ends anything — there is
 * a regulation length, and a reading past it that gets written with a plus sign. A countdown would
 * have nowhere to put stoppage time, which is where a good proportion of football's goals are.
 *
 * The clock the scorer sees shows total match time, not time within the period, because that is the
 * number football uses: a goal in the 67th minute is in the 67th minute of the match, not the 22nd
 * of the second half.
 */
export interface FootballClockEvent {
  id: string;
  period: number;
  action: "start" | "pause";
  at: string;
  by: string;
}

export interface FootballClockState {
  running: boolean;
  /** Time played in this period. */
  elapsedMs: number;
  /** Total match time, counting the full regulation length of every period already finished. */
  totalMs: number;
  /** Regulation length of this period. */
  lengthMs: number;
  /** Time played beyond the regulation length: stoppage time. */
  stoppageMs: number;
  /** Past the regulation length. Play is not over; the referee ends it. */
  inStoppage: boolean;
  /** No start has ever been recorded for this period. */
  unstarted: boolean;
}

export const periodLengthMs = (rules: FootballRules, period: number): number =>
  Math.max(0, periodMinutes(rules, period)) * 60_000;

/**
 * Where the clock stands in one period.
 *
 * `asOf` is passed in rather than read from the system clock, so a render is a pure function of its
 * inputs and tests, replays and the public view all agree.
 */
export function footballClock(
  events: FootballClockEvent[],
  rules: FootballRules,
  period: number,
  asOf: number,
): FootballClockState {
  const mine = events.filter((e) => e.period === period).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const lengthMs = periodLengthMs(rules, period);

  // Regulation time of the periods already finished. Stoppage time played in them is deliberately
  // not carried forward: football restarts the count at 45:00 for the second half however long the
  // first ran, which is why a second-half goal is announced as 48' and never as 51'.
  let before = 0;
  for (let p = 1; p < period; p += 1) before += periodLengthMs(rules, p);

  if (mine.length === 0) {
    return {
      running: false,
      elapsedMs: 0,
      totalMs: before,
      lengthMs,
      stoppageMs: 0,
      inStoppage: false,
      unstarted: true,
    };
  }

  let elapsed = 0;
  let startedAt: number | null = null;
  for (const e of mine) {
    const at = Date.parse(e.at);
    if (e.action === "start") {
      // A second start while already running is not worth throwing over at a touchline; the earlier
      // one stands, so the clock can never be made to run twice as fast.
      if (startedAt === null) startedAt = at;
    } else if (startedAt !== null) {
      elapsed += Math.max(0, at - startedAt);
      startedAt = null;
    }
  }

  const running = startedAt !== null;
  if (startedAt !== null) elapsed += Math.max(0, asOf - startedAt);
  const stoppageMs = Math.max(0, elapsed - lengthMs);

  return {
    running,
    elapsedMs: elapsed,
    totalMs: before + elapsed,
    lengthMs,
    stoppageMs,
    inStoppage: stoppageMs > 0,
    unstarted: false,
  };
}

/** The clock for the period in play. */
export function matchClock(match: FootballMatch, asOf: number): FootballClockState {
  return footballClock(match.clock ?? [], match.rules, match.period, asOf);
}

/** The shootout has no clock, so the scorer is never shown one. */
export const periodHasClock = (rules: FootballRules, period: number): boolean =>
  periodKind(rules, period) !== "shootout";

/** mm:ss, counting up. Minutes are not padded: a football clock reads 7:04, not 07:04. */
export function formatClock(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** The stoppage-time indicator a scoreboard shows beside the clock, e.g. "+2". */
export function formatStoppage(ms: number): string | null {
  if (ms <= 0) return null;
  return `+${Math.floor(ms / 60_000) + 1}`;
}
