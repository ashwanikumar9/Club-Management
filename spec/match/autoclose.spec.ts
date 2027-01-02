/**
 * A match that is over is not live, and one that everybody has walked away from closes by itself.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { athleticsState } from "@/lib/athletics/engine";
import { createAthleticsEvent, makeFinal, recordTime, reopenAthleticsEvent, splitIntoHeats, startAthleticsEvent } from "@/lib/athletics/mutations";
import { EVENT_PRESETS } from "@/lib/athletics/rules";
import type { AthleticsEvent } from "@/lib/athletics/types";
import { cricketState } from "@/lib/cricket/engine";
import { createCricketMatch, recordBall, reopenCricketMatch, setBatters, setBowler, setToss, startCricketMatch, startNextInnings } from "@/lib/cricket/mutations";
import { CRICKET_RULES } from "@/lib/cricket/rules";
import type { CricketMatch } from "@/lib/cricket/types";
import { matchClock as footballClock } from "@/lib/football/clock";
import { footballState } from "@/lib/football/engine";
import { createFootballMatch, goToPenalties, nextPeriod, pauseFootballClock, recordGoal, recordShootoutKick, setKickOff, startFootballClock, startFootballMatch } from "@/lib/football/mutations";
import { FOOTBALL_RULES } from "@/lib/football/rules";
import { matchClock as kabaddiClock } from "@/lib/kabaddi/clock";
import { kabaddiState } from "@/lib/kabaddi/engine";
import { closeKabaddiMatch, createKabaddiMatch, nextHalf, recordRaid, reopenKabaddiMatch, setFirstRaider, startKabaddiClock, startKabaddiMatch } from "@/lib/kabaddi/mutations";
import { KABADDI_RULES } from "@/lib/kabaddi/rules";
import { khoKhoState } from "@/lib/khokho/engine";
import { createKhoKhoMatch, nextTurn, recordOut, setFirstChaser, startKhoKhoClock, startKhoKhoMatch } from "@/lib/khokho/mutations";
import { KHO_KHO_RULES } from "@/lib/khokho/rules";
import { addScorer } from "@/lib/match/access";
import { closesAt, isFinished, lastChange, settled, settledRow } from "@/lib/match/autoclose";
import { matchState } from "@/lib/rally/engine";
import { addPoint, createMatch, reopenMatch, startMatch } from "@/lib/rally/mutations";
import { SPORTS } from "@/lib/rally/sports";
import type { Match } from "@/lib/rally/types";
import { cricketCards, footballCards, kabaddiCards, khoKhoCards } from "@/lib/team-matches";

const ORG = "u_organiser0001";
const HELPER = "u_helper000001";
const MIN = 60_000;
const START = Date.parse("2027-01-02T10:00:00Z");

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(START); });
afterEach(() => { vi.useRealTimers(); });
const wait = (minutes: number) => vi.setSystemTime(Date.now() + minutes * MIN);
const sides = { A: { name: "Patna", players: [{ name: "Asha" }, { name: "Bina" }] }, B: { name: "Ranchi", players: [{ name: "Chitra" }, { name: "Devi" }] } };
const base = { title: "", venue: "", livestreamUrl: "", sides, organiser: ORG };

/** To `points` in one game: short enough to finish by hand. */
function rally(points: number): Match {
  let m = createMatch({ ...base, sport: "badminton", format: "doubles", rules: { ...SPORTS.badminton.rules, bestOf: 1, pointsPerSet: points, decidingSetPoints: points, winBy: 1, cap: null } } as never);
  m = startMatch(m, ORG);
  return m;
}
const point = (m: Match, side: "A" | "B") => addPoint(m, side, ORG).match;
const kabaddi = () => startKabaddiMatch(setFirstRaider(createKabaddiMatch({ ...base, rules: KABADDI_RULES }), ORG, "A"), ORG);
const football = () => startFootballMatch(setKickOff(createFootballMatch({ ...base, rules: FOOTBALL_RULES }), ORG, "A"), ORG);
const khokho = () => startKhoKhoMatch(setFirstChaser(createKhoKhoMatch({ ...base, rules: KHO_KHO_RULES }), ORG, "A"), ORG);
const raid = (m: ReturnType<typeof kabaddi>, side: "A" | "B") => recordRaid(m, ORG, { side, touches: 1, bonus: false, raiderOut: false } as never).match;

describe("rally sports", () => {
  it("is finished with the last point, and not live while it waits to be closed", () => {
    let m = point(point(rally(3), "A"), "A");
    expect(isFinished("matches", m, Date.now())).toBe(false);
    m = point(m, "A");
    expect(isFinished("matches", m, Date.now())).toBe(true);
    expect(m.status).toBe("live"); // the last point can still be taken back
  });

  it("closes with its result an hour after the last point, and not a minute before", () => {
    let m = rally(3);
    for (let i = 0; i < 3; i++) { wait(1); m = point(m, "A"); }
    const last = Date.now();
    wait(59);
    expect(settled("matches", m, Date.now())).toBe(m);
    wait(1);
    const closed = settled("matches", m, Date.now());
    expect(closed).toMatchObject({ status: "closed", autoClosed: true, closedAt: new Date(last).toISOString(), outcome: undefined, activeScorer: undefined });
    expect(matchState(closed).winner).toBe("A");
    expect(closed.history.at(-1)).toMatchObject({ kind: "close", summary: "Closed automatically: nothing changed for an hour" });
    expect(closed.events).toEqual(m.events);
  });

  it("does not give a match to whoever was ahead when it stopped", () => {
    const m = point(point(rally(21), "A"), "A");
    wait(61);
    const closed = settled("matches", m, Date.now());
    expect(closed.outcome).toEqual({ type: "no_result" });
    expect(matchState(closed).winner).toBeNull();
  });

  it("is the same on every phone, and on the same phone a day later", () => {
    const m = point(rally(21), "A");
    wait(61);
    const first = settled("matches", m, Date.now());
    wait(24 * 60);
    expect(settled("matches", JSON.parse(JSON.stringify(m)) as Match, Date.now())).toEqual(first);
    expect(settled("matches", first, Date.now())).toBe(first);
  });
});

describe("any change", () => {
  it("starts the hour again, including one that is not a score", () => {
    let m = point(rally(21), "A");
    wait(50);
    m = addScorer(m, ORG, HELPER);
    wait(50);
    expect(settled("matches", m, Date.now()).status).toBe("live");
    wait(10);
    expect(settled("matches", m, Date.now()).status).toBe("closed");
  });

  it("counts from when the database saw it, if the scorer's phone has the wrong time", () => {
    const m = point(rally(21), "A"); // stamped by a phone three hours slow
    const arrived = START + 180 * MIN;
    expect(closesAt("matches", m, arrived)).toBe(arrived + 60 * MIN);
    expect(settled("matches", m, arrived + 59 * MIN, arrived)).toBe(m);
  });

  it("is not a date somebody wrote for later", () => {
    const m = { ...rally(21), schedule: { at: undefined, date: "2030-01-01", time: "10:00" }, title: "2031-01-01T00:00:00Z" } as never as Match;
    expect(lastChange(m)).toBe(START);
  });
});

describe("a match that has not started, or is closed", () => {
  it("is left alone however old it is", () => {
    const scheduled = createKabaddiMatch({ ...base, rules: KABADDI_RULES });
    const closed = closeKabaddiMatch(raid(kabaddi(), "A"), ORG);
    wait(60 * 24 * 365);
    expect(settled("kabaddi", scheduled, Date.now())).toBe(scheduled);
    expect(settled("kabaddi", closed, Date.now())).toBe(closed);
  });
});

describe("kabaddi and kho-kho", () => {
  it("is finished when the last clock runs out, and stands as it is an hour later", () => {
    let m = raid(kabaddi(), "A");
    wait(20);
    expect(isFinished("kabaddi", m, Date.now())).toBe(false); // half time
    m = startKabaddiClock(nextHalf(m, ORG), ORG);
    wait(10);
    m = raid(m, "B");
    m = raid(m, "A");
    expect(isFinished("kabaddi", m, Date.now())).toBe(false);
    wait(10);
    expect(isFinished("kabaddi", m, Date.now())).toBe(true);
    wait(59);
    expect(settled("kabaddi", m, Date.now())).toBe(m);
    wait(1);
    const closed = settled("kabaddi", m, Date.now());
    expect(closed.outcome).toBeUndefined();
    expect(kabaddiState(closed).winner).toBe("A");
    expect(kabaddiClock(closed, Date.now())).toMatchObject({ running: false, remainingMs: 0 });
  });

  it("has no winner when it stopped in the first half", () => {
    const m = raid(kabaddi(), "A");
    wait(20 + 60);
    const closed = settled("kabaddi", m, Date.now());
    expect(closed.outcome).toEqual({ type: "no_result" });
    expect(kabaddiState(closed).winner).toBeNull();
  });

  it("goes through every turn of kho-kho the same way", () => {
    let m = recordOut(khokho(), ORG).match;
    wait(5);
    for (let turn = 2; turn <= KHO_KHO_RULES.innings * 2; turn++) m = startKhoKhoClock(nextTurn(m, ORG), ORG);
    expect(isFinished("khokho", m, Date.now())).toBe(false);
    wait(KHO_KHO_RULES.turnMinutes);
    expect(isFinished("khokho", m, Date.now())).toBe(true);
    wait(60);
    expect(khoKhoState(settled("khokho", m, Date.now())).winner).toBe("A");
  });
});

describe("football", () => {
  it("is not forgotten just because nobody scores for a whole half", () => {
    const m = football();
    wait(70); // 45 minutes of play and then some, with nothing to record
    expect(settled("football", m, Date.now())).toBe(m);
    wait(45 + 60 - 70);
    expect(settled("football", m, Date.now()).outcome).toEqual({ type: "no_result" });
  });

  it("keeps a full-time score, and a draw is a draw", () => {
    let m = recordGoal(football(), ORG, { side: "B" } as never).match;
    wait(45);
    m = startFootballClock(nextPeriod(m, ORG), ORG);
    wait(50);
    expect(isFinished("football", m, Date.now())).toBe(false); // stoppage time has no end of its own
    wait(60);
    const closed = settled("football", m, Date.now());
    expect(footballState(closed).winner).toBe("B");
    expect(footballClock(closed, Date.now()).running).toBe(false);

    let level = nextPeriod(football(), ORG);
    level = pauseFootballClock(startFootballClock(level, ORG), ORG);
    wait(61);
    expect(footballState(settled("football", level, Date.now()))).toMatchObject({ winner: null, score: { A: 0, B: 0 } });
    expect(settled("football", level, Date.now()).outcome).toBeUndefined();
  });

  it("is finished with the kick that decides a shootout", () => {
    let m = nextPeriod(football(), ORG);
    m = goToPenalties(m, ORG);
    for (let i = 0; i < 3; i++) for (const side of ["A", "B"] as const) if (!footballState(m).shootoutWinner) m = recordShootoutKick(m, ORG, { side, scored: side === "A" });
    expect(isFinished("football", m, Date.now())).toBe(true);
  });
});

describe("cricket", () => {
  const over = (m: CricketMatch, runs: number) => {
    const s = cricketState(m).current!;
    const [x, y] = m.sides[s.battingSide].players;
    const bowler = m.sides[s.battingSide === "A" ? "B" : "A"].players[0];
    m = setBowler(setBatters(m, ORG, x.id, y.id), ORG, bowler.id);
    for (let i = 0; i < 6 && !cricketState(m).current?.closed; i++) m = recordBall(m, ORG, { batRuns: i === 0 ? runs : 0 }).match;
    return m;
  };
  const start = () =>
    startCricketMatch(setToss(createCricketMatch({ ...base, rules: { ...CRICKET_RULES, oversPerInnings: 1, playersPerSide: 2, maxOversPerBowler: 0, powerplayOvers: 0 } }), ORG, "A", "bat"), ORG);

  it("is finished with the last ball, and closes with the result", () => {
    let m = over(start(), 4);
    expect(isFinished("cricket", m, Date.now())).toBe(false);
    m = over(startNextInnings(m, ORG), 2);
    expect(isFinished("cricket", m, Date.now())).toBe(true);
    wait(60);
    const closed = settled("cricket", m, Date.now());
    expect(closed).toMatchObject({ status: "closed", autoClosed: true });
    expect(cricketState(closed).winner).toBe("A");
  });

  it("stopped between innings has no result, and can be carried on when the rain stops", () => {
    const m = { ...over(start(), 4), scorers: [HELPER] };
    wait(90);
    const closed = settled("cricket", m, Date.now());
    expect(closed.outcome).toEqual({ type: "no_result" });
    const again = reopenCricketMatch(closed, HELPER);
    expect(again).toMatchObject({ status: "live", outcome: undefined, autoClosed: undefined });
    expect(settled("cricket", again, Date.now())).toBe(again);
    expect(cricketState(over(startNextInnings(again, HELPER), 6)).winner).toBe("B");
  });
});

describe("what the front page says about it", () => {
  const out = (m: ReturnType<typeof khokho>) => recordOut(m, ORG, { kind: "touch" } as never);
  const noResult = { status: "closed", autoClosed: true, outcome: { type: "no_result" } } as const;

  it("names nobody, and calls nothing a tie, when a match was left halfway", () => {
    const k = { ...raid(kabaddi(), "A"), ...noResult };
    const f = { ...recordGoal(football(), ORG, { side: "A" } as never).match, ...noResult };
    const first = out(khokho());
    const kk = { ...("match" in first ? (first as { match: ReturnType<typeof khokho> }).match : (first as ReturnType<typeof khokho>)), ...noResult };
    const c = { ...startCricketMatch(setToss(createCricketMatch({ ...base, rules: CRICKET_RULES }), ORG, "A", "bat"), ORG), ...noResult };
    for (const [card] of [kabaddiCards([k], START), footballCards([f], START), khoKhoCards([kk], START), cricketCards([c], START)]) {
      expect(card.winner, card.sport).toBeNull();
      expect(card.note, card.sport).toMatch(/no result/i);
      expect(card.note, card.sport).not.toMatch(/\b(win|won|tied|drawn)\b/i);
    }
  });

  it("says a walkover was a walkover", () => {
    const [card] = khoKhoCards([{ ...khokho(), status: "closed", outcome: { type: "forfeit", winner: "B" } }], START);
    expect(card).toMatchObject({ winner: "B", note: "Ranchi win by walkover." });
  });

  it("gives the result as soon as it is known, penalties included", () => {
    let m = goToPenalties(nextPeriod(football(), ORG), ORG);
    for (let i = 0; i < 3; i++) {
      m = recordShootoutKick(m, ORG, { side: "A", scored: true } as never);
      m = recordShootoutKick(m, ORG, { side: "B", scored: false } as never);
    }
    const [card] = footballCards([m], START);
    expect(card).toMatchObject({ finished: true });
    expect(card.note).toMatch(/Patna won 3–0 on penalties/);
    expect(footballCards([football()], START)[0].note).toBeUndefined();
  });
});

describe("athletics", () => {
  const race = (n: number): AthleticsEvent =>
    createAthleticsEvent({ name: "100 m", venue: "", organiser: ORG, rules: { ...EVENT_PRESETS.find((p) => p.key === "100m")!.rules }, athletes: Array.from({ length: n }, (_, i) => ({ name: `Runner ${i + 1}` })) } as never);
  const runAll = (e: AthleticsEvent) => {
    for (const r of e.rounds) for (const [i, id] of r.athleteIds.entries()) {
      if (!athleticsState(e).rounds.find((x) => x.round.id === r.id)!.placings.find((p) => p.athleteId === id)?.place) e = recordTime(e, ORG, { roundId: r.id, athleteId: id, ms: 12_000 + i * 100 });
    }
    return e;
  };

  it("closes an hour after the last time in a straight final", () => {
    const e = runAll(startAthleticsEvent(race(4), ORG));
    expect(isFinished("athletics", e, Date.now())).toBe(true);
    wait(60);
    expect(settled("athletics", e, Date.now())).toMatchObject({ status: "closed", autoClosed: true });
  });

  it("waits all day between the heats and the final", () => {
    let e = runAll(startAthleticsEvent(splitIntoHeats(race(20), ORG), ORG));
    expect(isFinished("athletics", e, Date.now())).toBe(false);
    wait(5 * 60);
    expect(settled("athletics", e, Date.now())).toBe(e);
    e = makeFinal(e, ORG);
    wait(5 * 60); // the final has been drawn and not run
    expect(settled("athletics", e, Date.now())).toBe(e);
    wait(8 * 60);
    expect(settled("athletics", e, Date.now()).status).toBe("closed");
  });

  it("can be carried on by whoever was recording it", () => {
    const e = { ...runAll(startAthleticsEvent(race(3), ORG)), scorers: [HELPER] };
    wait(60);
    expect(reopenAthleticsEvent(settled("athletics", e, Date.now()), HELPER)).toMatchObject({ status: "live", autoClosed: undefined });
  });
});

describe("opening one again", () => {
  it("is for anybody who was scoring it, when it closed by itself", () => {
    const m = addScorer(point(rally(21), "A"), ORG, HELPER);
    wait(61);
    const again = reopenMatch(settled("matches", m, Date.now()), HELPER);
    expect(again).toMatchObject({ status: "live", activeScorer: HELPER, autoClosed: undefined, closedAt: undefined });
    expect(settled("matches", again, Date.now())).toBe(again);
  });

  it("is still only for the organiser when a person closed it", () => {
    const m = addScorer(raid(kabaddi(), "A"), ORG, HELPER);
    expect(() => reopenKabaddiMatch(closeKabaddiMatch(m, ORG), HELPER)).toThrow(/Only the organiser/);
    wait(200);
    expect(() => reopenKabaddiMatch(settled("kabaddi", m, Date.now()), "u_stranger00001")).toThrow(/Only the organiser/);
  });
});

describe("where the app is not running to do it", () => {
  it("is worked out from the row, and other records are left as they are", () => {
    const m = point(rally(21), "A");
    wait(61);
    expect(settledRow("matches", { data: m, updated_at: new Date(START).toISOString() }).status).toBe("closed");
    expect(settledRow("matches", { data: m, updated_at: new Date(Date.now() - 5 * MIN).toISOString() })).toBe(m);
    const broken = { status: "live" } as never;
    expect(settledRow("cricket", { data: broken })).toBe(broken);
    expect(settledRow("meets", { data: broken })).toBe(broken);
  });
});
