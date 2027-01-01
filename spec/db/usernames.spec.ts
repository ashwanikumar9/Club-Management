/**
 * Names in public, numbers in private. See 20270102000000_usernames.sql.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { freshDb, type TestDb } from "./pglite";

const RIYA = "+919876543210";
const ARJUN = "arjun.mehta@example.com";
const MEERA = "+919000000001";

const anyContact = /\+\d{8,}|[^\s"@]+@[^\s"@]+\.[a-z]+/i;

describe("a person", () => {
  let t: TestDb;
  beforeAll(async () => { t = await freshDb(); }, 120_000);
  afterAll(async () => { await t?.close(); });

  const save = async (name: string, username = "") => (await t.db.query<{ handle: string; saved_name: string }>("select * from public.save_profile($1, $2)", [name, username])).rows[0];
  const find = async (key: string) => (await t.db.query<{ find_person: string }>("select public.find_person($1)", [key])).rows[0].find_person;
  const names = async (...ids: string[]) => (await t.db.query<{ person: string; full_name: string | null; joined: boolean }>("select * from public.names_of($1)", [ids])).rows;
  const me = async () => (await t.db.query<{ person: string; handle: string; full_name: string | null; picked: boolean }>("select * from public.ensure_me()")).rows[0];

  it("starts as an id and a username that say nothing about them, and no name", async () => {
    await t.signIn(RIYA);
    const first = await me();
    expect(first).toEqual({ person: expect.stringMatching(/^u_[0-9a-f]{12}$/), handle: expect.stringMatching(/^player_[a-z]{6}$/), full_name: null, picked: false });
    expect(await me()).toEqual(first);
  });

  it("is who the rules mean by 'me'", async () => {
    const id = await t.person(RIYA);
    expect((await t.db.query<{ my_identity: string }>("select public.my_identity()")).rows[0].my_identity).toBe(id);
  });

  it("gives their name, and everybody sees it, signed in or not", async () => {
    const id = await t.person(RIYA);
    expect(await save("  Riya   Sharma ", " @Riya.Sharma ")).toEqual({ handle: "riya.sharma", saved_name: "Riya Sharma" });
    expect((await me()).picked).toBe(true);
    for (const who of [ARJUN, null]) {
      await t.signIn(who);
      expect(await names(id)).toEqual([{ person: id, full_name: "Riya Sharma", joined: true }]);
    }
  });

  it("can change either one and keep the other", async () => {
    const id = await t.person(RIYA);
    expect(await save("Riya S.")).toEqual({ handle: "riya.sharma", saved_name: "Riya S." });
    expect(await save("Riya Sharma", "riya")).toEqual({ handle: "riya", saved_name: "Riya Sharma" });
    expect(await names(id)).toMatchObject([{ full_name: "Riya Sharma" }]);
  });

  it.each([
    ["ab", /3 to 20/],
    ["riya sharma", /3 to 20/],
    ["riya<script>", /3 to 20/],
    ["12345", /one letter/],
    ["riya9876543210", /phone number/],
    ["r98765k43210", /phone number/],
    ["admin", /reserved/],
  ])("cannot have the username %s", async (username, why) => {
    await t.person(RIYA);
    await expect(save("Riya Sharma", username)).rejects.toThrow(why);
    expect((await me()).handle).toBe("riya");
  });

  it.each([
    ["", /Enter your name/],
    ["R", /Enter your name/],
    ["12", /Enter your name/],
    ["...", /Enter your name/],
    ["9876543210", /leave out numbers/],
    ["Riya 98765 43210", /leave out numbers/],
    ["रिया ९८७६५४३२१०", /leave out numbers/],
    ["riya@example.com", /leave out numbers, emails/],
    ["www.example.com", /links/],
    ["Riya <b>", /symbols/],
    ["Riya\u202Eamrahs", /symbols/],
    ["Khelfolio Official", /your own name/],
    ["Umpire", /your own name/],
    ["R".repeat(41), /40 letters/],
  ])("cannot be called %j", async (name, why) => {
    await t.person(RIYA);
    await expect(save(name)).rejects.toThrow(why);
    expect((await me()).full_name).toBe("Riya Sharma");
  });

  it.each(["रिया शर्मा", "José D'Souza", "Jo", "K. L. Rahul", "Umpire Singh", "Riya 2", "李娜"])("can be called %s", async (name) => {
    await t.person(MEERA);
    expect((await save(name)).saved_name).toBe(name);
  });

  it("can share a name with somebody, and never a username", async () => {
    await t.person(ARJUN);
    expect((await save("Riya Sharma")).saved_name).toBe("Riya Sharma");
    for (const username of ["riya", "RIYA", "riya.sharma"]) await expect(save("Riya Sharma", username)).rejects.toThrow(/taken/); // the last was given up today
    await save("Arjun Mehta");
    await t.person(RIYA);
    expect((await save("Riya Sharma", "riya.sharma")).handle).toBe("riya.sharma"); // its owner can have it back
    await save("Riya Sharma", "riya");
  });

  it("can be found by username, number or email, and only an id comes back", async () => {
    const riya = await t.person(RIYA);
    await t.person(ARJUN);
    for (const key of ["@riya", "@RIYA", RIYA]) expect(await find(key)).toBe(riya);
    await expect(find("@nobody")).rejects.toThrow(/Nobody has the username/);
    await expect(find("riya")).rejects.toThrow(/Enter a username/);
  });

  it("can be given access before they have ever signed in, and has no name until then", async () => {
    await t.person(RIYA);
    const waiting = await find("+919000000555");
    expect(await names(waiting)).toEqual([{ person: waiting, full_name: null, joined: false }]);
    expect(await t.person("+919000000555")).toBe(waiting);
    expect(await names(waiting)).toEqual([{ person: waiting, full_name: null, joined: true }]);
  });

  it("starts with the name on their own player card, unless they hid the card", async () => {
    const riya = await t.person(RIYA);
    const card = async (id: string, contact: string, data: object) => {
      await t.db.query("insert into public.documents (collection, id, data) values ('players', $1, $2)", [id, JSON.stringify({ organiser: riya, ...data })]);
      await t.db.query("insert into public.player_contacts (player_id, contact, added_by) values ($1, $2, $3)", [id, contact, riya]);
    };
    await card("c1", "+919000000661", { name: "Karan Rao" });
    await card("c2", "+919000000662", { name: "Dev Nair", hidden: true });
    await card("c3", "+919000000663", { name: "9876543210" });
    await t.signIn("+919000000661");
    expect(await me()).toMatchObject({ full_name: "Karan Rao", picked: false }); // and is still asked
    for (const other of ["+919000000662", "+919000000663"]) {
      await t.signIn(other);
      expect((await me()).full_name).toBeNull();
    }
  });
});

describe("nobody can get from a name to a number", () => {
  let t: TestDb;
  let riya: string;
  beforeAll(async () => {
    t = await freshDb();
    riya = await t.person(RIYA);
    await t.db.query("select * from public.save_profile('Riya Sharma', 'riya')");
    await t.person(ARJUN);
  }, 120_000);
  afterAll(async () => { await t?.close(); });

  it.each([["signed out", null], ["signed in as somebody else", ARJUN]])("%s", async (_, who) => {
    await t.signIn(who);
    for (const sql of [
      "select * from private.people",
      "select * from private.old_usernames",
      "select * from private.lookups",
      "select private.spare_username()",
      "select private.card_name('x')",
      "update private.people set name = 'hacked'",
    ]) {
      await expect(t.db.query(sql), sql).rejects.toThrow(/permission denied/);
    }
    // A name, for an id somebody has. Not the username, and not a list of everybody.
    expect((await t.db.query("select * from public.names_of($1)", [[riya]])).rows).toEqual([{ person: riya, full_name: "Riya Sharma", joined: true }]);
    for (const nothing of [[], ["riya"], ["%"], [RIYA]]) expect((await t.db.query("select * from public.names_of($1)", [nothing])).rows).toEqual([]);
    expect((await t.db.query("select * from public.names_of(null)")).rows).toEqual([]);
  });

  it("signed out, cannot look anybody up, become anybody, or rename anybody", async () => {
    await t.signIn(null);
    for (const sql of [`select public.find_person('${RIYA}')`, "select * from public.ensure_me()", "select * from public.save_profile('Riya', 'riya')"]) {
      await expect(t.db.query(sql), sql).rejects.toThrow(/permission denied/);
    }
  });

  it("cannot try numbers by the thousand", async () => {
    await t.person(ARJUN);
    for (let i = 0; i < 100; i++) await t.db.query("select public.find_person($1)", [`+9180000${String(i).padStart(5, "0")}`]);
    await expect(t.db.query("select public.find_person('+918000099999')")).rejects.toThrow(/one hour/);
    // Which player card a number belongs to is counted as well, and apart: a full squad list still goes in.
    expect((await t.db.query<{ find_player: string | null }>("select public.find_player('+918000099999')")).rows[0].find_player).toBeNull();
    // So are usernames, though there are more of those to go round.
    expect((await t.db.query<{ find_person: string }>("select public.find_person('@riya')")).rows[0].find_person).toBe(riya);
    await t.asOwner(async () => {
      for (const [kind, n] of [["player", 600], ["username", 300]] as const) {
        await t.db.query("insert into private.lookups (person, kind) select id, $2 from private.people, generate_series(1, $3::int) where contact = $1", [ARJUN, kind, n]);
      }
    });
    await t.signIn(ARJUN);
    await expect(t.db.query("select public.find_player('+918000099999')")).rejects.toThrow(/one hour/);
    await expect(t.db.query("select public.find_person('@riya')")).rejects.toThrow(/one hour/);
  });
});

describe("converting records written before this", () => {
  let t: TestDb;
  const old = {
    matches: {
      id: "m1", version: 7, organiser: RIYA, status: "live", activeScorer: ARJUN,
      scorers: [{ user: ARJUN, addedBy: RIYA, addedAt: "2026-01-01" }],
      events: [{ id: "e1", createdBy: RIYA }, { id: "e2", createdBy: ARJUN, undoneBy: RIYA }],
      history: [{ id: "h1", by: RIYA, kind: "scorer", summary: `${RIYA} gave scoring access to ${ARJUN}` }],
      ruleChanges: [{ by: RIYA }], tieBreak: { by: ARJUN, how: "Toss" },
      takeoverRequest: { from: MEERA, to: ARJUN }, scorerCode: "abcdefghijkl", title: "Call 98765 43210 for entry",
    },
    cricket: { id: "c1", version: 2, organiser: RIYA, scorers: [ARJUN], sides: { A: { name: "Patna", players: [{ name: "Asha", contact: MEERA, cardId: "p1" }] } }, events: [{ id: "b1", by: RIYA }] },
    meets: { id: "s1", version: 1, organiser: RIYA, events: [{ id: "x", admins: [ARJUN, MEERA] }], registration: { open: true, info: "Write to sports@school.in or +919111111111" } },
    players: { id: "p1", version: 3, organiser: RIYA, name: "Asha", contactHints: ["+91 ••••• 00001"], birthYear: 2011 },
    teams: { id: "t1", version: 4, organiser: RIYA, scorers: [ARJUN], name: "Smashers", players: [], inviteCode: "teamcode1234" },
  } as Record<string, { id: string; version: number }>;

  beforeAll(async () => {
    t = await freshDb("20270102000000_usernames.sql");
    await t.asOwner(async () => {
      await t.db.query("insert into auth.users (email, phone) values (null, '919876543210'), ($1, null)", [ARJUN]);
      for (const [collection, doc] of Object.entries(old)) {
        await t.db.query("insert into public.documents (collection, id, data, version) values ($1, $2, $3, $4)", [collection, doc.id, JSON.stringify(doc), doc.version]);
      }
      await t.db.query("insert into public.player_contacts (player_id, contact, added_by) values ('p1', $1, $2)", [MEERA, RIYA]);
      await t.db.query("insert into public.registrations (id, meet_id, event_id, captain, data) values ('r1', 's1', 'x', $1, $2)", [ARJUN, JSON.stringify({ id: "r1", captain: ARJUN, contact: "Coach 99999 88888", teamName: "Aces" })]);
      await t.db.query("insert into public.report_settings (identity, email) values ($1, 'reports@example.com')", [MEERA]);
    });
    await t.migrate("20270102000000_usernames.sql");
  }, 120_000);
  afterAll(async () => { await t?.close(); });

  const read = async (collection: string) => {
    await t.signIn(null);
    return (await t.db.query<{ data: Record<string, never>; version: number }>("select data, version from public.documents where collection = $1", [collection])).rows[0];
  };

  it("leaves no number, email or private detail in any of them", async () => {
    for (const collection of Object.keys(old)) {
      const text = JSON.stringify({ ...(await read(collection)).data, registration: undefined });
      expect(text, collection).not.toMatch(anyContact);
      expect(text, collection).not.toMatch(/contactHints|birthYear|inviteCode|scorerCode|"contact"/);
    }
  });

  it("gives one person one id everywhere, and everybody keeps their part", async () => {
    const riya = await t.person(RIYA);
    const arjun = await t.person(ARJUN);
    const meera = await t.person(MEERA);
    const m = (await read("matches")).data as never as typeof old.matches & Record<string, never>;
    expect(m).toMatchObject({
      organiser: riya, activeScorer: arjun,
      scorers: [{ user: arjun, addedBy: riya, addedAt: "2026-01-01" }],
      events: [{ id: "e1", createdBy: riya }, { id: "e2", createdBy: arjun, undoneBy: riya }],
      history: [{ summary: `${riya} gave scoring access to ${arjun}` }],
      ruleChanges: [{ by: riya }], tieBreak: { by: arjun, how: "Toss" }, takeoverRequest: { from: meera, to: arjun },
    });
    expect((await read("cricket")).data).toMatchObject({ scorers: [arjun], sides: { A: { players: [{ name: "Asha", cardId: "p1" }] } } });
    expect((await read("meets")).data).toMatchObject({ events: [{ admins: [arjun, meera] }] });
  });

  it("leaves what an organiser chose to publish, and every version, as they were", async () => {
    expect((await read("meets")).data).toMatchObject({ registration: { info: "Write to sports@school.in or +919111111111" } });
    expect((await read("matches")).data).toMatchObject({ title: "Call 98765 43210 for entry" });
    for (const [collection, doc] of Object.entries(old)) expect((await read(collection)).version, collection).toBe(doc.version);
  });

  it("lets everybody carry on with what was theirs", async () => {
    await t.signIn(RIYA);
    const score = await t.db.query("update public.documents set version = version + 1 where collection = 'matches' returning id");
    expect(score.rows).toHaveLength(1);
    await t.signIn(ARJUN);
    const volunteer = await t.db.query("update public.documents set version = version + 1 where collection = 'matches' returning id");
    expect(volunteer.rows).toHaveLength(1);
    await t.signIn(MEERA);
    expect((await t.db.query<{ owns_player: boolean }>("select public.owns_player('p1')")).rows[0].owns_player).toBe(true);
    const stranger = await t.db.query("update public.documents set version = version + 1 where collection = 'matches' returning id");
    expect(stranger.rows).toHaveLength(0);
  });

  it("keeps the year of birth for the player and whoever made the card, and nobody else", async () => {
    const years = async (who: string | null) => {
      await t.signIn(who);
      return (await t.db.query<{ birth_year: number }>("select birth_year from public.player_details")).rows.map((r) => r.birth_year);
    };
    expect(await years(MEERA)).toEqual([2011]);
    expect(await years(RIYA)).toEqual([2011]);
    expect(await years(ARJUN)).toEqual([]);
    expect(await years(null)).toEqual([]);
  });

  it("names whoever already has a player card, from the card", async () => {
    const meera = await t.person(MEERA);
    const arjun = await t.person(ARJUN);
    await t.signIn(null);
    const rows = (await t.db.query<{ person: string; full_name: string | null }>("select person, full_name from public.names_of($1)", [[meera, arjun]])).rows;
    expect(new Map(rows.map((r) => [r.person, r.full_name]))).toEqual(new Map([[meera, "Asha"], [arjun, null]]));
  });

  it("keeps the captain reachable for the organiser, in the private request", async () => {
    const arjun = await t.person(ARJUN);
    await t.signIn(RIYA);
    const r = await t.db.query<{ captain: string; data: { captain: string; contact: string } }>("select captain, data from public.registrations");
    expect(r.rows[0]).toMatchObject({ captain: arjun, data: { captain: arjun, contact: `${ARJUN} · Coach 99999 88888` } });
    await t.signIn(MEERA);
    await t.db.query("select * from public.ensure_me()");
  });

  it("keeps old team links working, with the code out of sight", async () => {
    await t.signIn(MEERA);
    await t.db.query("select public.join_team('t1', 'teamcode1234', 'p1', 'Asha')");
    expect(JSON.stringify((await read("teams")).data)).toContain("Asha");
    await expect((async () => { await t.signIn(MEERA); return t.db.query("select public.join_team('t1', 'wrong', 'p1', 'Asha')"); })()).rejects.toThrow(/no longer valid/);
    await t.signIn(MEERA);
    expect((await t.db.query("select * from public.scorer_links")).rows).toEqual([]);
  });

  it("still finds who wants the monthly email", async () => {
    await t.asOwner(async () => {
      const r = await t.db.query<{ card_ids: string[] }>("select * from public.report_recipients((select value from private.app_config where key = 'report_secret'))");
      expect(r.rows[0].card_ids).toEqual(["p1"]);
    });
  });
});

describe("a record that would publish a contact", () => {
  let t: TestDb;
  let me: string;
  beforeAll(async () => { t = await freshDb(); me = await t.person(RIYA); }, 120_000);
  afterAll(async () => { await t?.close(); });
  const save = (data: object) => t.db.query("insert into public.documents (collection, id, data) values ('matches', $1, $2)", [Math.random().toString(36), JSON.stringify({ organiser: me, ...data })]);

  it.each([
    ["a scorer's email", { scorers: [me, ARJUN] }],
    ["a scorer's number", { scorers: [{ user: MEERA, addedBy: me }] }],
    ["who scored a point", { events: [{ createdBy: RIYA }] }],
    ["an admin's number", { events: [{ admins: [me, MEERA] }] }],
    ["the change log", { history: [{ by: me, summary: `${RIYA} took over scoring` }] }],
    ["a player's number", { sides: { A: { players: [{ name: "Asha", contact: MEERA }] } } }],
    ["a year of birth", { birthYear: 2011 }],
    ["a team code", { inviteCode: "abcdefghijkl" }],
  ])("is refused: %s", async (_, data) => {
    await t.signIn(RIYA);
    await expect(save(data)).rejects.toThrow(/private detail/);
  });

  it("is not confused with what people write on purpose, or with ordinary names", async () => {
    await t.signIn(RIYA);
    await expect(save({ registration: { info: "sports@school.in" }, venue: "Ground by @park", title: "Call +919876543210", scorers: [me], toss: { by: "A" }, sides: { A: { name: "Team@Patna" } } })).resolves.toBeTruthy();
  });
});
