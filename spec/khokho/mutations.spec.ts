/**
 * Recording a kho-kho match.
 *
 * The access rules and the active-scorer handover are shared with the other sports, so what is
 * tested hardest here is what is specific to kho-kho: the toss being required, the chasing side
 * being derived rather than asked for, the turn advancing, declaring, and an extra innings for a tie.
 */
import { describe, expect, it } from "vitest";
import { khoKhoState } from "@/lib/khokho/engine";
import {
  addExtraInnings,
  changeKhoKhoRules,
  closeKhoKhoMatch,
  createKhoKhoMatch,
  KhoKhoError,
  nextTurn,
  recordDreamRun,
  recordKhoKhoTechnical,
  recordOut,
  reopenKhoKhoMatch,
  setFirstChaser,
  startKhoKhoMatch,
  toggleKhoKhoClock,
  undoLastKhoKho,
} from "@/lib/khokho/mutations";
import { KHO_KHO_RULES, ULTIMATE_KHO_KHO_RULES, turnsInMatch } from "@/lib/khokho/rules";
import type { KhoKhoMatch } from "@/lib/khokho/types";

const SCORER = "9000000001";
const STRANGER = "9000000002";

const fresh = (rules = KHO_KHO_RULES) =>
  createKhoKhoMatch({
    title: "",
    venue: "Patliputra",
    livestreamUrl: "",
    rules,
    sides: {
      A: { name: "Maharashtra", players: [{ name: "Ramji" }, { name: "Suyash" }] },
      B: { name: "Railways", players: [{ name: "Nasir" }, { name: "Akshay" }] },
    },
    organiser: SCORER,
  });

/** A live match with the toss recorded, which is where most of these start. */
const live = (rules = KHO_KHO_RULES): KhoKhoMatch => startKhoKhoMatch(setFirstChaser(fresh(rules), SCORER, "A"), SCORER);

const outs = (match: KhoKhoMatch, n: number): KhoKhoMatch => {
  let m = match;
  for (let i = 0; i < n; i += 1) m = recordOut(m, SCORER, {}).match;
  return m;
};

describe("creating a match", () => {
  it("starts scheduled, on turn 1, with no toss", () => {
    const m = fresh();
    expect(m.status).toBe("scheduled");
    expect(m.turn).toBe(1);
    expect(m.firstChaser).toBeUndefined();
    expect(m.sport).toBe("kho_kho");
  });

  it("names an unnamed side rather than leaving a blank scoreboard", () => {
    const m = createKhoKhoMatch({
      title: "",
      venue: "",
      livestreamUrl: "",
      rules: KHO_KHO_RULES,
      sides: { A: { name: "  ", players: [] }, B: { name: "", players: [] } },
      organiser: SCORER,
    });
    expect(m.sides.A.name).toBe("Side A");
    expect(m.sides.B.name).toBe("Side B");
  });

  it("drops blank squad lines and keeps jerseys", () => {
    const m = createKhoKhoMatch({
      title: "",
      venue: "",
      livestreamUrl: "",
      rules: KHO_KHO_RULES,
      sides: {
        A: { name: "A", players: [{ name: " Ramji ", jersey: " 7 " }, { name: "  " }] },
        B: { name: "B", players: [] },
      },
      organiser: SCORER,
    });
    expect(m.sides.A.players).toHaveLength(1);
    expect(m.sides.A.players[0]).toMatchObject({ name: "Ramji", jersey: "7" });
  });
});

describe("starting", () => {
  it("refuses to start without the toss", () => {
    expect(() => startKhoKhoMatch(fresh(), SCORER)).toThrow(KhoKhoError);
  });

  it("starts the clock with the match, so the scorer needs no second button", () => {
    const m = live();
    expect(m.status).toBe("live");
    expect(m.clock).toHaveLength(1);
    expect(m.clock![0]).toMatchObject({ action: "start", turn: 1 });
  });

  it("refuses scoring from someone with no access", () => {
    expect(() => recordOut(live(), STRANGER, {})).toThrow(KhoKhoError);
  });

  it("refuses scoring before the match is live", () => {
    expect(() => recordOut(setFirstChaser(fresh(), SCORER, "A"), SCORER, {})).toThrow(KhoKhoError);
  });
});

describe("recording outs", () => {
  it("derives the chasing side from the turn rather than asking", () => {
    const m = recordOut(live(), SCORER, {}).match;
    expect(m.events[0]).toMatchObject({ kind: "out", side: "A", turn: 1 });
    expect(khoKhoState(m).score).toEqual({ A: 1, B: 0 });
  });

  it("credits the other side after the turn changes", () => {
    const m = recordOut(nextTurn(outs(live(), 1), SCORER), SCORER, {}).match;
    expect(khoKhoState(m).score).toEqual({ A: 1, B: 1 });
  });

  it("defaults to a running touch", () => {
    const m = recordOut(live(), SCORER, {}).match;
    expect(m.events[0]).toMatchObject({ how: "touch" });
  });

  it("stamps the clock reading, so a batch's survival time can be worked out later", () => {
    const m = recordOut(live(), SCORER, { atMs: 42_000 }).match;
    expect(m.events[0]).toMatchObject({ atMs: 42_000 });
  });

  it("records who chased and who was caught when the scorer named them", () => {
    const base = live();
    const chaser = base.sides.A.players[0].id;
    const runner = base.sides.B.players[0].id;
    const m = recordOut(base, SCORER, { how: "pole_dive", chaserId: chaser, runnerId: runner }).match;
    expect(m.events[0]).toMatchObject({ how: "pole_dive", chaserId: chaser, runnerId: runner });
  });
});

describe("dream runs", () => {
  it("refuses one where the rules do not use them", () => {
    expect(() => recordDreamRun(live(), SCORER, { batch: 1 })).toThrow(/not in use/i);
  });

  it("pays the defending side", () => {
    const m = recordDreamRun(live(ULTIMATE_KHO_KHO_RULES), SCORER, { batch: 1, survivedMs: 185_000 });
    expect(m.events[0]).toMatchObject({ kind: "dream_run", side: "B", batch: 1, points: 1 });
    expect(khoKhoState(m).score).toEqual({ A: 0, B: 1 });
  });
});

describe("turns", () => {
  it("advances the turn and pauses the clock, so half time is not counted as play", () => {
    const m = nextTurn(live(), SCORER);
    expect(m.turn).toBe(2);
    expect(m.clock!.at(-1)).toMatchObject({ action: "pause", turn: 1 });
  });

  it("refuses to advance past the last turn", () => {
    let m = live();
    for (let i = 1; i < turnsInMatch(KHO_KHO_RULES); i += 1) m = nextTurn(m, SCORER);
    expect(m.turn).toBe(4);
    expect(() => nextTurn(m, SCORER)).toThrow(/last turn/i);
  });

  it("refuses a first-innings declaration before the threshold", () => {
    expect(() => nextTurn(outs(live(), 3), SCORER, true)).toThrow(/more than 9 points/i);
  });

  it("allows it once past the threshold, and records that it was declared", () => {
    const m = nextTurn(outs(live(), 10), SCORER, true);
    expect(m.declaredTurns).toEqual([1]);
    expect(khoKhoState(m).turns[0].declared).toBe(true);
  });

  it("does not mark an ordinary turn change as declared", () => {
    expect(nextTurn(outs(live(), 10), SCORER).declaredTurns).toEqual([]);
  });
});

describe("undo", () => {
  it("undoes the last event when the id matches", () => {
    const m = outs(live(), 2);
    const last = m.events.at(-1)!.id;
    const undone = undoLastKhoKho(m, last, SCORER);
    expect(khoKhoState(undone).score.A).toBe(1);
  });

  it("refuses when the log has moved on, rather than undoing someone else's point", () => {
    const m = outs(live(), 2);
    expect(() => undoLastKhoKho(m, m.events[0].id, SCORER)).toThrow(/log has changed/i);
  });

  it("refuses when there is nothing to undo", () => {
    expect(() => undoLastKhoKho(live(), "nope", SCORER)).toThrow(/nothing to undo/i);
  });

  it("undoes a dream run as readily as an out", () => {
    const m = recordDreamRun(live(ULTIMATE_KHO_KHO_RULES), SCORER, { batch: 1 });
    const undone = undoLastKhoKho(m, m.events.at(-1)!.id, SCORER);
    expect(khoKhoState(undone).score).toEqual({ A: 0, B: 0 });
  });
});

describe("closing and correcting", () => {
  it("stops the clock when the match closes", () => {
    const m = closeKhoKhoMatch(outs(live(), 1), SCORER);
    expect(m.status).toBe("closed");
    expect(m.clock!.at(-1)).toMatchObject({ action: "pause" });
  });

  it("names the leader as the winner", () => {
    const m = closeKhoKhoMatch(outs(live(), 3), SCORER);
    expect(khoKhoState(m).winner).toBe("A");
  });

  it("leaves a level match without a winner rather than picking one", () => {
    const m = closeKhoKhoMatch(recordOut(nextTurn(outs(live(), 1), SCORER), SCORER, {}).match, SCORER);
    expect(khoKhoState(m).winner).toBeNull();
  });

  it("honours a forfeit over the score", () => {
    const m = closeKhoKhoMatch(outs(live(), 5), SCORER, { type: "forfeit", winner: "B" });
    expect(khoKhoState(m).winner).toBe("B");
  });

  it("lets only the organiser re-open", () => {
    const closed = closeKhoKhoMatch(outs(live(), 1), SCORER);
    expect(() => reopenKhoKhoMatch(closed, STRANGER)).toThrow(/organiser/i);
    expect(reopenKhoKhoMatch(closed, SCORER).status).toBe("live");
  });

  it("refuses to change the rules of a closed match", () => {
    const closed = closeKhoKhoMatch(outs(live(), 1), SCORER);
    expect(() => changeKhoKhoRules(closed, SCORER, ULTIMATE_KHO_KHO_RULES)).toThrow(/re-open/i);
  });

  it("re-scores the whole log when the rules change mid-match", () => {
    // Switching to league rules doubles what every out was worth, which is exactly why the score is
    // recomputed from the log rather than accumulated.
    const m = changeKhoKhoRules(outs(live(), 3), SCORER, ULTIMATE_KHO_KHO_RULES);
    expect(khoKhoState(m).score.A).toBe(6);
  });

  it("refuses a rules change that would shorten the match below the turn being played", () => {
    const m = nextTurn(nextTurn(live(), SCORER), SCORER); // turn 3, innings 2
    expect(() => changeKhoKhoRules(m, SCORER, { ...KHO_KHO_RULES, innings: 1 })).toThrow(/at least 2 innings/i);
  });
});

describe("an extra innings for a tie", () => {
  it("adds two more turns, scored by the same engine", () => {
    let m = outs(live(), 1);
    m = recordOut(nextTurn(m, SCORER), SCORER, {}).match;
    m = nextTurn(nextTurn(m, SCORER), SCORER); // through to turn 4
    expect(khoKhoState(m).needsExtraInnings).toBe(true);

    const extra = addExtraInnings(m, SCORER);
    expect(extra.rules.innings).toBe(3);
    expect(turnsInMatch(extra.rules)).toBe(6);
    expect(khoKhoState(extra).needsExtraInnings).toBe(false);
    // The sides keep alternating, and turn 5 is odd, so the first chaser chases it.
    expect(khoKhoState(nextTurn(extra, SCORER)).current!.chasing).toBe("A");
  });
});

describe("the clock as a button", () => {
  it("pauses a running clock and starts a paused one", () => {
    const m = live();
    const paused = toggleKhoKhoClock(m, SCORER);
    expect(paused.clock!.at(-1)!.action).toBe("pause");
    const restarted = toggleKhoKhoClock(paused, SCORER);
    expect(restarted.clock!.at(-1)!.action).toBe("start");
  });

  it("records a technical point without touching the clock", () => {
    const m = recordKhoKhoTechnical(live(), SCORER, "B", "Foul", 2);
    expect(khoKhoState(m).score).toEqual({ A: 0, B: 2 });
    expect(m.clock).toHaveLength(1);
  });
});
