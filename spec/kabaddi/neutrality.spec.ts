/**
 * Commentary a supporter of either side would accept.
 *
 * A feed that writes "+2" or "−1" has already picked a side to count from, and the reader has to
 * know who was raiding before the number means anything. These tests pin the alternative: every
 * point is named together with the team that earned it, and no line is written from one dugout.
 */
import { describe, expect, it } from "vitest";
import { buildKabaddiCommentary } from "@/lib/kabaddi/commentary";
import { kabaddiState } from "@/lib/kabaddi/engine";
import { createKabaddiMatch, recordRaid, setFirstRaider, startKabaddiMatch } from "@/lib/kabaddi/mutations";
import { KABADDI_RULES } from "@/lib/kabaddi/rules";
import { kabaddiInsights, kabaddiRaidRows } from "@/lib/kabaddi/summary";
import type { KabaddiMatch } from "@/lib/kabaddi/types";

const S = "9000000001";

function live(perSide = 7): KabaddiMatch {
  const m = createKabaddiMatch({
    title: "",
    venue: "",
    livestreamUrl: "",
    rules: { ...KABADDI_RULES, playersPerSide: perSide },
    sides: {
      A: { name: "Patna", players: [{ name: "Pardeep" }, { name: "Mohit" }] },
      B: { name: "Bengal", players: [{ name: "Maninder" }, { name: "Surjeet" }] },
    },
    organiser: S,
  });
  return startKabaddiMatch(setFirstRaider(m, S, "A"), S);
}

const idOf = (m: KabaddiMatch, name: string) =>
  [...m.sides.A.players, ...m.sides.B.players].find((p) => p.name === name)!.id;

const feed = (m: KabaddiMatch) => buildKabaddiCommentary(m, kabaddiState(m)).map((l) => l.text);

describe("no signed numbers anywhere a viewer reads", () => {
  it("keeps + and − out of the commentary", () => {
    const base = live();
    let m = recordRaid(base, S, { touches: 2, bonus: false, raiderOut: false, raiderId: idOf(base, "Pardeep") }).match;
    m = recordRaid(m, S, {
      touches: 0,
      bonus: false,
      raiderOut: true,
      raiderId: idOf(base, "Maninder"),
      tacklerIds: [idOf(base, "Mohit")],
    }).match;
    m = recordRaid(m, S, { touches: 0, bonus: false, raiderOut: false }).match;

    for (const line of feed(m)) {
      expect(line).not.toMatch(/[+−-]\d/);
    }
  });

  it("keeps them out of the raid rows too, naming the team instead", () => {
    const base = live();
    const m = recordRaid(base, S, { touches: 2, bonus: false, raiderOut: false, raiderId: idOf(base, "Pardeep") }).match;
    const [row] = kabaddiRaidRows(m, kabaddiState(m));
    expect(row.summary).not.toMatch(/[+−]/);
    expect(row.awards[0]).toMatchObject({ team: "Patna", points: 2, by: "Pardeep" });
  });
});

describe("both teams are named when both score", () => {
  it("credits the touch and the tackle separately", () => {
    const base = live();
    const m = recordRaid(base, S, {
      touches: 1,
      bonus: false,
      raiderOut: true,
      raiderId: idOf(base, "Pardeep"),
      tacklerIds: [idOf(base, "Maninder")],
    }).match;

    const [line] = feed(m);
    expect(line).toContain("to Patna");
    expect(line).toContain("to Bengal");

    const [row] = kabaddiRaidRows(m, kabaddiState(m));
    expect(row.awards.map((a) => a.team)).toEqual(["Patna", "Bengal"]);
    expect(row.awards.map((a) => a.kind)).toEqual(["raid point", "tackle point"]);
  });

  it("names the defender who earned the tackle point, not just the team", () => {
    const base = live();
    const m = recordRaid(base, S, {
      touches: 0,
      bonus: false,
      raiderOut: true,
      raiderId: idOf(base, "Pardeep"),
      tacklerIds: [idOf(base, "Maninder"), idOf(base, "Surjeet")],
    }).match;
    const [row] = kabaddiRaidRows(m, kabaddiState(m));
    // The first named defender takes the point; the rest are assists, as the stats already have it.
    expect(row.awards).toEqual([{ side: "B", team: "Bengal", points: 1, kind: "tackle point", by: "Maninder" }]);
    expect(feed(m)[0]).toContain("Maninder");
  });
});

describe("insights are counts, not opinions", () => {
  it("says nothing at all early on, rather than padding", () => {
    const base = live();
    const m = recordRaid(base, S, { touches: 1, bonus: false, raiderOut: false }).match;
    expect(kabaddiInsights(m, kabaddiState(m))).toEqual([]);
  });

  it("reports a run of raids by naming the side and the number", () => {
    const base = live();
    let m = base;
    // Patna take four raids in a row; Bengal's raids in between produce nothing.
    for (let i = 0; i < 4; i++) {
      m = recordRaid(m, S, { touches: 1, bonus: false, raiderOut: false }).match;
      m = recordRaid(m, S, { touches: 0, bonus: false, raiderOut: false }).match;
    }
    const texts = kabaddiInsights(m, kabaddiState(m)).map((i) => i.text);
    expect(texts.some((t) => /Patna have taken the points in \d+ raids in a row/.test(t))).toBe(true);
    // Nothing that reads as a verdict on either side.
    for (const t of texts) expect(t).not.toMatch(/dominant|struggling|poor|brilliant|under pressure/i);
  });
});

describe("the small grammar that makes a generated line read as written", () => {
  it("writes one point singular and two plural, everywhere a viewer reads", () => {
    const base = live();
    let m = recordRaid(base, S, { touches: 1, bonus: false, raiderOut: false, raiderId: idOf(base, "Pardeep") }).match;
    m = recordRaid(m, S, { touches: 0, bonus: false, raiderOut: false }).match;

    const [row] = kabaddiRaidRows(m, kabaddiState(m));
    expect(row.awards[0].kind).toBe("raid point");
    // The feed is newest first, so the raid in question is the last line.
    const pardeep = feed(m).find((l) => l.includes("Pardeep"))!;
    expect(pardeep).toContain("1 raid point to Patna");
    expect(pardeep).not.toContain("1 raid points");

    const two = recordRaid(m, S, { touches: 2, bonus: false, raiderOut: false, raiderId: idOf(base, "Pardeep") }).match;
    expect(kabaddiRaidRows(two, kabaddiState(two)).at(-1)!.awards[0].kind).toBe("raid points");
  });

  it("names a bonus as a bonus rather than lumping it in with touches", () => {
    const base = live();
    const m = recordRaid(base, S, { touches: 0, bonus: true, raiderOut: false, raiderId: idOf(base, "Pardeep") }).match;
    expect(kabaddiRaidRows(m, kabaddiState(m))[0].awards[0].kind).toBe("bonus point");
    expect(feed(m).find((l) => l.includes("bonus"))).toContain("bonus point to Patna");
  });
});
