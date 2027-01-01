/**
 * A tournament in each of the four sports that are not rally games.
 *
 * All of this was broken and none of it was tested. Kabaddi, kho-kho and football brackets stopped
 * after the semi-finals, cricket tournaments had no results at all, a drawn league match was never
 * counted, and a shootout winner did not take the cup. Each was found by playing one to the end.
 */
import { describe, expect, it } from "vitest";
import { closeCricketMatch, setCricketOutcome } from "@/lib/cricket/mutations";
import { CRICKET_RULES } from "@/lib/cricket/rules";
import { closeFootballMatch, recordGoal, reopenFootballMatch, setKickOff, startFootballMatch } from "@/lib/football/mutations";
import { closeKabaddiMatch, recordRaid, setFirstRaider, startKabaddiMatch } from "@/lib/kabaddi/mutations";
import { closeKhoKhoMatch, recordOut, setFirstChaser, startKhoKhoMatch } from "@/lib/khokho/mutations";
import { withTieBreak } from "@/lib/match/tiebreak";
import type { AnySport } from "@/lib/sports";
import { SPORTS } from "@/lib/rally/sports";
import { podium, tableFor, missingPairings, leagueDecided, type Data } from "@/lib/tournament/engine";
import { fixtureLink } from "@/lib/tournament/links";
import {
  addEntry,
  createTournament,
  finishLeague,
  generateFixtures,
  setTournamentRules,
  startFixtures,
  syncTournament,
} from "@/lib/tournament/mutations";
import type { Fixture, Structure, Tournament } from "@/lib/tournament/types";

const ORG = "9000000001";
type Team = "kabaddi" | "kho_kho" | "football" | "cricket";
const TEAM_SPORTS: Team[] = ["kabaddi", "kho_kho", "football", "cricket"];
type Full = Required<Omit<Data, "athletics">>;
const empty = (): Full => ({ matches: {}, ties: {}, kabaddi: {}, khokho: {}, football: {}, cricket: {} });

function make(sport: AnySport, structure: Structure, names: string[], extra: Partial<Parameters<typeof createTournament>[0]> = {}): Tournament {
  let t = createTournament({
    name: "Cup",
    sport,
    format: "team",
    venue: "Ground",
    startDate: "",
    organiser: ORG,
    rules: SPORTS.badminton.rules,
    points: { win: 3, loss: 0, draw: 1 } as never,
    structure,
    thirdPlace: structure === "knockout",
    ...extra,
  });
  for (const n of names) {
    t = addEntry(t, ORG, n, [1, 2, 3].map((i) => ({ name: `${n}${i}`, jersey: String(i) })) as never);
  }
  return t;
}

/** Saves whatever a tournament action produced, the way the store does. */
function absorb(data: Full, made: ReturnType<typeof syncTournament> | ReturnType<typeof generateFixtures>): Full {
  const next: Full = structuredClone(data);
  for (const m of made.created) next.matches[m.id] = m;
  for (const m of made.ties) next.ties[m.id] = m;
  for (const m of made.kabaddi ?? []) next.kabaddi[m.id] = m;
  for (const m of made.khokho ?? []) next.khokho[m.id] = m;
  for (const m of made.football ?? []) next.football[m.id] = m;
  for (const m of made.cricket ?? []) next.cricket[m.id] = m;
  return next;
}

/** Plays a fixture's match, so the named side wins or nobody does. */
function play(data: Full, f: Fixture, result: "A" | "B" | "level"): Full {
  const next = structuredClone(data);
  const link = fixtureLink(f)!;
  const W = result === "level" ? "A" : result;
  const L = W === "A" ? "B" : "A";
  if (link.docs === "football") {
    let m = startFootballMatch(setKickOff(next.football[link.id], ORG, "A"), ORG);
    m = recordGoal(m, ORG, { side: W }).match;
    if (result === "level") m = recordGoal(m, ORG, { side: L }).match;
    next.football[link.id] = closeFootballMatch(m, ORG);
  } else if (link.docs === "kabaddi") {
    let m = startKabaddiMatch(setFirstRaider(next.kabaddi[link.id], ORG, W), ORG);
    m = recordRaid(m, ORG, { touches: 1 }).match;
    if (result === "level") m = recordRaid(m, ORG, { touches: 1 }).match;
    next.kabaddi[link.id] = closeKabaddiMatch(m, ORG);
  } else if (link.docs === "khokho") {
    let m = startKhoKhoMatch(setFirstChaser(next.khokho[link.id], ORG, W), ORG);
    if (result !== "level") m = recordOut(m, ORG).match;
    next.khokho[link.id] = closeKhoKhoMatch(m, ORG);
  } else if (link.docs === "cricket") {
    // The walkover route: the ball-by-ball route has its own tests, and here only the bracket is under test.
    const m = next.cricket[link.id];
    next.cricket[link.id] = result === "level" ? { ...closeCricketMatch(m, ORG) } : setCricketOutcome(m, ORG, { type: "forfeit", winner: W });
  }
  return next;
}

const nameOf = (t: Tournament, id?: string) => t.entries.find((e) => e.id === id)?.name;
const sync = (t: Tournament, data: Full) => {
  const s = syncTournament(t, data);
  return { t: s.tournament, data: absorb(data, s) };
};
const playable = (t: Tournament) => t.fixtures.filter((f) => fixtureLink(f));

describe.each(TEAM_SPORTS)("a %s knockout", (sport) => {
  const start = () => {
    const made = generateFixtures(make(sport, "knockout", ["Patna", "Ranchi", "Kolkata", "Cuttack"]), ORG, empty());
    return { t: made.tournament, data: absorb(empty(), made) };
  };

  it("goes from the semi-finals to a champion, with second and third", () => {
    let { t, data } = start();
    for (let guard = 0; guard < 6 && t.phase !== "complete"; guard++) {
      for (const f of playable(t)) {
        const link = fixtureLink(f)!;
        const doc = (data[link.docs as keyof Full] as Record<string, { status: string }>)[link.id];
        if (doc.status !== "closed") data = play(data, f, "A");
      }
      ({ t, data } = sync(t, data));
    }
    expect(t.phase).toBe("complete");
    const top = podium(t, data);
    expect([top.first, top.second, top.third].every(Boolean)).toBe(true);
    expect(new Set([top.first, top.second, top.third]).size).toBe(3);
  });

  it("makes the final only once both semi-finals are over", () => {
    let { t, data } = start();
    const [first, second] = playable(t);
    data = play(data, first, "A");
    ({ t, data } = sync(t, data));
    expect(playable(t)).toHaveLength(2);
    data = play(data, second, "B");
    ({ t, data } = sync(t, data));
    // The final and the match for third.
    expect(playable(t)).toHaveLength(4);
  });
});

describe.each(["kabaddi", "kho_kho", "football"] as Team[])("a level %s semi-final", (sport) => {
  it("waits for somebody to say who goes through, then sends them through", () => {
    const made = generateFixtures(make(sport, "knockout", ["Patna", "Ranchi", "Kolkata", "Cuttack"]), ORG, empty());
    let t = made.tournament;
    let data = absorb(empty(), made);
    const [first, second] = playable(t);
    data = play(play(data, first, "level"), second, "A");
    ({ t, data } = sync(t, data));
    expect(playable(t)).toHaveLength(2);

    const link = fixtureLink(first)!;
    const docs = data[link.docs as "football"];
    docs[link.id] = withTieBreak(docs[link.id], ORG, { winner: "B", how: "Toss" });
    ({ t, data } = sync(t, data));
    const final = t.fixtures.find((f) => f.stage === "knockout" && fixtureLink(f) && f.id !== first.id && f.id !== second.id && !f.third)!;
    const inFinal = (data[link.docs as "football"][fixtureLink(final)!.id] as { entryIds?: { A: string; B: string } }).entryIds!;
    const went = (data[link.docs as "football"][link.id] as { entryIds?: { A: string; B: string } }).entryIds!.B;
    expect([inFinal.A, inFinal.B]).toContain(went);
  });
});

describe("a semi-final corrected after the final was drawn", () => {
  it("gives an unstarted final its new side, and leaves a started one alone", () => {
    const made = generateFixtures(make("football", "knockout", ["Patna", "Ranchi", "Kolkata", "Cuttack"]), ORG, empty());
    let t = made.tournament;
    let data = absorb(empty(), made);
    const [first, second] = playable(t);
    data = play(play(data, first, "A"), second, "A");
    ({ t, data } = sync(t, data));
    const finalId = Object.values(data.football).find((m) => m.status === "scheduled" && !t.fixtures.find((f) => f.footballId === m.id)?.third)!.id;
    const before = { ...data.football[finalId].entryIds! };

    const semi = first.footballId!;
    let m = reopenFootballMatch(data.football[semi], ORG);
    m = recordGoal(m, ORG, { side: "B" }).match;
    m = recordGoal(m, ORG, { side: "B" }).match;
    data.football[semi] = closeFootballMatch(m, ORG);
    const fixed = sync(t, data);
    const after = fixed.data.football[finalId].entryIds!;
    expect([after.A, after.B]).toContain(data.football[semi].entryIds!.B);
    expect(after).not.toEqual(before);

    const started = structuredClone(data);
    started.football[finalId] = startFootballMatch(setKickOff(started.football[finalId], ORG, "A"), ORG);
    expect(sync(t, started).data.football[finalId].entryIds).toEqual(before);
  });
});

describe("a league with draws", () => {
  const league = (sport: Team, names = ["Patna", "Ranchi", "Kolkata"]) => {
    const made = generateFixtures(make(sport, "league", names), ORG, empty());
    return { t: made.tournament, data: absorb(empty(), made) };
  };

  it("finishes, and a draw is worth a point to each side", () => {
    let { t, data } = league("football");
    for (const f of playable(t)) data = play(data, f, "level");
    ({ t, data } = sync(t, data));
    expect(t.phase).toBe("complete");
    const table = tableFor(t, t.groups[0] ?? { id: "league", name: "League", entryIds: t.entries.map((e) => e.id) }, data);
    expect(table.map((r) => [r.played, r.points])).toEqual([[2, 2], [2, 2], [2, 2]]);
  });

  it("does not crown anyone while pairs have still to meet", () => {
    const t0 = make("football", "league", ["Patna", "Ranchi", "Kolkata"]);
    const made = startFixtures(t0, ORG, empty());
    expect(missingPairings(made.tournament)).toHaveLength(3);
    expect(leagueDecided(made.tournament, empty())).toBe(false);
    expect(podium(made.tournament, empty()).first).toBeUndefined();
  });

  it("can be called finished early by the organiser, and by nobody else", () => {
    const made = generateFixtures(make("football", "league", ["Patna", "Ranchi", "Kolkata"]), ORG, empty());
    const data0 = absorb(empty(), made);
    const keep = made.tournament.fixtures[0];
    const t: Tournament = { ...made.tournament, fixtures: [keep] };
    const data = play(data0, keep, "A");
    expect(podium(t, data).first).toBeUndefined();
    expect(() => finishLeague(t, "9999999999", data, true)).toThrow();
    const done = finishLeague(t, ORG, data, true);
    expect(nameOf(done, podium(done, data).first)).toBeDefined();
  });
});

describe("rules for a whole event", () => {
  const six = { ...CRICKET_RULES, oversPerInnings: 6, maxOversPerBowler: 2, powerplayOvers: 2 };

  it("reach every match made from the draw", () => {
    const t = setTournamentRules(make("cricket", "knockout", ["Patna", "Ranchi"]), ORG, { cricketRules: six });
    const made = generateFixtures(t, ORG, empty());
    expect(made.cricket!.every((m) => m.rules.oversPerInnings === 6)).toBe(true);
  });

  it("are refused when no match could be played under them", () => {
    const t = make("cricket", "knockout", ["Patna", "Ranchi"]);
    expect(() => setTournamentRules(t, ORG, { cricketRules: { ...six, oversPerInnings: 0 } })).toThrow();
  });

  it("are refused from anyone but the organiser, and once the draw is made", () => {
    const t = make("cricket", "knockout", ["Patna", "Ranchi"]);
    expect(() => setTournamentRules(t, "9999999999", { cricketRules: six })).toThrow(/organiser/);
    expect(() => setTournamentRules(generateFixtures(t, ORG, empty()).tournament, ORG, { cricketRules: six })).toThrow(/locked/);
  });
});

describe("athletics", () => {
  it("is not a tournament between two sides", () => {
    expect(() => make("athletics", "knockout", [])).toThrow(/sports meet/);
  });
});
