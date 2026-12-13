/**
 * Kabaddi projecting into the same rows as every other sport.
 *
 * The whole value of this is that nothing downstream learns kabaddi exists: careers, the player
 * card, search, export and the read model all keep working untouched. So the tests check that the
 * shape matches and that the two kabaddi-specific mappings — sets standing in for match wins, raid
 * score standing in for points — behave sensibly.
 */
import { describe, expect, it } from "vitest";
import { careerFromRows } from "../../src/lib/ledger/career";
import { projectKabaddiMatch } from "../../src/lib/ledger/kabaddi-projection";
import { playerRecord } from "../../src/lib/ledger/record";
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

function live(cards = true): KabaddiMatch {
  const match = createKabaddiMatch({
    title: "Patna Open",
    venue: "Hall",
    livestreamUrl: "",
    rules: KABADDI_RULES,
    sides: {
      A: { name: "Patna Pirates", players: [{ name: "Pardeep", cardId: cards ? "card-pardeep" : undefined }] },
      B: { name: "Bengal Warriors", players: [{ name: "Maninder", cardId: cards ? "card-maninder" : undefined }] },
    },
    organiser: ORG,
  });
  return startKabaddiMatch(setFirstRaider(match, ORG, "A"), ORG);
}

const go = (m: KabaddiMatch, input: Parameters<typeof recordRaid>[2] = {}) => recordRaid(m, ORG, input).match;

function closed(): KabaddiMatch {
  let m = live();
  m = go(m, { touches: 3 });
  m = go(m);
  m = go(m, { touches: 2 });
  return closeKabaddiMatch(m, ORG);
}

describe("the match row", () => {
  it("names the sport so downstream splits work", () => {
    expect(projectKabaddiMatch(closed()).match.sport).toBe("kabaddi");
  });

  it("records the winner", () => {
    expect(projectKabaddiMatch(closed()).match).toMatchObject({ winnerSide: "A", setsWonA: 1, setsWonB: 0 });
  });

  it("refuses an unfinished match, as the rally projection does", () => {
    expect(() => projectKabaddiMatch(live())).toThrow(/closed/i);
  });

  it("marks a no result so careers exclude it", () => {
    const m = closeKabaddiMatch(go(live(), { touches: 2 }), ORG, { type: "no_result" });
    expect(projectKabaddiMatch(m).match.outcomeType).toBe("no_result");
  });
});

describe("the side rows", () => {
  it("carries the raid score as points for and against", () => {
    const { sides } = projectKabaddiMatch(closed());
    expect(sides.find((s) => s.side === "A")).toMatchObject({ pointsFor: 5, pointsAgainst: 0, won: true });
    expect(sides.find((s) => s.side === "B")).toMatchObject({ pointsFor: 0, pointsAgainst: 5, won: false });
  });

  it("uses setsWon as a match win, since kabaddi has no sets", () => {
    const { sides } = projectKabaddiMatch(closed());
    expect(sides.find((s) => s.side === "A")!.setsWon).toBe(1);
    expect(sides.find((s) => s.side === "B")!.setsWon).toBe(0);
  });
});

describe("the point rows", () => {
  it("writes one row per raid, not one per point scored", () => {
    const { points } = projectKabaddiMatch(closed());
    expect(points).toHaveLength(3);
    expect(points[0]).toMatchObject({ ordinal: 1, points: 3, side: "A" });
  });

  it("credits a tackled raid to the defending side, not the raider", () => {
    let m = live();
    m = go(m, { raiderOut: true });
    const { points } = projectKabaddiMatch(closeKabaddiMatch(m, ORG));
    expect(points[0]).toMatchObject({ side: "B", actionKey: "tackle", actionCredit: "error" });
  });

  it("names the kabaddi action so a player card reads in the right vocabulary", () => {
    let m = live();
    m = go(m, { touches: 3 });
    const { points } = projectKabaddiMatch(closeKabaddiMatch(m, ORG));
    expect(points[0].actionKey).toBe("super_raid");
  });

  it("labels an all out", () => {
    let m = live();
    m = go(m, { touches: 4 });
    m = go(m);
    m = go(m, { touches: 3 });
    const { points } = projectKabaddiMatch(closeKabaddiMatch(m, ORG));
    expect(points.at(-1)!.actionKey).toBe("all_out");
  });

  it("uses the half as the period, since there are no sets", () => {
    expect(projectKabaddiMatch(closed()).points[0].setIndex).toBe(0);
  });

  it("carries the running score on every row", () => {
    const { points } = projectKabaddiMatch(closed());
    expect(points.map((p) => p.scoreA)).toEqual([3, 3, 5]);
  });
});

describe("downstream, unchanged", () => {
  it("feeds a career exactly as a rally match does", () => {
    const career = careerFromRows([projectKabaddiMatch(closed())], "card-pardeep");
    expect(career).toMatchObject({ played: 1, won: 1, pointsFor: 5 });
  });

  it("appears under kabaddi in the per-sport split", () => {
    const career = careerFromRows([projectKabaddiMatch(closed())], "card-pardeep");
    expect(career.bySport.kabaddi).toMatchObject({ played: 1, won: 1 });
  });

  it("appears in the level-split player record", () => {
    const record = playerRecord([projectKabaddiMatch(closed())], "card-pardeep", () => "club");
    expect(record.bySport.find((r) => r.sport === "kabaddi")).toMatchObject({ played: 1, won: 1 });
  });

  it("emits player rows only for carded players", () => {
    const uncarded = (() => {
      let m = live(false);
      m = go(m, { touches: 2 });
      return closeKabaddiMatch(m, ORG);
    })();
    expect(projectKabaddiMatch(uncarded).players).toHaveLength(0);
  });

  it("is deterministic, so the archive can be re-projected", () => {
    const m = closed();
    expect(projectKabaddiMatch(m)).toEqual(projectKabaddiMatch(m));
  });
});
