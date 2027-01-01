/**
 * The athletics engine.
 *
 * The three rankings are genuinely different problems, and each is pinned here. The high jump
 * countback gets the most attention because it is the one that decides medals on something other
 * than the number everybody can see, and it is where scoring software goes wrong.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { athleticsState, barStatus, qualifiers, nextAttempt } from "@/lib/athletics/engine";
import {
  AthleticsError,
  addRound,
  createAthleticsEvent,
  recordAttempt,
  recordHeight,
  recordStatus,
  recordTime,
  setHeights,
  setLane,
  setRoundWind,
  startAthleticsEvent,
  undoLastAthletics,
} from "@/lib/athletics/mutations";
import { formatMark, formatTime, parseMark, parseTime, presetByKey } from "@/lib/athletics/rules";
import type { AthleticsEvent, AthleticsRules } from "@/lib/athletics/types";

const S = "9000000001";

function make(presetKey: string, names: string[], extra: Partial<AthleticsRules> = {}): AthleticsEvent {
  const preset = presetByKey(presetKey)!;
  const event = createAthleticsEvent({
    name: preset.name,
    venue: "Patliputra",
    rules: { ...preset.rules, ...extra },
    athletes: names.map((name, i) => ({ name, bib: String(101 + i) })),
    organiser: S,
  });
  return startAthleticsEvent(event, S);
}

const roundId = (e: AthleticsEvent) => e.rounds[0].id;
const idOf = (e: AthleticsEvent, name: string) => e.athletes.find((a) => a.name === name)!.id;
const placeOf = (e: AthleticsEvent, name: string) =>
  athleticsState(e).overall.find((p) => p.name === name)!;

describe("a race", () => {
  let e: AthleticsEvent;
  beforeEach(() => {
    e = make("100m", ["Asha", "Bina", "Chitra"]);
  });

  const time = (name: string, ms: number) =>
    (e = recordTime(e, S, { roundId: roundId(e), athleteId: idOf(e, name), ms }));

  it("ranks on the clock, fastest first", () => {
    time("Asha", 12_340);
    time("Bina", 11_980);
    time("Chitra", 12_900);
    expect(placeOf(e, "Bina").place).toBe(1);
    expect(placeOf(e, "Asha").place).toBe(2);
    expect(placeOf(e, "Chitra").place).toBe(3);
    expect(placeOf(e, "Bina").mark).toBe("11.98");
  });

  it("puts those who did not finish below everyone who did, with no place", () => {
    time("Asha", 12_340);
    e = recordStatus(e, S, { roundId: roundId(e), athleteId: idOf(e, "Bina"), status: "dnf" });
    e = recordStatus(e, S, { roundId: roundId(e), athleteId: idOf(e, "Chitra"), status: "dq", reason: "false start" });
    const order = athleticsState(e).overall.map((p) => p.name);
    expect(order[0]).toBe("Asha");
    expect(placeOf(e, "Asha").place).toBe(1);
    expect(placeOf(e, "Bina").place).toBeNull();
    expect(placeOf(e, "Bina").mark).toBe("DNF");
    expect(placeOf(e, "Chitra").mark).toBe("DQ");
  });

  it("shares a place on an identical time and skips the next", () => {
    time("Asha", 12_000);
    time("Bina", 12_000);
    time("Chitra", 12_500);
    expect(placeOf(e, "Asha").place).toBe(1);
    expect(placeOf(e, "Bina").place).toBe(1);
    expect(placeOf(e, "Chitra").place).toBe(3);
  });

  it("refuses a second result for the same athlete", () => {
    time("Asha", 12_000);
    expect(() => recordTime(e, S, { roundId: roundId(e), athleteId: idOf(e, "Asha"), ms: 11_000 })).toThrow(
      /already has a result/i,
    );
  });

  it("refuses a time that is impossible for the distance", () => {
    expect(() => recordTime(e, S, { roundId: roundId(e), athleteId: idOf(e, "Asha"), ms: 400 })).toThrow(
      /too fast/i,
    );
  });

  it("records the wind on the race, not on the athlete", () => {
    e = setRoundWind(e, S, roundId(e), 2.4);
    time("Asha", 11_000);
    const p = placeOf(e, "Asha");
    expect(p.wind).toBe(2.4);
    // Over +2.0 the mark stands but cannot be a record.
    expect(p.windAssisted).toBe(true);
  });

  it("has no wind reading on a 400", () => {
    const quarter = make("400m", ["Asha"]);
    expect(() => setRoundWind(quarter, S, roundId(quarter), 1)).toThrow(/no wind reading/i);
  });

  it("keeps two athletes out of one lane", () => {
    e = setLane(e, S, roundId(e), idOf(e, "Asha"), 4);
    expect(() => setLane(e, S, roundId(e), idOf(e, "Bina"), 4)).toThrow(/Lane 4/);
    expect(() => setLane(e, S, roundId(e), idOf(e, "Bina"), 5)).not.toThrow();
  });
});

describe("a throw or a jump along the ground", () => {
  let e: AthleticsEvent;
  beforeEach(() => {
    e = make("shot_put", ["Asha", "Bina"]);
  });

  const put = (name: string, attempt: number, cm: number | null, result: "mark" | "foul" | "pass" = "mark") =>
    (e = recordAttempt(e, S, { roundId: roundId(e), athleteId: idOf(e, name), attempt, cm, result }));

  it("ranks on the best attempt", () => {
    put("Asha", 1, 1200);
    put("Asha", 2, 1350);
    put("Bina", 1, 1300);
    expect(placeOf(e, "Asha").place).toBe(1);
    expect(placeOf(e, "Asha").mark).toBe("13.50");
  });

  it("breaks a tie on the second best attempt", () => {
    put("Asha", 1, 1400);
    put("Asha", 2, 1100);
    put("Bina", 1, 1400);
    put("Bina", 2, 1250);
    // Both best 14.00; Bina's second throw is further, so Bina wins.
    expect(placeOf(e, "Bina").place).toBe(1);
    expect(placeOf(e, "Asha").place).toBe(2);
  });

  it("counts a foul as no distance rather than as zero", () => {
    put("Asha", 1, null, "foul");
    put("Bina", 1, 900);
    expect(placeOf(e, "Asha").mark).toBe("NM");
    expect(placeOf(e, "Asha").place).toBeNull();
    expect(placeOf(e, "Bina").place).toBe(1);
  });

  it("refuses the same attempt twice and an attempt past the limit", () => {
    put("Asha", 1, 1000);
    expect(() => recordAttempt(e, S, { roundId: roundId(e), athleteId: idOf(e, "Asha"), attempt: 1, cm: 1100, result: "mark" })).toThrow(
      /already recorded/i,
    );
    expect(() => recordAttempt(e, S, { roundId: roundId(e), athleteId: idOf(e, "Asha"), attempt: 7, cm: 1100, result: "mark" })).toThrow(
      /6 attempts/,
    );
  });

  it("calls everyone for attempt one before anyone takes attempt two", () => {
    const first = nextAttempt(e, athleticsState(e).rounds[0])!;
    expect(first.attempt).toBe(1);
    put("Asha", 1, 1000);
    expect(nextAttempt(e, athleticsState(e).rounds[0])).toMatchObject({
      athleteId: idOf(e, "Bina"),
      attempt: 1,
    });
    put("Bina", 1, 1000);
    expect(nextAttempt(e, athleticsState(e).rounds[0])!.attempt).toBe(2);
  });

  it("will not take a time in a field event", () => {
    expect(() => recordTime(e, S, { roundId: roundId(e), athleteId: idOf(e, "Asha"), ms: 10_000 })).toThrow(
      /field event/i,
    );
  });
});

describe("the high jump countback", () => {
  let e: AthleticsEvent;
  beforeEach(() => {
    e = make("high_jump", ["Asha", "Bina", "Chitra"]);
    e = setHeights(e, S, [170, 175, 180, 185]);
  });

  const jump = (name: string, heightCm: number, result: "clear" | "fail" | "pass") =>
    (e = recordHeight(e, S, { roundId: roundId(e), athleteId: idOf(e, name), heightCm, result }));

  it("writes the attempts the way a card does", () => {
    jump("Asha", 170, "fail");
    jump("Asha", 170, "clear");
    const heights = placeOf(e, "Asha").heights!;
    expect(heights[0].notation).toBe("XO");
    expect(heights[0].cleared).toBe(true);
    expect(heights[0].failures).toBe(1);
  });

  it("ranks the higher bar first, whatever the failures", () => {
    jump("Asha", 170, "clear");
    jump("Asha", 175, "fail");
    jump("Asha", 175, "fail");
    jump("Asha", 175, "fail");
    jump("Bina", 170, "fail");
    jump("Bina", 170, "fail");
    jump("Bina", 170, "clear");
    jump("Bina", 175, "clear");
    expect(placeOf(e, "Bina").place).toBe(1);
    expect(placeOf(e, "Bina").mark).toBe("1.75");
  });

  it("separates an equal height by failures at that height", () => {
    // Both clear 1.75, but Asha first time and Bina on her second.
    jump("Asha", 175, "clear");
    jump("Bina", 175, "fail");
    jump("Bina", 175, "clear");
    expect(placeOf(e, "Asha").place).toBe(1);
    expect(placeOf(e, "Bina").place).toBe(2);
  });

  it("falls back to total failures when the height and its failures match", () => {
    // Both clear 1.75 first time, but Bina failed earlier in the competition.
    jump("Asha", 170, "clear");
    jump("Asha", 175, "clear");
    jump("Bina", 170, "fail");
    jump("Bina", 170, "clear");
    jump("Bina", 175, "clear");
    expect(placeOf(e, "Asha").failures).toBe(0);
    expect(placeOf(e, "Bina").failures).toBe(1);
    expect(placeOf(e, "Asha").place).toBe(1);
    expect(placeOf(e, "Bina").place).toBe(2);
  });

  it("reports a genuine tie rather than inventing a winner", () => {
    jump("Asha", 175, "clear");
    jump("Bina", 175, "clear");
    expect(placeOf(e, "Asha").place).toBe(1);
    expect(placeOf(e, "Bina").place).toBe(1);
    // The status stays "under way" until the third athlete has finished too — a tie at the top is
    // not a result while somebody is still jumping.
    expect(athleticsState(e).status).toMatch(/under way/);
    for (let i = 0; i < 3; i++) jump("Chitra", 170, "fail");
    // Two are still in, so the bar goes up. It is a tie only once both of them are out.
    expect(athleticsState(e).status).toMatch(/under way/);
    for (const who of ["Asha", "Bina"]) for (let i = 0; i < 3; i++) jump(who, 180, "fail");
    expect(athleticsState(e).status).toMatch(/Tied for first/);
  });

  it("ends an athlete's competition after three failures at one height", () => {
    jump("Asha", 170, "fail");
    jump("Asha", 170, "fail");
    jump("Asha", 170, "fail");
    expect(placeOf(e, "Asha").eliminated).toBe(true);
    expect(placeOf(e, "Asha").mark).toBe("NH");
    expect(() => recordHeight(e, S, { roundId: roundId(e), athleteId: idOf(e, "Asha"), heightCm: 170, result: "fail" })).toThrow(
      /competition is over/i,
    );
  });

  it("will not record a jump at a height already cleared", () => {
    jump("Asha", 170, "clear");
    expect(() => recordHeight(e, S, { roundId: roundId(e), athleteId: idOf(e, "Asha"), heightCm: 170, result: "fail" })).toThrow(
      /already cleared/i,
    );
  });

  it("keeps the bar at a height until the whole field has finished with it", () => {
    // The bug this pins: the bar used to move up as soon as *anyone* attempted a height, which sent
    // an athlete's second and third jumps to the next bar up. They still counted — against a height
    // they had never jumped at — and nothing showed it until the countback came out wrong.
    jump("Asha", 170, "clear");
    let bar = barStatus(e, athleticsState(e).rounds[0]);
    expect(bar.heightCm).toBe(170);
    // Asha is done with 170, so she is no longer offered it; the other two still are.
    expect(bar.remaining.map((p) => p.name).sort()).toEqual(["Bina", "Chitra"]);

    jump("Bina", 170, "fail");
    expect(barStatus(e, athleticsState(e).rounds[0]).heightCm).toBe(170);
    jump("Bina", 170, "clear");
    jump("Chitra", 170, "pass");
    // Now everyone has cleared, passed or gone out at 170, so the bar goes up.
    bar = barStatus(e, athleticsState(e).rounds[0]);
    expect(bar.heightCm).toBe(175);
    expect(bar.remaining).toHaveLength(3);
  });

  it("takes an athlete out of the bar once three failures end their competition", () => {
    for (let i = 0; i < 3; i++) jump("Asha", 170, "fail");
    const bar = barStatus(e, athleticsState(e).rounds[0]);
    expect(bar.heightCm).toBe(170);
    expect(bar.remaining.map((p) => p.name)).not.toContain("Asha");
  });

  it("counts a pass as neither a clearance nor a failure", () => {
    jump("Asha", 170, "pass");
    jump("Asha", 175, "clear");
    expect(placeOf(e, "Asha").failures).toBe(0);
    expect(placeOf(e, "Asha").cm).toBe(175);
  });
});

describe("heats", () => {
  it("sends the first of each heat through on place and the rest on time", () => {
    let e = make("100m", ["A1", "A2", "B1", "B2"], { qualifyByPlace: 1, qualifyByTime: 1 });
    const ids = Object.fromEntries(e.athletes.map((a) => [a.name, a.id]));
    // Two heats, replacing the single final the event was created with.
    e = { ...e, rounds: [] };
    e = addRound(e, S, { name: "Heat 1", kind: "heat", athleteIds: [ids.A1, ids.A2] });
    e = addRound(e, S, { name: "Heat 2", kind: "heat", athleteIds: [ids.B1, ids.B2] });
    const [h1, h2] = e.rounds;

    e = recordTime(e, S, { roundId: h1.id, athleteId: ids.A1, ms: 11_500 });
    e = recordTime(e, S, { roundId: h1.id, athleteId: ids.A2, ms: 12_500 });
    e = recordTime(e, S, { roundId: h2.id, athleteId: ids.B1, ms: 11_800 });
    e = recordTime(e, S, { roundId: h2.id, athleteId: ids.B2, ms: 12_000 });

    const through = qualifiers(e, athleticsState(e));
    // The two heat winners go through on place; the fastest loser on time is B2 at 12.00.
    expect(through.filter((q) => q.how === "place").map((q) => q.athleteId).sort()).toEqual(
      [ids.A1, ids.B1].sort(),
    );
    expect(through.filter((q) => q.how === "time")).toEqual([{ athleteId: ids.B2, how: "time" }]);
  });
});

describe("undo", () => {
  it("takes a time back out of the result", () => {
    let e = make("100m", ["Asha"]);
    e = recordTime(e, S, { roundId: roundId(e), athleteId: idOf(e, "Asha"), ms: 12_000 });
    expect(placeOf(e, "Asha").place).toBe(1);
    e = undoLastAthletics(e, e.marks.at(-1)!.id, S);
    expect(placeOf(e, "Asha").place).toBeNull();
    expect(placeOf(e, "Asha").mark).toBe("—");
  });

  it("takes a failed jump back, which can put an athlete back in the competition", () => {
    let e = make("high_jump", ["Asha"]);
    e = setHeights(e, S, [170]);
    for (let i = 0; i < 3; i++) {
      e = recordHeight(e, S, { roundId: roundId(e), athleteId: idOf(e, "Asha"), heightCm: 170, result: "fail" });
    }
    expect(placeOf(e, "Asha").eliminated).toBe(true);
    e = undoLastAthletics(e, e.marks.at(-1)!.id, S);
    expect(placeOf(e, "Asha").eliminated).toBe(false);
  });
});

describe("reading and writing marks", () => {
  it("writes a time the way athletics writes it", () => {
    expect(formatTime(10_490)).toBe("10.49");
    expect(formatTime(243_220)).toBe("4:03.22");
    expect(formatTime(7_721_500)).toBe("2:08:41.50");
    expect(formatTime(null)).toBe("—");
  });

  it("reads a time an official would type", () => {
    expect(parseTime("10.49")).toBe(10_490);
    expect(parseTime("4:03.22")).toBe(243_220);
    expect(parseTime("2:08:41.5")).toBe(7_721_500);
  });

  it("refuses a time it cannot read rather than guessing", () => {
    expect(parseTime("about ten")).toBeNull();
    expect(parseTime("")).toBeNull();
    expect(parseTime("-5")).toBeNull();
  });

  it("reads a distance in metres or in centimetres", () => {
    expect(parseMark("7.42")).toBe(742);
    expect(parseMark("742")).toBe(742);
    expect(parseMark("2.01")).toBe(201);
    expect(formatMark(742)).toBe("7.42");
  });
});

describe("access", () => {
  it("will not let a stranger record a result", () => {
    const e = make("100m", ["Asha"]);
    expect(() => recordTime(e, "9999999999", { roundId: roundId(e), athleteId: idOf(e, "Asha"), ms: 12_000 })).toThrow(
      AthleticsError,
    );
  });

  it("will not take a result before the event starts", () => {
    const preset = presetByKey("100m")!;
    const e = createAthleticsEvent({
      name: "100 m",
      venue: "",
      rules: preset.rules,
      athletes: [{ name: "Asha" }],
      organiser: S,
    });
    expect(() => recordTime(e, S, { roundId: e.rounds[0].id, athleteId: e.athletes[0].id, ms: 12_000 })).toThrow(
      /Start the event/i,
    );
  });
});
