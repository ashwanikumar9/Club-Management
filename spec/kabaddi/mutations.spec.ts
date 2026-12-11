/**
 * Recording a kabaddi match: validation, access and undo.
 *
 * The validations matter more here than in the rally sports. A scorer tapping fast can easily record
 * four touches against a mat holding three defenders, and the engine would happily derive a wrong
 * all-out from it. Catching that at entry is cheaper than explaining the scoreline afterwards.
 */
import { describe, expect, it } from "vitest";
import { kabaddiState } from "../../src/lib/kabaddi/engine";
import { KABADDI_PRESETS, KABADDI_RULES, describeKabaddiRules } from "../../src/lib/kabaddi/rules";
import {
  closeKabaddiMatch,
  createKabaddiMatch,
  nextHalf,
  recordRaid,
  recordTechnical,
  reopenKabaddiMatch,
  setFirstRaider,
  startKabaddiMatch,
  undoLastKabaddi,
  changeKabaddiRules,
  startKabaddiClock,
  toggleKabaddiClock,
} from "../../src/lib/kabaddi/mutations";
import { kabaddiClock, matchClock } from "../../src/lib/kabaddi/clock";
import type { KabaddiMatch } from "../../src/lib/kabaddi/types";

const ORG = "@org";
const SCORER = "@scorer";

function newMatch(rules = KABADDI_RULES): KabaddiMatch {
  const match = createKabaddiMatch({
    title: "Patna Open",
    venue: "Indoor Hall",
    livestreamUrl: "",
    rules,
    sides: {
      A: { name: "Patna Pirates", players: [{ name: "Pardeep", jersey: "1" }] },
      B: { name: "Bengal Warriors", players: [{ name: "Maninder", jersey: "7" }] },
    },
    organiser: ORG,
    scorers: [SCORER],
  });
  return startKabaddiMatch(setFirstRaider(match, ORG, "A"), ORG);
}

const go = (match: KabaddiMatch, input: Parameters<typeof recordRaid>[2] = {}) => recordRaid(match, ORG, input).match;

describe("starting", () => {
  it("refuses to start before the toss is recorded", () => {
    const match = createKabaddiMatch({
      title: "",
      venue: "",
      livestreamUrl: "",
      rules: KABADDI_RULES,
      sides: { A: { name: "A", players: [] }, B: { name: "B", players: [] } },
      organiser: ORG,
    });
    expect(() => startKabaddiMatch(match, ORG)).toThrow(/toss/i);
  });

  it("starts once the first raider is known", () => {
    expect(newMatch().status).toBe("live");
  });

  it("gives the match a scoring link, like every other sport", () => {
    expect(newMatch().scorerCode).toBeTruthy();
  });
});

describe("recording a raid", () => {
  it("derives the raiding side rather than asking for it", () => {
    const match = go(newMatch(), { touches: 1 });
    expect(match.events[0]).toMatchObject({ side: "A" });
    expect(kabaddiState(match).nextRaider).toBe("B");
  });

  it("refuses more touches than there are defenders on the mat", () => {
    // A touches 5, leaving B with 2 on the mat. B's raid is empty, then A raids again: only 2
    // defenders are there to touch, so 3 is impossible.
    let match = go(newMatch(), { touches: 5 });
    match = go(match);
    expect(kabaddiState(match).onMat.B).toBe(2);
    expect(() => recordRaid(match, ORG, { touches: 3 })).toThrow(/on the mat/i);
  });

  it("refuses a bonus when too few defenders are left", () => {
    const match = go(newMatch(), { touches: 3 });
    // B now has 4 on the mat, so A's next raid has no bonus available.
    const next = go(match);
    expect(() => recordRaid(next, ORG, { bonus: true })).toThrow(/at least 6 defenders/i);
  });

  it("refuses a bonus when the match is played without a bonus line", () => {
    const match = newMatch({ ...KABADDI_RULES, bonusEnabled: false });
    expect(() => recordRaid(match, ORG, { bonus: true })).toThrow(/not in use/i);
  });

  it("records the raider and the tacklers when the scorer gives them", () => {
    const match = newMatch();
    const raider = match.sides.A.players[0].id;
    const out = recordRaid(match, ORG, { touches: 1, raiderId: raider }).match;
    expect(out.events[0]).toMatchObject({ raiderId: raider });
  });

  it("refuses scoring when the match has not started", () => {
    const scheduled = setFirstRaider(
      createKabaddiMatch({
        title: "",
        venue: "",
        livestreamUrl: "",
        rules: KABADDI_RULES,
        sides: { A: { name: "A", players: [] }, B: { name: "B", players: [] } },
        organiser: ORG,
      }),
      ORG,
      "A",
    );
    expect(() => recordRaid(scheduled, ORG, {})).toThrow(/live/i);
  });
});

describe("who may score", () => {
  it("refuses someone with no access", () => {
    expect(() => recordRaid(newMatch(), "@stranger", {})).toThrow(/access/i);
  });

  it("refuses a listed scorer who is not in control", () => {
    expect(() => recordRaid(newMatch(), SCORER, {})).toThrow(/Take over scoring/i);
  });
});

describe("technical points", () => {
  it("award a point outside a raid", () => {
    const match = recordTechnical(newMatch(), ORG, "B", "Raider stepped out");
    expect(kabaddiState(match).score).toEqual({ A: 0, B: 1 });
  });

  it("do not change whose raid is next", () => {
    const match = recordTechnical(newMatch(), ORG, "B", "Out of court");
    expect(kabaddiState(match).nextRaider).toBe("A");
  });
});

describe("undo", () => {
  it("removes the last entry", () => {
    const match = go(newMatch(), { touches: 2 });
    const undone = undoLastKabaddi(match, match.events[0].id, ORG);
    expect(kabaddiState(undone).score).toEqual({ A: 0, B: 0 });
  });

  it("refuses when the id does not match what the scorer saw", () => {
    const match = go(newMatch(), { touches: 2 });
    expect(() => undoLastKabaddi(match, "some-other-id", ORG)).toThrow(/log has changed/i);
  });

  it("refuses when there is nothing to undo", () => {
    expect(() => undoLastKabaddi(newMatch(), "x", ORG)).toThrow(/nothing to undo/i);
  });

  it("can be pressed repeatedly to step back", () => {
    let match = go(newMatch(), { touches: 2 });
    match = go(match, { touches: 1 });
    match = undoLastKabaddi(match, match.events[1].id, ORG);
    match = undoLastKabaddi(match, match.events[0].id, ORG);
    expect(kabaddiState(match).score).toEqual({ A: 0, B: 0 });
  });
});

describe("halves", () => {
  it("moves to the second half", () => {
    expect(nextHalf(newMatch(), ORG).half).toBe(2);
  });

  it("refuses to go past the last half", () => {
    const second = nextHalf(newMatch(), ORG);
    expect(() => nextHalf(second, ORG)).toThrow(/last half/i);
  });

  it("stamps each raid with the half it was played in", () => {
    const match = nextHalf(go(newMatch(), { touches: 1 }), ORG);
    const after = go(match, { touches: 1 });
    expect(after.events.map((e) => e.half)).toEqual([1, 2]);
  });
});

describe("closing", () => {
  it("decides the winner from the score", () => {
    const match = closeKabaddiMatch(go(newMatch(), { touches: 2 }), ORG);
    expect(kabaddiState(match).winner).toBe("A");
  });

  it("allows a tie, which kabaddi permits outside knockouts", () => {
    let match = go(newMatch(), { bonus: true });
    match = go(match, { bonus: true });
    expect(kabaddiState(closeKabaddiMatch(match, ORG)).winner).toBeNull();
  });

  it("records a forfeit with its winner", () => {
    const match = closeKabaddiMatch(newMatch(), ORG, { type: "forfeit", winner: "B" });
    expect(kabaddiState(match).winner).toBe("B");
  });

  it("gives no winner for a no result", () => {
    const match = closeKabaddiMatch(go(newMatch(), { touches: 3 }), ORG, { type: "no_result" });
    expect(kabaddiState(match).winner).toBeNull();
  });

  it("refuses scoring after close", () => {
    const match = closeKabaddiMatch(newMatch(), ORG);
    expect(() => recordRaid(match, ORG, {})).toThrow(/live/i);
  });

  it("lets only the organiser re-open", () => {
    const match = closeKabaddiMatch(newMatch(), ORG);
    expect(() => reopenKabaddiMatch(match, SCORER)).toThrow(/Only the organiser/i);
    expect(reopenKabaddiMatch(match, ORG).status).toBe("live");
  });
});

describe("rule presets", () => {
  it("offers a standard preset marked official", () => {
    expect(KABADDI_PRESETS.find((p) => p.key === "standard")?.official).toBe(true);
  });

  it("offers shorter halves for club and school play", () => {
    expect(KABADDI_PRESETS.find((p) => p.key === "short")?.rules.halfMinutes).toBe(10);
  });

  it("offers a variant with no bonus line", () => {
    expect(KABADDI_PRESETS.find((p) => p.key === "no_bonus")?.rules.bonusEnabled).toBe(false);
  });

  it("describes the rules in a line a scorer can check", () => {
    const text = describeKabaddiRules(KABADDI_RULES);
    expect(text).toContain("2 × 20 min");
    expect(text).toContain("super tackle at 3");
    expect(text).toContain("do-or-die after 2");
  });
});

describe("the clock through the match lifecycle", () => {
  it("starts with the match, so the first raid is already on the clock", () => {
    const match = newMatch();
    expect(matchClock(match, Date.now()).running).toBe(true);
    expect(match.clock).toHaveLength(1);
  });

  it("pauses and restarts on a tap", () => {
    const paused = toggleKabaddiClock(newMatch(), ORG);
    expect(matchClock(paused, Date.now()).running).toBe(false);
    expect(matchClock(toggleKabaddiClock(paused, ORG), Date.now()).running).toBe(true);
  });

  it("does not stack starts when the clock is already running", () => {
    const match = startKabaddiClock(newMatch(), ORG);
    expect(match.clock).toHaveLength(1);
  });

  it("stops the clock at half time, so the interval is not counted as play", () => {
    const match = nextHalf(newMatch(), ORG);
    // The first half is stopped and the second has not been started: teams change ends first.
    expect(kabaddiClock(match.clock ?? [], match.rules, 1, Date.now()).running).toBe(false);
    expect(kabaddiClock(match.clock ?? [], match.rules, 2, Date.now()).unstarted).toBe(true);
  });

  it("stops the clock when the match is closed", () => {
    const closed = closeKabaddiMatch(newMatch(), ORG);
    expect(matchClock(closed, Date.now()).running).toBe(false);
  });

  it("refuses the clock to someone without scoring access", () => {
    expect(() => toggleKabaddiClock(newMatch(), "@stranger")).toThrow();
  });

  it("refuses the clock before the match is live", () => {
    const match = createKabaddiMatch({
      title: "",
      venue: "",
      livestreamUrl: "",
      rules: KABADDI_RULES,
      sides: { A: { name: "A", players: [] }, B: { name: "B", players: [] } },
      organiser: ORG,
    });
    expect(() => startKabaddiClock(match, ORG)).toThrow(/live/i);
  });

  it("leaves the raid log alone, so undo still undoes a raid", () => {
    const match = toggleKabaddiClock(go(newMatch(), { touches: 1 }), ORG);
    const lastRaid = match.events.at(-1)!;
    const undone = undoLastKabaddi(match, lastRaid.id, ORG);
    expect(kabaddiState(undone).score.A).toBe(0);
  });
});

describe("changing the rules mid-match", () => {
  it("takes a shorter half without touching the score", () => {
    const match = go(newMatch(), { touches: 2 });
    const changed = changeKabaddiRules(match, ORG, { ...KABADDI_RULES, halfMinutes: 10 });
    expect(changed.rules.halfMinutes).toBe(10);
    expect(kabaddiState(changed).score.A).toBe(2);
  });

  it("applies the new rules to the clock immediately", () => {
    const match = changeKabaddiRules(newMatch(), ORG, { ...KABADDI_RULES, halfMinutes: 5 });
    expect(matchClock(match, Date.parse(match.clock![0].at)).remainingMs).toBe(5 * 60_000);
  });

  it("re-derives the state, so a changed super-tackle threshold is reflected in past raids", () => {
    // Five a side, and a tackle with four defenders left is now a super tackle. The point of
    // deriving rather than storing is that correcting the rules corrects the history too.
    let match = newMatch({ ...KABADDI_RULES, playersPerSide: 5, superTackleAt: 1 });
    match = go(match, { raiderOut: true });
    expect(kabaddiState(match).raids[0].superTackle).toBe(false);
    const fixed = changeKabaddiRules(match, ORG, { ...KABADDI_RULES, playersPerSide: 5, superTackleAt: 5 });
    expect(kabaddiState(fixed).raids[0].superTackle).toBe(true);
  });

  it("refuses a rules change on a closed match", () => {
    const closed = closeKabaddiMatch(newMatch(), ORG);
    expect(() => changeKabaddiRules(closed, ORG, KABADDI_RULES)).toThrow(/re-open/i);
  });
});
