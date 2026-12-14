/**
 * Football per-player figures, the projection into ledger rows, and the career record.
 *
 * The invariants that matter most are about not overstating or hiding anything:
 *   - an own goal is recorded against the player and never counted as a goal
 *   - a shootout kick is not a goal, and the match it settles is still a draw in the rows
 *   - an assist exists at all, which needs a row of its own
 */
import { describe, expect, it } from "vitest";
import { footballCareer } from "@/lib/ledger/football-career";
import { projectFootballMatch } from "@/lib/ledger/football-projection";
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
} from "@/lib/football/mutations";
import { FOOTBALL_RULES } from "@/lib/football/rules";
import { matchPlayerStats, notableStats } from "@/lib/football/stats";
import type { FootballMatch } from "@/lib/football/types";

const S = "9000000001";

function build(): FootballMatch {
  const m = createFootballMatch({
    title: "",
    venue: "",
    livestreamUrl: "",
    rules: { ...FOOTBALL_RULES, playersPerSide: 2 },
    sides: {
      A: {
        name: "Patna",
        players: [
          { name: "Gurpreet", cardId: "card-gk", starting: true, keeper: true },
          { name: "Sunil", cardId: "card-sunil", starting: true },
          { name: "Manvir", cardId: "card-manvir" },
        ],
      },
      B: {
        name: "Railways",
        players: [
          { name: "Amrinder", cardId: "card-am", starting: true, keeper: true },
          { name: "Chhetri", cardId: "card-ch", starting: true },
        ],
      },
    },
    organiser: S,
  });
  return startFootballMatch(setKickOff(m, S, "A"), S);
}

const by = (m: FootballMatch, name: string) => matchPlayerStats(m).find((p) => p.name === name)!;

describe("per-player figures", () => {
  it("credits a goal and an assist to the players named", () => {
    const base = build();
    const m = recordGoal(base, S, {
      side: "A",
      scorerId: base.sides.A.players[1].id,
      assistId: base.sides.A.players[0].id,
    }).match;
    expect(by(m, "Sunil")).toMatchObject({ goals: 1, assists: 0 });
    expect(by(m, "Gurpreet")).toMatchObject({ goals: 0, assists: 1 });
  });

  it("records an own goal against the player and never as a goal", () => {
    const base = build();
    const m = recordGoal(base, S, { side: "A", how: "own_goal", scorerId: base.sides.B.players[1].id }).match;
    expect(by(m, "Chhetri")).toMatchObject({ ownGoals: 1, goals: 0 });
    // And it still counts for the other side on the scoreboard.
    expect(matchPlayerStats(m).reduce((n, p) => n + p.goals, 0)).toBe(0);
  });

  it("counts a penalty as a goal and as a penalty", () => {
    const base = build();
    const m = recordGoal(base, S, { side: "A", how: "penalty", scorerId: base.sides.A.players[1].id }).match;
    expect(by(m, "Sunil")).toMatchObject({ goals: 1, penaltiesScored: 1 });
  });

  it("counts cards and marks a player sent off for two yellows", () => {
    const base = build();
    const p = base.sides.A.players[1].id;
    let m = recordCard(base, S, { side: "A", playerId: p, colour: "yellow" });
    expect(by(m, "Sunil")).toMatchObject({ yellows: 1, sentOff: false });
    m = recordCard(m, S, { side: "A", playerId: p, colour: "yellow" });
    expect(by(m, "Sunil")).toMatchObject({ yellows: 2, sentOff: true });
  });

  it("keeps shootout kicks apart from goals", () => {
    let m = nextPeriod(build(), S);
    m = goToPenalties(m, S);
    m = recordShootoutKick(m, S, { scored: true, side: "A", playerId: m.sides.A.players[1].id });
    expect(by(m, "Sunil")).toMatchObject({ goals: 0, shootoutTaken: 1, shootoutScored: 1 });
  });

  it("gives a substitute minutes only from when they came on", () => {
    const base = build();
    let m = nextPeriod(base, S);
    m = recordSubstitution(m, S, {
      side: "A",
      offId: base.sides.A.players[1].id,
      onId: base.sides.A.players[2].id,
      atMs: 15 * 60_000,
    });
    // 45 + 15 = the 60th minute of a 90-minute match.
    expect(by(m, "Manvir").minutes).toBe(30);
    expect(by(m, "Sunil").minutes).toBe(60);
  });

  it("credits a clean sheet only to a keeper who played the whole closed match", () => {
    const m = closeFootballMatch(build(), S);
    expect(by(m, "Gurpreet").cleanSheet).toBe(true);
    expect(by(m, "Amrinder").cleanSheet).toBe(true);
  });

  it("withholds a clean sheet from a keeper who conceded", () => {
    const m = closeFootballMatch(recordGoal(build(), S, { side: "A" }).match, S);
    expect(by(m, "Amrinder").cleanSheet).toBe(false);
    expect(by(m, "Gurpreet").cleanSheet).toBe(true);
  });

  it("lists only players who did something", () => {
    const base = build();
    const m = recordGoal(base, S, { side: "A", scorerId: base.sides.A.players[1].id }).match;
    expect(notableStats(m).map((s) => s.name)).toEqual(["Sunil"]);
  });
});

describe("the projection", () => {
  it("refuses a live match", () => {
    expect(() => projectFootballMatch(build())).toThrow(/closed/i);
  });

  it("records a win on goals as a win", () => {
    const m = closeFootballMatch(recordGoal(build(), S, { side: "A" }).match, S);
    const rows = projectFootballMatch(m);
    expect(rows.match.winnerSide).toBe("A");
    expect(rows.sides.find((s) => s.side === "A")).toMatchObject({ won: true, pointsFor: 1, pointsAgainst: 0 });
  });

  it("records a match won on penalties as a DRAW, which is the actual rule", () => {
    let m = nextPeriod(build(), S);
    m = goToPenalties(m, S);
    for (const [side, scored] of [["A", true], ["B", false], ["A", true], ["B", false], ["A", true], ["B", false]] as const) {
      m = recordShootoutKick(m, S, { scored, side });
    }
    const rows = projectFootballMatch(closeFootballMatch(m, S));
    expect(rows.match.winnerSide).toBeNull();
    expect(rows.sides.every((s) => !s.won)).toBe(true);
    // The shootout is not lost: it rides in the rows so a reader can see who progressed.
    expect(rows.points.filter((p) => p.actionKey === "shootout_scored")).toHaveLength(3);
  });

  it("gives an assist a row of its own, or no career would have an assist count", () => {
    const base = build();
    const m = closeFootballMatch(
      recordGoal(base, S, { side: "A", scorerId: base.sides.A.players[1].id, assistId: base.sides.A.players[0].id }).match,
      S,
    );
    const rows = projectFootballMatch(m);
    expect(rows.points.find((p) => p.actionKey === "assist")).toMatchObject({ actorCardId: "card-gk", points: 0 });
  });

  it("puts an own goal on the player who scored it, from the right squad", () => {
    const base = build();
    const m = closeFootballMatch(
      recordGoal(base, S, { side: "A", how: "own_goal", scorerId: base.sides.B.players[1].id }).match,
      S,
    );
    const rows = projectFootballMatch(m);
    expect(rows.points[0]).toMatchObject({ actionKey: "own_goal", actionCredit: "error", actorCardId: "card-ch", side: "A" });
  });

  it("records cards so a disciplinary record exists", () => {
    const base = build();
    const m = closeFootballMatch(
      recordCard(base, S, { side: "A", playerId: base.sides.A.players[1].id, colour: "yellow" }),
      S,
    );
    expect(projectFootballMatch(m).points.find((p) => p.actionKey === "yellow_card")).toMatchObject({
      actorCardId: "card-sunil",
    });
  });
});

describe("the career record", () => {
  const scoring = (goals: number) => {
    const base = build();
    let m = base;
    for (let i = 0; i < goals; i += 1) m = recordGoal(m, S, { side: "A", scorerId: base.sides.A.players[1].id }).match;
    return projectFootballMatch(closeFootballMatch(m, S));
  };

  it("adds up goals and keeps the best match", () => {
    const career = footballCareer([scoring(1), scoring(3)], "card-sunil");
    expect(career).toMatchObject({ matches: 2, goals: 4, bestMatch: 3, scoringMatches: 2 });
  });

  it("counts a hat-trick, the one named milestone football has", () => {
    expect(footballCareer([scoring(2)], "card-sunil").hatTricks).toBe(0);
    expect(footballCareer([scoring(3)], "card-sunil").hatTricks).toBe(1);
  });

  it("never counts an own goal as a goal", () => {
    const base = build();
    const m = closeFootballMatch(
      recordGoal(base, S, { side: "A", how: "own_goal", scorerId: base.sides.B.players[1].id }).match,
      S,
    );
    const career = footballCareer([projectFootballMatch(m)], "card-ch");
    expect(career).toMatchObject({ goals: 0, ownGoals: 1 });
  });

  it("counts a match the player was in with nothing to show for it", () => {
    expect(footballCareer([scoring(1)], "card-gk")).toMatchObject({ matches: 1, goals: 0 });
  });

  it("ignores matches from other sports", () => {
    const rows = scoring(1);
    const asKabaddi = { ...rows, match: { ...rows.match, sport: "kabaddi" as const } };
    expect(footballCareer([asKabaddi], "card-sunil").matches).toBe(0);
  });
});
