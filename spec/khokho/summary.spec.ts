/**
 * The kho-kho turn breakdown.
 *
 * The thing worth pinning is which side each line belongs to: an out is the chasers' doing and a
 * dream run is the defenders', and within one turn those are opposite sides. Getting it backwards
 * would colour every line in a turn wrong.
 */
import { describe, expect, it } from "vitest";
import { khoKhoState } from "@/lib/khokho/engine";
import {
  nextTurn,
  recordDreamRun,
  recordOut,
  setFirstChaser,
  startKhoKhoMatch,
  createKhoKhoMatch,
} from "@/lib/khokho/mutations";
import { ULTIMATE_KHO_KHO_RULES } from "@/lib/khokho/rules";
import { khoKhoTeamStats, khoKhoTurnScores, khoKhoTurnSummaries } from "@/lib/khokho/summary";
import type { KhoKhoMatch } from "@/lib/khokho/types";

const S = "9000000001";

function live(): KhoKhoMatch {
  const m = createKhoKhoMatch({
    title: "",
    venue: "",
    livestreamUrl: "",
    // Ultimate rules, because championship rules have dream runs switched off entirely.
    rules: { ...ULTIMATE_KHO_KHO_RULES, playersPerSide: 3, batchSize: 3 },
    sides: {
      A: { name: "Maharashtra", players: [{ name: "Ramji", jersey: "5" }, { name: "Aniket", jersey: "3" }] },
      B: { name: "Odisha", players: [{ name: "Suraj", jersey: "8" }, { name: "Nikhil", jersey: "2" }] },
    },
    organiser: S,
  });
  return startKhoKhoMatch(setFirstChaser(m, S, "A"), S);
}

const idOf = (m: KhoKhoMatch, name: string) =>
  [...m.sides.A.players, ...m.sides.B.players].find((p) => p.name === name)!.id;

describe("turn summaries", () => {
  it("says who chased and who defended in each turn", () => {
    const m = live();
    const [turn1] = khoKhoTurnSummaries(m, khoKhoState(m));
    expect(turn1).toMatchObject({ turn: 1, chasing: "Maharashtra", defending: "Odisha" });
  });

  it("attributes an out to the chasers and a dream run to the defenders", () => {
    const base = live();
    let m = recordOut(base, S, {
      how: "pole_dive",
      chaserId: idOf(base, "Ramji"),
      runnerId: idOf(base, "Suraj"),
    }).match;
    m = recordDreamRun(m, S, { batch: 1, runnerIds: [idOf(base, "Nikhil")], points: 1 });

    const [turn1] = khoKhoTurnSummaries(m, khoKhoState(m));
    const out = turn1.lines.find((l) => l.text.includes("pole dive"));
    const dream = turn1.lines.find((l) => l.text.includes("dream run"));
    expect(out?.side).toBe("A");
    expect(out?.text).toContain("Ramji puts Suraj out");
    // The points are named with the team that took them, on both sides of the turn.
    expect(out?.text).toContain("to Maharashtra");
    expect(dream?.side).toBe("B");
    expect(dream?.text).toContain("Odisha survive");
  });

  it("counts dives per side in the team numbers", () => {
    const base = live();
    let m = recordOut(base, S, { how: "pole_dive", chaserId: idOf(base, "Ramji"), runnerId: idOf(base, "Suraj") }).match;
    m = recordOut(m, S, { how: "sky_dive", chaserId: idOf(base, "Aniket"), runnerId: idOf(base, "Nikhil") }).match;
    const team = khoKhoTeamStats(m, khoKhoState(m));
    expect(team.A).toMatchObject({ poleDives: 1, skyDives: 1, outs: 2 });
    expect(team.B).toMatchObject({ poleDives: 0, skyDives: 0, outs: 0 });
  });

  it("reports a turn's score only once the turn is over", () => {
    const base = live();
    const m = recordOut(base, S, { how: "touch", chaserId: idOf(base, "Ramji"), runnerId: idOf(base, "Suraj") }).match;
    expect(khoKhoTurnScores(m, khoKhoState(m))).toEqual([]);

    const next = nextTurn(m, S);
    // Two points an out, which is the Ultimate rule these fixtures run under.
    expect(khoKhoTurnScores(next, khoKhoState(next))).toEqual([{ label: "End of turn 1", score: "2–0" }]);
  });
});
