/**
 * What the database refuses whatever the app sends. See 20270101010000_guard_documents.sql.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { freshDb, type TestDb } from "./pglite";

const ORGANISER = "+919876543210";
const SCORER = "+919000000001";

let t: TestDb;
/** What records call each of them. The numbers above are only ever used to sign in. */
const id: Record<string, string> = {};
beforeAll(async () => {
  t = await freshDb();
  for (const who of [ORGANISER, SCORER]) id[who] = await t.person(who);
}, 120_000);
afterAll(async () => { await t?.close(); });

const doc = (extra: object = {}) => ({ id: "m1", organiser: id[ORGANISER], scorers: [{ user: id[SCORER] }], status: "live", points: [1], ...extra });
const write = (data: object, version: number) =>
  t.db.query("update public.documents set data = $1, version = $2 where id = 'm1' returning id", [JSON.stringify(data), version]);
const upsert = (data: object, version: number) =>
  t.db.query(
    `insert into public.documents (collection, id, data, version) values ('matches', 'm1', $1, $2)
     on conflict (collection, id) do update set data = excluded.data, version = excluded.version`,
    [JSON.stringify(data), version],
  );

beforeEach(async () => {
  await t.asOwner(async () => {
    await t.db.exec("delete from public.documents");
  });
  await t.signIn(ORGANISER);
  await t.db.query("insert into public.documents (collection, id, data, version) values ('matches', 'm1', $1, 5)", [JSON.stringify(doc())]);
});

describe("who a match belongs to", () => {
  it("cannot be changed by a scorer, who could then remove everybody else and delete it", async () => {
    await t.signIn(SCORER);
    await expect(write(doc({ organiser: id[SCORER] }), 6)).rejects.toThrow(/organiser/);
  });

  it("cannot be changed by the organiser either", async () => {
    await expect(write(doc({ organiser: id[SCORER] }), 6)).rejects.toThrow(/organiser/);
  });

  it("does not get in the way of ordinary scoring", async () => {
    await t.signIn(SCORER);
    expect((await write(doc({ points: [1, 2] }), 6)).rows).toHaveLength(1);
  });
});

describe("an old copy", () => {
  it("cannot be put back over a newer one", async () => {
    await expect(upsert(doc({ points: [] }), 3)).rejects.toThrow(/another device/);
  });

  it("cannot replace a different document at the same version", async () => {
    await expect(upsert(doc({ points: [9] }), 5)).rejects.toThrow(/another device/);
  });

  it("may be sent twice, which is what a retry after a lost reply does", async () => {
    await upsert(doc({ points: [1, 2] }), 6);
    await upsert(doc({ points: [1, 2] }), 6);
    const r = await t.db.query<{ version: number }>("select version from public.documents where id = 'm1'");
    expect(r.rows[0].version).toBe(6);
  });
});

describe("the time of a change", () => {
  it("is the database's, not the phone's", async () => {
    await t.db.query("update public.documents set version = 6, updated_at = '2001-01-01' where id = 'm1'");
    const r = await t.db.query<{ recent: boolean }>("select updated_at > now() - interval '1 hour' as recent from public.documents where id = 'm1'");
    expect(r.rows[0].recent).toBe(true);
  });
});

describe("the guard itself", () => {
  it("cannot be called by hand", async () => {
    await expect(t.db.query("select public.guard_document()")).rejects.toThrow();
  });
});

describe("a match closing by itself", () => {
  const closed = () => doc({ status: "closed", autoClosed: true });
  const lastTouched = (ago: string) =>
    t.asOwner(async () => {
      await t.db.exec("alter table public.documents disable trigger guard_document");
      await t.db.query("update public.documents set updated_at = now() - $1::interval", [ago]);
      await t.db.exec("alter table public.documents enable trigger guard_document");
    });

  it("is refused while somebody is still scoring, whatever the phone that asks thinks the time is", async () => {
    await expect(write(closed(), 6)).rejects.toThrow(/less than an hour ago/);
    await lastTouched("45 minutes");
    await t.signIn(ORGANISER);
    await expect(write(closed(), 6)).rejects.toThrow(/less than an hour ago/);
  });

  it("is accepted once it has been quiet for an hour, from anybody who may score it", async () => {
    await lastTouched("1 hour");
    await t.signIn(SCORER);
    expect((await write(closed(), 6)).rows).toHaveLength(1);
  });

  it("does not stop a person closing one, or opening and correcting it afterwards", async () => {
    expect((await write(doc({ status: "closed" }), 6)).rows).toHaveLength(1);
    await lastTouched("2 hours");
    await t.signIn(ORGANISER);
    await write(closed(), 7);
    expect((await write(doc({ status: "closed", autoClosed: true, points: [1, 2] }), 8)).rows).toHaveLength(1);
    expect((await write(doc(), 9)).rows).toHaveLength(1);
  });
});
