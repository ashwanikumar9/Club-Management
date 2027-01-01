/**
 * Usernames in public, numbers in private. See 20270102000000_usernames.sql.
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

  const rename = (to: string) => t.db.query<{ set_username: string }>("select public.set_username($1)", [to]);
  const find = async (key: string) => (await t.db.query<{ find_person: string }>("select public.find_person($1)", [key])).rows[0].find_person;

  it("has an id and a first username that say nothing about them", async () => {
    await t.signIn(RIYA);
    const r = await t.db.query<{ person: string; handle: string; picked: boolean }>("select * from public.ensure_me()");
    expect(r.rows[0].person).toMatch(/^u_[0-9a-f]{12}$/);
    expect(r.rows[0].handle).toMatch(/^player_[a-z]{6}$/);
    expect(r.rows[0].picked).toBe(false);
    const again = await t.db.query("select * from public.ensure_me()");
    expect(again.rows).toEqual(r.rows);
  });

  it("is who the rules mean by 'me'", async () => {
    const id = await t.person(RIYA);
    expect((await t.db.query<{ my_identity: string }>("select public.my_identity()")).rows[0].my_identity).toBe(id);
  });

  it("can choose a username, in any case and with or without the @, and change it later", async () => {
    await t.person(RIYA);
    expect((await rename(" @Riya.Sharma ")).rows[0].set_username).toBe("riya.sharma");
    expect((await t.db.query<{ picked: boolean }>("select picked from public.ensure_me()")).rows[0].picked).toBe(true);
    await rename("riya");
    await t.signIn(null);
    expect((await t.db.query("select username from public.profiles")).rows).toContainEqual({ username: "riya" });
  });

  it.each([
    ["ab", /3 to 20/],
    ["riya sharma", /3 to 20/],
    ["riya<script>", /3 to 20/],
    ["12345", /one letter/],
    ["riya9876543210", /phone number/],
    ["r98765k43210", /phone number/],
    ["admin", /reserved/],
    ["", /3 to 20/],
  ])("cannot be called %s", async (name, why) => {
    await t.person(RIYA);
    await expect(rename(name)).rejects.toThrow(why);
  });

  it("cannot take somebody else's name, nor one just given up", async () => {
    await t.person(ARJUN);
    await expect(rename("riya")).rejects.toThrow(/taken/);
    await expect(rename("RIYA")).rejects.toThrow(/taken/);
    await expect(rename("riya.sharma")).rejects.toThrow(/taken/);
    await t.person(RIYA);
    await rename("riya.sharma");
    await rename("riya");
  });

  it("can be found by username, number or email, and only an id comes back", async () => {
    const riya = await t.person(RIYA);
    await t.person(ARJUN);
    for (const key of ["@riya", "@RIYA", RIYA]) expect(await find(key)).toBe(riya);
    await expect(find("@nobody")).rejects.toThrow(/Nobody has the username/);
    await expect(find("riya")).rejects.toThrow(/Enter a username/);
  });

  it("can be given access before they have ever signed in", async () => {
    await t.person(RIYA);
    const waiting = await find(MEERA);
    expect(await t.person(MEERA)).toBe(waiting);
  });

  it("has no username until they arrive, and nobody can tell who it is", async () => {
    await t.person(RIYA);
    const waiting = await find("+919000000555");
    const r = await t.db.query("select * from public.profiles where id = $1", [waiting]);
    expect(r.rows).toEqual([]);
  });
});

describe("nobody can get from a username to a number", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await freshDb();
    await t.person(RIYA);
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
      "select contact from private.people where id = (select id from public.profiles limit 1)",
    ]) {
      await expect(t.db.query(sql), sql).rejects.toThrow(/permission denied/);
    }
    const rows = (await t.db.query("select * from public.profiles")).rows;
    expect(rows).toHaveLength(2);
    expect(JSON.stringify(rows)).not.toMatch(anyContact);
    await expect(t.db.query("update public.profiles set username = 'hacked'").then((r) => { if (!r.affectedRows) throw new Error("nothing changed"); })).rejects.toThrow();
  });

  it("signed out, cannot look anybody up, become anybody, or rename anybody", async () => {
    await t.signIn(null);
    for (const sql of [`select public.find_person('${RIYA}')`, "select * from public.ensure_me()", "select public.set_username('riya')"]) {
      await expect(t.db.query(sql), sql).rejects.toThrow(/permission denied/);
    }
  });

  it("cannot try numbers by the thousand", async () => {
    await t.person(ARJUN);
    for (let i = 0; i < 100; i++) await t.db.query("select public.find_person($1)", [`+9180000${String(i).padStart(5, "0")}`]);
    await expect(t.db.query("select public.find_person('+918000099999')")).rejects.toThrow(/one hour/);
    // Which player card a number belongs to is counted as well, and apart: a full squad list still goes in.
    expect((await t.db.query<{ find_player: string | null }>("select public.find_player('+918000099999')")).rows[0].find_player).toBeNull();
    await t.asOwner(async () => {
      await t.db.query("insert into private.lookups (person, kind) select id, 'player' from private.people, generate_series(1, 600) where contact = $1", [ARJUN]);
    });
    await t.signIn(ARJUN);
    await expect(t.db.query("select public.find_player('+918000099999')")).rejects.toThrow(/one hour/);
    // Usernames are public, so those are not rationed.
    await expect(t.db.query("select public.find_person('@nobody')")).rejects.toThrow(/Nobody/);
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
