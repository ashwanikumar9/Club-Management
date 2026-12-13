/**
 * Loading rules for an export (requirement B7).
 *
 * The Supabase client is mocked, because what is being tested is the filtering, not the network: an
 * export must contain closed matches only, must honour a tournament filter, and must not be sunk by
 * one malformed document.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { closeMatch } from "../../src/lib/rally/mutations";
import { closedMatch, liveMatch, ORGANISER, score } from "../fixtures";

// The mock is collection-aware: the loader now reads both `matches` and `kabaddi`, and a mock that
// returned the same rows for every collection would silently double every count.
const rowsByCollection = vi.fn<(collection: string) => unknown>();
const rowsFromDb = vi.fn();

vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    from: () => ({
      select: () => ({
        eq: (_column: string, collection: string) => ({
          limit: () => rowsByCollection(collection),
        }),
      }),
    }),
  }),
}));

const { loadClosedMatchRows, exportsEnabled } = await import("../../src/lib/export/source");

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_test";
  rowsFromDb.mockReset();
  rowsByCollection.mockReset();
  // Unless a test says otherwise, only the rally collection has anything in it.
  rowsByCollection.mockImplementation((collection: string) =>
    collection === "matches" ? rowsFromDb() : { data: [], error: null },
  );
});

const row = (data: unknown, id = Math.random().toString(36).slice(2)) => ({ id, data });

describe("exportsEnabled", () => {
  it("is false without a configured database", () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    expect(exportsEnabled()).toBe(false);
  });

  it("is true once a url and key are present", () => {
    expect(exportsEnabled()).toBe(true);
  });
});

describe("loadClosedMatchRows", () => {
  it("returns projected rows for closed matches", async () => {
    rowsFromDb.mockResolvedValue({ data: [row(closedMatch())], error: null });
    const rows = await loadClosedMatchRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].match.status).toBe("closed");
  });

  it("skips a live match, whose rows would be stale before anyone read them", async () => {
    rowsFromDb.mockResolvedValue({ data: [row(score(liveMatch(), "A", 4)), row(closedMatch())], error: null });
    expect(await loadClosedMatchRows()).toHaveLength(1);
  });

  it("narrows to one tournament when asked", async () => {
    const inTournament = { ...closedMatch(), tournament: { id: "t1", fixtureId: "f1", label: "Final" } };
    rowsFromDb.mockResolvedValue({ data: [row(inTournament), row(closedMatch())], error: null });

    expect(await loadClosedMatchRows({ tournamentId: "t1" })).toHaveLength(1);
    expect(await loadClosedMatchRows({ tournamentId: "nope" })).toHaveLength(0);
  });

  it("skips a malformed document rather than failing the whole export", async () => {
    rowsFromDb.mockResolvedValue({
      data: [row({ status: "closed", events: "not an array" }), row(closedMatch())],
      error: null,
    });
    const rows = await loadClosedMatchRows();
    expect(rows).toHaveLength(1);
  });

  it("tolerates a null payload", async () => {
    rowsFromDb.mockResolvedValue({ data: null, error: null });
    expect(await loadClosedMatchRows()).toEqual([]);
  });

  it("raises when the database itself errors, rather than reporting an empty archive", async () => {
    rowsFromDb.mockResolvedValue({ data: null, error: { message: "permission denied" } });
    await expect(loadClosedMatchRows()).rejects.toThrow(/permission denied/);
  });

  it("includes a walkover, which is a real result with no points", async () => {
    rowsFromDb.mockResolvedValue({
      data: [row(closeMatch(liveMatch(), ORGANISER, { type: "walkover", winner: "A" }))],
      error: null,
    });
    const rows = await loadClosedMatchRows();
    expect(rows[0].match.outcomeType).toBe("walkover");
  });
});

describe("kabaddi in the export", () => {
  it("includes closed kabaddi matches alongside rally ones", async () => {
    const { KABADDI_RULES } = await import("../../src/lib/kabaddi/rules");
    const { closeKabaddiMatch, createKabaddiMatch, recordRaid, setFirstRaider, startKabaddiMatch } = await import(
      "../../src/lib/kabaddi/mutations"
    );
    let k = startKabaddiMatch(
      setFirstRaider(
        createKabaddiMatch({
          title: "",
          venue: "",
          livestreamUrl: "",
          rules: KABADDI_RULES,
          sides: { A: { name: "Patna", players: [] }, B: { name: "Bengal", players: [] } },
          organiser: ORGANISER,
        }),
        ORGANISER,
        "A",
      ),
      ORGANISER,
    );
    k = recordRaid(k, ORGANISER, { touches: 2 }).match;
    const kabaddi = closeKabaddiMatch(k, ORGANISER);

    rowsByCollection.mockImplementation((collection: string) =>
      collection === "matches"
        ? { data: [row(closedMatch())], error: null }
        : { data: [row(kabaddi)], error: null },
    );

    const rows = await loadClosedMatchRows();
    expect(rows).toHaveLength(2);
    expect(rows.map((r) => r.match.sport).sort()).toEqual(["badminton", "kabaddi"]);
  });
});
