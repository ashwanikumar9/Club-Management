/**
 * Football commentary.
 *
 * Assertions match on the terms that must be there and on the minute, not on whole sentences: the
 * wording is picked from variants by a hash, and a test that greps the prose breaks on every
 * rewording, which is not a regression.
 */
import { describe, expect, it } from "vitest";
import { buildFootballCommentary } from "@/lib/football/commentary";
import { footballState } from "@/lib/football/engine";
import {
  closeFootballMatch,
  createFootballMatch,
  goToPenalties,
  nextPeriod,
  recordCard,
  recordGoal,
  recordShootoutKick,
  recordSubstitution,
  setKickOff,
  startFootballMatch,
  undoLastFootball,
} from "@/lib/football/mutations";
import { FOOTBALL_RULES } from "@/lib/football/rules";
import type { FootballMatch } from "@/lib/football/types";

const S = "9000000001";

function build(): FootballMatch {
  const m = createFootballMatch({
    title: "",
    venue: "",
    livestreamUrl: "",
    rules: { ...FOOTBALL_RULES, playersPerSide: 2 },
    sides: {
      A: { name: "Patna", players: [{ name: "Gurpreet", starting: true }, { name: "Sunil", starting: true }, { name: "Manvir" }] },
      B: { name: "Railways", players: [{ name: "Amrinder", starting: true }, { name: "Chhetri", starting: true }] },
    },
    organiser: S,
  });
  return startFootballMatch(setKickOff(m, S, "A"), S);
}

const texts = (m: FootballMatch) => buildFootballCommentary(m, footballState(m)).map((l) => l.text);

describe("the feed", () => {
  it("reads newest first", () => {
    let m = recordGoal(build(), S, { side: "A" }).match;
    m = recordCard(m, S, { side: "B", colour: "yellow" });
    expect(texts(m)[0]).toMatch(/Yellow card/i);
  });

  it("puts a minute on every line", () => {
    const m = recordGoal(build(), S, { side: "A", atMs: 22 * 60_000 }).match;
    expect(texts(m)[0]).toMatch(/^23'/);
  });

  it("writes stoppage time with a plus", () => {
    const m = recordGoal(build(), S, { side: "A", atMs: 46 * 60_000 }).match;
    expect(texts(m)[0]).toMatch(/^45\+2'/);
  });

  it("names the scorer and the assist when the scorer named them", () => {
    const base = build();
    const m = recordGoal(base, S, {
      side: "A",
      scorerId: base.sides.A.players[1].id,
      assistId: base.sides.A.players[0].id,
    }).match;
    expect(texts(m)[0]).toContain("Sunil");
    expect(texts(m)[0]).toContain("Gurpreet");
  });

  it("falls back to the team when nobody is named", () => {
    const m = recordGoal(build(), S, { side: "A" }).match;
    expect(texts(m)[0]).toContain("Patna");
    expect(texts(m)[0]).not.toContain("undefined");
  });

  it("names an own goal as an own goal and says who it counts for", () => {
    const base = build();
    const m = recordGoal(base, S, { side: "A", how: "own_goal", scorerId: base.sides.B.players[1].id }).match;
    expect(texts(m)[0]).toMatch(/OWN GOAL/);
    expect(texts(m)[0]).toContain("Chhetri");
    expect(texts(m)[0]).toContain("Patna");
  });

  it("says a penalty was from the spot", () => {
    const base = build();
    const m = recordGoal(base, S, { side: "A", how: "penalty", scorerId: base.sides.A.players[1].id }).match;
    expect(texts(m)[0]).toMatch(/spot/i);
  });

  it("calls a second yellow a sending-off without one being recorded", () => {
    const base = build();
    const p = base.sides.A.players[1].id;
    let m = recordCard(base, S, { side: "A", playerId: p, colour: "yellow" });
    m = recordCard(m, S, { side: "A", playerId: p, colour: "yellow" });
    expect(texts(m)[0]).toMatch(/second yellow/i);
    expect(texts(m)[0]).toMatch(/sending-off|goes/i);
  });

  it("names a red card", () => {
    const base = build();
    const m = recordCard(base, S, { side: "A", playerId: base.sides.A.players[1].id, colour: "red" });
    expect(texts(m)[0]).toMatch(/RED CARD/);
  });

  it("announces the sending-off on the booking that caused it, not the first one", () => {
    const base = build();
    const p = base.sides.A.players[1].id;
    const first = recordCard(base, S, { side: "A", playerId: p, colour: "yellow" });
    // After one booking the feed must not already be calling it a sending-off.
    expect(texts(first)[0]).toMatch(/Yellow card/);
    expect(texts(first)[0]).not.toMatch(/sending-off/i);
  });

  it("describes a substitution both ways round", () => {
    const base = build();
    const m = recordSubstitution(base, S, {
      side: "A",
      offId: base.sides.A.players[1].id,
      onId: base.sides.A.players[2].id,
    });
    expect(texts(m)[0]).toContain("Manvir");
    expect(texts(m)[0]).toContain("Sunil");
  });

  it("marks the start of the second half", () => {
    let m = nextPeriod(build(), S);
    m = recordGoal(m, S, { side: "A" }).match;
    expect(texts(m).some((t) => /Second half under way/.test(t))).toBe(true);
  });

  it("announces the shootout and reports its running score", () => {
    let m = nextPeriod(build(), S);
    m = goToPenalties(m, S);
    expect(texts(m).some((t) => /goes to penalties/i.test(t))).toBe(true);
    m = recordShootoutKick(m, S, { scored: true, side: "A" });
    expect(texts(m)[0]).toMatch(/Penalty scored/);
  });

  it("drops an undone goal, so the feed never describes what did not happen", () => {
    let m = recordGoal(build(), S, { side: "A", how: "penalty" }).match;
    expect(texts(m).some((t) => /spot/i.test(t))).toBe(true);
    m = undoLastFootball(m, m.events.at(-1)!.id, S);
    expect(texts(m).some((t) => /spot/i.test(t))).toBe(false);
  });

  it("closes with the result, penalties and all", () => {
    let m = nextPeriod(build(), S);
    m = goToPenalties(m, S);
    for (const [side, scored] of [["A", true], ["B", false], ["A", true], ["B", false], ["A", true], ["B", false]] as const) {
      m = recordShootoutKick(m, S, { scored, side });
    }
    expect(texts(closeFootballMatch(m, S))[0]).toContain("on penalties");
  });
});
