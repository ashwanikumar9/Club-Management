/**
 * Kabaddi commentary. The sport has its own named events and a crowd that knows them, so the test
 * is that the feed uses the right word for what happened, not that it produces a sentence.
 */
import { describe, expect, it } from "vitest";
import { buildKabaddiCommentary } from "../../src/lib/kabaddi/commentary";
import { kabaddiState } from "../../src/lib/kabaddi/engine";
import { KABADDI_RULES } from "../../src/lib/kabaddi/rules";
import { createKabaddiMatch } from "../../src/lib/kabaddi/mutations";
import type { KabaddiEvent, KabaddiMatch, KabaddiSide } from "../../src/lib/kabaddi/types";

let order = 0;
const raid = (side: KabaddiSide, over: Partial<{ touches: number; bonus: boolean; raiderOut: boolean }> = {}): KabaddiEvent => ({
  kind: "raid",
  id: `r${++order}`,
  order,
  side,
  touches: over.touches ?? 0,
  bonus: over.bonus ?? false,
  raiderOut: over.raiderOut ?? false,
  half: 1,
  createdAt: new Date().toISOString(),
  createdBy: "@scorer",
});

function matchWith(events: KabaddiEvent[], status: KabaddiMatch["status"] = "live"): KabaddiMatch {
  const base = createKabaddiMatch({
    title: "",
    venue: "",
    livestreamUrl: "",
    rules: KABADDI_RULES,
    sides: {
      A: { name: "Patna Pirates", players: [{ name: "Pardeep" }] },
      B: { name: "Bengal Warriors", players: [{ name: "Maninder" }] },
    },
    organiser: "@org",
  });
  return { ...base, firstRaider: "A", status, events };
}

// kabaddiState, not computeKabaddiState: only the former resolves a winner from the match status,
// and that is the call path the scorer screen and the public view use.
const feed = (events: KabaddiEvent[], status: KabaddiMatch["status"] = "live") => {
  const match = matchWith(events, status);
  return buildKabaddiCommentary(match, kabaddiState(match));
};

describe("naming what happened", () => {
  it("calls an all out an all out", () => {
    const lines = feed([raid("A", { touches: 4 }), raid("B"), raid("A", { touches: 3 })]);
    expect(lines[0].text).toMatch(/ALL OUT|Lona/i);
    expect(lines[0].big).toBe(true);
  });

  it("calls a super tackle a super tackle", () => {
    const lines = feed([raid("A", { touches: 4 }), raid("B"), raid("A", { raiderOut: true })]);
    expect(lines[0].text).toMatch(/super tackle/i);
  });

  it("calls three touches a super raid", () => {
    expect(feed([raid("A", { touches: 3 })])[0].text).toMatch(/SUPER RAID|right through/i);
  });

  it("names a do-or-die failure as such", () => {
    const lines = feed([raid("A"), raid("B"), raid("A"), raid("B"), raid("A", { raiderOut: true })]);
    expect(lines[0].text).toMatch(/do-or-die/i);
  });

  it("describes an ordinary empty raid without drama", () => {
    const line = feed([raid("A")])[0];
    expect(line.text).toMatch(/empty raid|nothing/i);
    expect(line.big).toBe(false);
  });

  it("mentions the bonus when one was taken", () => {
    expect(feed([raid("A", { bonus: true })])[0].text).toMatch(/bonus/i);
  });

  it("describes a raid where both sides scored", () => {
    // Both sides score on this one, and the line names both rather than netting them off.
    const both = feed([raid("A", { touches: 1, raiderOut: true })])[0].text;
    expect(both).toMatch(/makes the catch/i);
    expect(both).toMatch(/to Patna Pirates/);
    expect(both).toMatch(/to Bengal Warriors/);
  });
});

describe("the feed", () => {
  it("reads newest first", () => {
    const lines = feed([raid("A", { touches: 1 }), raid("B", { touches: 2 })]);
    expect(lines[0].scoreAfter).toEqual({ A: 1, B: 2 });
  });

  it("carries the score after each raid", () => {
    expect(feed([raid("A", { touches: 2 })])[0].scoreAfter).toEqual({ A: 2, B: 0 });
  });

  it("adds a full-time line once the match is closed", () => {
    const lines = feed([raid("A", { touches: 2 })], "closed");
    expect(lines[0].text).toMatch(/Full time/);
    expect(lines[0].text).toMatch(/Patna Pirates win 2–0/);
  });

  it("says level rather than naming a winner on a tie", () => {
    const lines = feed([raid("A", { bonus: true }), raid("B", { bonus: true })], "closed");
    expect(lines[0].text).toMatch(/Level at 1–1/);
  });

  it("names the teams rather than the sides", () => {
    expect(feed([raid("A", { raiderOut: true })])[0].text).toContain("Bengal Warriors");
  });

  it("produces nothing for a match with no raids", () => {
    expect(feed([])).toEqual([]);
  });
});

/**
 * Naming the defender who made the tackle.
 *
 * The app has always recorded who made a tackle and used it for the High 5 tally, and then never
 * said the name out loud: every tackle read as "Bengal Warriors hold the raider". These tests pin
 * the player-oriented line, and the fallback for when the scorer named nobody.
 */
describe("naming the defender who made the tackle", () => {
  /** A match whose squads have ids, so a raid can name a raider and a tackler. */
  function named(over: { tacklerIds?: string[]; raiderId?: string; touches?: number; raiderOut?: boolean }) {
    const base = createKabaddiMatch({
      title: "",
      venue: "",
      livestreamUrl: "",
      rules: KABADDI_RULES,
      sides: {
        A: { name: "Patna Pirates", players: [{ name: "Pardeep" }] },
        B: { name: "Bengal Warriors", players: [{ name: "Fazel" }, { name: "Surjeet" }] },
      },
      organiser: "@org",
    });
    const pardeep = base.sides.A.players[0].id;
    const defenders = base.sides.B.players.map((p) => p.id);
    const event: KabaddiEvent = {
      kind: "raid",
      id: "rt1",
      order: 1,
      side: "A",
      touches: over.touches ?? 0,
      bonus: false,
      raiderOut: over.raiderOut ?? true,
      raiderId: over.raiderId === undefined ? pardeep : over.raiderId,
      tacklerIds: over.tacklerIds?.map((i) => defenders[Number(i)]),
      half: 1,
      createdAt: new Date().toISOString(),
      createdBy: "@scorer",
    };
    const match: KabaddiMatch = { ...base, firstRaider: "A", status: "live", events: [event] };
    return { match, line: buildKabaddiCommentary(match, kabaddiState(match))[0].text };
  }

  it("credits the tackler by name when the scorer named one", () => {
    const { line } = named({ tacklerIds: ["0"] });
    expect(line).toContain("Fazel");
    expect(line).toContain("Pardeep");
  });

  it("falls back to the defending side when no tackler was named", () => {
    const { line } = named({});
    expect(line).toContain("Bengal Warriors");
    expect(line).not.toContain("undefined");
  });

  it("names only the credited tackler, not every defender on a joint tackle", () => {
    // Matching how the points are credited: the rest are assists, and a line naming them all would
    // disagree with the stat line underneath it.
    const { line } = named({ tacklerIds: ["0", "1"] });
    expect(line).toContain("Fazel");
    expect(line).not.toContain("Surjeet");
  });

  it("names the tackler on a super tackle too, since that is the defender's moment", () => {
    const { line } = named({ tacklerIds: ["0"] });
    expect(line).toMatch(/Fazel/);
  });

  it("names the tackler when the raider took points on the way in", () => {
    const { line } = named({ tacklerIds: ["0"], touches: 2 });
    expect(line).toContain("Fazel");
    expect(line).toContain("Pardeep");
  });

  it("uses a bare apostrophe for a team name ending in s", () => {
    const { line } = named({ raiderId: "" });
    expect(line).not.toMatch(/Pirates's|Warriors's/);
    expect(line).toMatch(/Pirates'/);
  });
});
