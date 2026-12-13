/**
 * Kho-kho inside a tournament.
 *
 * The risk in this integration is silent: a fixture that generates nothing, or a result the points
 * table never reads, looks fine on screen until an organiser asks why the table is empty. That is
 * exactly what had gone wrong for kabaddi — the tournament page was built without its collection, so
 * every fixture reported no result. So these tests follow a whole tournament through: entries,
 * fixtures, a played match, the table.
 */
import { describe, expect, it } from "vitest";
import { fixtureOutcome, type Data } from "../../src/lib/tournament/engine";
import { addEntry, createReady, createTournament, generateFixtures, sportFormats, usesTies } from "../../src/lib/tournament/mutations";
import { KHO_KHO_RULES, ULTIMATE_KHO_KHO_RULES } from "../../src/lib/khokho/rules";
import { closeKhoKhoMatch, nextTurn, recordOut, setFirstChaser, startKhoKhoMatch } from "../../src/lib/khokho/mutations";
import { rankGroup } from "../../src/lib/tournament/ranking";
import type { KhoKhoMatch } from "../../src/lib/khokho/types";
import type { Tournament } from "../../src/lib/tournament/types";

const ORG = "@org";
const emptyData: Data = { matches: {}, ties: {}, kabaddi: {}, khokho: {} };

function tournament(rules = KHO_KHO_RULES): Tournament {
  let t = createTournament({
    name: "Bihar Kho-Kho Cup",
    sport: "kho_kho",
    format: "team",
    venue: "Rajgir Sports Academy",
    startDate: "2027-03-01",
    rules: undefined as never,
    khoKhoRules: rules,
    points: { win: 2, loss: 0 },
    structure: "league",
    organiser: ORG,
  });
  for (const name of ["Maharashtra", "Railways"]) t = addEntry(t, ORG, name, []);
  return t;
}

describe("setting one up", () => {
  it("offers team as the only format, because kho-kho is nine a side", () => {
    expect(sportFormats("kho_kho")).toEqual(["team"]);
  });

  it("plays a fixture as one match rather than a tie of several", () => {
    expect(usesTies({ sport: "kho_kho", format: "team" })).toBe(false);
  });

  it("keeps its own rules and leaves the rally rules unused", () => {
    const t = tournament(ULTIMATE_KHO_KHO_RULES);
    expect(t.khoKhoRules).toMatchObject({ pointsPerOut: 2, dreamRunEnabled: true });
    expect(t.kabaddiRules).toBeUndefined();
  });

  it("ranks on the organiser's own points, having no governing-body regulation to borrow", () => {
    expect(tournament().ranking).toBe("custom");
  });
});

describe("generating fixtures", () => {
  it("creates a kho-kho match for each fixture, not a rally match", () => {
    const { tournament: t, created, khokho } = generateFixtures(tournament(), ORG, emptyData);
    expect(created).toHaveLength(0);
    expect(khokho).toHaveLength(1);
    expect(t.fixtures[0].khoKhoId).toBe(khokho![0].id);
    expect(t.fixtures[0].matchId).toBeUndefined();
  });

  it("passes the tournament's rules to the match, so the editor is not decorative", () => {
    const { khokho } = generateFixtures(tournament(ULTIMATE_KHO_KHO_RULES), ORG, emptyData);
    expect(khokho![0].rules).toMatchObject({ pointsPerOut: 2, turnMinutes: 7, dreamRunEnabled: true });
  });

  it("carries the entries onto the match, so the table can attribute the result", () => {
    const { tournament: t, khokho } = generateFixtures(tournament(), ORG, emptyData);
    const match = khokho![0];
    expect(match.entryIds?.A).toBe(t.entries[0].id);
    expect(match.entryIds?.B).toBe(t.entries[1].id);
    expect(match.tournament?.id).toBe(t.id);
  });

  it("names the sides after the entries", () => {
    const { khokho } = generateFixtures(tournament(), ORG, emptyData);
    expect([khokho![0].sides.A.name, khokho![0].sides.B.name]).toEqual(["Maharashtra", "Railways"]);
  });

  it("does not create a second match for a fixture that already has one", () => {
    // createReady is the step that runs again whenever a tournament changes, so it is the one that
    // has to be idempotent: a second pass must not duplicate a fixture's match.
    const first = generateFixtures(tournament(), ORG, emptyData);
    const data: Data = { ...emptyData, khokho: { [first.khokho![0].id]: first.khokho![0] } };
    expect(createReady(first.tournament, data).khokho).toHaveLength(0);
  });
});

describe("reading a played fixture", () => {
  const play = (): { t: Tournament; data: Data; match: KhoKhoMatch } => {
    const { tournament: t, khokho } = generateFixtures(tournament(), ORG, emptyData);
    let match = startKhoKhoMatch(setFirstChaser(khokho![0], ORG, "A"), ORG);
    // Maharashtra chase turn 1 and take four; Railways chase turn 2 and take one.
    for (let i = 0; i < 4; i += 1) match = recordOut(match, ORG, {}).match;
    match = nextTurn(match, ORG);
    match = recordOut(match, ORG, {}).match;
    match = closeKhoKhoMatch(match, ORG);
    return { t, data: { ...emptyData, khokho: { [match.id]: match } }, match };
  };

  it("reports the winner, so the bracket and the table can both read it", () => {
    const { t, data } = play();
    const outcome = fixtureOutcome(t.fixtures[0], data);
    expect(outcome.status).toBe("closed");
    expect(outcome.winner).toBe("A");
  });

  it("reports the match score as points and the win as a game, so the table reads as matches won", () => {
    const { t, data } = play();
    const outcome = fixtureOutcome(t.fixtures[0], data);
    expect(outcome.points).toEqual({ A: 4, B: 1 });
    expect(outcome.score).toEqual({ A: 1, B: 0 });
  });

  it("reports no result for a fixture whose match is missing, rather than throwing", () => {
    const { tournament: t } = generateFixtures(tournament(), ORG, emptyData);
    expect(fixtureOutcome(t.fixtures[0], emptyData).status).toBe("none");
  });

  it("reports a live fixture as live", () => {
    const { tournament: t, khokho } = generateFixtures(tournament(), ORG, emptyData);
    const match = startKhoKhoMatch(setFirstChaser(khokho![0], ORG, "A"), ORG);
    const data: Data = { ...emptyData, khokho: { [match.id]: match } };
    expect(fixtureOutcome(t.fixtures[0], data).status).toBe("live");
  });

  it("puts the winner above the loser in the group table", () => {
    const { t, data } = play();
    const outcome = fixtureOutcome(t.fixtures[0], data);
    const rows = rankGroup(
      t.entries.map((e) => e.id),
      [
        {
          a: t.entries[0].id,
          b: t.entries[1].id,
          winner: outcome.winner!,
          score: outcome.score,
          games: outcome.games,
          points: outcome.points,
          team: false,
          setsToWin: 1,
          setPoints: 0,
        },
      ],
      t.points,
      "custom",
    );
    expect(rows[0].entryId).toBe(t.entries[0].id);
    expect(rows[0].points).toBe(2);
    expect(rows[1].points).toBe(0);
  });
});
