/**
 * The kho-kho engine.
 *
 * The rules being tested, from the KKFI rulebook and the Ultimate Kho Kho league rules:
 *   - a match is innings of two turns; each innings gives both sides one turn chasing
 *   - the side chasing in turn 1 chases again in every odd turn
 *   - the chasing side scores for each runner put out; the defending side scores nothing for
 *     surviving under KKFI rules, and Dream Run points under league rules
 *   - runners enter in batches of three; the next batch comes on when the last of this one is out
 *   - all nine out in one turn is an all out, and the runners come back and keep going
 *   - a first-innings turn can be declared only once the chasers are past the declare threshold
 *
 * The derivations are the hard part, not the arithmetic: which side is chasing, which batch is on,
 * and whether a Dream Run is owed all come out of the turn number and the log rather than a counter,
 * so these tests mostly exercise that rather than addition.
 */
import { describe, expect, it } from "vitest";
import {
  batchSurvivedMs,
  canDeclare,
  chasingIn,
  computeKhoKhoState,
  dreamRunsOwed,
  runnersOnField,
} from "../../src/lib/khokho/engine";
import { KHO_KHO_RULES, ULTIMATE_KHO_KHO_RULES, dreamRunsEarned, inningsOfTurn, turnsInMatch } from "../../src/lib/khokho/rules";
import type { KhoKhoEvent, KhoKhoSide, OutKind } from "../../src/lib/khokho/types";

let order = 0;
const out = (turn = 1, how: OutKind = "touch", atMs?: number): KhoKhoEvent => {
  order += 1;
  return {
    kind: "out",
    id: `o${order}`,
    order,
    // The engine takes the chasing side from the turn, so whatever is written here is ignored. It is
    // set to A deliberately: a test that passed only because the fixture guessed right would be
    // testing the fixture.
    side: "A",
    how,
    turn,
    atMs,
    createdAt: new Date(2026, 0, 1, 0, 0, order).toISOString(),
    createdBy: "@scorer",
  };
};

const dreamRun = (turn = 1, points = 1, batch = 1): KhoKhoEvent => {
  order += 1;
  return {
    kind: "dream_run",
    id: `d${order}`,
    order,
    side: "A",
    points,
    batch,
    turn,
    createdAt: new Date(2026, 0, 1, 0, 0, order).toISOString(),
    createdBy: "@scorer",
  };
};

const technical = (side: KhoKhoSide, points = 1, turn = 1): KhoKhoEvent => {
  order += 1;
  return {
    kind: "technical",
    id: `t${order}`,
    order,
    side,
    points,
    reason: "Foul",
    turn,
    createdAt: new Date(2026, 0, 1, 0, 0, order).toISOString(),
    createdBy: "@scorer",
  };
};

const state = (events: KhoKhoEvent[], turn = 1, rules = KHO_KHO_RULES, declaredTurns?: number[]) =>
  computeKhoKhoState(events, rules, { firstChaser: "A", turn, declaredTurns });

describe("the turn structure", () => {
  it("gives each side one chasing turn per innings", () => {
    expect(turnsInMatch(KHO_KHO_RULES)).toBe(4);
    expect(chasingIn(1, "A")).toBe("A");
    expect(chasingIn(2, "A")).toBe("B");
    expect(chasingIn(3, "A")).toBe("A");
    expect(chasingIn(4, "A")).toBe("B");
  });

  it("puts two turns in each innings", () => {
    expect([1, 2, 3, 4].map(inningsOfTurn)).toEqual([1, 1, 2, 2]);
  });

  it("follows the toss, so the other side chases the odd turns when it won it", () => {
    expect(chasingIn(1, "B")).toBe("B");
    expect(chasingIn(2, "B")).toBe("A");
  });

  it("scores nothing at all before the toss, rather than guessing a chaser", () => {
    const s = computeKhoKhoState([out(1)], KHO_KHO_RULES, { turn: 1 });
    expect(s.score).toEqual({ A: 0, B: 0 });
    expect(s.current).toBeNull();
  });
});

describe("scoring a chasing turn", () => {
  it("gives the chasing side a point for each runner out", () => {
    const s = state([out(1), out(1), out(1)]);
    expect(s.score).toEqual({ A: 3, B: 0 });
    expect(s.turns[0].chasePoints).toBe(3);
  });

  it("credits the other side in an even turn, because the sides have swapped", () => {
    const s = state([out(1), out(2), out(2)], 2);
    expect(s.score).toEqual({ A: 1, B: 2 });
  });

  it("scores an out of bounds and a self out for the chasing side, as the rules do", () => {
    const s = state([out(1, "boundary"), out(1, "self_out")]);
    expect(s.score).toEqual({ A: 2, B: 0 });
  });

  it("pays the league's two points an out", () => {
    const s = state([out(1), out(1)], 1, ULTIMATE_KHO_KHO_RULES);
    expect(s.score.A).toBe(4);
  });

  it("adds a dive bonus only when the rules carry one", () => {
    const withBonus = { ...KHO_KHO_RULES, poleDiveBonus: 1, skyDiveBonus: 2 };
    const s = state([out(1, "pole_dive"), out(1, "sky_dive"), out(1, "touch")], 1, withBonus);
    expect(s.score.A).toBe(2 + 3 + 1);
  });

  it("scores a dive as an ordinary out under both current rule sets", () => {
    expect(state([out(1, "pole_dive")]).score.A).toBe(1);
    expect(state([out(1, "sky_dive")], 1, ULTIMATE_KHO_KHO_RULES).score.A).toBe(2);
  });
});

describe("batches of runners", () => {
  it("keeps the first batch on until all three are out", () => {
    expect(state([]).current!.batch).toBe(1);
    expect(state([out(1)]).current!.batch).toBe(1);
    expect(state([out(1), out(1)]).current!.batch).toBe(1);
    expect(state([out(1), out(1), out(1)]).current!.batch).toBe(2);
  });

  it("counts how many of the batch on the field are still in", () => {
    expect(runnersOnField(state([]).current!, KHO_KHO_RULES)).toBe(3);
    expect(runnersOnField(state([out(1)]).current!, KHO_KHO_RULES)).toBe(2);
    expect(runnersOnField(state([out(1), out(1), out(1)]).current!, KHO_KHO_RULES)).toBe(3);
  });

  it("marks the ninth out as an all out and keeps counting, because the runners come back", () => {
    const events = Array.from({ length: 9 }, () => out(1));
    const s = state(events);
    expect(s.turns[0].outs.at(-1)!.allOut).toBe(true);
    expect(s.turns[0].allOuts).toBe(1);
    // The batch number keeps rising past the all out: it is a running count of batches faced, which
    // is unambiguous, rather than a position that silently wraps back to 1.
    expect(s.current!.batch).toBe(4);
    expect(s.score.A).toBe(9);
  });

  it("starts the batch's survival clock when the previous batch went out", () => {
    const s = state([out(1, "touch", 10_000), out(1, "touch", 20_000), out(1, "touch", 30_000)]);
    expect(s.current!.batchEnteredAtMs).toBe(30_000);
    expect(batchSurvivedMs(s.current!, 95_000)).toBe(65_000);
  });

  it("treats a batch with no recorded time as having been on since the turn began", () => {
    // Under-counting rather than inventing survival time the batch did not earn.
    const s = state([out(1), out(1), out(1)]);
    expect(s.current!.batchEnteredAtMs).toBe(0);
  });
});

describe("dream runs", () => {
  it("awards nothing under KKFI rules, which pay nothing for surviving", () => {
    expect(dreamRunsEarned(KHO_KHO_RULES, 10 * 60_000)).toBe(0);
    expect(dreamRunsOwed(state([]).current!, KHO_KHO_RULES, 10 * 60_000)).toBe(0);
  });

  it("owes the first after three minutes and another every thirty seconds", () => {
    const rules = ULTIMATE_KHO_KHO_RULES;
    expect(dreamRunsEarned(rules, 179_000)).toBe(0);
    expect(dreamRunsEarned(rules, 180_000)).toBe(1);
    expect(dreamRunsEarned(rules, 209_000)).toBe(1);
    expect(dreamRunsEarned(rules, 210_000)).toBe(2);
    expect(dreamRunsEarned(rules, 240_000)).toBe(3);
  });

  it("stops owing one once it has been awarded", () => {
    const rules = ULTIMATE_KHO_KHO_RULES;
    const before = state([], 1, rules).current!;
    expect(dreamRunsOwed(before, rules, 185_000)).toBe(1);
    const after = state([dreamRun(1)], 1, rules).current!;
    expect(dreamRunsOwed(after, rules, 185_000)).toBe(0);
    expect(dreamRunsOwed(after, rules, 215_000)).toBe(1);
  });

  it("starts the batch's dream runs again when a new batch comes on", () => {
    const rules = ULTIMATE_KHO_KHO_RULES;
    const s = state([dreamRun(1), out(1, "touch", 1_000), out(1, "touch", 2_000), out(1, "touch", 3_000)], 1, rules);
    expect(s.current!.dreamRunsForBatch).toBe(0);
  });

  it("pays the defending side, not the side that recorded the event", () => {
    const s = state([dreamRun(1)], 1, ULTIMATE_KHO_KHO_RULES);
    // A is chasing in turn 1, so B is defending and B scores — even though the fixture wrote A.
    expect(s.score).toEqual({ A: 0, B: 1 });
  });

  it("pays the other side in an even turn, when the sides have swapped", () => {
    const s = state([dreamRun(2)], 2, ULTIMATE_KHO_KHO_RULES);
    expect(s.score).toEqual({ A: 1, B: 0 });
  });
});

describe("declaring a turn", () => {
  it("refuses a first-innings declaration until the chasers are past the threshold", () => {
    expect(canDeclare(state([]).current!, KHO_KHO_RULES)).toBe(false);
    const nine = state(Array.from({ length: 9 }, () => out(1)));
    expect(canDeclare(nine.current!, KHO_KHO_RULES)).toBe(false);
    const ten = state(Array.from({ length: 10 }, () => out(1)));
    expect(canDeclare(ten.current!, KHO_KHO_RULES)).toBe(true);
  });

  it("allows one freely in a later innings", () => {
    const s = state([], 3);
    expect(s.current!.innings).toBe(2);
    expect(canDeclare(s.current!, KHO_KHO_RULES)).toBe(true);
  });

  it("allows one at any time where the rules set no threshold", () => {
    expect(canDeclare(state([], 1, ULTIMATE_KHO_KHO_RULES).current!, ULTIMATE_KHO_KHO_RULES)).toBe(true);
  });

  it("records which turns were declared", () => {
    expect(state([], 2, KHO_KHO_RULES, [1]).turns[0].declared).toBe(true);
    expect(state([], 2, KHO_KHO_RULES, [1]).turns[1].declared).toBe(false);
  });
});

describe("the whole match", () => {
  it("adds technical points to the side they were given to, whoever is chasing", () => {
    const s = state([technical("B", 2, 1)]);
    expect(s.score).toEqual({ A: 0, B: 2 });
  });

  it("names the leader and the margin", () => {
    const s = state([out(1), out(1), out(2)], 2);
    expect(s.leader).toBe("A");
    expect(s.margin).toBe(1);
  });

  it("calls for an extra innings when the sides are level after the last turn", () => {
    const s = state([out(1), out(2)], 4);
    expect(s.leader).toBeNull();
    expect(s.needsExtraInnings).toBe(true);
  });

  it("does not call for one while turns are still to be played", () => {
    expect(state([out(1), out(2)], 2).needsExtraInnings).toBe(false);
  });

  it("drops an undone out from the score", () => {
    const one = out(1);
    const two = out(1);
    const s = computeKhoKhoState(
      [one, { ...two, undoneAt: new Date().toISOString(), undoneBy: "@scorer" }],
      KHO_KHO_RULES,
      { firstChaser: "A", turn: 1 },
    );
    expect(s.score.A).toBe(1);
    expect(s.turns[0].outs).toHaveLength(1);
  });

  it("drops an out deleted after the match closed", () => {
    const s = computeKhoKhoState(
      [{ ...out(1), deletedAt: new Date().toISOString() }],
      KHO_KHO_RULES,
      { firstChaser: "A", turn: 1 },
    );
    expect(s.score.A).toBe(0);
  });

  it("keeps events from a turn past the end of a shortened match rather than losing their points", () => {
    // An extra innings added and then taken away again: the points were really scored, so dropping
    // them silently would be worse than reporting a turn the structure no longer plans for.
    const s = state([out(5)], 5);
    expect(s.score.A).toBe(1);
    expect(s.turns.map((t) => t.turn)).toEqual([1, 2, 3, 4, 5]);
  });

  it("keeps the running score on each out, so the feed can show the scoreboard at that moment", () => {
    const s = state([out(1), out(1), out(2)], 2);
    expect(s.turns[0].outs.map((o) => o.scoreAfter)).toEqual([
      { A: 1, B: 0 },
      { A: 2, B: 0 },
    ]);
    expect(s.turns[1].outs[0].scoreAfter).toEqual({ A: 2, B: 1 });
  });
});
