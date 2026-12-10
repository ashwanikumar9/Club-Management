/**
 * Loading closed matches for an export, server side.
 *
 * Exports read the document store directly rather than going through `store.ts`, which is a client
 * module built around React subscriptions. The publishable key is enough: the documents table grants
 * SELECT to everyone, which is also why these routes are read-only and expose nothing private.
 */
import { createClient } from "@supabase/supabase-js";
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
export async function loadClosedMatchRows(options: LoadOptions = {}): Promise<LedgerRows[]> {
  const limit = Math.min(options.limit ?? 1000, 5000);
  const { data, error } = await client()
    .from("documents")
    .select("id,data")
    .eq("collection", "matches")
    .limit(limit);
  if (error) throw new Error(error.message);

  const rows: LedgerRows[] = [];
  for (const record of (data ?? []) as { id: string; data: Match }[]) {
    const match = record.data;
    if (match?.status !== "closed") continue;
    if (options.tournamentId && match.tournament?.id !== options.tournamentId) continue;
    try {
      rows.push(projectMatch(match));
    } catch {
      // One malformed document must not fail a whole export. Skipping it is better than returning
      // nothing, and the count in the envelope tells the reader how many rows they actually got.
    }
  }
  return rows;
}
