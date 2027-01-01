/**
 * Names in front of people, and nothing behind them.
 */
import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { asSentence, checkName, checkUsername, contactsIn, typedAs, isPerson, NO_NAME, suggestUsername, usernamesLike, withNames, withoutContacts } from "@/lib/people";
import { freshDb, type TestDb } from "../db/pglite";

const RIYA = "+919876543210";
const ARJUN = "arjun.mehta@example.com";
const ids = { [RIYA]: "u_riya00000001", [ARJUN]: "u_arjun0000001" };
const SQL = readFileSync("supabase/migrations/20270102000000_usernames.sql", "utf8");

describe("a username", () => {
  it("is suggested from a player card's name, and only when there is something to suggest", () => {
    expect(suggestUsername("Riya Sharma")).toBe("riya.sharma");
    expect(suggestUsername("  José  D'Souza ")).toBe("jose.d.souza");
    expect(suggestUsername("Venkata Narasimha Rajuvaripeta")).toBe("venkata.narasimha.ra");
    expect(suggestUsername("रिया")).toBe("");
    expect(suggestUsername("9876543210")).toBe("");
    expect(suggestUsername(undefined)).toBe("");
  });

  it("is told apart from a number by the same rules on the phone and in the database", async () => {
    const t: TestDb = await freshDb();
    await t.person(RIYA);
    for (const name of ["riya", "Riya.S", "@riya_07", "ab", "abc", "a".repeat(20), "a".repeat(21), "riya sharma", "123", "a12345", "a123456", "a1b2c3d4", "9a8b7c6d5e4f", "admin", "Umpire", "umpire1", "रिया", "r-s", "..."]) {
      const here = checkUsername(name);
      await t.signIn(RIYA);
      const there = await t.db.query("select handle from public.save_profile('Riya Sharma', $1)", [name]).then(
        (r) => ({ ok: true as const, username: (r.rows[0] as { handle: string }).handle }),
        (e: Error) => ({ ok: false as const, error: e.message }),
      );
      expect(there, `"${name}"`).toEqual(here);
    }
    await t.close();
  }, 120_000);
});

describe("a name", () => {
  it("is checked by the same rules on the phone and in the database", async () => {
    const t: TestDb = await freshDb();
    for (const name of [
      "Riya Sharma", "  Riya \n Sharma ", "रिया शर्मा", "José D'Souza", "Jo", "R", "", " ", "...", "12", "Riya 2", "Riya 12345", "98765 43210", "९८७६५", "1 2 3 4 5 6 Riya",
      "riya@example.com", "see www.example.com", "https://example.com", "Riya <b>", "Riya\u200b", "\u202eayiR", "R".repeat(40), "R".repeat(41), "😀😀", "李娜",
      "Umpire", "Umpire Singh", "Khelfolio Official", "you", "Young Kim", "Invited (number ending 0055)", "K. L. Rahul", "राहुल २",
    ]) {
      const here = checkName(name);
      await t.signIn(RIYA);
      const there = await t.db.query("select saved_name from public.save_profile($1, '')", [name]).then(
        (r) => ({ ok: true as const, name: (r.rows[0] as { saved_name: string }).saved_name }),
        (e: Error) => ({ ok: false as const, error: e.message }),
      );
      expect(there, JSON.stringify(name)).toEqual(here);
    }
    await t.close();
  }, 120_000);

  it("leads to a username nobody has to think about", () => {
    const tries = usernamesLike("riya.sharma");
    expect(tries.slice(0, 3)).toEqual(["riya.sharma", "riya.sharma2", "riya.sharma3"]);
    for (const long of usernamesLike("venkata.narasimha.ra")) expect(checkUsername(long).ok, long).toBe(true);
  });
});

describe("showing people", () => {
  it("knows an id from anything else", () => {
    expect(isPerson("u_3f9c1a7be204")).toBe(true);
    for (const other of [RIYA, ARJUN, "@riya", "u_short", "u_3f9c1a7be204x"]) expect(isPerson(other)).toBe(false);
  });

  it("puts names into a change log written with ids", () => {
    const log = "u_riya00000001 gave scoring access to u_arjun0000001";
    expect(withNames(log, (id) => (id === ids[RIYA] ? "Riya Sharma" : "Arjun Mehta"))).toBe("Riya Sharma gave scoring access to Arjun Mehta");
  });

  it("reads as a sentence, whoever is in it", () => {
    const name = (id: string) => (id === ids[RIYA] ? "you" : "Invited (number ending 0055)");
    expect(asSentence("u_riya00000001 gave scoring access to u_arjun0000001", name)).toBe("You gave scoring access to someone invited (number ending 0055)");
    expect(asSentence("u_arjun0000001 took over scoring from u_riya00000001", (id) => (id === ids[RIYA] ? NO_NAME : "Arjun Mehta"))).toBe("Arjun Mehta took over scoring from someone (no name yet)");
  });

  it("reminds only the person who invited somebody which number it was", () => {
    expect(typedAs(RIYA)).toBe("number ending 3210");
    expect(typedAs(ARJUN)).toBe("a•••@example.com");
    expect(typedAs("@riya")).toBe("@riya");
  });
});

describe("a match scored before this, on a phone that was offline", () => {
  const old = {
    id: "m1",
    version: 9,
    organiser: RIYA,
    scorers: [{ user: ARJUN, addedBy: RIYA }],
    events: [{ id: "e1", createdBy: ARJUN, undoneBy: RIYA, points: 2 }],
    history: [{ by: RIYA, summary: `${RIYA} gave scoring access to ${ARJUN}` }],
    registration: { info: "Write to sports@school.in" },
    scorerCode: "abcdefghijkl",
    birthYear: 2011,
  };

  it("finds everybody in it", () => {
    expect(new Set(contactsIn(old))).toEqual(new Set([RIYA, ARJUN]));
  });

  it("becomes what the database would have made of it, with every point still there", () => {
    expect(withoutContacts(old, ids)).toEqual({
      id: "m1",
      version: 9,
      organiser: "u_riya00000001",
      scorers: [{ user: "u_arjun0000001", addedBy: "u_riya00000001" }],
      events: [{ id: "e1", createdBy: "u_arjun0000001", undoneBy: "u_riya00000001", points: 2 }],
      history: [{ by: "u_riya00000001", summary: "u_riya00000001 gave scoring access to u_arjun0000001" }],
      registration: { info: "Write to sports@school.in" },
    });
  });

  it("is left alone when it is already new", () => {
    const now = withoutContacts(old, ids);
    expect(contactsIn(now)).toEqual([]);
    expect(withoutContacts(now, {})).toEqual(now);
  });
});

describe("the list of fields that name a person", () => {
  // It is written in three places: the conversion, the guard that stays afterwards, and the app.
  let app: string[];
  beforeAll(() => {
    const source = readFileSync("src/lib/people.ts", "utf8");
    app = [...source.match(/const WHO = new Set\(\[([\s\S]*?)\]\)/)![1].matchAll(/"(\w+)"/g)].map((m) => m[1]);
  });

  it("is the same in all of them", () => {
    const converted = [...SQL.match(/if k in \(([^)]*)\)/)![1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
    const guarded = SQL.match(/"\(organiser\|([^)]*)\)": "/)![1].split("|");
    expect(new Set(converted)).toEqual(new Set(app));
    expect(new Set([...guarded, "organiser", "scorers", "admins"])).toEqual(new Set(app));
  });
});
