/**
 * The migrations apply cleanly to a real Postgres, and the read model has the shape the projection
 * writes into. Part of requirement A10.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { freshDb, type TestDb } from "./pglite";

let t: TestDb;
beforeAll(async () => { t = await freshDb(); }, 120_000);
afterAll(async () => { await t?.close(); });

const tables = async (): Promise<string[]> => {
  const r = await t.db.query<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema = 'public' order by 1",
  );
  return r.rows.map((x) => x.table_name);
};

describe("every migration applies to a real Postgres", () => {
  it("creates the document store and its companions", async () => {
    const names = await tables();
    expect(names).toContain("documents");
    expect(names).toContain("player_contacts");
    expect(names).toContain("registrations");
    expect(names).toContain("report_settings");
  });

  it("creates the read model", async () => {
    const names = await tables();
    expect(names).toEqual(
      expect.arrayContaining(["fact_match", "fact_match_side", "fact_point", "dim_player", "fact_match_player"]),
    );
  });

  it("enables row level security on every public table", async () => {
    const r = await t.db.query<{ relname: string; relrowsecurity: boolean }>(
      "select relname, relrowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r'",
    );
    const without = r.rows.filter((row) => !row.relrowsecurity).map((row) => row.relname);
    expect(without).toEqual([]);
  });
});

describe("the read model holds what the projection produces", () => {
  it("accepts a match, its sides, its points and its players", async () => {
    await t.db.exec(`
      insert into public.dim_player (card_id, name) values ('card-riya', 'Riya'), ('card-karan', 'Karan');
      insert into public.fact_match (match_id, sport, format, status, organiser, winner_side, sets_won_a, sets_won_b, tier)
        values ('m1', 'badminton', 'singles', 'closed', '+919876543210', 'A', 2, 0, 'official');
      insert into public.fact_match_side (match_id, side, name, card_ids, player_names, won, points_for, points_against, sets_won)
        values ('m1', 'A', 'Riya', '{card-riya}', '{Riya}', true, 42, 0, 2),
               ('m1', 'B', 'Karan', '{card-karan}', '{Karan}', false, 0, 42, 0);
      insert into public.fact_point (match_id, event_id, ordinal, set_index, side, points, score_a, score_b)
        values ('m1', 'e1', 1, 0, 'A', 1, 1, 0), ('m1', 'e2', 2, 0, 'A', 1, 2, 0);
      insert into public.fact_match_player (match_id, card_id, side)
        values ('m1', 'card-riya', 'A'), ('m1', 'card-karan', 'B');
    `);

    const r = await t.db.query<{ played: number; won: number }>(`
      select count(*)::int as played, count(*) filter (where s.won)::int as won
      from public.fact_match_player p
      join public.fact_match_side s on s.match_id = p.match_id and s.side = p.side
      where p.card_id = 'card-riya'
    `);
    expect(r.rows[0]).toEqual({ played: 1, won: 1 });
  });

  it("refuses a point whose match does not exist", async () => {
    await expect(
      t.db.exec(`insert into public.fact_point (match_id, event_id, ordinal, set_index, side, points, score_a, score_b)
                 values ('nope', 'e1', 1, 0, 'A', 1, 1, 0)`),
    ).rejects.toThrow();
  });

  it("refuses an invalid tier", async () => {
    await expect(
      t.db.exec(`insert into public.fact_match (match_id, sport, format, status, organiser, tier)
                 values ('m2', 'badminton', 'singles', 'closed', 'x', 'platinum')`),
    ).rejects.toThrow();
  });

  it("follows a merge chain to the surviving card", async () => {
    await t.db.exec(`
      insert into public.dim_player (card_id, name) values ('card-dupe', 'Riya S');
      update public.dim_player set merged_into = 'card-riya' where card_id = 'card-dupe';
    `);
    const r = await t.db.query<{ canonical_card: string }>("select public.canonical_card('card-dupe')");
    expect(r.rows[0].canonical_card).toBe("card-riya");
  });
});
