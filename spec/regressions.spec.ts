/**
 * Faults found by playing whole games, each pinned so it cannot come back.
 *
 * Every test here failed against the version before the simulation. They are kept together rather than
 * spread across the sports because they share a cause: each rule was right on its own and wrong in the
 * situation that only comes up when somebody plays to the end.
 */
import { describe, expect, it } from "vitest";
import { athleticsState } from "@/lib/athletics/engine";
import {
  createAthleticsEvent,
  heatPlan,
  makeFinal,
  recordAttempt,
  recordHeight,
  recordTime,
  setJumpOffWinner,
  splitIntoHeats,
  startAthleticsEvent,
} from "@/lib/athletics/mutations";
import { EVENT_PRESETS } from "@/lib/athletics/rules";
import type { AthleticsEvent } from "@/lib/athletics/types";
import { ballNotation, cricketState } from "@/lib/cricket/engine";
import {
  createCricketMatch,
  recordBall,
  recordPenalty,
  retireBatter,
  setBatters,
  setBowler,
  setToss,
  startCricketMatch,
  startNextInnings,
  stepBackCricket,
} from "@/lib/cricket/mutations";
import { CRICKET_RULES } from "@/lib/cricket/rules";
import type { CricketMatch, CricketRules } from "@/lib/cricket/types";
import { footballState } from "@/lib/football/engine";
import { createFootballMatch, recordCard, recordSubstitution, setKickOff, startFootballMatch } from "@/lib/football/mutations";
import { FOOTBALL_RULES } from "@/lib/football/rules";
import { kabaddiState } from "@/lib/kabaddi/engine";
import { createKabaddiMatch, recordRaid, setFirstRaider, startKabaddiMatch } from "@/lib/kabaddi/mutations";
import { KABADDI_RULES } from "@/lib/kabaddi/rules";
import { createMeet } from "@/lib/meet/meet";
import { netRunRate, rankGroup, type GroupResult } from "@/lib/tournament/ranking";

const S = "9000000001";
const squad = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => ({ name: `${prefix}${i + 1}`, jersey: String(i + 1) }));

describe("cricket", () => {
  const fresh = (rules: Partial<CricketRules> = {}, n = 11): CricketMatch => {
    const m = createCricketMatch({
      title: "T",
      venue: "",
      livestreamUrl: "",
      rules: { ...CRICKET_RULES, oversPerInnings: 2, maxOversPerBowler: 0, powerplayOvers: 0, playersPerSide: n, ...rules },
      sides: { A: { name: "Patna", players: squad("A", n) }, B: { name: "Ranchi", players: squad("B", n) } },
      organiser: S,
    });
    return open(startCricketMatch(setToss(m, S, "A", "bat"), S));
  };
  const now = (m: CricketMatch) => cricketState(m).current!;
  const open = (m: CricketMatch) => {
    const s = now(m);
    const [a, b] = m.sides[s.battingSide].players;
    return setBowler(setBatters(m, S, a.id, b.id), S, m.sides[s.bowlingSide].players[0].id);
  };
  const ball = (m: CricketMatch, b: Parameters<typeof recordBall>[2]) => recordBall(m, S, b).match;
  const over = (m: CricketMatch, runs: number[]) => {
    for (const r of runs) {
      const s = now(m);
      if (!s.bowlerId) m = setBowler(m, S, m.sides[s.bowlingSide].players.find((p) => p.id !== s.previousBowlerId)!.id);
      m = ball(m, { batRuns: r });
    }
    return m;
  };

  it("ends the chase on the winning run, with balls in hand", () => {
    let m = over(fresh({ oversPerInnings: 1 }), [1, 0, 0, 0, 0, 0]);
    m = over(open(startNextInnings(m, S)), [2]);
    const s = cricketState(m);
    expect(s.innings[1].closed).toBe(true);
    expect(s.complete).toBe(true);
    expect(s.winner).toBe("B");
    expect(() => over(m, [1])).toThrow();
  });

  it("keeps a free hit alive through a wide", () => {
    let m = ball(fresh(), { extra: "no_ball" });
    expect(now(m).freeHit).toBe(true);
    m = ball(m, { extra: "wide" });
    expect(now(m).freeHit).toBe(true);
    m = ball(m, { batRuns: 0 });
    expect(now(m).freeHit).toBe(false);
  });

  it("lets a batter who retired hurt come back, and never one who is out", () => {
    let m = fresh();
    const [a, b, c] = m.sides.A.players;
    m = retireBatter(m, S, a.id, false);
    m = setBatters(m, S, c.id, b.id);
    m = ball(m, { wicket: { how: "bowled", playerId: c.id } });
    expect(() => setBatters(m, S, c.id, b.id)).toThrow();
    expect(now(setBatters(m, S, a.id, b.id)).strikerId).toBe(a.id);
  });

  it("counts the runs made before a run out", () => {
    const m = fresh();
    const s = now(ball(m, { batRuns: 1, wicket: { how: "run_out", playerId: m.sides.A.players[1].id } }));
    expect([s.runs, s.wickets]).toEqual([1, 1]);
  });

  it("writes a wicket off a wide as both", () => {
    const m = fresh();
    const made = recordBall(m, S, { extra: "wide", wicket: { how: "stumped", playerId: m.sides.A.players[0].id } }).ball;
    expect(ballNotation(made)).toMatch(/W.*wd/);
  });

  it("lets the last one stand when the rules say so", () => {
    let m = fresh({ lastManStands: true }, 2);
    m = ball(m, { wicket: { how: "bowled", playerId: m.sides.A.players[0].id } });
    expect(now(m).alone).toBe(true);
    expect(now(m).closed).toBe(false);
    m = ball(m, { batRuns: 2 });
    expect(now(m).runs).toBe(2);
    m = ball(m, { wicket: { how: "bowled", playerId: m.sides.A.players[1].id } });
    expect(cricketState(m).innings[0].closed).toBe(true);
  });

  it("gives penalty runs to the side that is owed them", () => {
    expect(now(recordPenalty(fresh(), S, "A", 5)).runs).toBe(5);
    // To the side in the field: nothing now, and five on the board when they come out to bat.
    let m = recordPenalty(fresh({ oversPerInnings: 1 }), S, "B", 5);
    expect(now(m).runs).toBe(0);
    m = open(startNextInnings(over(m, [0, 0, 0, 0, 0, 0]), S));
    expect(now(m).runs).toBe(5);
  });

  it("steps back over the end of an innings", () => {
    let m = over(fresh({ oversPerInnings: 1 }), [1, 1, 1, 1, 1, 4]);
    m = open(startNextInnings(m, S));
    for (let i = 0; i < 5 && m.innings === 2; i++) m = stepBackCricket(m, S);
    expect(m.innings).toBe(1);
    m = cricketState(m).innings[0].closed ? stepBackCricket(m, S) : m;
    expect(cricketState(m).innings[0].runs).toBe(5);
    expect(cricketState(m).innings[0].closed).toBe(false);
  });
});

describe("football", () => {
  const live = () => {
    const m = createFootballMatch({
      title: "T",
      venue: "",
      livestreamUrl: "",
      rules: { ...FOOTBALL_RULES },
      sides: { A: { name: "Patna", players: squad("A", 14) }, B: { name: "Ranchi", players: squad("B", 14) } },
      organiser: S,
    } as never);
    return startFootballMatch(setKickOff(m, S, "A"), S);
  };

  it("will not book somebody who has already been sent off", () => {
    let m = live();
    const id = m.sides.A.players[4].id;
    m = recordCard(recordCard(m, S, { side: "A", playerId: id, colour: "yellow" }), S, { side: "A", playerId: id, colour: "yellow" });
    expect(footballState(m).sides.A.onPitch).not.toContain(id);
    expect(() => recordCard(m, S, { side: "A", playerId: id, colour: "yellow" })).toThrow();
  });

  it("will not spend a substitution on nobody", () => {
    expect(() => recordSubstitution(live(), S, { side: "A" })).toThrow();
  });
});

describe("kabaddi do-or-die", () => {
  it("puts the raider out for coming back with nothing, and is not a super tackle", () => {
    let m = createKabaddiMatch({
      title: "T",
      venue: "",
      livestreamUrl: "",
      rules: { ...KABADDI_RULES },
      sides: { A: { name: "Patna", players: squad("A", 7) }, B: { name: "Ranchi", players: squad("B", 7) } },
      organiser: S,
    } as never);
    m = startKabaddiMatch(setFirstRaider(m, S, "A"), S);
    for (let i = 0; i < 4; i++) m = recordRaid(m, S, {}).match;
    expect(kabaddiState(m).nextIsDoOrDie).toBe(true);
    m = recordRaid(m, S, {}).match;
    const s = kabaddiState(m);
    expect(s.score).toEqual({ A: 0, B: 1 });
    expect(s.onMat).toEqual({ A: 6, B: 7 });
    expect(s.raids.at(-1)!.superTackle).toBe(false);
  });
});

describe("athletics", () => {
  const event = (key: string, n: number, extra = {}): AthleticsEvent =>
    startAthleticsEvent(
      createAthleticsEvent({
        name: key,
        venue: "",
        rules: EVENT_PRESETS.find((p) => p.key === key)!.rules,
        athletes: squad("R", n),
        organiser: S,
        ...extra,
      }),
      S,
    );

  it("splits a field too big for the track into heats, and makes a final of eight", () => {
    let e = createAthleticsEvent({ name: "100", venue: "", rules: EVENT_PRESETS.find((p) => p.key === "100m")!.rules, athletes: squad("R", 20), organiser: S });
    expect(heatPlan(e)).toEqual({ heats: 3, byPlace: 2, byTime: 2 });
    e = startAthleticsEvent(splitIntoHeats(e, S), S);
    expect(e.rounds.map((r) => r.athleteIds.length)).toEqual([7, 7, 6]);
    expect(() => makeFinal(e, S)).toThrow(/not finished/);
    let t = 11_000;
    for (const r of e.rounds) for (const id of r.athleteIds) e = recordTime(e, S, { roundId: r.id, athleteId: id, ms: (t += 10) } as never);
    e = makeFinal(e, S);
    expect(e.rounds.at(-1)!.kind).toBe("final");
    expect(e.rounds.at(-1)!.athleteIds).toHaveLength(8);
  });

  it("gives the last three throws to the best eight only", () => {
    let e = event("shot_put", 10);
    const roundId = e.rounds[0].id;
    for (let attempt = 1; attempt <= 3; attempt++) {
      e.athletes.forEach((a, i) => (e = recordAttempt(e, S, { roundId, athleteId: a.id, attempt, cm: 1000 + i * 10, result: "mark" })));
    }
    const weakest = e.athletes[0].id;
    const best = e.athletes[9].id;
    expect(() => recordAttempt(e, S, { roundId, athleteId: weakest, attempt: 4, cm: 2000, result: "mark" })).toThrow();
    expect(() => recordAttempt(e, S, { roundId, athleteId: best, attempt: 4, cm: 1200, result: "mark" })).not.toThrow();
  });

  it("ends a jumper's day on three failures in a row, even across two heights", () => {
    let e = event("high_jump", 2, { heights: [150, 155, 160] });
    const roundId = e.rounds[0].id;
    const [a] = e.athletes;
    const jump = (heightCm: number, result: "clear" | "fail" | "pass") => (e = recordHeight(e, S, { roundId, athleteId: a.id, heightCm, result }));
    jump(150, "clear");
    jump(155, "fail");
    jump(155, "pass");
    jump(160, "fail");
    jump(160, "fail");
    expect(() => jump(160, "fail")).toThrow();
  });

  it("settles a dead heat for first with a jump-off", () => {
    let e = event("high_jump", 2, { heights: [150] });
    const roundId = e.rounds[0].id;
    for (const a of e.athletes) e = recordHeight(e, S, { roundId, athleteId: a.id, heightCm: 150, result: "clear" });
    expect(athleticsState(e).overall.map((p) => p.place)).toEqual([1, 1]);
    e = setJumpOffWinner(e, S, e.athletes[1].id);
    const placed = athleticsState(e).overall;
    expect(placed.map((p) => p.place)).toEqual([1, 2]);
    expect(placed[0].athleteId).toBe(e.athletes[1].id);
  });
});

describe("a sports meet", () => {
  it("can hold athletics beside everything else", () => {
    const made = createMeet({
      name: "Sports day",
      venue: "",
      city: "",
      startDate: "",
      endDate: "",
      organiser: S,
      events: [
        { sport: "cricket", format: "team" },
        { sport: "athletics", format: "singles", name: "100 m" },
      ],
    } as never);
    expect(made.meet.events).toHaveLength(2);
    expect(made.tournaments).toHaveLength(1);
    expect(made.athletics).toHaveLength(1);
    expect(made.meet.events[1].athleticsId).toBe(made.athletics[0].id);
  });
});

describe("league tables", () => {
  const game = (a: string, b: string, x: number, y: number, more: Partial<GroupResult> = {}): GroupResult => ({
    a,
    b,
    winner: x === y ? null : x > y ? "A" : "B",
    score: { A: x, B: y },
    games: { A: x, B: y },
    points: { A: x, B: y },
    team: true,
    setsToWin: 1,
    setPoints: 1,
    ...more,
  }) as GroupResult;

  it("puts goal difference before who beat whom in football", () => {
    // B beat A, but A's goal difference is far better.
    const rows = rankGroup(["A", "B", "C"], [game("A", "B", 0, 1), game("A", "C", 9, 0), game("B", "C", 0, 1)], { win: 3, loss: 0, draw: 1 } as never, "football");
    expect(rows[0].entryId).toBe("A");
  });

  it("works out a net run rate, and only for cricket figures", () => {
    const row = { pointsFor: 120, ballsFor: 120, pointsAgainst: 100, ballsAgainst: 120 } as never;
    expect(netRunRate(row)).toBeCloseTo(1, 5);
  });
});
