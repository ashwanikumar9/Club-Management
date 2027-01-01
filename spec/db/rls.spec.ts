/**
 * Row level security on the documents table (requirement A10).
 *
 * These are the rules that decide who may change a live match, and nothing in the app's 125 unit tests
 * touches them. They run against real Postgres with the policies as written.
 *
 * What this cannot prove: that Supabase's own `auth.jwt()` produces the claims these policies expect.
 * `auth.jwt()` is stubbed here. Only the live project can confirm the claim shape.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { freshDb, type TestDb } from "./pglite";

const ORGANISER = "+919876543210";
const SCORER = "+919000000001";
const STRANGER = "+919000000099";

let t: TestDb;
/** What records call each of them. The numbers above are only ever used to sign in. */
const ids: Record<string, string> = {};
beforeAll(async () => {
  t = await freshDb();
  for (const who of [ORGANISER, SCORER, STRANGER]) ids[who] = await t.person(who);
}, 120_000);
afterAll(async () => { await t?.close(); });

const doc = (id: string) => ({
  id,
  organiser: ids[ORGANISER],
  scorers: [{ user: ids[SCORER], addedBy: ids[ORGANISER], addedAt: "2026-01-01T00:00:00.000Z" }],
  status: "live",
  version: 0,
});

beforeEach(async () => {
  await t.asOwner(async () => {
    await t.db.exec("delete from public.documents");
  });
});

async function insertAs(identity: string, id: string) {
  await t.signIn(identity);
  return t.db.query("insert into public.documents (collection, id, data) values ('matches', $1, $2)", [
    id,
    JSON.stringify(doc(id)),
  ]);
}

describe("reading", () => {
  it("lets a signed-out spectator read any match", async () => {
    await insertAs(ORGANISER, "m1");
    await t.signIn(null);
    const r = await t.db.query("select id from public.documents");
    expect(r.rows).toHaveLength(1);
  });
});

describe("creating", () => {
  it("lets the organiser create their own match", async () => {
    await expect(insertAs(ORGANISER, "m1")).resolves.toBeTruthy();
  });

  it("lets a listed scorer create it", async () => {
    await expect(insertAs(SCORER, "m2")).resolves.toBeTruthy();
  });

  it("refuses someone who is neither organiser nor scorer", async () => {
    await expect(insertAs(STRANGER, "m3")).rejects.toThrow();
  });

  it("refuses a signed-out visitor", async () => {
    await t.signIn(null);
    await expect(
      t.db.query("insert into public.documents (collection, id, data) values ('matches', 'm4', $1)", [
        JSON.stringify(doc("m4")),
      ]),
    ).rejects.toThrow();
  });

  it("refuses a document that names someone else as organiser", async () => {
    await t.signIn(STRANGER);
    const forged = { ...doc("m5"), organiser: ids[ORGANISER] };
    await expect(
      t.db.query("insert into public.documents (collection, id, data) values ('matches', 'm5', $1)", [
        JSON.stringify(forged),
      ]),
    ).rejects.toThrow();
  });
});

describe("updating", () => {
  it("lets the organiser update", async () => {
    await insertAs(ORGANISER, "m1");
    const r = await t.db.query("update public.documents set version = 1 where id = 'm1' returning id");
    expect(r.rows).toHaveLength(1);
  });

  it("lets a listed scorer update", async () => {
    await insertAs(ORGANISER, "m1");
    await t.signIn(SCORER);
    const r = await t.db.query("update public.documents set version = 1 where id = 'm1' returning id");
    expect(r.rows).toHaveLength(1);
  });

  it("silently changes nothing for a stranger", async () => {
    await insertAs(ORGANISER, "m1");
    await t.signIn(STRANGER);
    const r = await t.db.query("update public.documents set version = 99 where id = 'm1' returning id");
    // An update blocked by a policy affects no rows rather than raising, which is why the app has to
    // check the returned row count and not merely the absence of an error.
    expect(r.rows).toHaveLength(0);
  });

  it("changes nothing for a signed-out visitor", async () => {
    await insertAs(ORGANISER, "m1");
    await t.signIn(null);
    const r = await t.db.query("update public.documents set version = 99 where id = 'm1' returning id");
    expect(r.rows).toHaveLength(0);
  });
});

describe("deleting", () => {
  it("lets the organiser delete", async () => {
    await insertAs(ORGANISER, "m1");
    const r = await t.db.query("delete from public.documents where id = 'm1' returning id");
    expect(r.rows).toHaveLength(1);
  });

  it("does not let a scorer delete", async () => {
    await insertAs(ORGANISER, "m1");
    await t.signIn(SCORER);
    const r = await t.db.query("delete from public.documents where id = 'm1' returning id");
    expect(r.rows).toHaveLength(0);
  });
});

describe("the read model is read-only to everyone", () => {
  it("can be read by a signed-out visitor", async () => {
    await t.signIn(null);
    await expect(t.db.query("select * from public.fact_match")).resolves.toBeTruthy();
  });

  it("cannot be written even by a signed-in person", async () => {
    await t.signIn(ORGANISER);
    await expect(
      t.db.query(
        "insert into public.fact_match (match_id, sport, format, status, organiser) values ('x','badminton','singles','closed',$1)",
        [ids[ORGANISER]],
      ),
    ).rejects.toThrow();
  });
});
