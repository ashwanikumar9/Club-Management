/**
 * The kabaddi engine.
 *
 * The rules being tested, from the modern (Pro Kabaddi / AKFI) standard:
 *   - one point per defender touched, one for a tackle, one for a bonus
 *   - a tackle with three or fewer defenders on the mat is a super tackle, worth two
 *   - an all out gives the opponent two points and brings all seven players back
 *   - a point from a touch or a tackle revives one of your own players; a bonus revives nobody
 *   - after two consecutive empty raids the third is do-or-die
 *
 * The interlocking is the hard part: a touch revives a player, which changes how many defenders are
 * on the mat, which decides whether the next tackle is a super tackle and whether a bonus is even
 * available. These tests mostly exercise that chain rather than the arithmetic.
 */
import { describe, expect, it } from "vitest";
import { bonusAvailable, computeKabaddiState, isEmptyRaid } from "../../src/lib/kabaddi/engine";
import { KABADDI_RULES } from "../../src/lib/kabaddi/rules";
import type { KabaddiEvent, KabaddiSide } from "../../src/lib/kabaddi/types";

let order = 0;
const raid = (side: KabaddiSide, over: Partial<{ touches: number; bonus: boolean; raiderOut: boolean }> = {}): KabaddiEvent => ({
  kind: "raid",
  id: `r${++order}`,
  order,
  side,
  touches: over.touches ?? 0,
  bonus: over.bonus ?? false,
  raiderOut: over.raiderOut ?? false,
  half: 1,
  createdAt: new Date(2026, 0, 1, 0, 0, order).toISOString(),
  createdBy: "@scorer",
});

const technical = (side: KabaddiSide, points = 1): KabaddiEvent => ({
  kind: "technical",
  id: `t${++order}`,
  order: ++order,
  side,
  points,
  reason: "Out of court",
  half: 1,
  createdAt: new Date().toISOString(),
  createdBy: "@scorer",
});

const state = (events: KabaddiEvent[], rules = KABADDI_RULES) => computeKabaddiState(events, rules, "A");

describe("touch points", () => {
  it("gives the raiding side a point per defender touched", () => {
    const s = state([raid("A", { touches: 2 })]);
    expect(s.score).toEqual({ A: 2, B: 0 });
  });

  it("puts those defenders out", () => {
    expect(state([raid("A", { touches: 2 })]).onMat.B).toBe(5);
  });

  it("revives one of the raiding side's own players per touch point", () => {
    // B puts three of A out, then A raids and touches two: two of A's players come back.
    const s = state([raid("B", { touches: 3 }), raid("A", { touches: 2 })]);
    expect(s.onMat.A).toBe(6);
  });

  it("never revives more players than are out", () => {
    const s = state([raid("A", { touches: 3 })]);
    expect(s.onMat.A).toBe(7);
    expect(s.out.A).toBe(0);
  });

  it("marks three or more touches as a super raid", () => {
    expect(state([raid("A", { touches: 3 })]).raids[0].superRaid).toBe(true);
    expect(state([raid("A", { touches: 2 })]).raids[0].superRaid).toBe(false);
  });
});

describe("the bonus point", () => {
  it("is worth one point", () => {
    expect(state([raid("A", { bonus: true })]).score).toEqual({ A: 1, B: 0 });
  });

  it("revives nobody, which is the rule most easily got wrong", () => {
    const s = state([raid("B", { touches: 3 }), raid("A", { bonus: true })]);
    expect(s.onMat.A).toBe(4);
  });

  it("is available only with six or more defenders on the mat", () => {
    // A raids and touches defenders, so it is B's mat that empties and A's bonus that disappears.
    const six = state([raid("A", { touches: 1 })]);
    expect(six.onMat.B).toBe(6);
    expect(bonusAvailable(six, KABADDI_RULES, "A")).toBe(true);

    const five = state([raid("A", { touches: 2 })]);
    expect(five.onMat.B).toBe(5);
    expect(bonusAvailable(five, KABADDI_RULES, "A")).toBe(false);
  });

  it("is unavailable when the match is played without a bonus line", () => {
    const rules = { ...KABADDI_RULES, bonusEnabled: false };
    expect(bonusAvailable(state([], rules), rules, "A")).toBe(false);
  });
});

describe("tackles", () => {
  it("gives the defending side a point and puts the raider out", () => {
    const s = state([raid("A", { raiderOut: true })]);
    expect(s.score).toEqual({ A: 0, B: 1 });
    expect(s.onMat.A).toBe(6);
  });

  it("revives one of the defending side's players", () => {
    // A puts two of B out, then B raids and is tackled: that tackle point revives one of A's... no:
    // the tackle is by A, so A revives. A has nobody out, so nothing changes.
    const s = state([raid("A", { touches: 2 }), raid("B", { raiderOut: true })]);
    expect(s.onMat.A).toBe(7);
    expect(s.score).toEqual({ A: 3, B: 0 });
  });

  it("counts as a super tackle at three defenders or fewer, worth two points", () => {
    // B is reduced to three on the mat, then tackles A's raider.
    const s = state([raid("A", { touches: 4 }), raid("B"), raid("A", { raiderOut: true })]);
    const last = s.raids.at(-1)!;
    expect(last.defendersAtStart).toBe(3);
    expect(last.superTackle).toBe(true);
    expect(last.points.B).toBe(2);
  });

  it("is an ordinary tackle at four defenders", () => {
    const s = state([raid("A", { touches: 3 }), raid("B"), raid("A", { raiderOut: true })]);
    const last = s.raids.at(-1)!;
    expect(last.defendersAtStart).toBe(4);
    expect(last.superTackle).toBe(false);
    expect(last.points.B).toBe(1);
  });

  it("revives one player on a super tackle, not two: the extra point is a reward", () => {
    const s = state([raid("A", { touches: 4 }), raid("B"), raid("A", { raiderOut: true })]);
    // B had 4 out, the super tackle brings one back.
    expect(s.out.B).toBe(3);
  });
});

describe("the all out", () => {
  it("gives two points and brings the whole side back", () => {
    // A touches 7 of B across raids, with B's raids empty so nobody revives.
    const s = state([
      raid("A", { touches: 4 }),
      raid("B"),
      raid("A", { touches: 3 }),
    ]);
    expect(s.allOuts.A).toBe(1);
    // 4 + 3 touch points + 2 for the all out.
    expect(s.score.A).toBe(9);
    expect(s.onMat.B).toBe(7);
  });

  it("does not happen while the side keeps reviving", () => {
    const s = state([raid("A", { touches: 4 }), raid("B", { touches: 2 }), raid("A", { touches: 3 })]);
    expect(s.allOuts.A).toBe(0);
  });

  it("counts a second all out separately", () => {
    const events = [
      raid("A", { touches: 4 }),
      raid("B"),
      raid("A", { touches: 3 }),
      raid("B"),
      raid("A", { touches: 4 }),
      raid("B"),
      raid("A", { touches: 3 }),
    ];
    expect(state(events).allOuts.A).toBe(2);
  });
});

describe("do-or-die", () => {
  it("counts a raid with nothing for either side as empty", () => {
    expect(isEmptyRaid({ ...raid("A") } as never)).toBe(true);
  });

  it("does not count a tackled raid as empty, because the defence scored", () => {
    expect(isEmptyRaid({ ...raid("A", { raiderOut: true }) } as never)).toBe(false);
  });

  it("makes the third raid do-or-die after two empty ones", () => {
    const s = state([raid("A"), raid("B"), raid("A"), raid("B")]);
    expect(s.emptyRaids.A).toBe(2);
    expect(s.nextRaider).toBe("A");
    expect(s.nextIsDoOrDie).toBe(true);
  });

  it("resets the count when a raid scores", () => {
    const s = state([raid("A"), raid("B"), raid("A", { bonus: true }), raid("B")]);
    expect(s.emptyRaids.A).toBe(0);
    expect(s.nextIsDoOrDie).toBe(false);
  });

  it("flags the raid itself as do-or-die when it happens", () => {
    const s = state([raid("A"), raid("B"), raid("A"), raid("B"), raid("A", { touches: 1 })]);
    expect(s.raids.at(-1)!.doOrDie).toBe(true);
  });

  it("tracks the two sides' empty raids separately", () => {
    const s = state([raid("A"), raid("B", { touches: 1 }), raid("A"), raid("B", { touches: 1 })]);
    expect(s.emptyRaids).toEqual({ A: 2, B: 0 });
  });
});

describe("raids alternate", () => {
  it("starts with the side that won the toss", () => {
    expect(state([]).nextRaider).toBe("A");
  });

  it("passes to the other side after each raid", () => {
    expect(state([raid("A")]).nextRaider).toBe("B");
    expect(state([raid("A"), raid("B")]).nextRaider).toBe("A");
  });
});

describe("technical points", () => {
  it("are awarded outright", () => {
    expect(state([technical("B")]).score).toEqual({ A: 0, B: 1 });
  });

  it("revive nobody", () => {
    const s = state([raid("A", { touches: 3 }), technical("B")]);
    expect(s.onMat.B).toBe(4);
  });
});

describe("undo and corrections", () => {
  it("ignores an undone raid entirely", () => {
    const undone = { ...raid("A", { touches: 3 }), undoneAt: new Date().toISOString() } as KabaddiEvent;
    expect(state([undone]).score).toEqual({ A: 0, B: 0 });
  });

  it("ignores a raid the organiser deleted after close", () => {
    const deleted = { ...raid("A", { touches: 3 }), deletedAt: new Date().toISOString() } as KabaddiEvent;
    expect(state([deleted]).score).toEqual({ A: 0, B: 0 });
  });

  it("recomputes everything, so removing a raid unwinds its all out too", () => {
    const events: KabaddiEvent[] = [raid("A", { touches: 4 }), raid("B"), raid("A", { touches: 3 })];
    expect(state(events).allOuts.A).toBe(1);
    const without = events.map((e, i) => (i === 2 ? { ...e, undoneAt: new Date().toISOString() } : e));
    const s = state(without);
    expect(s.allOuts.A).toBe(0);
    expect(s.onMat.B).toBe(3);
  });
});

describe("the leader", () => {
  it("is nobody when the score is level", () => {
    expect(state([raid("A", { bonus: true }), raid("B", { bonus: true })]).leader).toBeNull();
  });

  it("is the side ahead", () => {
    expect(state([raid("A", { touches: 2 })]).leader).toBe("A");
  });
});
