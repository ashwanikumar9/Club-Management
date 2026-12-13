/**
 * The football engine.
 *
 * The arithmetic is trivial — goals are worth one — so these tests are almost entirely about the
 * derivations, which is where football is subtle:
 *   - an own goal counts for the other side and for no striker
 *   - a second yellow is a sending-off, derived and never recorded
 *   - who is on the pitch, through substitutions and sendings-off together
 *   - a shootout that ends the moment one side cannot be caught, and sudden death after that
 *   - the minute a goal is announced in, including stoppage time as "45+2"
 */
import { describe, expect, it } from "vitest";
import {
  bench,
  computeFootballState,
  nextShootoutSide,
  shootoutOutcome,
} from "../../src/lib/football/engine";
import {
  FOOTBALL_RULES,
  lastPlayingPeriod,
  matchMinute,
  periodKind,
  periodLabel,
  periodMinutes,
  periodsInMatch,
} from "../../src/lib/football/rules";
import type { FootballEvent, FootballSide, GoalKind } from "../../src/lib/football/types";

const ELEVEN = (side: string) =>
  Array.from({ length: 11 }, (_, i) => ({ id: `${side}${i + 1}`, starting: true }));
const BENCH = (side: string) => Array.from({ length: 5 }, (_, i) => ({ id: `${side}s${i + 1}` }));
const SIDES = {
  A: { players: [...ELEVEN("A"), ...BENCH("A")] },
  B: { players: [...ELEVEN("B"), ...BENCH("B")] },
};

let order = 0;
const goal = (side: FootballSide, over: { how?: GoalKind; scorerId?: string; assistId?: string; period?: number; atMs?: number } = {}): FootballEvent => {
  order += 1;
  return {
    kind: "goal",
    id: `g${order}`,
    order,
    side,
    how: over.how ?? "open_play",
    scorerId: over.scorerId,
    assistId: over.assistId,
    period: over.period ?? 1,
    atMs: over.atMs,
    createdAt: new Date(2026, 0, 1, 0, 0, order).toISOString(),
    createdBy: "@scorer",
  };
};

const card = (side: FootballSide, playerId: string, colour: "yellow" | "red", period = 1): FootballEvent => {
  order += 1;
  return {
    kind: "card",
    id: `c${order}`,
    order,
    side,
    playerId,
    colour,
    period,
    createdAt: new Date(2026, 0, 1, 0, 0, order).toISOString(),
    createdBy: "@scorer",
  };
};

const sub = (side: FootballSide, offId: string, onId: string, period = 2): FootballEvent => {
  order += 1;
  return {
    kind: "substitution",
    id: `s${order}`,
    order,
    side,
    offId,
    onId,
    period,
    createdAt: new Date(2026, 0, 1, 0, 0, order).toISOString(),
    createdBy: "@scorer",
  };
};

const kick = (side: FootballSide, scored: boolean): FootballEvent => {
  order += 1;
  return {
    kind: "shootout",
    id: `k${order}`,
    order,
    side,
    scored,
    createdAt: new Date(2026, 0, 1, 0, 0, order).toISOString(),
    createdBy: "@scorer",
  };
};

const state = (events: FootballEvent[], period = 1, rules = FOOTBALL_RULES) =>
  computeFootballState(events, rules, SIDES, period);

describe("the shape of a match", () => {
  it("has two halves, extra time and a shootout when the rules allow them", () => {
    expect(periodsInMatch(FOOTBALL_RULES)).toBe(5);
    expect(lastPlayingPeriod(FOOTBALL_RULES)).toBe(4);
    expect([1, 2, 3, 4, 5].map((p) => periodKind(FOOTBALL_RULES, p))).toEqual([
      "regular",
      "regular",
      "extra",
      "extra",
      "shootout",
    ]);
  });

  it("drops extra time from a competition that goes straight to penalties", () => {
    const rules = { ...FOOTBALL_RULES, extraTime: false };
    expect(periodsInMatch(rules)).toBe(3);
    expect(lastPlayingPeriod(rules)).toBe(2);
    expect(periodKind(rules, 3)).toBe("shootout");
  });

  it("names its periods the way football does", () => {
    expect(periodLabel(FOOTBALL_RULES, 1)).toBe("First half");
    expect(periodLabel(FOOTBALL_RULES, 2)).toBe("Second half");
    expect(periodLabel(FOOTBALL_RULES, 3)).toBe("Extra time, first half");
    expect(periodLabel(FOOTBALL_RULES, 5)).toBe("Penalties");
  });

  it("gives extra time its own shorter halves", () => {
    expect(periodMinutes(FOOTBALL_RULES, 2)).toBe(45);
    expect(periodMinutes(FOOTBALL_RULES, 3)).toBe(15);
    expect(periodMinutes(FOOTBALL_RULES, 5)).toBe(0);
  });
});

describe("the minute a goal is announced in", () => {
  it("counts from the start of the match, not the start of the half", () => {
    expect(matchMinute(FOOTBALL_RULES, 1, 0)).toBe("1");
    expect(matchMinute(FOOTBALL_RULES, 1, 10 * 60_000)).toBe("11");
    // Three minutes into the second half is the 49th minute of the match, not the 3rd: the second
    // half begins in the 46th, so three completed minutes puts play in the 49th.
    expect(matchMinute(FOOTBALL_RULES, 2, 3 * 60_000)).toBe("49");
  });

  it("writes stoppage time with a plus, which is the whole reason the clock counts up", () => {
    expect(matchMinute(FOOTBALL_RULES, 1, 45 * 60_000)).toBe("45+1");
    expect(matchMinute(FOOTBALL_RULES, 1, 46 * 60_000 + 30_000)).toBe("45+2");
    expect(matchMinute(FOOTBALL_RULES, 2, 47 * 60_000)).toBe("90+3");
  });

  it("restarts the count at the period length however long the previous one ran", () => {
    // Eight minutes of stoppage in the first half must not push second-half goals to the 98th: the
    // second half starts the count again at 45:00 whatever the first half actually ran to.
    expect(matchMinute(FOOTBALL_RULES, 2, 0)).toBe("46");
    expect(matchMinute(FOOTBALL_RULES, 2, 60_000)).toBe("47");
  });

  it("says pens rather than a minute during a shootout", () => {
    expect(matchMinute(FOOTBALL_RULES, 5, 0)).toBe("pens");
  });
});

describe("goals", () => {
  it("counts a goal for the side it is recorded against", () => {
    expect(state([goal("A"), goal("A"), goal("B")]).score).toEqual({ A: 2, B: 1 });
  });

  it("credits an own goal to the side that benefits, not the side that scored it", () => {
    // Stored with side A because A is a goal better off; the scorer is a B player.
    const s = state([goal("A", { how: "own_goal", scorerId: "B4" })]);
    expect(s.score).toEqual({ A: 1, B: 0 });
  });

  it("keeps the running score on each goal, so the feed shows the scoreboard at that moment", () => {
    const s = state([goal("A"), goal("B"), goal("A")]);
    expect(s.goals.map((g) => g.scoreAfter)).toEqual([
      { A: 1, B: 0 },
      { A: 1, B: 1 },
      { A: 2, B: 1 },
    ]);
  });

  it("names the leader, or nobody when level", () => {
    expect(state([goal("A")]).leader).toBe("A");
    expect(state([goal("A"), goal("B")]).leader).toBeNull();
  });

  it("reports what each side conceded", () => {
    const s = state([goal("A"), goal("A"), goal("B")]);
    expect(s.sides.A).toMatchObject({ goals: 2, conceded: 1 });
    expect(s.sides.B).toMatchObject({ goals: 1, conceded: 2 });
  });

  it("drops an undone goal", () => {
    const first = goal("A");
    const second = goal("A");
    const s = computeFootballState(
      [first, { ...second, undoneAt: new Date().toISOString() }],
      FOOTBALL_RULES,
      SIDES,
      1,
    );
    expect(s.score.A).toBe(1);
  });
});

describe("cards and sendings-off", () => {
  it("counts a yellow without sending anyone off", () => {
    const s = state([card("A", "A7", "yellow")]);
    expect(s.cards.A7).toMatchObject({ yellows: 1, reds: 0, sentOff: false });
    expect(s.sides.A.onPitch).toHaveLength(11);
  });

  it("turns a second yellow into a sending-off without one being recorded", () => {
    const s = state([card("A", "A7", "yellow"), card("A", "A7", "yellow")]);
    expect(s.cards.A7).toMatchObject({ yellows: 2, sentOff: true });
    expect(s.sides.A.sentOff).toEqual(["A7"]);
    expect(s.sides.A.onPitch).toHaveLength(10);
    expect(s.sides.A.onPitch).not.toContain("A7");
  });

  it("sends a player off on a straight red", () => {
    const s = state([card("B", "B3", "red")]);
    expect(s.sides.B.onPitch).toHaveLength(10);
    expect(s.sides.B.sentOff).toEqual(["B3"]);
  });

  it("does not send the same player off twice", () => {
    // A second yellow then a red, which happens: the referee shows red after the second booking.
    const s = state([card("A", "A7", "yellow"), card("A", "A7", "yellow"), card("A", "A7", "red")]);
    expect(s.sides.A.sentOff).toEqual(["A7"]);
    expect(s.sides.A.onPitch).toHaveLength(10);
  });

  it("keeps two bookings of different players apart", () => {
    const s = state([card("A", "A7", "yellow"), card("A", "A8", "yellow")]);
    expect(s.sides.A.sentOff).toEqual([]);
    expect(s.sides.A.onPitch).toHaveLength(11);
  });

  it("respects a rule that makes three yellows a sending-off", () => {
    const rules = { ...FOOTBALL_RULES, yellowsForRed: 3 };
    const two = state([card("A", "A7", "yellow"), card("A", "A7", "yellow")], 1, rules);
    expect(two.cards.A7.sentOff).toBe(false);
    const three = state([card("A", "A7", "yellow"), card("A", "A7", "yellow"), card("A", "A7", "yellow")], 1, rules);
    expect(three.cards.A7.sentOff).toBe(true);
  });

  it("brings a sent-off player back when the card is undone", () => {
    const first = card("A", "A7", "yellow");
    const second = card("A", "A7", "yellow");
    const s = computeFootballState(
      [first, { ...second, undoneAt: new Date().toISOString() }],
      FOOTBALL_RULES,
      SIDES,
      1,
    );
    expect(s.sides.A.onPitch).toHaveLength(11);
    expect(s.sides.A.sentOff).toEqual([]);
  });
});

describe("substitutions", () => {
  it("swaps a player off for one on", () => {
    const s = state([sub("A", "A11", "As1")]);
    expect(s.sides.A.onPitch).toContain("As1");
    expect(s.sides.A.onPitch).not.toContain("A11");
    expect(s.sides.A.onPitch).toHaveLength(11);
  });

  it("counts them against the allowance", () => {
    const s = state([sub("A", "A11", "As1"), sub("A", "A10", "As2")]);
    expect(s.sides.A).toMatchObject({ subsUsed: 2, subsLeft: 3 });
    expect(s.sides.B).toMatchObject({ subsUsed: 0, subsLeft: 5 });
  });

  it("leaves a side short when a player is sent off, with no substitute allowed for them", () => {
    const s = state([card("A", "A7", "red"), sub("A", "A11", "As1")]);
    expect(s.sides.A.onPitch).toHaveLength(10);
  });

  it("reports the bench, excluding anyone sent off", () => {
    const s = state([card("A", "As1", "red")]);
    // As1 was a substitute and has been sent off, so he is no longer available.
    expect(bench(s, "A", SIDES.A.players)).not.toContain("As1");
    expect(bench(s, "A", SIDES.A.players)).toContain("As2");
  });

  it("starts the eleven from the squad order when nobody marked a starting eleven", () => {
    const unmarked = {
      A: { players: Array.from({ length: 14 }, (_, i) => ({ id: `A${i + 1}` })) },
      B: { players: Array.from({ length: 14 }, (_, i) => ({ id: `B${i + 1}` })) },
    };
    const s = computeFootballState([], FOOTBALL_RULES, unmarked, 1);
    expect(s.sides.A.onPitch).toHaveLength(11);
    expect(s.sides.A.onPitch[0]).toBe("A1");
  });
});

describe("the penalty shootout", () => {
  const tally = (a: { scored: number; taken: number }, b: { scored: number; taken: number }) =>
    shootoutOutcome(FOOTBALL_RULES, { A: a, B: b });

  it("is open while nobody has an unassailable lead", () => {
    expect(tally({ scored: 0, taken: 0 }, { scored: 0, taken: 0 })).toBeNull();
    expect(tally({ scored: 1, taken: 1 }, { scored: 1, taken: 1 })).toBeNull();
    expect(tally({ scored: 3, taken: 3 }, { scored: 2, taken: 3 })).toBeNull();
  });

  it("ends early once the other side cannot catch up", () => {
    // A has 3 from 3, B has 0 from 3 and only 2 kicks left: it is over at 3-0.
    expect(tally({ scored: 3, taken: 3 }, { scored: 0, taken: 3 })).toBe("A");
    expect(tally({ scored: 0, taken: 3 }, { scored: 3, taken: 3 })).toBe("B");
  });

  it("does not end early when the lead is still catchable", () => {
    expect(tally({ scored: 2, taken: 2 }, { scored: 0, taken: 2 })).toBeNull();
  });

  it("settles a full round on the score", () => {
    expect(tally({ scored: 4, taken: 5 }, { scored: 3, taken: 5 })).toBe("A");
  });

  it("goes to sudden death when a full round is level", () => {
    expect(tally({ scored: 4, taken: 5 }, { scored: 4, taken: 5 })).toBeNull();
  });

  it("settles sudden death only after an equal number of kicks", () => {
    expect(tally({ scored: 5, taken: 6 }, { scored: 4, taken: 5 })).toBeNull();
    expect(tally({ scored: 5, taken: 6 }, { scored: 4, taken: 6 })).toBe("A");
  });

  it("alternates the kicks, starting with the side that is behind on kicks taken", () => {
    expect(nextShootoutSide(state([], 5))).toBe("A");
    expect(nextShootoutSide(state([kick("A", true)], 5))).toBe("B");
    expect(nextShootoutSide(state([kick("A", true), kick("B", true)], 5))).toBe("A");
  });

  it("reads the kicks from the log into each side's shootout score", () => {
    const s = state([kick("A", true), kick("B", false), kick("A", true)], 5);
    expect(s.sides.A).toMatchObject({ shootoutScore: 2, shootoutTaken: 2 });
    expect(s.sides.B).toMatchObject({ shootoutScore: 0, shootoutTaken: 1 });
  });

  it("keeps goals and shootout kicks apart in the score", () => {
    const s = state([goal("A"), goal("B"), kick("A", true), kick("B", false)], 5);
    expect(s.score).toEqual({ A: 1, B: 1 });
    expect(s.sides.A.shootoutScore).toBe(1);
  });
});

describe("a draw", () => {
  it("is not called while there is still a period that could separate them", () => {
    expect(state([goal("A"), goal("B")], 1).drawn).toBe(false);
    expect(state([goal("A"), goal("B")], 2).drawn).toBe(false);
  });

  it("stands at full time in a competition with no penalties", () => {
    const rules = { ...FOOTBALL_RULES, extraTime: false, penaltyShootout: false };
    expect(state([goal("A"), goal("B")], 2, rules).drawn).toBe(true);
  });

  it("is never the outcome once a shootout has separated them", () => {
    const events = [goal("A"), goal("B"), kick("A", true), kick("A", true), kick("A", true), kick("B", false), kick("B", false), kick("B", false)];
    const s = state(events, 5);
    expect(s.shootoutWinner).toBe("A");
    expect(s.drawn).toBe(false);
  });
});
