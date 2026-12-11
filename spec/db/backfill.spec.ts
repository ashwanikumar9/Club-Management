/**
 * The backfill writes the archive into the read model, and writing it twice changes nothing
 * (requirement B2). Run against real Postgres so the SQL itself is tested, not a mock of it.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { backfill, statementsFor } from "../../src/lib/ledger/backfill";
import { projectMatch } from "../../src/lib/ledger/projection";
import { closeMatch } from "../../src/lib/rally/mutations";
import { closedMatch, liveMatch, ORGANISER } from "../fixtures";
import { freshDb, type TestDb } from "./pglite";

let t: TestDb;
beforeAll(async () => { t = await freshDb(); }, 120_000);
afterAll(async () => { await t?.close(); });

const run = (rows: ReturnType<typeof projectMatch>[], tier?: "official" | "club" | "casual") =>
  backfill(rows, (s) => t.db.query(s.text, s.values as never[]), tier ? { tier } : {});

const count = async (table: string) => {
  const r = await t.db.query<{ n: number }>(`select count(*)::int as n from public.${table}`);
  return r.rows[0].n;
};

beforeEach(async () => {
  await t.asOwner(async () => {
    await t.db.exec(`
      delete from public.fact_point;
      delete from public.fact_match_player;
      delete from public.fact_match_side;
      delete from public.fact_match;
      delete from public.dim_player;
    `);
  });
});

describe("writing the archive", () => {
  it("writes a match, its sides and its points", async () => {
    const result = await run([projectMatch(closedMatch())]);
    expect(result).toMatchObject({ matches: 1, points: 42 });
    expect(await count("fact_match")).toBe(1);
    expect(await count("fact_match_side")).toBe(2);
    expect(await count("fact_point")).toBe(42);
  });

  it("writes player rows for carded players", async () => {
    await run([projectMatch(closedMatch({ sideA: { name: "Riya", cardId: "card-riya" }, sideB: { name: "Karan", cardId: "card-karan" } }))]);
    expect(await count("dim_player")).toBe(2);
    expect(await count("fact_match_player")).toBe(2);
  });

  it("records the tier the caller decided, not one the document claimed", async () => {
    await run([projectMatch(closedMatch())], "official");
    const r = await t.db.query<{ tier: string }>("select tier from public.fact_match");
    expect(r.rows[0].tier).toBe("official");
  });
});

describe("re-running it", () => {
  it("is idempotent: twice leaves the same rows as once", async () => {
    const rows = [projectMatch(closedMatch())];
    await run(rows);
    const first = { m: await count("fact_match"), s: await count("fact_match_side"), p: await count("fact_point") };
    await run(rows);
    expect({ m: await count("fact_match"), s: await count("fact_match_side"), p: await count("fact_point") }).toEqual(first);
  });

  it("drops points that a correction removed, rather than leaving them behind", async () => {
    const match = closedMatch();
    await run([projectMatch(match)]);
    expect(await count("fact_point")).toBe(42);

    // Re-project the same match with one point deleted, as an organiser's correction would.
    const { deletePoint } = await import("../../src/lib/rally/mutations");
    const corrected = deletePoint(match, ORGANISER, match.events[3].id);
    await run([projectMatch(corrected)]);
    expect(await count("fact_point")).toBe(41);
  });

  it("updates the match row in place rather than duplicating it", async () => {
    const match = closedMatch();
    await run([projectMatch(match)]);
    await run([projectMatch({ ...match, title: "Renamed" })]);
    const r = await t.db.query<{ title: string }>("select title from public.fact_match");
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].title).toBe("Renamed");
  });
});

describe("edge cases", () => {
  it("writes a walkover with no points", async () => {
    await run([projectMatch(closeMatch(liveMatch(), ORGANISER, { type: "walkover", winner: "A" }))]);
    expect(await count("fact_match")).toBe(1);
    expect(await count("fact_point")).toBe(0);
  });

  it("produces statements in an order that satisfies the foreign keys", () => {
    const statements = statementsFor(projectMatch(closedMatch()));
    expect(statements[0].text).toContain("insert into public.fact_match ");
  });
});
