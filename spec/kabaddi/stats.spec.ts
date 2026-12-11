/**
 * Super 10s, High 5s and super tackles.
 *
 * These are published milestones with exact thresholds, so the tests pin the thresholds and the
 * boundary either side of them rather than checking that a number comes out.
 */
import { describe, expect, it } from "vitest";
import { HIGH_FIVE, SUPER_TEN, matchPlayerStats, notableStats } from "../../src/lib/kabaddi/stats";
import { KABADDI_RULES } from "../../src/lib/kabaddi/rules";
import { createKabaddiMatch, recordRaid, setFirstRaider, startKabaddiMatch } from "../../src/lib/kabaddi/mutations";
import type { KabaddiMatch } from "../../src/lib/kabaddi/types";

const ORG = "@org";

function newMatch(): KabaddiMatch {
  const match = createKabaddiMatch({
    title: "",
    venue: "",
    livestreamUrl: "",
    rules: KABADDI_RULES,
    sides: {
      A: { name: "Patna", players: [{ name: "Pardeep" }, { name: "Rohit" }] },
      B: { name: "Bengal", players: [{ name: "Maninder" }, { name: "Surjeet" }, { name: "Fazel" }] },
    },
    organiser: ORG,
  });
  return startKabaddiMatch(setFirstRaider(match, ORG, "A"), ORG);
}

const pid = (m: KabaddiMatch, side: "A" | "B", name: string) => m.sides[side].players.find((p) => p.name === name)!.id;
const statsFor = (m: KabaddiMatch, name: string) => matchPlayerStats(m).find((s) => s.name === name)!;
const go = (m: KabaddiMatch, input: Parameters<typeof recordRaid>[2]) => recordRaid(m, ORG, input).match;

describe("raid credits", () => {
  it("counts touch and bonus points together as raid points", () => {
    let m = newMatch();
    m = go(m, { touches: 2, bonus: true, raiderId: pid(m, "A", "Pardeep") });
    expect(statsFor(m, "Pardeep")).toMatchObject({ touchPoints: 2, bonusPoints: 1, raidPoints: 3 });
  });

  it("counts a raid that scored as successful", () => {
    let m = newMatch();
    m = go(m, { touches: 1, raiderId: pid(m, "A", "Pardeep") });
    expect(statsFor(m, "Pardeep")).toMatchObject({ raids: 1, successfulRaids: 1 });
  });

  it("counts an empty raid as a raid but not a successful one", () => {
    let m = newMatch();
    m = go(m, { raiderId: pid(m, "A", "Pardeep") });
    expect(statsFor(m, "Pardeep")).toMatchObject({ raids: 1, successfulRaids: 0, raidPoints: 0 });
  });

  it("counts a super raid", () => {
    let m = newMatch();
    m = go(m, { touches: 3, raiderId: pid(m, "A", "Pardeep") });
    expect(statsFor(m, "Pardeep").superRaids).toBe(1);
  });

  it("credits nobody when the scorer did not name a raider", () => {
    let m = newMatch();
    m = go(m, { touches: 2 });
    expect(matchPlayerStats(m).every((s) => s.raidPoints === 0)).toBe(true);
  });
});

describe("the Super 10", () => {
  /**
   * Raids alternate, so A's raider needs B's raids in between. Both sides take one touch each
   * cycle: that revives the side that was touched, so the mat stays full and the match never
   * all-outs, which would otherwise cut the sequence short.
   */
  function raidPoints(total: number): KabaddiMatch {
    let m = newMatch();
    const raider = pid(m, "A", "Pardeep");
    for (let i = 0; i < total; i += 1) {
      m = go(m, { touches: 1, raiderId: raider });
      m = go(m, { touches: 1, raiderId: pid(m, "B", "Maninder") });
    }
    return m;
  }

  it("needs ten raid points", () => {
    expect(SUPER_TEN).toBe(10);
  });

  it("is not awarded at nine", () => {
    const m = raidPoints(9);
    expect(statsFor(m, "Pardeep")).toMatchObject({ raidPoints: 9, superTen: false });
  });

  it("is awarded at ten", () => {
    const m = raidPoints(10);
    expect(statsFor(m, "Pardeep")).toMatchObject({ raidPoints: 10, superTen: true });
  });

  it("is awarded above ten", () => {
    expect(statsFor(raidPoints(12), "Pardeep").superTen).toBe(true);
  });

  it("counts bonus points towards it", () => {
    let m = newMatch();
    const raider = pid(m, "A", "Pardeep");
    for (let i = 0; i < 5; i += 1) {
      m = go(m, { touches: 1, bonus: true, raiderId: raider });
      // B touches back, so B's mat refills and the bonus stays available next time.
      m = go(m, { touches: 1, raiderId: pid(m, "B", "Maninder") });
    }
    expect(statsFor(m, "Pardeep")).toMatchObject({ raidPoints: 10, bonusPoints: 5, superTen: true });
  });
});

describe("the High 5", () => {
  function tackles(count: number, tackler = "Surjeet"): KabaddiMatch {
    let m = newMatch();
    const id = pid(m, "B", tackler);
    for (let i = 0; i < count; i += 1) {
      m = go(m, { raiderOut: true, raiderId: pid(m, "A", "Pardeep"), tacklerIds: [id] });
      m = go(m, { touches: 1, raiderId: pid(m, "B", "Maninder") });
    }
    return m;
  }

  it("needs five tackle points", () => {
    expect(HIGH_FIVE).toBe(5);
  });

  it("is not awarded at four", () => {
    expect(statsFor(tackles(4), "Surjeet")).toMatchObject({ tacklePoints: 4, highFive: false });
  });

  it("is awarded at five", () => {
    expect(statsFor(tackles(5), "Surjeet")).toMatchObject({ tacklePoints: 5, highFive: true });
  });

  it("counts successful tackles separately from points", () => {
    expect(statsFor(tackles(3), "Surjeet")).toMatchObject({ successfulTackles: 3, tacklePoints: 3 });
  });
});

describe("super tackles", () => {
  it("credit the tackler with two points and count as a super tackle", () => {
    let m = newMatch();
    const raider = pid(m, "A", "Pardeep");
    const tackler = pid(m, "B", "Surjeet");
    // Reduce B to three on the mat, then tackle.
    m = go(m, { touches: 4, raiderId: raider });
    m = go(m, { raiderId: pid(m, "B", "Maninder") });
    m = go(m, { raiderOut: true, raiderId: raider, tacklerIds: [tackler] });

    expect(statsFor(m, "Surjeet")).toMatchObject({ superTackles: 1, tacklePoints: 2, successfulTackles: 1 });
  });

  it("reach a High 5 faster, since each is worth two", () => {
    let m = newMatch();
    const raider = pid(m, "A", "Pardeep");
    const tackler = pid(m, "B", "Surjeet");
    const bRaid = () => pid(m, "B", "Maninder");

    // Each super tackle revives a defender and pushes the mat back above the threshold, so B has
    // to be reduced to three again before the next one. Two super tackles and one ordinary tackle
    // make five.
    m = go(m, { touches: 4, raiderId: raider });                                  // B down to 3
    m = go(m, { raiderId: bRaid() });
    m = go(m, { raiderOut: true, raiderId: raider, tacklerIds: [tackler] });      // super: +2
    m = go(m, { raiderId: bRaid() });
    m = go(m, { touches: 1, raiderId: raider });                                  // B down to 3 again
    m = go(m, { raiderId: bRaid() });
    m = go(m, { raiderOut: true, raiderId: raider, tacklerIds: [tackler] });      // super: +2
    m = go(m, { raiderId: bRaid() });
    m = go(m, { raiderOut: true, raiderId: raider, tacklerIds: [tackler] });      // ordinary: +1

    expect(statsFor(m, "Surjeet")).toMatchObject({ superTackles: 2, tacklePoints: 5, highFive: true });
  });
});

describe("shared tackles", () => {
  it("credits the first named defender and records the others as assists", () => {
    let m = newMatch();
    m = go(m, {
      raiderOut: true,
      raiderId: pid(m, "A", "Pardeep"),
      tacklerIds: [pid(m, "B", "Surjeet"), pid(m, "B", "Fazel")],
    });
    expect(statsFor(m, "Surjeet")).toMatchObject({ tacklePoints: 1, successfulTackles: 1, assists: 0 });
    expect(statsFor(m, "Fazel")).toMatchObject({ tacklePoints: 0, assists: 1 });
  });

  it("keeps individual tackle points adding up to no more than the team scored", () => {
    let m = newMatch();
    m = go(m, {
      raiderOut: true,
      raiderId: pid(m, "A", "Pardeep"),
      tacklerIds: [pid(m, "B", "Surjeet"), pid(m, "B", "Fazel")],
    });
    const individual = matchPlayerStats(m)
      .filter((s) => s.side === "B")
      .reduce((sum, s) => sum + s.tacklePoints, 0);
    // One tackle, one team point, one credited defender.
    expect(individual).toBe(1);
  });
});

describe("the double", () => {
  it("is flagged when a player manages both in one match", () => {
    let m = newMatch();
    const pardeep = pid(m, "A", "Pardeep");
    const rohit = pid(m, "A", "Rohit");
    // Rohit raids for ten and also makes the tackles when B raids.
    for (let i = 0; i < 5; i += 1) {
      m = go(m, { touches: 2, raiderId: rohit });
      m = go(m, { raiderOut: true, raiderId: pid(m, "B", "Maninder"), tacklerIds: [rohit] });
      // A's tackle revives one of A's players; B's touches keep B's mat from emptying.
      m = go(m, { touches: 1, raiderId: rohit });
      m = go(m, { touches: 1, raiderId: pid(m, "B", "Maninder") });
    }
    void pardeep;
    const rohitStats = statsFor(m, "Rohit");
    expect(rohitStats).toMatchObject({ superTen: true, highFive: true, double: true });
  });

  it("is not flagged with only one of the two", () => {
    let m = newMatch();
    m = go(m, { touches: 2, raiderId: pid(m, "A", "Pardeep") });
    expect(statsFor(m, "Pardeep").double).toBe(false);
  });
});

describe("the match stat line", () => {
  it("lists only players who did something", () => {
    let m = newMatch();
    m = go(m, { touches: 2, raiderId: pid(m, "A", "Pardeep") });
    expect(notableStats(m).map((s) => s.name)).toEqual(["Pardeep"]);
  });

  it("puts the biggest contribution first", () => {
    let m = newMatch();
    m = go(m, { touches: 1, raiderId: pid(m, "A", "Pardeep") });
    m = go(m, { touches: 3, raiderId: pid(m, "B", "Maninder") });
    expect(notableStats(m)[0].name).toBe("Maninder");
  });

  it("is empty before anything happens", () => {
    expect(notableStats(newMatch())).toEqual([]);
  });
});

describe("squad text", () => {
  // The parser lives in the form; these assertions pin the format the help text promises.
  const parse = (text: string) =>
    text
      .split(/[\n,]/)
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const m = /^(\d{1,3})[.)\s]+(.*)$/.exec(line);
        return m ? { jersey: m[1], name: m[2].trim() } : { name: line };
      })
      .filter((p) => p.name);

  it("reads one player per line", () => {
    expect(parse("Pardeep\nManinder")).toEqual([{ name: "Pardeep" }, { name: "Maninder" }]);
  });

  it("reads a leading number as a jersey", () => {
    expect(parse("7 Pardeep")).toEqual([{ jersey: "7", name: "Pardeep" }]);
  });

  it("accepts commas as well as newlines", () => {
    expect(parse("Pardeep, Maninder")).toHaveLength(2);
  });

  it("ignores blank lines", () => {
    expect(parse("Pardeep\n\n\nManinder")).toHaveLength(2);
  });
});
