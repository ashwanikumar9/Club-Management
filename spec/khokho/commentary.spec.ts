/**
 * Kho-kho commentary.
 *
 * What is tested is that the feed says true things and uses the sport's own words. The exact wording
 * is picked from a few variants by a hash of the event id, so these assertions match on the terms
 * that have to be there — POLE DIVE, DREAM RUN, ALL OUT, the turn heading — rather than on a whole
 * sentence, which would make the feed impossible to reword without breaking the suite.
 */
import { describe, expect, it } from "vitest";
import { buildKhoKhoCommentary } from "@/lib/khokho/commentary";
import { khoKhoState } from "@/lib/khokho/engine";
import {
  closeKhoKhoMatch,
  createKhoKhoMatch,
  nextTurn,
  recordDreamRun,
  recordKhoKhoTechnical,
  recordOut,
  setFirstChaser,
  startKhoKhoMatch,
  undoLastKhoKho,
} from "@/lib/khokho/mutations";
import { KHO_KHO_RULES, ULTIMATE_KHO_KHO_RULES } from "@/lib/khokho/rules";
import type { KhoKhoMatch } from "@/lib/khokho/types";

const SCORER = "9000000001";

function build(rules = KHO_KHO_RULES): KhoKhoMatch {
  const match = createKhoKhoMatch({
    title: "",
    venue: "Rajgir",
    livestreamUrl: "",
    rules,
    sides: {
      A: { name: "Maharashtra", players: [{ name: "Ramji" }] },
      B: { name: "Railways", players: [{ name: "Nasir" }] },
    },
    organiser: SCORER,
  });
  return startKhoKhoMatch(setFirstChaser(match, SCORER, "A"), SCORER);
}

const feed = (m: KhoKhoMatch) => buildKhoKhoCommentary(m, khoKhoState(m));
const texts = (m: KhoKhoMatch) => feed(m).map((l) => l.text);

describe("the commentary feed", () => {
  it("reads newest first, the way a live feed does", () => {
    let m = recordOut(build(), SCORER, {}).match;
    m = recordOut(m, SCORER, { how: "pole_dive" }).match;
    const lines = feed(m);
    expect(lines[0].text).toMatch(/POLE DIVE/i);
  });

  it("heads each turn with who is chasing, since a kho-kho score is unreadable without it", () => {
    const m = recordOut(build(), SCORER, {}).match;
    expect(texts(m).some((t) => /Turn 1 \(innings 1\): Maharashtra chasing, Railways defending/.test(t))).toBe(true);
  });

  it("heads the second turn with the sides swapped", () => {
    const m = recordOut(nextTurn(recordOut(build(), SCORER, {}).match, SCORER), SCORER, {}).match;
    expect(texts(m).some((t) => /Turn 2 \(innings 1\): Railways chasing, Maharashtra defending/.test(t))).toBe(true);
  });

  it("names a pole dive and a sky dive, which is most of what makes it read like kho-kho", () => {
    const pole = recordOut(build(), SCORER, { how: "pole_dive" }).match;
    expect(texts(pole)[0]).toMatch(/POLE DIVE/i);
    const sky = recordOut(build(), SCORER, { how: "sky_dive" }).match;
    expect(texts(sky)[0]).toMatch(/SKY DIVE/i);
  });

  it("is written round the two players when both are named", () => {
    const base = build();
    const m = recordOut(base, SCORER, {
      chaserId: base.sides.A.players[0].id,
      runnerId: base.sides.B.players[0].id,
    }).match;
    // The players are the subject and object of the sentence, and the team names are gone from it:
    // that is what makes a feed worth reading back after the match.
    expect(texts(m)[0]).toMatch(/Ramji|Nasir/);
    expect(texts(m)[0]).toContain("Ramji");
    expect(texts(m)[0]).toContain("Nasir");
    expect(texts(m)[0]).not.toContain("chaser");
    expect(texts(m)[0]).not.toContain("the runner");
  });

  it("falls back to the teams when nobody is named, with no gap where a name would go", () => {
    const m = recordOut(build(), SCORER, {}).match;
    const line = texts(m)[0];
    expect(line).toMatch(/Maharashtra/);
    // No dangling punctuation or stranded clause from a name that was never supplied.
    expect(line).not.toMatch(/\.\s+[a-z]/);
    expect(line).not.toMatch(/\s{2,}/);
    expect(line).not.toContain("undefined");
  });

  it("names only the chaser when only the chaser is named", () => {
    const base = build();
    const m = recordOut(base, SCORER, { chaserId: base.sides.A.players[0].id }).match;
    expect(texts(m)[0]).toContain("Ramji");
    expect(texts(m)[0]).not.toContain("Nasir");
  });

  it("uses a bare apostrophe for a team whose name ends in s", () => {
    // "Railways's chaser" is the kind of thing that makes a feed read as generated.
    const base = build();
    const swapped = { ...base, firstChaser: "B" as const };
    const m = recordOut(swapped, SCORER, {}).match;
    expect(texts(m)[0]).toContain("Railways'");
    expect(texts(m)[0]).not.toContain("Railways's");
  });

  it("names the players the scorer recorded", () => {
    const base = build();
    const m = recordOut(base, SCORER, {
      chaserId: base.sides.A.players[0].id,
      runnerId: base.sides.B.players[0].id,
    }).match;
    expect(texts(m)[0]).toContain("Ramji");
    expect(texts(m)[0]).toContain("Nasir");
  });

  it("still describes an out with nobody named", () => {
    const m = recordOut(build(), SCORER, {}).match;
    expect(texts(m)[0]).toContain("Maharashtra");
    expect(texts(m)[0]).not.toContain("undefined");
  });

  it("calls an all out an all out", () => {
    let m = build();
    for (let i = 0; i < KHO_KHO_RULES.playersOnField; i += 1) m = recordOut(m, SCORER, {}).match;
    expect(texts(m)[0]).toMatch(/ALL OUT/i);
  });

  it("marks the end of a batch", () => {
    let m = build();
    for (let i = 0; i < 3; i += 1) m = recordOut(m, SCORER, {}).match;
    expect(texts(m)[0]).toMatch(/batch/i);
  });

  it("describes a runner who put themselves out without blaming a chaser", () => {
    const boundary = recordOut(build(), SCORER, { how: "boundary" }).match;
    expect(texts(boundary)[0]).toMatch(/outside the field/i);
    const self = recordOut(build(), SCORER, { how: "self_out" }).match;
    expect(texts(self)[0]).toMatch(/gives it up|walks/i);
  });

  it("announces a dream run with how long the batch lasted", () => {
    const m = recordDreamRun(build(ULTIMATE_KHO_KHO_RULES), SCORER, { batch: 1, survivedMs: 185_000 });
    expect(texts(m)[0]).toMatch(/DREAM RUN/);
    expect(texts(m)[0]).toContain("3:05");
    expect(texts(m)[0]).toContain("Railways");
  });

  it("reports a declaration, because it is a choice and the scoresheet shows it", () => {
    let m = build();
    for (let i = 0; i < 10; i += 1) m = recordOut(m, SCORER, {}).match;
    m = nextTurn(m, SCORER, true);
    expect(texts(m).some((t) => /declare/i.test(t))).toBe(true);
  });

  it("reports a technical point with its reason", () => {
    const m = recordKhoKhoTechnical(build(), SCORER, "B", "Foul by the chaser", 2);
    expect(texts(m)[0]).toContain("Foul by the chaser");
    expect(texts(m)[0]).toContain("Railways");
  });

  it("drops an undone out, so the feed can never describe something that did not happen", () => {
    let m = recordOut(build(), SCORER, { how: "sky_dive" }).match;
    const before = texts(m);
    expect(before.some((t) => /SKY DIVE/i.test(t))).toBe(true);
    m = undoLastKhoKho(m, m.events.at(-1)!.id, SCORER);
    expect(texts(m).some((t) => /SKY DIVE/i.test(t))).toBe(false);
  });

  it("closes with the result", () => {
    const m = closeKhoKhoMatch(recordOut(build(), SCORER, {}).match, SCORER);
    expect(texts(m)[0]).toMatch(/Full time.*Maharashtra win 1–0/);
  });

  it("closes a tie as level rather than naming a winner", () => {
    const m = closeKhoKhoMatch(recordOut(nextTurn(recordOut(build(), SCORER, {}).match, SCORER), SCORER, {}).match, SCORER);
    expect(texts(m)[0]).toMatch(/Level at 1–1/);
  });

  it("says an extra innings is needed while the match is still open and level", () => {
    let m = recordOut(build(), SCORER, {}).match;
    m = recordOut(nextTurn(m, SCORER), SCORER, {}).match;
    m = nextTurn(nextTurn(m, SCORER), SCORER);
    expect(texts(m)[0]).toMatch(/extra innings/i);
  });

  it("carries the score at the time of each line, not the final score", () => {
    let m = recordOut(build(), SCORER, {}).match;
    m = recordOut(m, SCORER, {}).match;
    // Matched by event id rather than by wording: a line's identity is its event, and a test that
    // greps the prose breaks every time the commentary is reworded, which is not a regression.
    const outIds = new Set(m.events.map((e) => e.id));
    const outs = feed(m).filter((l) => outIds.has(l.id));
    expect(outs).toHaveLength(2);
    expect(outs.map((l) => l.scoreAfter.A).sort()).toEqual([1, 2]);
  });
});
