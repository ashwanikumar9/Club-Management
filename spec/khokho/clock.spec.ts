/**
 * The kho-kho turn clock.
 *
 * It matters more here than in kabaddi, because a Dream Run is awarded for surviving a measured
 * length of time: a clock that counts through a stoppage does not merely look wrong, it hands the
 * defending side points nobody earned. So the pause behaviour is tested as a scoring rule, not just
 * as a display.
 */
import { describe, expect, it } from "vitest";
import { formatClock, formatElapsed, khoKhoClock, turnLengthMs, type KhoKhoClockEvent } from "@/lib/khokho/clock";
import { KHO_KHO_RULES, ULTIMATE_KHO_KHO_RULES } from "@/lib/khokho/rules";

const T0 = Date.parse("2026-03-01T10:00:00.000Z");
const at = (ms: number) => new Date(T0 + ms).toISOString();
const ev = (action: "start" | "pause", ms: number, turn = 1): KhoKhoClockEvent => ({
  id: `${action}-${ms}-${turn}`,
  turn,
  action,
  at: at(ms),
  by: "9000000001",
});

const rules = KHO_KHO_RULES; // 9-minute turns
const LENGTH = 9 * 60_000;

describe("the kho-kho turn clock", () => {
  it("shows a full turn before anyone starts it", () => {
    expect(khoKhoClock([], rules, 1, T0)).toMatchObject({
      running: false,
      elapsedMs: 0,
      remainingMs: LENGTH,
      unstarted: true,
      expired: false,
    });
  });

  it("counts time while it is running", () => {
    const c = khoKhoClock([ev("start", 0)], rules, 1, T0 + 90_000);
    expect(c.running).toBe(true);
    expect(c.elapsedMs).toBe(90_000);
    expect(c.remainingMs).toBe(LENGTH - 90_000);
  });

  it("stops counting while it is paused, so a stoppage earns no dream run time", () => {
    const events = [ev("start", 0), ev("pause", 60_000)];
    expect(khoKhoClock(events, rules, 1, T0 + 60_000).elapsedMs).toBe(60_000);
    // Five minutes of real time pass with the clock paused and the elapsed time does not move.
    expect(khoKhoClock(events, rules, 1, T0 + 360_000).elapsedMs).toBe(60_000);
    expect(khoKhoClock(events, rules, 1, T0 + 360_000).running).toBe(false);
  });

  it("adds the parts up across several stops", () => {
    const events = [ev("start", 0), ev("pause", 30_000), ev("start", 100_000), ev("pause", 130_000)];
    expect(khoKhoClock(events, rules, 1, T0 + 500_000).elapsedMs).toBe(60_000);
  });

  it("keeps each turn's time separate, so a new turn starts full", () => {
    const events = [ev("start", 0), ev("pause", LENGTH, 1)];
    expect(khoKhoClock(events, rules, 2, T0 + LENGTH).remainingMs).toBe(LENGTH);
    expect(khoKhoClock(events, rules, 2, T0 + LENGTH).unstarted).toBe(true);
  });

  it("ignores a second start, so the clock cannot be made to run twice as fast", () => {
    const events = [ev("start", 0), ev("start", 10_000)];
    expect(khoKhoClock(events, rules, 1, T0 + 60_000).elapsedMs).toBe(60_000);
  });

  it("reports the turn as over rather than counting past zero", () => {
    const c = khoKhoClock([ev("start", 0)], rules, 1, T0 + LENGTH + 30_000);
    expect(c.remainingMs).toBe(0);
    expect(c.expired).toBe(true);
    // Still running: the clock expiring does not end the turn, the scorer does.
    expect(c.running).toBe(true);
  });

  it("takes the turn length from the rules, so the league's shorter turn is shorter", () => {
    expect(turnLengthMs(ULTIMATE_KHO_KHO_RULES)).toBe(7 * 60_000);
    expect(khoKhoClock([], ULTIMATE_KHO_KHO_RULES, 1, T0).remainingMs).toBe(7 * 60_000);
  });

  it("survives a pause recorded before any start", () => {
    // Two scorers, or a replayed change arriving out of order. It must not produce negative time.
    expect(khoKhoClock([ev("pause", 10_000)], rules, 1, T0 + 60_000).elapsedMs).toBe(0);
  });
});

describe("formatting", () => {
  it("counts a turn down as m:ss", () => {
    expect(formatClock(9 * 60_000)).toBe("9:00");
    expect(formatClock(65_000)).toBe("1:05");
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(-5_000)).toBe("0:00");
  });

  it("counts a batch's survival up as m:ss", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(185_000)).toBe("3:05");
  });
});
