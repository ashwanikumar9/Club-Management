/**
 * The cricket engine.
 *
 * Three things here are worth pinning down, because getting any of them wrong corrupts every
 * scorecard built on top: who is on strike after each ball, what the bowler is charged with, and
 * who the wicket belongs to. A wide costing the bowler a run but not the batter a ball, and a
 * leg-bye costing the bowler nothing at all, are the two that scorers and software both get wrong.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { availableBowlers, ballNotation, cricketState } from "@/lib/cricket/engine";
import {
  createCricketMatch,
  endInnings,
  recordBall,
  setBatters,
  setBowler,
  setToss,
  startCricketMatch,
  startNextInnings,
  undoLastCricket,
  CricketError,
} from "@/lib/cricket/mutations";
import { CRICKET_RULES } from "@/lib/cricket/rules";
import type { CricketMatch, CricketRules } from "@/lib/cricket/types";

const S = "9000000001";

const names = (n: number, prefix: string) =>
  Array.from({ length: n }, (_, i) => ({ name: `${prefix}${i + 1}`, jersey: String(i + 1) }));

function fresh(rules: Partial<CricketRules> = {}): CricketMatch {
  const m = createCricketMatch({
    title: "Final",
    venue: "Moin-ul-Haq",
    livestreamUrl: "",
    rules: {
      ...CRICKET_RULES,
      ...rules,
      powerplayOvers: Math.min(CRICKET_RULES.powerplayOvers, rules.oversPerInnings ?? CRICKET_RULES.oversPerInnings),
    },
    sides: {
      A: { name: "Patna", players: names(11, "A") },
      B: { name: "Bengal", players: names(11, "B") },
    },
    organiser: S,
  });
  return startCricketMatch(setToss(m, S, "A", "bat"), S);
}

/** The openers and the first bowler, which every test needs before a ball can be bowled. */
function opened(m: CricketMatch): CricketMatch {
  const bat = m.sides.A.players;
  const bowl = m.sides.B.players;
  return setBowler(setBatters(m, S, bat[0].id, bat[1].id), S, bowl[0].id);
}

const ball = (m: CricketMatch, input: Parameters<typeof recordBall>[2]) => recordBall(m, S, input).match;
const run = (m: CricketMatch, n: number) => ball(m, { batRuns: n });

/**
 * Makes sure somebody is bowling, alternating the two openers.
 *
 * A captain has to change the bowler every over, so a test that scores past one over has to as
 * well — the engine refuses two in a row, which is the point of that rule.
 */
function ensureBowler(m: CricketMatch): CricketMatch {
  const s = cricketState(m).current!;
  if (s.bowlerId || s.closed) return m;
  const bowlers = m.sides[s.bowlingSide].players;
  const pick = bowlers.find((p) => p.id !== s.previousBowlerId)!;
  return setBowler(m, S, pick.id);
}

/** One scoring shot, with a bowler found first if the over has just ended. */
const scored = (m: CricketMatch, n: number) => run(ensureBowler(m), n);

describe("strike", () => {
  let m: CricketMatch;
  beforeEach(() => {
    m = opened(fresh());
  });

  it("changes on an odd number of runs", () => {
    const a = m.sides.A.players;
    expect(cricketState(m).current!.strikerId).toBe(a[0].id);
    m = run(m, 1);
    expect(cricketState(m).current!.strikerId).toBe(a[1].id);
    m = run(m, 2);
    expect(cricketState(m).current!.strikerId).toBe(a[1].id);
    m = run(m, 3);
    expect(cricketState(m).current!.strikerId).toBe(a[0].id);
  });

  it("does not change on a boundary, which is not run", () => {
    const a = m.sides.A.players;
    m = ball(m, { batRuns: 4, boundary: "four" });
    expect(cricketState(m).current!.strikerId).toBe(a[0].id);
  });

  it("changes at the end of the over", () => {
    const a = m.sides.A.players;
    for (let i = 0; i < 6; i++) m = run(m, 0);
    expect(cricketState(m).current!.strikerId).toBe(a[1].id);
    expect(cricketState(m).current!.overs).toBe("1");
  });

  it("changes on runs taken off a wide", () => {
    const a = m.sides.A.players;
    m = ball(m, { extra: "wide", extraRuns: 1 });
    expect(cricketState(m).current!.strikerId).toBe(a[1].id);
  });
});

describe("what the ball costs", () => {
  let m: CricketMatch;
  beforeEach(() => {
    m = opened(fresh());
  });

  it("charges a wide to the bowler but not a ball to the batter", () => {
    m = ball(m, { extra: "wide" });
    const s = cricketState(m).current!;
    expect(s.runs).toBe(1);
    expect(s.extras.wides).toBe(1);
    expect(s.legalBalls).toBe(0);
    expect(s.batting[0].balls).toBe(0);
    expect(s.bowling[0].runs).toBe(1);
  });

  it("charges a no ball to the bowler and a ball faced to the batter", () => {
    m = ball(m, { extra: "no_ball", batRuns: 4, boundary: "four" });
    const s = cricketState(m).current!;
    expect(s.runs).toBe(5);
    expect(s.legalBalls).toBe(0);
    expect(s.batting[0].runs).toBe(4);
    expect(s.batting[0].balls).toBe(1);
    expect(s.bowling[0].runs).toBe(5);
  });

  it("charges leg byes to nobody but the total", () => {
    m = ball(m, { extra: "leg_bye", extraRuns: 2 });
    const s = cricketState(m).current!;
    expect(s.runs).toBe(2);
    expect(s.extras.legByes).toBe(2);
    expect(s.legalBalls).toBe(1);
    expect(s.batting[0].runs).toBe(0);
    expect(s.batting[0].balls).toBe(1);
    expect(s.bowling[0].runs).toBe(0);
  });

  it("counts a maiden only when the bowler conceded nothing", () => {
    for (let i = 0; i < 6; i++) m = run(m, 0);
    expect(cricketState(m).current!.bowling[0].maidens).toBe(1);
  });

  it("does not spoil a maiden with byes", () => {
    for (let i = 0; i < 5; i++) m = run(m, 0);
    m = ball(m, { extra: "bye", extraRuns: 2 });
    const s = cricketState(m).current!;
    expect(s.runs).toBe(2);
    expect(s.bowling[0].runs).toBe(0);
    expect(s.bowling[0].maidens).toBe(1);
  });
});

describe("wickets", () => {
  let m: CricketMatch;
  beforeEach(() => {
    m = opened(fresh());
  });

  it("gives the bowler a wicket for bowled and none for a run out", () => {
    const b = m.sides.B.players;
    m = ball(m, { wicket: { how: "bowled" } });
    expect(cricketState(m).current!.bowling[0].wickets).toBe(1);

    m = setBatters(m, S, m.sides.A.players[2].id);
    m = ball(m, { wicket: { how: "run_out", fielderId: b[3].id } });
    const s = cricketState(m).current!;
    expect(s.wickets).toBe(2);
    expect(s.bowling[0].wickets).toBe(1);
  });

  it("writes the dismissal the way a card reads it", () => {
    const b = m.sides.B.players;
    m = ball(m, { wicket: { how: "caught", fielderId: b[4].id } });
    expect(cricketState(m).current!.batting[0].howOut).toBe("c B5 b B1");
  });

  it("records a caught and bowled as one name", () => {
    const b = m.sides.B.players;
    m = ball(m, { wicket: { how: "caught", fielderId: b[0].id } });
    expect(cricketState(m).current!.batting[0].howOut).toBe("c & b B1");
  });

  it("can take the non-striker on a run out", () => {
    const a = m.sides.A.players;
    m = ball(m, { wicket: { how: "run_out", playerId: a[1].id } });
    const s = cricketState(m).current!;
    expect(s.batting.find((c) => c.playerId === a[1].id)!.out?.how).toBe("run_out");
    expect(s.strikerId).toBe(a[0].id);
  });

  it("records the fall of each wicket against the score", () => {
    m = run(m, 4);
    m = ball(m, { wicket: { how: "bowled" } });
    const fall = cricketState(m).current!.fallOfWickets;
    expect(fall).toHaveLength(1);
    expect(fall[0]).toMatchObject({ wicket: 1, runs: 4, overs: "0.2" });
  });

  it("refuses a dismissal that cannot happen off a wide", () => {
    expect(() => recordBall(m, S, { extra: "wide", wicket: { how: "bowled" } })).toThrow(CricketError);
    expect(() => recordBall(m, S, { extra: "wide", wicket: { how: "stumped" } })).not.toThrow();
  });

  it("allows only a run out on a free hit", () => {
    m = ball(m, { extra: "no_ball" });
    expect(cricketState(m).current!.freeHit).toBe(true);
    expect(() => recordBall(m, S, { wicket: { how: "bowled" } })).toThrow(/free hit/i);
    expect(() => recordBall(m, S, { wicket: { how: "run_out" } })).not.toThrow();
  });

  it("ends the innings when the side is all out", () => {
    const a = m.sides.A.players;
    // Eleven players, so ten wickets ends it, and a new batter comes in after each but the last.
    for (let i = 2; i <= 11; i++) {
      m = ball(ensureBowler(m), { wicket: { how: "bowled" } });
      if (i <= 10) m = setBatters(m, S, a[i].id);
    }
    const s = cricketState(m).current!;
    expect(s.wickets).toBe(10);
    expect(s.closed).toBe(true);
    expect(s.closedReason).toBe("all_out");
  });
});

describe("overs and bowlers", () => {
  it("counts overs in cricket's own notation", () => {
    let m = opened(fresh());
    m = run(m, 1);
    m = run(m, 0);
    m = run(m, 0);
    expect(cricketState(m).current!.overs).toBe("0.3");
  });

  it("will not let a bowler bowl two overs in a row", () => {
    let m = opened(fresh());
    for (let i = 0; i < 6; i++) m = run(m, 0);
    expect(() => setBowler(m, S, m.sides.B.players[0].id)).toThrow(/two overs in a row/i);
    expect(() => setBowler(m, S, m.sides.B.players[1].id)).not.toThrow();
  });

  it("holds a bowler to their quota", () => {
    let m = opened(fresh({ oversPerInnings: 4, maxOversPerBowler: 1, powerplayOvers: 0 }));
    for (let i = 0; i < 6; i++) m = run(m, 0);
    m = setBowler(m, S, m.sides.B.players[1].id);
    for (let i = 0; i < 6; i++) m = run(m, 0);
    expect(() => setBowler(m, S, m.sides.B.players[0].id)).toThrow(/1 over/i);
    const reasons = availableBowlers(m, cricketState(m).current!);
    expect(reasons.find((r) => r.playerId === m.sides.B.players[0].id)!.reason).toMatch(/bowled their/);
  });

  it("ends the innings when the overs run out", () => {
    let m = opened(fresh({ oversPerInnings: 1, maxOversPerBowler: 1, powerplayOvers: 0 }));
    for (let i = 0; i < 6; i++) m = run(m, 1);
    const s = cricketState(m).current!;
    expect(s.closed).toBe(true);
    expect(s.closedReason).toBe("overs");
    expect(s.runs).toBe(6);
  });
});

describe("the match", () => {
  /** Plays a whole innings of n runs in one over, so the second innings can be tested. */
  function innings(m: CricketMatch, runs: number): CricketMatch {
    const side = cricketState(m).current!.battingSide;
    const bat = m.sides[side].players;
    const bowl = m.sides[side === "A" ? "B" : "A"].players;
    void bowl;
    let next = setBowler(setBatters(m, S, bat[0].id, bat[1].id), S, bowl[0].id);
    for (let i = 0; i < runs; i++) next = scored(next, 1);
    return next;
  }

  it("sets a target after the first innings", () => {
    let m = fresh({ oversPerInnings: 50, maxOversPerBowler: 0 });
    m = endInnings(innings(m, 7), S, "declared");
    expect(cricketState(m).target).toBe(8);
  });

  it("declares the chasing side the winner once they pass the target", () => {
    let m = fresh({ oversPerInnings: 50, maxOversPerBowler: 0 });
    m = innings(m, 10);
    m = endInnings(m, S, "declared");
    m = startNextInnings(m, S);
    m = innings(m, 11);
    const s = cricketState(m);
    expect(s.complete).toBe(true);
    expect(s.winner).toBe("B");
    // No wickets down in the chase reads as ten, which is how cricket says it.
    expect(s.status).toMatch(/Bengal win by 10 wickets/);
  });

  it("calls a tie when the sides finish level", () => {
    let m = fresh({ oversPerInnings: 50, maxOversPerBowler: 0 });
    m = endInnings(innings(m, 10), S, "declared");
    m = startNextInnings(m, S);
    m = endInnings(innings(m, 10), S, "declared");
    const s = cricketState(m);
    expect(s.tied).toBe(true);
    expect(s.winner).toBeNull();
    expect(s.status).toMatch(/tied/i);
  });

  it("gives the margin in runs when the side batting first wins", () => {
    let m = fresh({ oversPerInnings: 50, maxOversPerBowler: 0 });
    m = endInnings(innings(m, 20), S, "declared");
    m = startNextInnings(m, S);
    m = endInnings(innings(m, 12), S, "declared");
    expect(cricketState(m).status).toMatch(/Patna win by 8 runs/);
  });

  it("counts the chase down from the target", () => {
    let m = fresh({ oversPerInnings: 2, maxOversPerBowler: 0, powerplayOvers: 0 });
    m = endInnings(innings(m, 10), S, "declared");
    m = startNextInnings(m, S);
    m = innings(m, 3);
    expect(cricketState(m).status).toMatch(/Bengal need 8 from 9 balls/);
  });
});

describe("undo", () => {
  it("takes the last ball back out of every total", () => {
    let m = opened(fresh());
    m = ball(m, { batRuns: 4, boundary: "four" });
    const target = m.events.at(-1)!.id;
    expect(cricketState(m).current!.runs).toBe(4);
    m = undoLastCricket(m, target, S);
    const s = cricketState(m).current!;
    expect(s.runs).toBe(0);
    expect(s.legalBalls).toBe(0);
    expect(s.batting[0].runs).toBe(0);
    expect(s.batting[0].fours).toBe(0);
  });

  it("will not take the same ball back twice", () => {
    let m = opened(fresh());
    m = run(m, 1);
    const target = m.events.at(-1)!.id;
    m = undoLastCricket(m, target, S);
    expect(() => undoLastCricket(m, target, S)).toThrow(/already been taken back/i);
  });

  it("brings a wicket back with the ball it was taken on", () => {
    let m = opened(fresh());
    m = ball(m, { wicket: { how: "bowled" } });
    const target = m.events.at(-1)!.id;
    m = undoLastCricket(m, target, S);
    const s = cricketState(m).current!;
    expect(s.wickets).toBe(0);
    expect(s.fallOfWickets).toHaveLength(0);
    expect(s.batting[0].out).toBeUndefined();
    expect(s.strikerId).toBe(m.sides.A.players[0].id);
  });
});

describe("the book", () => {
  it("writes each ball the way a scorer would", () => {
    const b = (input: Parameters<typeof recordBall>[2]) => {
      let m = opened(fresh());
      m = ball(m, input);
      return ballNotation(m.events.at(-1) as never);
    };
    expect(b({ batRuns: 0 })).toBe(".");
    expect(b({ batRuns: 4, boundary: "four" })).toBe("4");
    expect(b({ extra: "wide" })).toBe("wd");
    expect(b({ extra: "wide", extraRuns: 2 })).toBe("wd2");
    expect(b({ extra: "no_ball", batRuns: 1 })).toBe("nb1");
    expect(b({ extra: "leg_bye", extraRuns: 2 })).toBe("2lb");
    expect(b({ wicket: { how: "bowled" } })).toBe("W");
  });
});

describe("refusals", () => {
  it("will not take a ball before the batters are in", () => {
    const m = fresh();
    expect(() => recordBall(m, S, { batRuns: 1 })).toThrow(/on strike/i);
  });

  it("will not take a ball with nobody bowling", () => {
    const base = fresh();
    const m = setBatters(base, S, base.sides.A.players[0].id, base.sides.A.players[1].id);
    expect(() => recordBall(m, S, { batRuns: 1 })).toThrow(/who is bowling/i);
  });

  it("will not let somebody without access score", () => {
    const m = opened(fresh());
    expect(() => recordBall(m, "9999999999", { batRuns: 1 })).toThrow(/scoring access/i);
  });

  it("refuses a four that is not four runs", () => {
    const m = opened(fresh());
    expect(() => recordBall(m, S, { batRuns: 3, boundary: "four" })).toThrow(/four runs/i);
  });

  it("refuses runs off the bat on a wide", () => {
    const m = opened(fresh());
    expect(() => recordBall(m, S, { extra: "wide", batRuns: 2 })).toThrow(/off the bat/i);
  });
});
