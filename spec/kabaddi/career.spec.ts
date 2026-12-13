/**
 * Career Super 10s and High 5s.
 *
 * The mistake this guards against: counting milestones from career totals instead of per match,
 * which would award a Super 10 to someone who scored two points in each of five matches.
 */
import { describe, expect, it } from "vitest";
import { kabaddiCareer } from "../../src/lib/ledger/kabaddi-career";
import { projectKabaddiMatch } from "../../src/lib/ledger/kabaddi-projection";
import { KABADDI_RULES } from "../../src/lib/kabaddi/rules";
import {
  closeKabaddiMatch,
  createKabaddiMatch,
  recordRaid,
  setFirstRaider,
  startKabaddiMatch,
} from "../../src/lib/kabaddi/mutations";
import type { KabaddiMatch } from "../../src/lib/kabaddi/types";

const ORG = "@org";
const CARD = "card-pardeep";

function newMatch(): KabaddiMatch {
  const m = createKabaddiMatch({
    title: "",
    venue: "",
    livestreamUrl: "",
    rules: KABADDI_RULES,
    sides: {
      A: { name: "Patna", players: [{ name: "Pardeep", cardId: CARD }] },
      B: { name: "Bengal", players: [{ name: "Maninder", cardId: "card-maninder" }] },
    },
    organiser: ORG,
  });
  return startKabaddiMatch(setFirstRaider(m, ORG, "A"), ORG);
}

const go = (m: KabaddiMatch, input: Parameters<typeof recordRaid>[2]) => recordRaid(m, ORG, input).match;
const raiderOf = (m: KabaddiMatch, side: "A" | "B") => m.sides[side].players[0].id;

/** A match where Pardeep takes `points` raid points, one at a time. */
function matchWithRaidPoints(points: number) {
  let m = newMatch();
  for (let i = 0; i < points; i += 1) {
    m = go(m, { touches: 1, raiderId: raiderOf(m, "A") });
    m = go(m, { touches: 1, raiderId: raiderOf(m, "B") });
  }
  return projectKabaddiMatch(closeKabaddiMatch(m, ORG));
}

describe("milestones are per match, not per career", () => {
  it("counts a Super 10 in a match where ten were scored", () => {
    expect(kabaddiCareer([matchWithRaidPoints(10)], CARD).superTens).toBe(1);
  });

  it("counts none when the ten are spread across five matches", () => {
    const rows = Array.from({ length: 5 }, () => matchWithRaidPoints(2));
    const career = kabaddiCareer(rows, CARD);
    expect(career.raidPoints).toBe(10);
    expect(career.superTens).toBe(0);
  });

  it("counts two across two qualifying matches", () => {
    expect(kabaddiCareer([matchWithRaidPoints(10), matchWithRaidPoints(11)], CARD).superTens).toBe(2);
  });

  it("records the best single-match haul", () => {
    expect(kabaddiCareer([matchWithRaidPoints(4), matchWithRaidPoints(12)], CARD).bestRaid).toBe(12);
  });
});

describe("totals", () => {
  it("counts matches played", () => {
    expect(kabaddiCareer([matchWithRaidPoints(1), matchWithRaidPoints(1)], CARD).matches).toBe(2);
  });

  it("sums raid points across matches", () => {
    expect(kabaddiCareer([matchWithRaidPoints(3), matchWithRaidPoints(4)], CARD).raidPoints).toBe(7);
  });

  it("counts super raids", () => {
    let m = newMatch();
    m = go(m, { touches: 3, raiderId: raiderOf(m, "A") });
    expect(kabaddiCareer([projectKabaddiMatch(closeKabaddiMatch(m, ORG))], CARD).superRaids).toBe(1);
  });

  it("ignores matches the player was not in", () => {
    const other = kabaddiCareer([matchWithRaidPoints(3)], "card-nobody");
    expect(other).toMatchObject({ matches: 0, raidPoints: 0 });
  });

  it("ignores rally matches entirely", () => {
    const rally = { match: { sport: "badminton" }, sides: [], points: [], players: [] } as never;
    expect(kabaddiCareer([rally], CARD).matches).toBe(0);
  });

  it("returns an empty career when there is nothing to count", () => {
    expect(kabaddiCareer([], CARD)).toMatchObject({ matches: 0, superTens: 0, highFives: 0 });
  });
});

describe("defence", () => {
  it("counts a High 5 and the super tackles behind it", () => {
    let m = newMatch();
    const pardeep = raiderOf(m, "A");
    const maninder = raiderOf(m, "B");
    // Pardeep defends: B raids and is tackled by him, five times over.
    for (let i = 0; i < 5; i += 1) {
      m = go(m, { touches: 1, raiderId: pardeep });
      m = go(m, { raiderOut: true, raiderId: maninder, tacklerIds: [pardeep] });
    }
    const career = kabaddiCareer([projectKabaddiMatch(closeKabaddiMatch(m, ORG))], CARD);
    expect(career.tacklePoints).toBe(5);
    expect(career.highFives).toBe(1);
  });
});
