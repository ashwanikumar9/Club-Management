/**
 * A player's mobile number is never written into something the public can read.
 *
 * Matches, events and tournaments can be opened by anybody with the link, and read whole by anybody who asks
 * the database. Numbers belong in the private contacts table and nowhere else. Cricket and athletics kept
 * them in the squad and the start list: a school sports day would have published its children's numbers.
 *
 * The number is passed in on purpose, the way a form that forgot to drop it would.
 */
import { describe, expect, it } from "vitest";
import { createAthleticsEvent } from "@/lib/athletics/mutations";
import { EVENT_PRESETS } from "@/lib/athletics/rules";
import { createCricketMatch } from "@/lib/cricket/mutations";
import { CRICKET_RULES } from "@/lib/cricket/rules";
import { createFootballMatch } from "@/lib/football/mutations";
import { FOOTBALL_RULES } from "@/lib/football/rules";
import { createKabaddiMatch } from "@/lib/kabaddi/mutations";
import { KABADDI_RULES } from "@/lib/kabaddi/rules";
import { createKhoKhoMatch } from "@/lib/khokho/mutations";
import { KHO_KHO_RULES } from "@/lib/khokho/rules";

const ORGANISER = "+919876543210";
const NUMBER = "+919000000071";
const player = { name: "Asha", jersey: "7", bib: "7", contact: NUMBER, cardId: "card-1" };
const base = { title: "T", venue: "", livestreamUrl: "", organiser: ORGANISER, sides: { A: { name: "Patna", players: [player] }, B: { name: "Ranchi", players: [player] } } };

const made: [string, () => unknown][] = [
  ["kabaddi match", () => createKabaddiMatch({ ...base, rules: KABADDI_RULES } as never)],
  ["kho-kho match", () => createKhoKhoMatch({ ...base, rules: KHO_KHO_RULES } as never)],
  ["football match", () => createFootballMatch({ ...base, rules: FOOTBALL_RULES } as never)],
  ["cricket match", () => createCricketMatch({ ...base, rules: CRICKET_RULES } as never)],
  ["athletics event", () => createAthleticsEvent({ name: "100", venue: "", rules: EVENT_PRESETS[1].rules, athletes: [player], organiser: ORGANISER } as never)],
];

describe.each(made)("a %s", (_, make) => {
  it("keeps the player and their card, and not their number", () => {
    const text = JSON.stringify(make());
    expect(text).toContain("Asha");
    expect(text).toContain("card-1");
    expect(text).not.toContain(NUMBER);
  });
});
