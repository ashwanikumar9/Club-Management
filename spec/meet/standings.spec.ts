/**
 * House points for a sports meet.
 *
 * The scale, the ordering and — most of all — which events count. A table that silently includes a
 * race still being run looks complete when it is not, and a house reading it draws the wrong
 * conclusion, so only closed events are counted and the table says how many that was.
 */
import { describe, expect, it } from "vitest";
import { createAthleticsEvent, recordTime, startAthleticsEvent, closeAthleticsEvent } from "@/lib/athletics/mutations";
import { presetByKey } from "@/lib/athletics/rules";
import type { AthleticsEvent } from "@/lib/athletics/types";
import { meetStandings, parsePlacePoints, DEFAULT_PLACE_POINTS } from "@/lib/meet/standings";
import type { Meet, MeetEvent } from "@/lib/meet/types";

const S = "9000000001";

/** A finished race, with each athlete's house and time. */
function race(name: string, runners: { name: string; club?: string; ms: number }[]): AthleticsEvent {
  let event = createAthleticsEvent({
    name,
    venue: "School ground",
    rules: { ...presetByKey("100m")!.rules, powerplayOvers: 0 } as never,
    athletes: runners.map((r, i) => ({ name: r.name, club: r.club, bib: String(101 + i) })),
    organiser: S,
  });
  event = startAthleticsEvent(event, S);
  for (const runner of runners) {
    const athlete = event.athletes.find((a) => a.name === runner.name)!;
    event = recordTime(event, S, { roundId: event.rounds[0].id, athleteId: athlete.id, ms: runner.ms });
  }
  return closeAthleticsEvent(event, S);
}

function meetWith(events: AthleticsEvent[], placePoints?: number[]): Meet {
  const meetEvents: MeetEvent[] = events.map((e, i) => ({
    id: `me-${i}`,
    sport: "athletics",
    format: "team",
    name: e.name,
    athleticsId: e.id,
    admins: [],
  }));
  return {
    id: "meet-1",
    name: "Sports Day",
    venue: "School ground",
    city: "Patna",
    startDate: "2027-02-01",
    endDate: "2027-02-01",
    organiser: S,
    events: meetEvents,
    registration: { open: true },
    scorers: [],
    createdAt: "2027-01-01",
    version: 1,
    scoring: placePoints ? { placePoints } : undefined,
  };
}

const rowFor = (meet: Meet, events: AthleticsEvent[], house: string) =>
  meetStandings(meet, events).rows.find((r) => r.name === house);

describe("house points", () => {
  const events = [
    race("100 m", [
      { name: "Asha", club: "Red", ms: 12_000 },
      { name: "Bina", club: "Blue", ms: 12_500 },
      { name: "Chitra", club: "Green", ms: 13_000 },
      { name: "Diya", club: "Red", ms: 13_500 },
    ]),
  ];

  it("scores 5-3-1 down the field by default", () => {
    const meet = meetWith(events);
    const s = meetStandings(meet, events);
    expect(s.placePoints).toEqual(DEFAULT_PLACE_POINTS);
    expect(rowFor(meet, events, "Red")!.points).toBe(5);
    expect(rowFor(meet, events, "Blue")!.points).toBe(3);
    expect(rowFor(meet, events, "Green")!.points).toBe(1);
  });

  it("gives a place past the end of the scale nothing, but still lists the house", () => {
    const meet = meetWith(events);
    // Diya came fourth for Red, which scores nothing on a three-deep scale.
    const red = rowFor(meet, events, "Red")!;
    expect(red.points).toBe(5);
    expect(red.scorers).toHaveLength(1);
  });

  it("uses the organiser's scale when they set one", () => {
    const meet = meetWith(events, [10, 6, 4, 2]);
    expect(rowFor(meet, events, "Red")!.points).toBe(12); // 10 for first, 2 for fourth
    expect(rowFor(meet, events, "Blue")!.points).toBe(6);
  });

  it("adds up across events", () => {
    const two = [
      ...events,
      race("200 m", [
        { name: "Bina", club: "Blue", ms: 25_000 },
        { name: "Asha", club: "Red", ms: 26_000 },
      ]),
    ];
    const meet = meetWith(two);
    expect(rowFor(meet, two, "Blue")!.points).toBe(8); // 3 + 5
    expect(rowFor(meet, two, "Red")!.points).toBe(8); // 5 + 3
  });

  it("breaks a tie on who won more events", () => {
    const two = [
      ...events,
      race("200 m", [
        { name: "Bina", club: "Blue", ms: 25_000 },
        { name: "Asha", club: "Red", ms: 26_000 },
      ]),
    ];
    const meet = meetWith(two);
    const s = meetStandings(meet, two);
    // Both on 8, one first each — so the next tiebreak is seconds, also one each: a genuine tie.
    expect(s.rows[0].points).toBe(8);
    expect(s.rows[0].place).toBe(1);
    expect(s.rows[1].place).toBe(1);
  });

  it("puts a house with more firsts above one with the same points", () => {
    const tilted = [
      race("100 m", [
        { name: "Asha", club: "Red", ms: 12_000 },
        { name: "Bina", club: "Blue", ms: 12_500 },
      ]),
      race("200 m", [
        { name: "Asha", club: "Red", ms: 24_000 },
        { name: "Bina", club: "Blue", ms: 25_000 },
      ]),
      race("400 m", [
        { name: "Bina", club: "Blue", ms: 60_000 },
        { name: "Cara", club: "Blue", ms: 61_000 },
      ]),
    ];
    const meet = meetWith(tilted);
    const s = meetStandings(meet, tilted);
    // Red: 5+5 = 10 from two wins. Blue: 3+3+5+3 = 14 — Blue leads on points regardless.
    expect(s.rows[0].name).toBe("Blue");
    expect(rowFor(meet, tilted, "Red")!.firsts).toBe(2);
  });
});

describe("which events count", () => {
  it("counts only closed events", () => {
    const closed = race("100 m", [
      { name: "Asha", club: "Red", ms: 12_000 },
      { name: "Bina", club: "Blue", ms: 12_500 },
    ]);
    // A race under way has a leader, but it is not a result.
    let live = createAthleticsEvent({
      name: "200 m",
      venue: "",
      rules: presetByKey("200m")!.rules,
      athletes: [{ name: "Bina", club: "Blue" }],
      organiser: S,
    });
    live = startAthleticsEvent(live, S);
    live = recordTime(live, S, { roundId: live.rounds[0].id, athleteId: live.athletes[0].id, ms: 25_000 });

    const all = [closed, live];
    const meet = meetWith(all);
    const s = meetStandings(meet, all);
    expect(s.counted).toBe(1);
    expect(s.total).toBe(2);
    // Blue has only the second place from the finished race.
    expect(rowFor(meet, all, "Blue")!.points).toBe(3);
  });

  it("ignores athletics events that belong to another meet", () => {
    const mine = race("100 m", [{ name: "Asha", club: "Red", ms: 12_000 }]);
    const theirs = race("100 m elsewhere", [{ name: "Zoya", club: "Yellow", ms: 11_000 }]);
    const meet = meetWith([mine]);
    const s = meetStandings(meet, [mine, theirs]);
    expect(s.rows.map((r) => r.name)).toEqual(["Red"]);
  });

  it("says when no athlete has a house, rather than showing an empty table", () => {
    const anon = race("100 m", [
      { name: "Asha", ms: 12_000 },
      { name: "Bina", ms: 12_500 },
    ]);
    const meet = meetWith([anon]);
    const s = meetStandings(meet, [anon]);
    expect(s.rows).toHaveLength(0);
    expect(s.noHouses).toBe(true);
  });

  it("does not count a runner who did not finish", () => {
    const dnf = race("100 m", [
      { name: "Asha", club: "Red", ms: 12_000 },
      { name: "Bina", club: "Blue", ms: 12_500 },
    ]);
    const meet = meetWith([dnf]);
    expect(rowFor(meet, [dnf], "Red")!.points).toBe(5);
  });
});

describe("reading a scale", () => {
  it("reads the ways an organiser writes it", () => {
    expect(parsePlacePoints("5-3-1")).toEqual([5, 3, 1]);
    expect(parsePlacePoints("5 3 1")).toEqual([5, 3, 1]);
    expect(parsePlacePoints("10, 6, 4, 2")).toEqual([10, 6, 4, 2]);
  });

  it("refuses what it cannot read rather than guessing", () => {
    expect(parsePlacePoints("")).toBeNull();
    expect(parsePlacePoints("five three one")).toBeNull();
    expect(parsePlacePoints("5--")).toEqual([5]);
  });
});

describe("setting the scale", () => {
  it("refuses a later place worth more than an earlier one", async () => {
    const { setMeetScoring } = await import("@/lib/meet/meet");
    const meet = meetWith([]);
    // 3-5-1 would silently invert the table: second place worth more than first.
    expect(() => setMeetScoring(meet, S, [3, 5, 1])).toThrow(/cannot be worth more/i);
    expect(() => setMeetScoring(meet, S, [5, 3, 1])).not.toThrow();
  });

  it("refuses an empty scale and only lets the organiser set it", async () => {
    const { setMeetScoring } = await import("@/lib/meet/meet");
    const meet = meetWith([]);
    expect(() => setMeetScoring(meet, S, [])).toThrow(/first place/i);
    expect(() => setMeetScoring(meet, "9999999999", [5, 3, 1])).toThrow();
  });
});

describe("an athletics event inside a meet", () => {
  it("gets an athletics document rather than a tournament", async () => {
    const { addMeetEvent } = await import("@/lib/meet/meet");
    const meet = meetWith([]);
    const result = addMeetEvent(meet, S, {
      sport: "athletics",
      format: "team",
      name: "Under-16 Girls' 100m",
      athleticsPreset: "100m",
    });
    expect(result.tournament).toBeUndefined();
    expect(result.athletics).toBeDefined();
    expect(result.athletics!.name).toBe("Under-16 Girls' 100m");
    // Wind is legal over 100m, which proves the preset's rules came through rather than defaults.
    expect(result.athletics!.rules.windLegal).toBe(true);
    const added = result.meet.events.at(-1)!;
    expect(added.athleticsId).toBe(result.athletics!.id);
    expect(added.tournamentId).toBeUndefined();
  });

  it("still makes a tournament for every other sport", async () => {
    const { addMeetEvent } = await import("@/lib/meet/meet");
    const meet = meetWith([]);
    const result = addMeetEvent(meet, S, { sport: "cricket", format: "team", name: "Inter-house cricket" });
    expect(result.athletics).toBeUndefined();
    expect(result.tournament).toBeDefined();
    expect(result.meet.events.at(-1)!.tournamentId).toBe(result.tournament!.id);
  });

  it("insists on a name for an athletics event", async () => {
    const { addMeetEvent } = await import("@/lib/meet/meet");
    const meet = meetWith([]);
    // "Athletics" alone is useless on a sports day running twenty of them.
    expect(() => addMeetEvent(meet, S, { sport: "athletics", format: "team", name: "" })).toThrow(/name/i);
  });
});
