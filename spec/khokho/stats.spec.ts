/**
 * Per-player kho-kho figures, and the career record built from projected rows.
 *
 * Two invariants carry most of the weight here, and both are about not overstating a player:
 *   - a runner who stepped out or gave themselves up scores for the chasing team and for no chaser,
 *     so chase points plus the team's uncredited points equal the team's score from outs
 *   - a Dream Run is earned by the batch, so every named runner gets the whole award and the
 *     per-player figures deliberately do not sum to the team's total
 */
import { describe, expect, it } from "vitest";
import { khoKhoCareer } from "@/lib/ledger/khokho-career";
import { projectKhoKhoMatch } from "@/lib/ledger/khokho-projection";
import { khoKhoState } from "@/lib/khokho/engine";
import {
  closeKhoKhoMatch,
  createKhoKhoMatch,
  nextTurn,
  recordDreamRun,
  recordOut,
  setFirstChaser,
  startKhoKhoMatch,
} from "@/lib/khokho/mutations";
import { KHO_KHO_RULES, ULTIMATE_KHO_KHO_RULES } from "@/lib/khokho/rules";
import { matchPlayerStats, notableStats } from "@/lib/khokho/stats";
import type { KhoKhoMatch } from "@/lib/khokho/types";

const SCORER = "9000000001";

function build(rules = KHO_KHO_RULES): KhoKhoMatch {
  const match = createKhoKhoMatch({
    title: "",
    venue: "Rajgir",
    livestreamUrl: "",
    rules,
    sides: {
      A: {
        name: "Maharashtra",
        players: [
          { name: "Ramji", jersey: "7", cardId: "card-ramji" },
          { name: "Suyash", cardId: "card-suyash" },
        ],
      },
      B: {
        name: "Railways",
        players: [
          { name: "Nasir", cardId: "card-nasir" },
          { name: "Akshay", cardId: "card-akshay" },
        ],
      },
    },
    organiser: SCORER,
  });
  return startKhoKhoMatch(setFirstChaser(match, SCORER, "A"), SCORER);
}

const byName = (match: KhoKhoMatch, name: string) =>
  matchPlayerStats(match).players.find((p) => p.name === name)!;

describe("per-player match figures", () => {
  it("credits the chaser the scorer named", () => {
    const base = build();
    const ramji = base.sides.A.players[0].id;
    const nasir = base.sides.B.players[0].id;
    let m = recordOut(base, SCORER, { chaserId: ramji, runnerId: nasir }).match;
    m = recordOut(m, SCORER, { how: "pole_dive", chaserId: ramji, runnerId: nasir }).match;

    const stats = byName(m, "Ramji");
    expect(stats).toMatchObject({ outs: 2, chasePoints: 2, poleDives: 1, skyDives: 0 });
    expect(byName(m, "Nasir").timesOut).toBe(2);
  });

  it("counts sky dives separately from pole dives", () => {
    const base = build();
    const ramji = base.sides.A.players[0].id;
    const m = recordOut(base, SCORER, { how: "sky_dive", chaserId: ramji }).match;
    expect(byName(m, "Ramji")).toMatchObject({ skyDives: 1, poleDives: 0 });
  });

  it("credits no chaser for a runner who stepped out or gave themselves up", () => {
    const base = build();
    const ramji = base.sides.A.players[0].id;
    let m = recordOut(base, SCORER, { how: "boundary", chaserId: ramji }).match;
    m = recordOut(m, SCORER, { how: "self_out", chaserId: ramji }).match;

    expect(byName(m, "Ramji").chasePoints).toBe(0);
    expect(byName(m, "Ramji").outs).toBe(0);
    const stats = matchPlayerStats(m);
    expect(stats.teamChasePoints.A).toBe(2);
  });

  it("keeps the figures adding up to the team's score from outs", () => {
    const base = build();
    const ramji = base.sides.A.players[0].id;
    let m = recordOut(base, SCORER, { chaserId: ramji }).match;
    m = recordOut(m, SCORER, { how: "boundary" }).match;
    m = recordOut(m, SCORER, { how: "sky_dive", chaserId: base.sides.A.players[1].id }).match;

    const stats = matchPlayerStats(m);
    const named = stats.players.reduce((sum, p) => sum + p.chasePoints, 0);
    const turnPoints = khoKhoState(m).turns[0].chasePoints;
    expect(named + stats.teamChasePoints.A).toBe(turnPoints);
  });

  it("gives every named runner the whole dream run, and says so by not summing", () => {
    const base = build(ULTIMATE_KHO_KHO_RULES);
    const [nasir, akshay] = base.sides.B.players.map((p) => p.id);
    const m = recordDreamRun(base, SCORER, { batch: 1, runnerIds: [nasir, akshay], points: 1 });

    expect(byName(m, "Nasir")).toMatchObject({ dreamRuns: 1, dreamRunPoints: 1 });
    expect(byName(m, "Akshay")).toMatchObject({ dreamRuns: 1, dreamRunPoints: 1 });
    // Two players hold a point each from one award worth one point: the team score is the truth.
    expect(khoKhoState(m).score.B).toBe(1);
  });

  it("keeps an unnamed dream run with the team rather than inventing a runner", () => {
    const m = recordDreamRun(build(ULTIMATE_KHO_KHO_RULES), SCORER, { batch: 1 });
    expect(matchPlayerStats(m).teamDreamRunPoints.B).toBe(1);
    expect(matchPlayerStats(m).players.every((p) => p.dreamRunPoints === 0)).toBe(true);
  });

  it("names the best chaser and the best defender of the match", () => {
    const base = build(ULTIMATE_KHO_KHO_RULES);
    const [ramji, suyash] = base.sides.A.players.map((p) => p.id);
    const nasir = base.sides.B.players[0].id;
    let m = recordOut(base, SCORER, { chaserId: ramji }).match;
    m = recordOut(m, SCORER, { chaserId: ramji }).match;
    m = recordOut(m, SCORER, { chaserId: suyash }).match;
    m = recordDreamRun(m, SCORER, { batch: 2, runnerIds: [nasir] });

    expect(byName(m, "Ramji").topAttacker).toBe(true);
    expect(byName(m, "Suyash").topAttacker).toBe(false);
    expect(byName(m, "Nasir").topDefender).toBe(true);
  });

  it("awards no badge when nobody scored, rather than crowning a zero", () => {
    const m = build();
    expect(matchPlayerStats(m).players.every((p) => !p.topAttacker && !p.topDefender)).toBe(true);
  });

  it("lists only players who did something", () => {
    const base = build();
    const m = recordOut(base, SCORER, { chaserId: base.sides.A.players[0].id }).match;
    expect(notableStats(m).map((s) => s.name)).toEqual(["Ramji"]);
  });
});

describe("the projection into ledger rows", () => {
  it("refuses to project a match that is still live", () => {
    expect(() => projectKhoKhoMatch(build())).toThrow(/closed/i);
  });

  it("puts the turn in setIndex, so a reader can split the score by turn", () => {
    const base = build();
    let m = recordOut(base, SCORER, {}).match;
    m = nextTurn(m, SCORER);
    m = recordOut(m, SCORER, {}).match;
    const rows = projectKhoKhoMatch(closeKhoKhoMatch(m, SCORER));
    expect(rows.points.map((p) => p.setIndex)).toEqual([0, 1]);
    expect(rows.points.map((p) => p.side)).toEqual(["A", "B"]);
  });

  it("reports the match score as pointsFor and the win as a set", () => {
    const base = build();
    let m = recordOut(base, SCORER, {}).match;
    m = recordOut(m, SCORER, {}).match;
    const rows = projectKhoKhoMatch(closeKhoKhoMatch(m, SCORER));
    expect(rows.match.winnerSide).toBe("A");
    expect(rows.sides.find((s) => s.side === "A")).toMatchObject({ pointsFor: 2, pointsAgainst: 0, setsWon: 1, won: true });
    expect(rows.sides.find((s) => s.side === "B")).toMatchObject({ pointsFor: 0, setsWon: 0, won: false });
  });

  it("marks a self-inflicted out as the defending side's own doing", () => {
    const m = closeKhoKhoMatch(recordOut(build(), SCORER, { how: "self_out" }).match, SCORER);
    const rows = projectKhoKhoMatch(m);
    expect(rows.points[0]).toMatchObject({ actionKey: "self_out", actionCredit: "error", actorCardId: null });
  });

  it("includes dream runs, or every defensive record in the app would read zero", () => {
    const base = build(ULTIMATE_KHO_KHO_RULES);
    const nasir = base.sides.B.players[0].id;
    const m = closeKhoKhoMatch(recordDreamRun(base, SCORER, { batch: 1, runnerIds: [nasir] }), SCORER);
    const rows = projectKhoKhoMatch(m);
    expect(rows.points).toHaveLength(1);
    expect(rows.points[0]).toMatchObject({ actionKey: "dream_run", side: "B", actorCardId: "card-nasir" });
  });

  it("numbers the rows in the order they were recorded, across both kinds of event", () => {
    const base = build(ULTIMATE_KHO_KHO_RULES);
    let m = recordOut(base, SCORER, {}).match;
    m = recordDreamRun(m, SCORER, { batch: 1 });
    m = recordOut(m, SCORER, {}).match;
    const rows = projectKhoKhoMatch(closeKhoKhoMatch(m, SCORER));
    expect(rows.points.map((p) => p.ordinal)).toEqual([1, 2, 3]);
    expect(rows.points.map((p) => p.actionKey)).toEqual(["touch", "dream_run", "touch"]);
  });

  it("lists only carded players, since a card is what a record attaches to", () => {
    const rows = projectKhoKhoMatch(closeKhoKhoMatch(build(), SCORER));
    expect(rows.players.map((p) => p.cardId).sort()).toEqual([
      "card-akshay",
      "card-nasir",
      "card-ramji",
      "card-suyash",
    ]);
  });
});

describe("the career record", () => {
  const closedMatch = (chase: number) => {
    const base = build(ULTIMATE_KHO_KHO_RULES);
    const ramji = base.sides.A.players[0].id;
    let m = base;
    for (let i = 0; i < chase; i += 1) m = recordOut(m, SCORER, { chaserId: ramji }).match;
    return projectKhoKhoMatch(closeKhoKhoMatch(m, SCORER));
  };

  it("adds up chase points across matches and keeps the best single match", () => {
    const career = khoKhoCareer([closedMatch(2), closedMatch(4)], "card-ramji");
    expect(career).toMatchObject({ matches: 2, outs: 6, chasePoints: 12, bestChase: 8 });
  });

  it("counts dives", () => {
    const base = build();
    const ramji = base.sides.A.players[0].id;
    let m = recordOut(base, SCORER, { how: "pole_dive", chaserId: ramji }).match;
    m = recordOut(m, SCORER, { how: "sky_dive", chaserId: ramji }).match;
    const career = khoKhoCareer([projectKhoKhoMatch(closeKhoKhoMatch(m, SCORER))], "card-ramji");
    expect(career).toMatchObject({ poleDives: 1, skyDives: 1, outs: 2 });
  });

  it("counts dream runs on the defending player's card", () => {
    const base = build(ULTIMATE_KHO_KHO_RULES);
    const nasir = base.sides.B.players[0].id;
    const m = closeKhoKhoMatch(recordDreamRun(base, SCORER, { batch: 1, runnerIds: [nasir] }), SCORER);
    const career = khoKhoCareer([projectKhoKhoMatch(m)], "card-nasir");
    expect(career).toMatchObject({ matches: 1, dreamRuns: 1, dreamRunPoints: 1, bestDefence: 1 });
  });

  it("counts a match the player was in even with nothing to show for it", () => {
    expect(khoKhoCareer([closedMatch(1)], "card-suyash")).toMatchObject({ matches: 1, chasePoints: 0 });
  });

  it("ignores a card that was not in the match", () => {
    expect(khoKhoCareer([closedMatch(1)], "card-nobody").matches).toBe(0);
  });

  it("ignores matches from other sports", () => {
    const rows = closedMatch(1);
    const asKabaddi = { ...rows, match: { ...rows.match, sport: "kabaddi" as const } };
    expect(khoKhoCareer([asKabaddi], "card-ramji").matches).toBe(0);
  });
});
