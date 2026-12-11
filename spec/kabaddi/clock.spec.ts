import { describe, expect, it } from "vitest";
import { formatClock, kabaddiClock, type KabaddiClockEvent } from "@/lib/kabaddi/clock";
import { KABADDI_RULES } from "@/lib/kabaddi/rules";

const T0 = Date.parse("2026-03-01T10:00:00.000Z");
const at = (ms: number) => new Date(T0 + ms).toISOString();
const ev = (action: "start" | "pause", ms: number, half = 1): KabaddiClockEvent => ({
  id: `${action}-${ms}`,
  half,
  action,
  at: at(ms),
  by: "9000000001",
});

const rules = KABADDI_RULES; // 2 x 20 min
const LENGTH = 20 * 60_000;

describe("the kabaddi match clock", () => {
  it("shows a full half before anyone starts it", () => {
    const c = kabaddiClock([], rules, 1, T0);
    expect(c).toMatchObject({ running: false, elapsedMs: 0, remainingMs: LENGTH, unstarted: true, expired: false });
  });

  it("counts time while it is running", () => {
    const c = kabaddiClock([ev("start", 0)], rules, 1, T0 + 90_000);
    expect(c.running).toBe(true);
    expect(c.elapsedMs).toBe(90_000);
    expect(c.remainingMs).toBe(LENGTH - 90_000);
  });

  it("stops counting once paused, however long ago that was", () => {
    const events = [ev("start", 0), ev("pause", 60_000)];
    // A long time later the paused total has not moved. Without this the app would silently count
    // half time, or a match left open overnight, as play.
    expect(kabaddiClock(events, rules, 1, T0 + 60_000).elapsedMs).toBe(60_000);
    expect(kabaddiClock(events, rules, 1, T0 + 9_000_000).elapsedMs).toBe(60_000);
    expect(kabaddiClock(events, rules, 1, T0 + 9_000_000).running).toBe(false);
  });

  it("adds up several stoppages", () => {
    const events = [ev("start", 0), ev("pause", 30_000), ev("start", 100_000), ev("pause", 130_000)];
    expect(kabaddiClock(events, rules, 1, T0 + 500_000).elapsedMs).toBe(60_000);
  });

  it("gives the same answer whenever it is asked, which is the point of storing stamps", () => {
    const events = [ev("start", 0), ev("pause", 30_000), ev("start", 60_000)];
    // Two devices asking at the same instant must agree, even though neither has been open the
    // whole half. Both get 30s banked plus 10s of the current run.
    const a = kabaddiClock(events, rules, 1, T0 + 70_000);
    const b = kabaddiClock([...events].reverse(), rules, 1, T0 + 70_000);
    expect(a.elapsedMs).toBe(40_000);
    expect(b.elapsedMs).toBe(a.elapsedMs);
  });

  it("keeps each half on its own clock", () => {
    const events = [ev("start", 0), ev("pause", LENGTH, 1), ev("start", LENGTH + 300_000, 2)];
    expect(kabaddiClock(events, rules, 1, T0 + LENGTH + 400_000).elapsedMs).toBe(LENGTH);
    expect(kabaddiClock(events, rules, 2, T0 + LENGTH + 400_000).elapsedMs).toBe(100_000);
  });

  it("expires at zero and does not go negative", () => {
    const c = kabaddiClock([ev("start", 0)], rules, 1, T0 + LENGTH + 120_000);
    expect(c.remainingMs).toBe(0);
    expect(c.expired).toBe(true);
    // Still running: the clock hitting zero does not stop the raid in progress.
    expect(c.running).toBe(true);
  });

  it("ignores a second start, so the clock cannot run twice as fast", () => {
    const events = [ev("start", 0), ev("start", 10_000)];
    expect(kabaddiClock(events, rules, 1, T0 + 60_000).elapsedMs).toBe(60_000);
  });

  it("ignores a pause when nothing is running", () => {
    expect(kabaddiClock([ev("pause", 5_000)], rules, 1, T0 + 60_000).elapsedMs).toBe(0);
  });

  it("follows the rules it is given, not the standard ones", () => {
    const short = { ...rules, halfMinutes: 7 };
    expect(kabaddiClock([], short, 1, T0).remainingMs).toBe(7 * 60_000);
  });
});

describe("formatClock", () => {
  it("counts down in mm:ss", () => {
    expect(formatClock(20 * 60_000)).toBe("20:00");
    expect(formatClock(61_000)).toBe("1:01");
    expect(formatClock(9_000)).toBe("0:09");
  });

  it("shows 0:00 rather than a negative time", () => {
    expect(formatClock(-5_000)).toBe("0:00");
  });

  it("rounds up, so a running clock shows 1:00 until a second has actually passed", () => {
    expect(formatClock(59_500)).toBe("1:00");
  });
});
