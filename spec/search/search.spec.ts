/**
 * Search and filter across everything an organiser or spectator looks for.
 *
 * The question that prompted this is the one a parent asks at a multi-event meet: "when does Riya
 * play next". Answering it means searching across tournaments, meets, teams, player cards and
 * matches at once, then filtering by sport or event, rather than making someone guess which page to
 * open.
 *
 * Two rules the tests enforce: a hidden card never appears, and no contact detail is ever matchable
 * or returned. Search is the easiest place to accidentally build a contact lookup.
 */
import { describe, expect, it } from "vitest";
import { search, type SearchIndex } from "../../src/lib/search/search";
import { closedMatch, liveMatch, ORGANISER, score } from "../fixtures";
import type { PlayerCard } from "../../src/lib/players/cards";
import type { Team } from "../../src/lib/teams/teams";
import type { Tournament } from "../../src/lib/tournament/types";
import type { Meet } from "../../src/lib/meet/types";

const card = (id: string, name: string, extra: Partial<PlayerCard> = {}): PlayerCard =>
  ({
    id,
    name,
    organiser: ORGANISER,
    sports: ["badminton"],
    contactHints: ["+91 ••••• 43210"],
    createdAt: "2026-01-01T00:00:00.000Z",
    version: 0,
    ...extra,
  }) as PlayerCard;

const team = (id: string, name: string, sport = "badminton"): Team =>
  ({ id, name, sport, city: "Patna", organiser: ORGANISER, scorers: [], players: [], inviteCode: "x", createdAt: "", version: 0 }) as unknown as Team;

const tournament = (id: string, name: string, sport = "badminton"): Tournament =>
  ({ id, name, sport, format: "singles", venue: "Main Hall", startDate: "2026-03-01", courts: [], organiser: ORGANISER, entries: [], version: 0 }) as unknown as Tournament;

const meet = (id: string, name: string): Meet =>
  ({ id, name, venue: "Sports Complex", city: "Patna", startDate: "2026-03-01", endDate: "2026-03-03", organiser: ORGANISER, events: [], registration: { open: true }, scorers: [], createdAt: "", version: 0 }) as unknown as Meet;

const index = (over: Partial<SearchIndex> = {}): SearchIndex => ({
  matches: [],
  tournaments: [],
  meets: [],
  teams: [],
  players: [],
  ...over,
});

describe("matching", () => {
  it("finds a player by name", () => {
    const results = search(index({ players: [card("c1", "Riya Sharma")] }), { text: "riya" });
    expect(results.map((r) => r.id)).toEqual(["c1"]);
    expect(results[0].kind).toBe("player");
  });

  it("is case and whitespace insensitive", () => {
    const i = index({ players: [card("c1", "Riya Sharma")] });
    expect(search(i, { text: "  RIYA  " })).toHaveLength(1);
  });

  it("matches on any word, not only the first", () => {
    expect(search(index({ players: [card("c1", "Riya Sharma")] }), { text: "sharma" })).toHaveLength(1);
  });

  it("finds a team, a tournament and a meet", () => {
    const i = index({
      teams: [team("t1", "Patna Smashers")],
      tournaments: [tournament("to1", "Patna Open")],
      meets: [meet("m1", "Patna Sports Meet")],
    });
    expect(search(i, { text: "patna" }).map((r) => r.kind).sort()).toEqual(["meet", "team", "tournament"]);
  });

  it("finds a match by either side's name", () => {
    const i = index({ matches: [score(liveMatch(), "A", 3)] });
    expect(search(i, { text: "karan" })).toHaveLength(1);
  });

  it("returns nothing for a query that matches nothing", () => {
    expect(search(index({ players: [card("c1", "Riya")] }), { text: "zzzz" })).toEqual([]);
  });

  it("returns everything matching when the text is empty but a filter is set", () => {
    const i = index({ players: [card("c1", "Riya"), card("c2", "Karan")] });
    expect(search(i, { text: "", sport: "badminton" })).toHaveLength(2);
  });
});

describe("privacy", () => {
  it("never matches on a contact", () => {
    const i = index({ players: [card("c1", "Riya Sharma")] });
    expect(search(i, { text: "43210" })).toEqual([]);
    expect(search(i, { text: "+91" })).toEqual([]);
  });

  it("leaves a hidden card out of results", () => {
    const i = index({ players: [card("c1", "Riya Sharma", { hidden: true })] });
    expect(search(i, { text: "riya" })).toEqual([]);
  });

  it("returns no contact field on a result", () => {
    const results = search(index({ players: [card("c1", "Riya Sharma")] }), { text: "riya" });
    expect(JSON.stringify(results)).not.toContain("43210");
  });
});

describe("filters", () => {
  it("narrows by sport", () => {
    const i = index({ teams: [team("t1", "Patna A", "badminton"), team("t2", "Patna B", "volleyball")] });
    expect(search(i, { text: "patna", sport: "volleyball" }).map((r) => r.id)).toEqual(["t2"]);
  });

  it("narrows by kind", () => {
    const i = index({
      teams: [team("t1", "Patna Smashers")],
      tournaments: [tournament("to1", "Patna Open")],
    });
    expect(search(i, { text: "patna", kind: "tournament" }).map((r) => r.id)).toEqual(["to1"]);
  });

  it("narrows to one event, so a big meet can be searched on its own", () => {
    const inEvent = { ...closedMatch(), tournament: { id: "to1", fixtureId: "f1", label: "Final" } };
    const i = index({ matches: [inEvent, closedMatch()] });
    expect(search(i, { text: "riya", tournamentId: "to1" })).toHaveLength(1);
  });

  it("combines filters", () => {
    const i = index({
      teams: [team("t1", "Patna A", "badminton"), team("t2", "Patna B", "volleyball")],
      tournaments: [tournament("to1", "Patna Open", "volleyball")],
    });
    const results = search(i, { text: "patna", sport: "volleyball", kind: "team" });
    expect(results.map((r) => r.id)).toEqual(["t2"]);
  });
});

describe("ordering and shape", () => {
  it("puts a live match above a finished one, because that is what someone is looking for", () => {
    const i = index({ matches: [closedMatch(), score(liveMatch(), "A", 5)] });
    const results = search(i, { text: "riya" });
    expect(results[0].subtitle).toMatch(/live/i);
  });

  it("prefers a name that starts with the query over one that merely contains it", () => {
    const i = index({ teams: [team("t1", "North Patna Club"), team("t2", "Patna Smashers")] });
    expect(search(i, { text: "patna" })[0].id).toBe("t2");
  });

  it("gives every result a href that can be navigated to", () => {
    const i = index({
      players: [card("c1", "Riya")],
      teams: [team("t1", "Patna A")],
      tournaments: [tournament("to1", "Patna Open")],
      meets: [meet("m1", "Patna Meet")],
      matches: [liveMatch()],
    });
    for (const result of search(i, { text: "" })) {
      expect(result.href).toMatch(/^\/(players|teams|tournaments|meets|matches)\//);
    }
  });

  it("caps the number of results so a big archive does not render thousands of rows", () => {
    const players = Array.from({ length: 200 }, (_, n) => card(`c${n}`, `Riya ${n}`));
    expect(search(index({ players }), { text: "riya" }).length).toBeLessThanOrEqual(50);
  });
});

describe("kabaddi in search", () => {
  const kabaddiMatch = (over: Partial<{ status: string; a: string; b: string }> = {}) =>
    ({
      id: "k1",
      sport: "kabaddi",
      title: "",
      venue: "Indoor Hall",
      livestreamUrl: "",
      rules: { playersPerSide: 7, halfMinutes: 20, halves: 2, allOutPoints: 2, superTackleAt: 3, superTacklePoints: 2, superTackleRevives: 1, bonusMinDefenders: 6, doOrDieAfter: 2, superRaidTouches: 3, bonusEnabled: true },
      sides: {
        A: { name: over.a ?? "Patna Pirates", players: [{ id: "p1", name: "Pardeep" }] },
        B: { name: over.b ?? "Bengal Warriors", players: [{ id: "p2", name: "Maninder" }] },
      },
      firstRaider: "A",
      organiser: ORGANISER,
      scorers: [],
      status: over.status ?? "live",
      half: 1,
      events: [],
      history: [],
      createdAt: "",
      version: 0,
    }) as never;

  it("finds a kabaddi match by team name", () => {
    const results = search(index({ kabaddi: [kabaddiMatch()] }), { text: "pirates" });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ kind: "match", href: "/kabaddi/k1" });
  });

  it("finds it by a player's name", () => {
    expect(search(index({ kabaddi: [kabaddiMatch()] }), { text: "pardeep" })).toHaveLength(1);
  });

  it("narrows to kabaddi with the sport filter", () => {
    const i = index({ kabaddi: [kabaddiMatch()], teams: [team("t1", "Patna Smashers")] });
    expect(search(i, { text: "patna", sport: "kabaddi" }).map((r) => r.id)).toEqual(["k1"]);
  });

  it("excludes kabaddi when another sport is chosen", () => {
    const i = index({ kabaddi: [kabaddiMatch()] });
    expect(search(i, { text: "patna", sport: "badminton" })).toEqual([]);
  });

  it("labels the sport and the live score", () => {
    const results = search(index({ kabaddi: [kabaddiMatch()] }), { text: "pirates" });
    expect(results[0].subtitle).toMatch(/^Kabaddi · Live/);
  });

  it("ranks a live kabaddi match above a finished one", () => {
    const finished = { ...(kabaddiMatch({ status: "closed" }) as object), id: "k2" } as never;
    const results = search(index({ kabaddi: [finished, kabaddiMatch()] }), { text: "pirates" });
    expect(results[0].id).toBe("k1");
  });
});

describe("a malformed document", () => {
  it("is skipped instead of taking the whole index down", () => {
    // A kabaddi document with no event log at all: the shape a half-written or older row can have.
    // Reading it throws, and before this that blanked the entire search page.
    const broken = { id: "broken", sport: "kabaddi", status: "live", organiser: "+911" } as never;
    const index = {
      matches: [],
      kabaddi: [broken],
      tournaments: [],
      meets: [],
      teams: [],
      players: [{ id: "p1", name: "Pardeep", sports: ["kabaddi"], organiser: "+911", version: 0 }],
    } as never;

    const results = search(index, { text: "Pardeep", kind: null, sport: null });
    expect(results.map((r) => r.title)).toEqual(["Pardeep"]);
  });

  it("does not hide the good documents around it", () => {
    const broken = { id: "broken", sport: "kabaddi", status: "live" } as never;
    const index = {
      matches: [],
      kabaddi: [broken],
      tournaments: [],
      meets: [],
      teams: [{ id: "t1", name: "Patna Pirates", sport: "kabaddi", city: "Patna", players: [], organiser: "+911", version: 0 }],
      players: [],
    } as never;
    expect(search(index, { text: "Patna", kind: null, sport: null })).toHaveLength(1);
  });
});

describe("a document with no name", () => {
  it("is dropped rather than breaking the sort", () => {
    // Construction succeeds — the candidate just has no title — and the failure surfaced only when
    // results were ordered, which blanked the whole page. Guarding construction alone missed it.
    const nameless = { id: "t1", sport: "kabaddi", city: "Patna", players: [], organiser: "+911", version: 0 } as never;
    const index = {
      matches: [],
      kabaddi: [],
      tournaments: [],
      meets: [],
      teams: [nameless],
      players: [{ id: "p1", name: "Ravi", sports: ["kabaddi"], organiser: "+911", version: 0 }],
    } as never;

    expect(() => search(index, { text: "", kind: null, sport: null })).not.toThrow();
    expect(search(index, { text: "Ravi", kind: null, sport: null }).map((r) => r.title)).toEqual(["Ravi"]);
  });

  it("does not stop an empty-query browse from listing the rest", () => {
    const nameless = { id: "t1", sport: "kabaddi", players: [], organiser: "+911", version: 0 } as never;
    const index = {
      matches: [],
      kabaddi: [],
      tournaments: [],
      meets: [],
      teams: [nameless, { id: "t2", name: "Patna Pirates", sport: "kabaddi", city: "Patna", players: [], organiser: "+911", version: 0 }],
      players: [],
    } as never;
    expect(search(index, { text: "", kind: null, sport: null }).map((r) => r.title)).toEqual(["Patna Pirates"]);
  });
});
