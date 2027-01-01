/**
 * Scoring links. See 20270101020000_scorer_links.sql.
 *
 * Two things have to hold at once: a volunteer with the link gets in, and nobody can find the link out.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { freshDb, type TestDb } from "./pglite";

const ORGANISER = "+919876543210";
const VOLUNTEER = "+919000000001";
const STRANGER = "+919000000099";
const CODE = "k7mwq2x9abcdefgh";

let t: TestDb;
/** What records call each of them. The numbers above are only ever used to sign in. */
const id: Record<string, string> = {};
beforeAll(async () => {
  t = await freshDb();
  for (const who of [ORGANISER, VOLUNTEER, STRANGER]) id[who] = await t.person(who);
}, 120_000);
afterAll(async () => { await t?.close(); });

const add = async (collection: string, extra: object = {}) => {
  await t.signIn(ORGANISER);
  await t.db.query("insert into public.documents (collection, id, data, version) values ($1, 'm1', $2, 3)", [
    collection,
    JSON.stringify({ id: "m1", version: 3, organiser: id[ORGANISER], scorers: [], status: "live", ...extra }),
  ]);
  await t.db.query("insert into public.scorer_links (collection, doc_id, code, created_by) values ($1, 'm1', $2, $3)", [collection, CODE, id[ORGANISER]]);
};
const join = (collection: string, code = CODE, id = "m1") =>
  t.db.query<{ join_scoring: number }>("select public.join_scoring($1, $2, $3)", [collection, id, code]);
const read = async (collection: string) =>
  (await t.db.query<{ data: { scorers: unknown[]; version: number }; version: number }>("select data, version from public.documents where collection = $1", [collection])).rows[0];

beforeEach(async () => {
  await t.asOwner(async () => {
    await t.db.exec("delete from public.documents; delete from public.scorer_links;");
  });
});

describe("joining", () => {
  it.each(["matches", "kabaddi", "khokho", "football"])("lets a volunteer into a %s match, who can then score it", async (collection) => {
    await add(collection);
    await t.signIn(VOLUNTEER);
    await join(collection);
    const row = await read(collection);
    expect(row.version).toBe(4);
    expect(row.data.version).toBe(4);
    expect(row.data.scorers).toEqual([expect.objectContaining({ user: id[VOLUNTEER], addedBy: id[ORGANISER] })]);
    const wrote = await t.db.query("update public.documents set version = 5 where collection = $1 returning id", [collection]);
    expect(wrote.rows).toHaveLength(1);
  });

  it.each(["cricket", "athletics"])("keeps the plain list %s uses", async (collection) => {
    await add(collection);
    await t.signIn(VOLUNTEER);
    await join(collection);
    expect((await read(collection)).data.scorers).toEqual([id[VOLUNTEER]]);
  });

  it("does nothing the second time, or for the organiser", async () => {
    await add("matches");
    await join("matches");
    await t.signIn(VOLUNTEER);
    await join("matches");
    await join("matches");
    const row = await read("matches");
    expect([row.version, row.data.scorers.length]).toEqual([4, 1]);
  });

  it("refuses a wrong code, a match that does not exist, and a match with no link, all in the same words", async () => {
    await add("matches");
    await t.signIn(VOLUNTEER);
    await expect(join("matches", "wrongwrongwrong1")).rejects.toThrow(/no longer valid/);
    await expect(join("matches", CODE, "nothere")).rejects.toThrow(/no longer valid/);
    await expect(join("football")).rejects.toThrow(/no longer valid/);
  });

  it("refuses a closed match, somebody signed out, and anything that is not a match", async () => {
    await add("matches", { status: "closed" });
    await t.signIn(VOLUNTEER);
    await expect(join("matches")).rejects.toThrow(/closed/);
    await expect(join("tournaments")).rejects.toThrow(/Only a match/);
    await t.signIn(null);
    await expect(join("matches")).rejects.toThrow();
  });

  it("stops working when the organiser makes a new link", async () => {
    await add("matches");
    await t.db.query("update public.scorer_links set code = 'anothercodealtogether'");
    await t.signIn(VOLUNTEER);
    await expect(join("matches")).rejects.toThrow(/no longer valid/);
  });
});

describe("the code", () => {
  const codes = async () => (await t.db.query("select code from public.scorer_links")).rows.length;

  it("can be read by whoever runs the match, and by nobody else", async () => {
    await add("matches");
    expect(await codes()).toBe(1);
    await t.signIn(STRANGER);
    expect(await codes()).toBe(0);
    await t.signIn(null);
    await expect(codes().then((n) => { if (n === 0) throw new Error("hidden"); })).rejects.toThrow();
  });

  it("cannot be set by a stranger, who could otherwise let themselves in", async () => {
    await add("matches");
    await t.signIn(STRANGER);
    const changed = await t.db.query("update public.scorer_links set code = 'mycodemycodemycode' returning code");
    expect(changed.rows).toHaveLength(0);
    await t.asOwner(async () => { await t.db.exec("delete from public.scorer_links"); });
    await t.signIn(STRANGER);
    await expect(
      t.db.query("insert into public.scorer_links (collection, doc_id, code, created_by) values ('matches', 'm1', 'mycodemycodemycode', $1)", [id[STRANGER]]),
    ).rejects.toThrow(/row-level security/);
  });

  it("goes when the match does", async () => {
    await add("matches");
    await t.db.query("delete from public.documents");
    await t.asOwner(async () => expect(await codes()).toBe(0));
  });
});
