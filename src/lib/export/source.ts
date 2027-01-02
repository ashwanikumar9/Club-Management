/**
 * Loading closed matches for an export, server side.
 *
 * Exports read the document store directly rather than going through `store.ts`, which is a client
 * module built around React subscriptions. The publishable key is enough: the documents table grants
 * SELECT to everyone, which is also why these routes are read-only and expose nothing private.
 */
import { createClient } from "@supabase/supabase-js";
import { projectKabaddiMatch } from "../ledger/kabaddi-projection";
import type { KabaddiMatch } from "../kabaddi/types";
import { projectKhoKhoMatch } from "../ledger/khokho-projection";
import type { KhoKhoMatch } from "../khokho/types";
import { projectFootballMatch } from "../ledger/football-projection";
import type { FootballMatch } from "../football/types";
import { projectCricketMatch } from "../ledger/cricket-projection";
import type { CricketMatch } from "../cricket/types";
import { settledRow, type PlayedCollection } from "../match/autoclose";
import { projectMatch, type LedgerRows } from "../ledger/projection";
import type { Match } from "../rally/types";

export const exportsEnabled = (): boolean =>
  !!process.env.NEXT_PUBLIC_SUPABASE_URL &&
  !!(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

function client() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)!;
  return createClient(url, key, { auth: { persistSession: false } });
}

export interface LoadOptions {
  tournamentId?: string | null;
  limit?: number;
}

/** Closed matches only: a live match's rows would be wrong by the time anyone read the file. */
async function load<T>(collection: PlayedCollection, limit: number): Promise<T[]> {
  const { data, error } = await client().from("documents").select("id,data,updated_at").eq("collection", collection).limit(limit);
  if (error) throw new Error(error.message);
  // One that should have closed by itself is closed here too, though nobody has opened the app to write it down.
  return ((data ?? []) as { id: string; data: T; updated_at: string }[]).map((r) => settledRow(collection, r));
}

export async function loadClosedMatchRows(options: LoadOptions = {}): Promise<LedgerRows[]> {
  const limit = Math.min(options.limit ?? 1000, 5000);
  const rows: LedgerRows[] = [];

  // One malformed document must not fail a whole export. Skipping it beats returning nothing, and
  // the count in the envelope tells the reader how many rows they actually got.
  const add = <T extends { status?: string }>(items: T[], project: (item: T) => LedgerRows, keep: (item: T) => boolean) => {
    for (const item of items) {
      if (item?.status !== "closed" || !keep(item)) continue;
      try {
        rows.push(project(item));
      } catch {
        // Skipped, as above.
      }
    }
  };

  add(await load<Match>("matches", limit), projectMatch, (m) => !options.tournamentId || m.tournament?.id === options.tournamentId);
  // Kabaddi and kho-kho project into the same rows, so an export never has to separate the families.
  // Both carry their tournament, so a tournament-scoped export filters them the same way it filters
  // rally matches rather than dropping them, which it used to do.
  add(
    await load<KabaddiMatch>("kabaddi", limit),
    projectKabaddiMatch,
    (m) => !options.tournamentId || m.tournament?.id === options.tournamentId,
  );
  add(
    await load<KhoKhoMatch>("khokho", limit),
    projectKhoKhoMatch,
    (m) => !options.tournamentId || m.tournament?.id === options.tournamentId,
  );
  add(
    await load<FootballMatch>("football", limit),
    projectFootballMatch,
    (m) => !options.tournamentId || m.tournament?.id === options.tournamentId,
  );
  add(
    await load<CricketMatch>("cricket", limit),
    projectCricketMatch,
    (m) => !options.tournamentId || m.tournament?.id === options.tournamentId,
  );

  return rows;
}
