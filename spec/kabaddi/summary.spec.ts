/**
 * The kabaddi raid list and the numbers a report quotes.
 *
 * The direction of an all-out is the thing worth pinning: the engine records the side that *scored*
 * it, not the side emptied, and getting that backwards would credit the wrong team on every page
 * that shows it.
 */
import { describe, expect, it } from "vitest";
import { kabaddiState } from "@/lib/kabaddi/engine";
import { createKabaddiMatch, recordRaid, setFirstRaider, startKabaddiMatch } from "@/lib/kabaddi/mutations";
import { KABADDI_RULES } from "@/lib/kabaddi/rules";
import { kabaddiAwards, kabaddiRaidRows, kabaddiTeamStats } from "@/lib/kabaddi/summary";
import type { KabaddiMatch } from "@/lib/kabaddi/types";

const S = "9000000001";

/** Seven a side, the real format: a bonus needs six defenders and a super tackle needs three. */
function live(perSide = 7): KabaddiMatch {
  const m = createKabaddiMatch({
    title: "",
    venue: "",
    livestreamUrl: "",
    rules: { ...KABADDI_RULES, playersPerSide: perSide },
    sides: {
      A: { name: "Patna", players: [{ name: "Pardeep", jersey: "7" }, { name: "Mohit", jersey: "1" }] },
      B: { name: "Bengal", players: [{ name: "Maninder", jersey: "9" }, { name: "Surjeet", jersey: "3" }] },
    },
    organiser: S,
  });
  return startKabaddiMatch(setFirstRaider(m, S, "A"), S);
}

const idOf = (m: KabaddiMatch, name: string) =>
  [...m.sides.A.players, ...m.sides.B.players].find((p) => p.name === name)!.id;

describe("raid rows", () => {
  it("numbers each side's raids separately, so R1 means that side's first", () => {
    const base = live();
    let m = recordRaid(base, S, { touches: 1, bonus: false, raiderOut: false }).match;
    m = recordRaid(m, S, { touches: 0, bonus: false, raiderOut: false }).match;
    m = recordRaid(m, S, { touches: 1, bonus: false, raiderOut: false }).match;
    const rows = kabaddiRaidRows(m, kabaddiState(m));
    expect(rows.map((r) => r.when)).toEqual(["H1 · R1", "H1 · R1", "H1 · R2"]);
    expect(rows.map((r) => r.side)).toEqual(["A", "B", "A"]);
  });

  it("writes what the raid produced in the sport's own words", () => {
    const base = live();
    const m = recordRaid(base, S, { touches: 2, bonus: true, raiderOut: false, raiderId: idOf(base, "Pardeep") }).match;
    const [row] = kabaddiRaidRows(m, kabaddiState(m));
    expect(row.raider).toBe("Pardeep");
    expect(row.summary).toBe("Pardeep takes the bonus and 2 touches, and gets home.");
    // The points are named with the team that earned them, never signed against the raiding side.
    expect(row.awards).toEqual([
      { side: "A", team: "Patna", points: 3, kind: "touch + bonus", by: "Pardeep" },
    ]);
  });

  it("calls an empty raid an empty raid rather than leaving the line blank", () => {
    const base = live();
    const m = recordRaid(base, S, { touches: 0, bonus: false, raiderOut: false }).match;
    const [empty] = kabaddiRaidRows(m, kabaddiState(m));
    expect(empty.summary).toContain("comes back empty");
    expect(empty.awards).toEqual([]);
  });

  it("names the defender who made the tackle", () => {
    const base = live();
    const m = recordRaid(base, S, {
      touches: 0,
      bonus: false,
      raiderOut: true,
      raiderId: idOf(base, "Pardeep"),
      tacklerIds: [idOf(base, "Maninder")],
    }).match;
    const [row] = kabaddiRaidRows(m, kabaddiState(m));
    expect(row.summary).toBe("Maninder brings Pardeep down.");
    expect(row.awards).toEqual([
      { side: "B", team: "Bengal", points: 1, kind: "tackle point", by: "Maninder" },
    ]);
  });

  it("credits an all-out to the side that scored it, not the side emptied", () => {
    // Two a side, so the mat empties in two raids rather than seven.
    const base = live(2);
    // Patna raid twice, taking a Bengal player each time: Bengal is emptied, Patna gets the all-out.
    let m = recordRaid(base, S, { touches: 1, bonus: false, raiderOut: false }).match;
    m = recordRaid(m, S, { touches: 0, bonus: false, raiderOut: true }).match;
    m = recordRaid(m, S, { touches: 1, bonus: false, raiderOut: false }).match;
    const rows = kabaddiRaidRows(m, kabaddiState(m));
    const allOut = rows.find((r) => r.tags.some((t) => t.startsWith("All out")));
    expect(allOut?.tags.join()).toContain("All out inflicted by Patna");
    expect(kabaddiTeamStats(m, kabaddiState(m)).A.allOutsInflicted).toBe(1);
    expect(kabaddiTeamStats(m, kabaddiState(m)).B.allOutsInflicted).toBe(0);
  });
});

describe("team stats", () => {
  it("counts raids, successful raids and empty raids per side", () => {
    const base = live();
    let m = recordRaid(base, S, { touches: 1, bonus: false, raiderOut: false }).match;
    m = recordRaid(m, S, { touches: 0, bonus: false, raiderOut: false }).match;
    const team = kabaddiTeamStats(m, kabaddiState(m));
    expect(team.A).toMatchObject({ raids: 1, successful: 1 });
    expect(team.B).toMatchObject({ raids: 1, successful: 0, empty: 1 });
  });
});

describe("awards", () => {
  it("names nobody before anyone has done anything", () => {
    expect(kabaddiAwards(live())).toEqual([]);
  });

  it("names the best raider once there is one", () => {
    const base = live();
    const m = recordRaid(base, S, { touches: 2, bonus: false, raiderOut: false, raiderId: idOf(base, "Pardeep") }).match;
    expect(kabaddiAwards(m)[0]).toEqual({ label: "Best raider", value: "Pardeep — 2 raid points" });
  });
});
