/**
 * A schedule that contradicts itself.
 *
 * The rule being pinned is as much about what does *not* warn as what does. A warning that fires
 * on a guess — a match that might overrun, two grounds that might be far apart — is one organisers
 * learn to ignore, and then the real ones go unread. So: same minute, or nothing.
 */
import { describe, expect, it } from "vitest";
import { clashesIfAdded, findClashes } from "@/lib/tournament/clashes";
import type { Data } from "@/lib/tournament/engine";
import { addEntry, createTournament, startFixtures } from "@/lib/tournament/mutations";
import { addFixture } from "@/lib/tournament/rounds";
import type { Schedule, Tournament } from "@/lib/tournament/types";

const ORG = "9000000001";
const DATA: Data = { matches: {}, ties: {}, kabaddi: {}, khokho: {}, football: {} };

function league(names = ["Eagles", "Hawks", "Lions", "Tigers"]): Tournament {
  let t = createTournament({
    name: "District League",
    sport: "kabaddi",
    format: "team",
    structure: "league",
    organiser: ORG,
    venue: "Main Ground",
  });
  for (const n of names) t = addEntry(t, ORG, n, []);
  return startFixtures(t, ORG, DATA).tournament;
}

const idOf = (t: Tournament, name: string) => t.entries.find((e) => e.name === name)!.id;

function withFixtures(t: Tournament, rows: [string, string, Schedule][]): Tournament {
  let next = t;
  for (const [a, b, schedule] of rows) {
    next = addFixture(next, ORG, DATA, { groupId: t.groups[0].id }, idOf(t, a), idOf(t, b), schedule).tournament;
  }
  return next;
}

const DAY = "2026-12-20";

describe("a team in two places", () => {
  it("is caught when the same side is down twice at one time", () => {
    const t = withFixtures(league(), [
      ["Eagles", "Hawks", { date: DAY, time: "10:00" }],
      ["Eagles", "Lions", { date: DAY, time: "10:00" }],
    ]);
    const [clash] = findClashes(t, DATA);
    expect(clash).toMatchObject({ kind: "entry", subject: "Eagles" });
    expect(clash.text).toBe("Eagles are down for 2 matches at 10:00.");
    expect(clash.fixtureIds).toHaveLength(2);
  });

  it("says nothing when the two are at different times", () => {
    const t = withFixtures(league(), [
      ["Eagles", "Hawks", { date: DAY, time: "10:00" }],
      ["Eagles", "Lions", { date: DAY, time: "11:00" }],
    ]);
    expect(findClashes(t, DATA)).toEqual([]);
  });

  it("says nothing when the two are on different days at the same time", () => {
    const t = withFixtures(league(), [
      ["Eagles", "Hawks", { date: DAY, time: "10:00" }],
      ["Eagles", "Lions", { date: "2026-12-21", time: "10:00" }],
    ]);
    expect(findClashes(t, DATA)).toEqual([]);
  });

  it("ignores fixtures with no time, which are not scheduled at all", () => {
    const t = withFixtures(league(), [
      ["Eagles", "Hawks", { date: DAY }],
      ["Eagles", "Lions", { date: DAY }],
    ]);
    expect(findClashes(t, DATA)).toEqual([]);
  });
});

describe("a court or an official in two places", () => {
  it("catches a double-booked court", () => {
    const t = withFixtures(league(), [
      ["Eagles", "Hawks", { date: DAY, time: "10:00", court: "Mat 1" }],
      ["Lions", "Tigers", { date: DAY, time: "10:00", court: "Mat 1" }],
    ]);
    const clash = findClashes(t, DATA).find((c) => c.kind === "court");
    expect(clash?.text).toBe("Mat 1 has 2 matches on it at 10:00.");
  });

  it("matches a court however it was capitalised, since it is typed by hand", () => {
    const t = withFixtures(league(), [
      ["Eagles", "Hawks", { date: DAY, time: "10:00", court: "Mat 1" }],
      ["Lions", "Tigers", { date: DAY, time: "10:00", court: "mat 1" }],
    ]);
    expect(findClashes(t, DATA).some((c) => c.kind === "court")).toBe(true);
  });

  it("catches a referee down for two matches at once", () => {
    const t = withFixtures(league(), [
      ["Eagles", "Hawks", { date: DAY, time: "10:00", court: "Mat 1", referees: ["R. Venkatesh"] }],
      ["Lions", "Tigers", { date: DAY, time: "10:00", court: "Mat 2", referees: ["R. Venkatesh", "S. Kumar"] }],
    ]);
    const clash = findClashes(t, DATA).find((c) => c.kind === "referee");
    expect(clash?.text).toBe("R. Venkatesh is refereeing 2 matches at 10:00.");
  });

  it("lets two different officials share a slot, which is the normal case", () => {
    const t = withFixtures(league(), [
      ["Eagles", "Hawks", { date: DAY, time: "10:00", court: "Mat 1", referees: ["R. Venkatesh"] }],
      ["Lions", "Tigers", { date: DAY, time: "10:00", court: "Mat 2", referees: ["S. Kumar"] }],
    ]);
    expect(findClashes(t, DATA)).toEqual([]);
  });
});

describe("ordering and reporting", () => {
  it("puts the team clash first, because it is the one nobody can play around", () => {
    const t = withFixtures(league(), [
      ["Eagles", "Hawks", { date: DAY, time: "10:00", court: "Mat 1", referees: ["R. Venkatesh"] }],
      ["Eagles", "Lions", { date: DAY, time: "10:00", court: "Mat 1", referees: ["R. Venkatesh"] }],
    ]);
    expect(findClashes(t, DATA).map((c) => c.kind)).toEqual(["entry", "court", "referee"]);
  });

  it("reports three fixtures on one court as one clash, not three", () => {
    const t = withFixtures(league(["A", "B", "C", "D", "E", "F"]), [
      ["A", "B", { date: DAY, time: "10:00", court: "Mat 1" }],
      ["C", "D", { date: DAY, time: "10:00", court: "Mat 1" }],
      ["E", "F", { date: DAY, time: "10:00", court: "Mat 1" }],
    ]);
    const courts = findClashes(t, DATA).filter((c) => c.kind === "court");
    expect(courts).toHaveLength(1);
    expect(courts[0].fixtureIds).toHaveLength(3);
  });
});

describe("checking before the fixture exists", () => {
  it("warns about the slot while the form is still open", () => {
    const t = withFixtures(league(), [["Eagles", "Hawks", { date: DAY, time: "10:00", court: "Mat 1" }]]);
    const clashes = clashesIfAdded(t, DATA, {
      a: idOf(t, "Eagles"),
      b: idOf(t, "Lions"),
      date: DAY,
      time: "10:00",
      court: "Mat 1",
    });
    expect(clashes.map((c) => c.kind)).toEqual(["entry", "court"]);
  });

  it("says nothing when no time has been typed yet", () => {
    const t = withFixtures(league(), [["Eagles", "Hawks", { date: DAY, time: "10:00" }]]);
    expect(clashesIfAdded(t, DATA, { a: idOf(t, "Eagles"), b: idOf(t, "Lions"), date: DAY })).toEqual([]);
  });

  it("does not report the existing fixtures' clashes with each other, only the new one's", () => {
    const t = withFixtures(league(), [
      ["Eagles", "Hawks", { date: DAY, time: "10:00", court: "Mat 1" }],
      ["Lions", "Tigers", { date: DAY, time: "10:00", court: "Mat 1" }],
    ]);
    const clashes = clashesIfAdded(t, DATA, { a: idOf(t, "Eagles"), b: idOf(t, "Lions"), date: DAY, time: "11:00" });
    expect(clashes).toEqual([]);
  });
});
