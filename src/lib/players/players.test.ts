import { describe, expect, it } from "vitest";
import { addPoint, closeMatch, createMatch, setLatestPointDetail, startMatch } from "../rally/mutations";
import { SPORTS } from "../rally/sports";
import type { Match } from "../rally/types";
import { addEntry, createTournament, generateFixtures } from "../tournament/mutations";
import { addContact, ageOf, canEditCard, cleanBirthYear, contactHints, createCard, maskContact, myCards, profileSummary, searchCards, updateCard, type ContactRow } from "./cards";
import { playerStats } from "./stats";

const ORG = "u_organiser0001";
const RIYA = "u_riya00000001";
const ASHA = "u_asha00000001";
/** What the store does when somebody signs in: says which of the contacts are theirs. */
const signedInWith = (rows: ContactRow[], contact: string, person: string) => rows.map((r) => (r.contact === contact ? { ...r, person } : r));
const QUICK = { pointsPerSet: 2, bestOf: 1, winBy: 1, cap: null, decidingSetPoints: 2 };

describe("player cards", () => {
  it("needs a name and a mobile number or email", () => {
    expect(() => createCard({ name: "Riya", contacts: [], by: ORG })).toThrow(/mobile number or email/);
    expect(() => createCard({ name: "Riya", contacts: ["@riya"], by: ORG })).toThrow(/isn't a mobile number or email/);
    expect(() => createCard({ name: " ", contacts: ["+919876543210"], by: ORG })).toThrow(/name/);
    const { card, contacts } = createCard({ name: "Riya Sharma", contacts: ["+919876543210", "riya@example.com"], by: ORG });
    expect(contactHints(card.id, contacts)).toEqual(["+91 ••••• 43210", "r•••@example.com"]); // for whoever typed them
    expect(contactHints(card.id, [])).toEqual([]); // and for everybody else
    expect(contacts.map((c) => c.contact)).toEqual(["+919876543210", "riya@example.com"]);
    expect(JSON.stringify(card)).not.toMatch(/43210|example\.com/); // the public card does not hold even part of them
  });

  it("belongs to whoever signs in with one of its contacts", () => {
    const { card, contacts: rows } = createCard({ name: "Riya", contacts: ["riya@example.com"], by: ORG });
    const contacts = signedInWith(rows, "riya@example.com", RIYA);
    expect(myCards([card], contacts, RIYA)).toEqual([card]);
    expect(myCards([card], rows, RIYA)).toEqual([]);
    expect(myCards([card], contacts, ASHA)).toEqual([]);
    expect(canEditCard(card, contacts, ORG)).toBe(true);
    expect(canEditCard(card, contacts, RIYA)).toBe(true);
    expect(() => updateCard(card, contacts, "@someone", { name: "X" })).toThrow(/Only the player/);
    expect(addContact(card, contacts, RIYA, "+919876543210")).toEqual({ playerId: card.id, contact: "+919876543210", addedBy: RIYA });
    expect(() => addContact(card, contacts, ORG, "riya@example.com")).toThrow(/already/);
  });

  it("lets the player set how they play each sport", () => {
    const { card, contacts: rows } = createCard({ name: "Riya", contacts: ["riya@example.com"], sports: ["badminton"], hand: "left", by: ORG });
    expect(profileSummary(card, "badminton")).toBe("Left-handed"); // older card-wide hand still shows
    const contacts = signedInWith(rows, "riya@example.com", RIYA);
    const next = updateCard(card, contacts, RIYA, {
      name: "Riya S.",
      sports: ["badminton", "table_tennis"],
      profiles: { badminton: { hand: "Right-handed", style: "Attacking", event: "Nonsense" }, table_tennis: { grip: "Penhold" } },
      hand: null,
    });
    expect(next.name).toBe("Riya S.");
    expect(next.profiles).toEqual({ badminton: { hand: "Right-handed", style: "Attacking" }, table_tennis: { grip: "Penhold" } });
    expect(profileSummary(next, "badminton")).toBe("Right-handed · Attacking");
  });

  it("works out an age, and refuses an impossible year", () => {
    const now = new Date("2027-01-02");
    expect(ageOf(2003, now)).toBe(24);
    expect(ageOf(null, now)).toBeNull();
    expect(ageOf(undefined, now)).toBeNull();
    expect(cleanBirthYear(2003, now)).toBe(2003);
    expect(() => cleanBirthYear(1800, now)).toThrow(/year of birth/);
    expect(() => cleanBirthYear(2026, now)).toThrow(/year of birth/);
  });

  it("searches by name and hides hidden cards from others", () => {
    const a = createCard({ name: "Riya", contacts: ["riya@example.com"], by: ORG });
    const b = createCard({ name: "Asha", contacts: ["asha@example.com"], by: ORG });
    const hidden = updateCard(b.card, b.contacts, ORG, { hidden: true });
    const contacts = signedInWith([...a.contacts, ...b.contacts], "asha@example.com", ASHA);
    expect(searchCards([a.card, hidden], "", "@x", contacts).map((c) => c.name)).toEqual(["Riya"]);
    expect(searchCards([a.card, hidden], "as", ASHA, contacts).map((c) => c.name)).toEqual(["Asha"]);
  });

  it("masks numbers without a country code length too", () => {
    expect(maskContact("+6591234567")).toBe("+••••• 34567");
  });
});

describe("player stats", () => {
  const riya = createCard({ name: "Riya", contacts: ["riya@example.com"], by: ORG }).card;

  function match(opponent: string, sides: "riyaA" | "riyaB" = "riyaA"): Match {
    const me = { name: "Riya", players: [{ name: "Riya", cardId: riya.id }] };
    const them = { name: opponent, players: [{ name: opponent }] };
    return createMatch({
      sport: "badminton",
      title: "",
      venue: "",
      livestreamUrl: "",
      format: "singles",
      rules: QUICK,
      sides: sides === "riyaA" ? { A: me, B: them } : { A: them, B: me },
      organiser: ORG,
    });
  }

  function play(m: Match, winner: "A" | "B", shot?: string): Match {
    let x = startMatch(m, ORG);
    for (let i = 0; i < 2; i++) {
      const r = addPoint(x, winner, ORG);
      x = r.match;
      if (shot) {
        const actor = x.sides[winner].players[0].id;
        x = setLatestPointDetail(x, ORG, r.event.id, { actionKey: shot, actorId: actor });
      }
    }
    return closeMatch(x, ORG);
  }

  it("counts wins, games, points, form and winning shots across matches", () => {
    const m1 = play(match("Asha"), "A", "smash");
    const m2 = play(match("Meera", "riyaB"), "A");
    const m3 = match("Sana");
    const stats = playerStats(riya.id, { matches: { [m1.id]: m1, [m2.id]: m2, [m3.id]: m3 }, ties: {} }, []);
    expect(stats.played).toBe(2);
    expect(stats.won).toBe(1);
    expect(stats.bySport[0]).toMatchObject({ sport: "badminton", gamesWon: 1, gamesLost: 1, pointsWon: 2, pointsLost: 2 });
    expect(stats.form.sort()).toEqual(["L", "W"]);
    expect(stats.upcoming.map((a) => a.match.id)).toEqual([m3.id]);
    expect(stats.topShots).toEqual([{ label: SPORTS.badminton.actions[0].label, count: 2 }]);
  });

  it("awards a medal for a tournament the player won", () => {
    let t = createTournament({
      name: "Club night",
      sport: "badminton",
      format: "singles",
      venue: "",
      startDate: "",
      organiser: ORG,
      rules: QUICK,
      points: { win: 2, loss: 0 },
      structure: "knockout",
    });
    t = addEntry(t, ORG, "Riya", [{ name: "Riya", cardId: riya.id }]);
    t = addEntry(t, ORG, "Asha", [{ name: "Asha" }]);
    const r = generateFixtures(t, ORG, { matches: {}, ties: {} });
    const final = r.created[0];
    const riyaSide = final.sides.A.players[0].cardId === riya.id ? "A" : "B";
    const played = play(final, riyaSide);
    const stats = playerStats(riya.id, { matches: { [played.id]: played }, ties: {} }, [r.tournament]);
    expect(stats.medals.map((m) => m.place)).toEqual([1]);
  });
});
