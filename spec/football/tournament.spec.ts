/**
 * Football inside a tournament.
 *
 * The integration that could fail silently: a fixture that generates nothing, or a drawn match that
 * the table never counts. Football draws constantly, so the drawn case is the one to pin down.
 */
import { describe, expect, it } from "vitest";
import { fixtureOutcome, type Data } from "../../src/lib/tournament/engine";
import { addEntry, createReady, createTournament, generateFixtures, sportFormats, usesTies } from "../../src/lib/tournament/mutations";
import { rankGroup } from "../../src/lib/tournament/ranking";
import { FOOTBALL_RULES } from "../../src/lib/football/rules";
import { closeFootballMatch, recordGoal, setKickOff, startFootballMatch } from "../../src/lib/football/mutations";
import type { Tournament } from "../../src/lib/tournament/types";

const ORG = "@org";
const emptyData: Data = { matches: {}, ties: {}, kabaddi: {}, khokho: {}, football: {} };

function tournament(): Tournament {
  let t = createTournament({
    name: "Mashaal Football",
    sport: "football",
    format: "team",
    venue: "Patliputra",
    startDate: "2027-02-01",
    rules: undefined as never,
    footballRules: FOOTBALL_RULES,
    points: { win: 3, draw: 1, loss: 0 },
    structure: "league",
    organiser: ORG,
  });
  for (const name of ["Bihar FC", "Jharkhand FC"]) t = addEntry(t, ORG, name, []);
  return t;
}

describe("setting one up", () => {
  it("is a team sport with one format", () => {
    expect(sportFormats("football")).toEqual(["team"]);
    expect(usesTies({ sport: "football", format: "team" })).toBe(false);
  });

  it("uses the football ranking rather than the organiser's own points order", () => {
    expect(tournament().ranking).toBe("football");
  });

  it("keeps its own rules", () => {
    expect(tournament().footballRules).toMatchObject({ halfMinutes: 45, substitutions: 5 });
    expect(tournament().kabaddiRules).toBeUndefined();
  });
});

describe("generating fixtures", () => {
  it("creates a football match, not a rally match", () => {
    const { tournament: t, created, football } = generateFixtures(tournament(), ORG, emptyData);
    expect(created).toHaveLength(0);
    expect(football).toHaveLength(1);
    expect(t.fixtures[0].footballId).toBe(football![0].id);
  });

  it("passes the tournament's rules and entries to the match", () => {
    const { tournament: t, football } = generateFixtures(tournament(), ORG, emptyData);
    expect(football![0].rules.halfMinutes).toBe(45);
    expect(football![0].entryIds?.A).toBe(t.entries[0].id);
    expect(football![0].sides.A.name).toBe("Bihar FC");
  });

  it("does not create a second match for a fixture that already has one", () => {
    const first = generateFixtures(tournament(), ORG, emptyData);
    const data: Data = { ...emptyData, football: { [first.football![0].id]: first.football![0] } };
    expect(createReady(first.tournament, data).football).toHaveLength(0);
  });
});

describe("reading a played fixture", () => {
  function play(goalsA: number, goalsB: number) {
    const { tournament: t, football } = generateFixtures(tournament(), ORG, emptyData);
    let match = startFootballMatch(setKickOff(football![0], ORG, "A"), ORG);
    for (let i = 0; i < goalsA; i += 1) match = recordGoal(match, ORG, { side: "A" }).match;
    for (let i = 0; i < goalsB; i += 1) match = recordGoal(match, ORG, { side: "B" }).match;
    match = closeFootballMatch(match, ORG);
    return { t, data: { ...emptyData, football: { [match.id]: match } } as Data };
  }

  it("reports the winner and the goals", () => {
    const { t, data } = play(2, 1);
    const o = fixtureOutcome(t.fixtures[0], data);
    expect(o.winner).toBe("A");
    expect(o.points).toEqual({ A: 2, B: 1 });
  });

  it("reports a draw as a draw rather than as no result", () => {
    const { t, data } = play(1, 1);
    const o = fixtureOutcome(t.fixtures[0], data);
    expect(o.status).toBe("closed");
    expect(o.winner).toBeNull();
  });

  it("counts a drawn fixture in the table, which it used not to", () => {
    const { t, data } = play(1, 1);
    const o = fixtureOutcome(t.fixtures[0], data);
    const rows = rankGroup(
      t.entries.map((e) => e.id),
      [
        {
          a: t.entries[0].id,
          b: t.entries[1].id,
          winner: o.winner,
          score: o.score,
          games: o.games,
          points: o.points,
          team: false,
          setsToWin: 1,
          setPoints: 0,
        },
      ],
      t.points,
      "football",
    );
    expect(rows.every((r) => r.played === 1 && r.drawn === 1 && r.points === 1 && r.lost === 0)).toBe(true);
  });

  it("reports no result for a fixture whose match is missing", () => {
    const { tournament: t } = generateFixtures(tournament(), ORG, emptyData);
    expect(fixtureOutcome(t.fixtures[0], emptyData).status).toBe("none");
  });
});
