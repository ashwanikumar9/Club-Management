/**
 * Kabaddi inside a tournament.
 *
 * The risk in this integration is silent: a fixture that generates nothing, or a result the points
 * table never reads, looks fine on screen until an organiser asks why the table is empty. So these
 * tests follow a whole tournament — entries, fixtures, a played match, the table — rather than
 * checking the pieces separately.
 */
import { describe, expect, it } from "vitest";
import { fixtureOutcome, type Data } from "../../src/lib/tournament/engine";
import {
  addEntry,
  createTournament,
  generateFixtures,
  sportFormats,
  usesTies,
} from "../../src/lib/tournament/mutations";
import { KABADDI_RULES } from "../../src/lib/kabaddi/rules";
import {
  closeKabaddiMatch,
  recordRaid,
  setFirstRaider,
  startKabaddiMatch,
} from "../../src/lib/kabaddi/mutations";
import type { KabaddiMatch } from "../../src/lib/kabaddi/types";
import type { Tournament } from "../../src/lib/tournament/types";

const ORG = "@org";
const emptyData: Data = { matches: {}, ties: {}, kabaddi: {} };

function tournament(): Tournament {
  let t = createTournament({
    name: "Bihar Kabaddi Cup",
    sport: "kabaddi",
    format: "team",
    venue: "Patliputra Hall",
    startDate: "2026-04-01",
    rules: undefined as never,
    kabaddiRules: KABADDI_RULES,
    points: { win: 2, loss: 0 },
    structure: "league",
    organiser: ORG,
  });
  for (const name of ["Patna Pirates", "Bengal Warriors"]) {
    t = addEntry(t, ORG, name, []);
  }
  return t;
}

describe("setting one up", () => {
  it("offers team as the only format, since kabaddi is seven a side", () => {
    expect(sportFormats("kabaddi")).toEqual(["team"]);
  });

  it("never uses team ties: a kabaddi fixture is one match, not several", () => {
    expect(usesTies({ sport: "kabaddi", format: "team" })).toBe(false);
  });

  it("defaults the table to the organiser's own points, having no official equivalent", () => {
    expect(tournament().ranking).toBe("custom");
  });
});

describe("generating fixtures", () => {
  it("creates a kabaddi match, not a rally match", () => {
    const r = generateFixtures(tournament(), ORG, emptyData);
    expect(r.created).toHaveLength(0);
    expect(r.ties).toHaveLength(0);
    expect(r.kabaddi).toHaveLength(1);
  });

  it("links the match to its fixture both ways", () => {
    const r = generateFixtures(tournament(), ORG, emptyData);
    const fixture = r.tournament.fixtures[0];
    const match = r.kabaddi![0];
    expect(fixture.kabaddiId).toBe(match.id);
    expect(match.tournament).toMatchObject({ id: r.tournament.id, fixtureId: fixture.id });
  });

  it("carries the entries onto the match so the table can attribute the result", () => {
    const r = generateFixtures(tournament(), ORG, emptyData);
    const match = r.kabaddi![0];
    const fixture = r.tournament.fixtures[0];
    expect(match.entryIds).toEqual({
      A: fixture.a.type === "entry" ? fixture.a.entryId : undefined,
      B: fixture.b.type === "entry" ? fixture.b.entryId : undefined,
    });
  });

  it("names the two teams on the match", () => {
    const match = generateFixtures(tournament(), ORG, emptyData).kabaddi![0];
    expect([match.sides.A.name, match.sides.B.name].sort()).toEqual(["Bengal Warriors", "Patna Pirates"]);
  });

  it("uses the tournament's kabaddi rules", () => {
    const t = { ...tournament(), kabaddiRules: { ...KABADDI_RULES, halfMinutes: 10 } };
    expect(generateFixtures(t, ORG, emptyData).kabaddi![0].rules.halfMinutes).toBe(10);
  });
});

describe("reading the result", () => {
  function played(touchesA: number, touchesB: number) {
    const r = generateFixtures(tournament(), ORG, emptyData);
    let match: KabaddiMatch = startKabaddiMatch(setFirstRaider(r.kabaddi![0], ORG, "A"), ORG);
    match = recordRaid(match, ORG, { touches: touchesA }).match;
    match = recordRaid(match, ORG, { touches: touchesB }).match;
    const closed = closeKabaddiMatch(match, ORG);
    const data: Data = { matches: {}, ties: {}, kabaddi: { [closed.id]: closed } };
    return { fixture: r.tournament.fixtures[0], data, closed };
  }

  it("reports the fixture as scheduled before it is played", () => {
    const r = generateFixtures(tournament(), ORG, emptyData);
    const data: Data = { matches: {}, ties: {}, kabaddi: { [r.kabaddi![0].id]: r.kabaddi![0] } };
    expect(fixtureOutcome(r.tournament.fixtures[0], data).status).toBe("scheduled");
  });

  it("reports the winner once closed", () => {
    const { fixture, data } = played(4, 1);
    expect(fixtureOutcome(fixture, data)).toMatchObject({ status: "closed", winner: "A" });
  });

  it("reads a win as one, since kabaddi has no sets", () => {
    const { fixture, data } = played(4, 1);
    expect(fixtureOutcome(fixture, data).score).toEqual({ A: 1, B: 0 });
  });

  it("carries the raid score as the points for and against", () => {
    const { fixture, data } = played(4, 1);
    expect(fixtureOutcome(fixture, data).points).toEqual({ A: 4, B: 1 });
  });

  it("attributes the result to the right entries", () => {
    const { fixture, data, closed } = played(4, 1);
    expect(fixtureOutcome(fixture, data).entries).toEqual(closed.entryIds);
  });

  it("leaves a tie with no winner", () => {
    const { fixture, data } = played(2, 2);
    expect(fixtureOutcome(fixture, data).winner).toBeNull();
  });

  it("returns nothing for a fixture whose match is missing", () => {
    const r = generateFixtures(tournament(), ORG, emptyData);
    expect(fixtureOutcome(r.tournament.fixtures[0], emptyData).status).toBe("none");
  });
});

describe("the tournament's own rules", () => {
  it("are carried into every match the fixtures create", () => {
    // Set on the tournament, not the match: an organiser who shortens halves for daylight expects
    // every mat to follow, not to re-set it on each match. The form used to show an editor whose
    // value went nowhere, so the matches came out with the standard twenty-minute halves.
    let t = createTournament({
      name: "Short Halves Cup",
      sport: "kabaddi",
      format: "team",
      venue: "",
      startDate: "2026-04-01",
      rules: undefined as never,
      kabaddiRules: { ...KABADDI_RULES, halfMinutes: 12, playersPerSide: 5 },
      points: { win: 2, loss: 0 },
      structure: "league",
      organiser: ORG,
    });
    for (const name of ["A", "B"]) t = addEntry(t, ORG, name, []);
    const match = generateFixtures(t, ORG, emptyData).kabaddi![0];
    expect(match.rules.halfMinutes).toBe(12);
    expect(match.rules.playersPerSide).toBe(5);
  });

  it("fall back to the standard rules when none were chosen", () => {
    const match = generateFixtures(tournament(), ORG, emptyData).kabaddi![0];
    expect(match.rules.halfMinutes).toBe(KABADDI_RULES.halfMinutes);
  });
});
