/**
 * Fixtures the organiser puts in themselves, with their time, venue and referee.
 *
 * The behaviour being pinned: a league or group tournament no longer invents a round-robin the
 * moment entries are locked. Nothing exists until somebody adds it, and what they add carries the
 * details they decided on rather than a placeholder for later.
 */
import { describe, expect, it } from "vitest";
import { addEntry, createTournament, generateFixtures, startFixtures } from "@/lib/tournament/mutations";
import { addFixture } from "@/lib/tournament/rounds";
import {
  cleanSchedule,
  formatReferees,
  formatSchedule,
  knownReferees,
  parseReferees,
  setFixtureSchedule,
} from "@/lib/tournament/schedule";
import type { Data } from "@/lib/tournament/engine";
import type { Tournament } from "@/lib/tournament/types";

const ORG = "9000000001";
const DATA: Data = { matches: {}, ties: {}, kabaddi: {}, khokho: {}, football: {} };

function league(names = ["Eagles", "Hawks", "Lions"]): Tournament {
  let t = createTournament({
    name: "District League",
    sport: "kabaddi",
    format: "team",
    structure: "league",
    organiser: ORG,
    venue: "Main Ground",
  });
  for (const n of names) t = addEntry(t, ORG, n, []);
  return t;
}

const idOf = (t: Tournament, name: string) => t.entries.find((e) => e.name === name)!.id;

describe("starting a tournament", () => {
  it("creates no fixtures of its own for a league", () => {
    const started = startFixtures(league(), ORG, DATA).tournament;
    expect(started.phase).toBe("groups");
    expect(started.fixtures).toEqual([]);
    // The group exists, so entries have somewhere to be added to.
    expect(started.groups).toHaveLength(1);
    expect(started.groups[0].entryIds).toHaveLength(3);
  });

  it("still draws the bracket for a knockout, because the later rounds have no names yet", () => {
    let t = createTournament({
      name: "Cup",
      sport: "football",
      format: "team",
      structure: "knockout",
      organiser: ORG,
      venue: "Main Ground",
    });
    for (const n of ["A", "B", "C", "D"]) t = addEntry(t, ORG, n, []);
    const started = startFixtures(t, ORG, DATA).tournament;
    expect(started.phase).toBe("knockout");
    expect(started.fixtures.length).toBeGreaterThan(0);
    // The final's sides are "winner of …", which only a bracket can express.
    expect(started.fixtures.some((f) => f.a.type !== "entry")).toBe(true);
  });

  it("refuses with fewer than two entries, as generating did", () => {
    const t = league(["Alone"]);
    expect(() => startFixtures(t, ORG, DATA)).toThrow(/at least two/i);
  });

  it("leaves generateFixtures alone for anyone who wants the whole round-robin", () => {
    const generated = generateFixtures(league(), ORG, DATA).tournament;
    expect(generated.fixtures).toHaveLength(3);
  });
});

describe("adding a fixture with its details", () => {
  const prepared = () => startFixtures(league(), ORG, DATA).tournament;

  it("stores the time, venue, court and referee given at creation", () => {
    const t = prepared();
    const r = addFixture(
      t,
      ORG,
      DATA,
      { groupId: t.groups[0].id },
      idOf(t, "Eagles"),
      idOf(t, "Hawks"),
      { date: "2026-12-20", time: "10:30", venue: "Patliputra Hall", court: "Mat 2", referees: ["R. Venkatesh"] },
    );
    const [f] = r.tournament.fixtures;
    expect(f.schedule).toEqual({
      date: "2026-12-20",
      time: "10:30",
      court: "Mat 2",
      venue: "Patliputra Hall",
      referees: ["R. Venkatesh"],
    });
  });

  it("adds a court typed on a fixture to the tournament's list, so the next one offers it", () => {
    const t = prepared();
    const r = addFixture(t, ORG, DATA, { groupId: t.groups[0].id }, idOf(t, "Eagles"), idOf(t, "Hawks"), {
      court: "Mat 2",
    });
    expect(r.tournament.courts).toContain("Mat 2");
  });

  it("works with no details at all, for an organiser who only knows the pairing", () => {
    const t = prepared();
    const r = addFixture(t, ORG, DATA, { groupId: t.groups[0].id }, idOf(t, "Eagles"), idOf(t, "Hawks"));
    expect(r.tournament.fixtures[0].schedule).toBeUndefined();
  });

  it("refuses a pairing of one entry with itself", () => {
    const t = prepared();
    expect(() => addFixture(t, ORG, DATA, { groupId: t.groups[0].id }, idOf(t, "Eagles"), idOf(t, "Eagles"))).toThrow(
      /two different/i,
    );
  });
});

describe("editing the details afterwards", () => {
  it("changes the referee without disturbing the time", () => {
    const t = startFixtures(league(), ORG, DATA).tournament;
    const added = addFixture(t, ORG, DATA, { groupId: t.groups[0].id }, idOf(t, "Eagles"), idOf(t, "Hawks"), {
      date: "2026-12-20",
      time: "10:30",
      referees: ["R. Venkatesh"],
    }).tournament;
    const f = added.fixtures[0];
    const changed = setFixtureSchedule(added, ORG, DATA, f.id, {
      date: "2026-12-20",
      time: "10:30",
      referees: ["S. Kumar", "A. Das"],
    }).tournament;
    expect(changed.fixtures[0].schedule).toMatchObject({ time: "10:30", referees: ["S. Kumar", "A. Das"] });
  });

  it("clears everything when the form is emptied, rather than storing blanks", () => {
    const t = startFixtures(league(), ORG, DATA).tournament;
    const added = addFixture(t, ORG, DATA, { groupId: t.groups[0].id }, idOf(t, "Eagles"), idOf(t, "Hawks"), {
      time: "10:30",
    }).tournament;
    const cleared = setFixtureSchedule(added, ORG, DATA, added.fixtures[0].id, {}).tournament;
    expect(cleared.fixtures[0].schedule).toBeUndefined();
  });
});

describe("the small helpers", () => {
  it("remembers the officials already used, once each and in order", () => {
    const t = startFixtures(league(["A", "B", "C", "D"]), ORG, DATA).tournament;
    let next = addFixture(t, ORG, DATA, { groupId: t.groups[0].id }, idOf(t, "A"), idOf(t, "B"), {
      referees: ["S. Kumar"],
    }).tournament;
    next = addFixture(next, ORG, DATA, { groupId: t.groups[0].id }, idOf(t, "C"), idOf(t, "D"), {
      referees: ["r. venkatesh", "S. Kumar"],
    }).tournament;
    // Case-insensitive, so one person typed two ways is offered once.
    expect(knownReferees(next)).toEqual(["r. venkatesh", "S. Kumar"]);
  });

  it("splits what was typed, on commas or semicolons, and drops the blanks", () => {
    expect(parseReferees("R. Venkatesh, S. Kumar")).toEqual(["R. Venkatesh", "S. Kumar"]);
    expect(parseReferees("R. Venkatesh,,  ")).toEqual(["R. Venkatesh"]);
    expect(parseReferees("A; B")).toEqual(["A", "B"]);
    expect(parseReferees("A, A")).toEqual(["A"]);
    expect(parseReferees("   ")).toEqual([]);
  });

  it("writes the venue before the court, the way an address reads", () => {
    expect(formatSchedule({ date: "2026-12-20", time: "10:30", venue: "Main Hall", court: "Mat 2" })).toBe(
      "Sun, 20 Dec · 10:30 · Main Hall · Mat 2",
    );
  });

  it("joins two officials with 'and', and says nothing when there are none", () => {
    expect(formatReferees({ referees: ["A"] })).toBe("A");
    expect(formatReferees({ referees: ["A", "B"] })).toBe("A and B");
    expect(formatReferees({ referees: ["A", "B", "C"] })).toBe("A, B and C");
    expect(formatReferees(undefined)).toBe("");
    expect(formatReferees({ time: "10:00" })).toBe("");
  });

  it("treats a form of empty strings as nothing scheduled", () => {
    expect(cleanSchedule({ date: "", time: "", court: " ", venue: "", referees: [" "] })).toBeUndefined();
    expect(cleanSchedule({ venue: "Main Hall" })).toEqual({ venue: "Main Hall" });
  });
});

describe("the match behind a hand-added fixture", () => {
  it("is actually returned, so the fixture has something to link to", () => {
    // This was silently broken: the kabaddi, kho-kho and football matches a fixture creates were
    // built and then dropped, leaving the fixture pointing at a match nobody had saved.
    const t = startFixtures(league(), ORG, DATA).tournament;
    const r = addFixture(t, ORG, DATA, { groupId: t.groups[0].id }, idOf(t, "Eagles"), idOf(t, "Hawks"), {
      time: "10:30",
      referees: ["R. Venkatesh"],
    });
    expect(r.kabaddi).toHaveLength(1);
    expect(r.tournament.fixtures[0].kabaddiId).toBe(r.kabaddi[0].id);
    // And the match carries the fixture's own sides, not placeholders.
    expect([r.kabaddi[0].sides.A.name, r.kabaddi[0].sides.B.name]).toEqual(["Eagles", "Hawks"]);
  });
});
