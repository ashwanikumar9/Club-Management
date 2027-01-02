"use client";

import { createClient, type RealtimeChannel, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase connection. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY (or ..._PUBLISHABLE_KEY) to share data live
 * between devices; without them the app runs in prototype mode on browser storage.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
// Supabase's Vercel integration names the public key NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY; both work.
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

export const remoteEnabled = !!url && !!key;

let client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (!remoteEnabled) throw new Error("Supabase is not configured.");
  client ??= createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true } });
  return client;
}

/**
 * A database failure as a real Error.
 *
 * The client reports a request that never got through as a plain object holding the text of the original
 * error. Thrown as it was, nothing recognised it: it was not retried, and the scorer was told
 * "Couldn't save: [object Object]".
 */
export function asError(failure: unknown): Error {
  if (failure instanceof Error) return failure;
  const { message, code } = (failure ?? {}) as { message?: string; code?: string };
  const error = new Error(message || "The database did not answer");
  if (code) error.name = code;
  return error;
}

export type CollectionName = "matches" | "tournaments" | "ties" | "players" | "meets" | "teams" | "kabaddi" | "khokho" | "football" | "cricket" | "athletics";

export interface Row<T> {
  collection: CollectionName;
  id: string;
  data: T;
  version: number;
  /** When the database last saw it change, by its own clock. */
  updated_at?: string;
}

export async function loadCollection<T>(collection: CollectionName): Promise<Row<T>[]> {
  const rows: Row<T>[] = [];
  const page = 1000;
  for (let from = 0; ; from += page) {
    const { data, error } = await supabase()
      .from("documents")
      .select("collection,id,data,version,updated_at")
      .eq("collection", collection)
      .range(from, from + page - 1);
    if (error) throw asError(error);
    rows.push(...(data as Row<T>[]));
    if (!data || data.length < page) return rows;
  }
}

export async function fetchRow<T>(collection: CollectionName, id: string): Promise<Row<T> | null> {
  const { data, error } = await supabase()
    .from("documents")
    .select("collection,id,data,version,updated_at")
    .eq("collection", collection)
    .eq("id", id)
    .maybeSingle();
  if (error) throw asError(error);
  return (data as Row<T>) ?? null;
}

export async function insertRows<T>(collection: CollectionName, items: { id: string; version: number; data: T }[]) {
  if (items.length === 0) return;
  const { error } = await supabase()
    .from("documents")
    .upsert(items.map((i) => ({ collection, id: i.id, data: i.data, version: i.version, updated_at: new Date().toISOString() })));
  if (error) throw asError(error);
}

/** Writes `data` only if the stored version is still `expected`. Returns false when it was stale (or not allowed). */
export async function updateRow<T>(collection: CollectionName, id: string, expected: number, data: T, version: number): Promise<boolean> {
  const { data: updated, error } = await supabase()
    .from("documents")
    .update({ data, version, updated_at: new Date().toISOString() })
    .eq("collection", collection)
    .eq("id", id)
    .eq("version", expected)
    .select("id");
  if (error) throw asError(error);
  return (updated ?? []).length > 0;
}

export async function deleteRow(collection: CollectionName, id: string) {
  const { error } = await supabase().from("documents").delete().eq("collection", collection).eq("id", id);
  if (error) throw asError(error);
}

export interface ContactRowData {
  playerId: string;
  contact: string;
  addedBy: string;
}

/** Player contacts this person may see: the ones they added and their own. */
export async function loadContacts(): Promise<ContactRowData[]> {
  const { data, error } = await supabase().from("player_contacts").select("player_id,contact,added_by");
  if (error) throw asError(error);
  return (data ?? []).map((r) => ({ playerId: r.player_id as string, contact: r.contact as string, addedBy: r.added_by as string }));
}

export async function insertContacts(rows: ContactRowData[]) {
  if (rows.length === 0) return;
  const { error } = await supabase()
    .from("player_contacts")
    .insert(rows.map((r) => ({ player_id: r.playerId, contact: r.contact, added_by: r.addedBy })));
  if (error) throw asError(error);
}

/** Team registrations this person may see (their own, and those of events they manage). */
export async function loadRegistrations<T>(): Promise<T[]> {
  const { data, error } = await supabase().from("registrations").select("data,version");
  if (error) throw asError(error);
  return (data ?? []).map((r) => ({ ...(r.data as T), version: r.version as number }));
}

export async function insertRegistration<T extends { id: string; meetId: string; eventId: string; captain: string; status: string }>(reg: T) {
  const { error } = await supabase()
    .from("registrations")
    .insert({ id: reg.id, meet_id: reg.meetId, event_id: reg.eventId, captain: reg.captain, status: reg.status, data: reg, version: 0 });
  if (error) throw asError(error);
}

/** Writes a decision if the request is still at `expected`; false when someone else changed it first. */
export async function updateRegistration<T extends { id: string; status: string }>(reg: T, expected: number): Promise<boolean> {
  const { data, error } = await supabase()
    .from("registrations")
    .update({ status: reg.status, data: reg, version: expected + 1, updated_at: new Date().toISOString() })
    .eq("id", reg.id)
    .eq("version", expected)
    .select("id");
  if (error) throw asError(error);
  return (data ?? []).length > 0;
}

export async function deleteRegistration(id: string) {
  const { error } = await supabase().from("registrations").delete().eq("id", id);
  if (error) throw asError(error);
}

/** Calls `onChange` whenever a registration this person can see changes. */
export function subscribeRegistrations(onChange: () => void): RealtimeChannel {
  return supabase()
    .channel("registrations")
    .on("postgres_changes", { event: "*", schema: "public", table: "registrations" }, () => onChange())
    .subscribe();
}

/** The player card registered to a mobile number or email (id only; contacts stay private). */
export async function findPlayerId(contact: string): Promise<string | null> {
  const { data, error } = await supabase().rpc("find_player", { contact_key: contact });
  // Before the teams SQL is run the function doesn't exist yet: carry on with a new card rather than fail.
  if (error?.code === "PGRST202") return null;
  if (error) throw asError(error);
  return (data as string | null) || null;
}

/** Joins a team through its invite link with the signed-in person's own card. Returns the team's new version. */
export async function joinTeamRemote(teamId: string, inviteCode: string, cardId: string, name: string): Promise<number> {
  const { data, error } = await supabase().rpc("join_team", { team_id: teamId, invite_code: inviteCode, card_id: cardId, player_name: name });
  if (error) throw asError(error);
  return data as number;
}

/** The code in a match's scoring link. Only readable by somebody who may already score it. */
export async function loadScorerCode(collection: CollectionName, id: string): Promise<string | null> {
  const { data, error } = await supabase().from("scorer_links").select("code").eq("collection", collection).eq("doc_id", id).maybeSingle();
  if (error) throw asError(error);
  return (data as { code: string } | null)?.code ?? null;
}

/** Sets or replaces the code, which stops the old link working. */
export async function saveScorerCode(collection: CollectionName, id: string, code: string, by: string): Promise<void> {
  const { error } = await supabase().from("scorer_links").upsert({ collection, doc_id: id, code, created_by: by });
  if (error) throw asError(error);
}

/** Adds the signed-in person to a match's scorers if the code is right. Returns the match's new version. */
export async function joinScoringRemote(collection: CollectionName, id: string, code: string): Promise<number> {
  const { data, error } = await supabase().rpc("join_scoring", { col: collection, doc_id: id, invite_code: code });
  if (error) throw new Error(error.message);
  return data as number;
}

export function subscribe(onChange: (event: "upsert" | "delete", row: Row<unknown>) => void): RealtimeChannel {
  return supabase()
    .channel("documents")
    .on("postgres_changes", { event: "*", schema: "public", table: "documents" }, (payload) => {
      if (payload.eventType === "DELETE") onChange("delete", payload.old as Row<unknown>);
      else onChange("upsert", payload.new as Row<unknown>);
    })
    .subscribe();
}

// ---------------------------------------------------------------------------------------------------------
// People (see supabase/migrations/20270102000000_usernames.sql)

/** The signed-in person as records know them, made on their first visit. */
export async function ensureMe(): Promise<{ id: string; name: string | null; username: string; chosen: boolean }> {
  const { data, error } = await supabase().rpc("ensure_me");
  if (error) throw asError(error);
  const row = (Array.isArray(data) ? data[0] : data) as { person: string; handle: string; full_name: string | null; picked: boolean } | undefined;
  if (!row) throw new Error("The database did not answer");
  return { id: row.person, name: row.full_name, username: row.handle, chosen: row.picked };
}

/** An empty username keeps the one they have. */
export async function saveProfileRemote(name: string, username: string): Promise<{ name: string; username: string }> {
  const { data, error } = await supabase().rpc("save_profile", { full_name: name, wanted: username });
  if (error) throw asError(error);
  const row = (Array.isArray(data) ? data[0] : data) as { handle: string; saved_name: string } | undefined;
  if (!row) throw new Error("The database did not answer");
  return { name: row.saved_name, username: row.handle };
}

/** The id of whoever has this username, mobile number or email. Nothing else about them comes back. */
export async function findPersonRemote(key: string): Promise<string> {
  const { data, error } = await supabase().rpc("find_person", { key });
  if (error) throw asError(error);
  return data as string;
}

/** The names behind ids found in records: null for somebody who has not signed in yet, empty for one without a name. */
export async function loadNames(ids: string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  for (let from = 0; from < ids.length; from += 200) {
    const { data, error } = await supabase().rpc("names_of", { ids: ids.slice(from, from + 200) });
    if (error) throw asError(error);
    for (const row of data as { person: string; full_name: string | null; joined: boolean }[]) out[row.person] = row.joined ? (row.full_name ?? "") : null;
  }
  return out;
}

/** Years of birth this person may see: their own card's, and those on cards they made. */
export async function loadPlayerDetails(): Promise<{ playerId: string; birthYear: number | null }[]> {
  const { data, error } = await supabase().from("player_details").select("player_id,birth_year");
  if (error) throw asError(error);
  return (data as { player_id: string; birth_year: number | null }[]).map((r) => ({ playerId: r.player_id, birthYear: r.birth_year }));
}

export async function savePlayerDetails(playerId: string, birthYear: number | null): Promise<void> {
  const { error } = await supabase().from("player_details").upsert({ player_id: playerId, birth_year: birthYear, updated_at: new Date().toISOString() });
  if (error) throw asError(error);
}

/** The number or email on a Supabase sign-in, in the one form the app compares: lower-case email or +number. Private to them. */
export function identityOf(user: { email?: string | null; phone?: string | null } | null | undefined): string | null {
  if (!user) return null;
  if (user.email) return user.email.toLowerCase();
  if (user.phone) return `+${user.phone.replace(/^\+/, "")}`;
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// Email reports (sent by the app's server, see src/app/api/reports)

export interface ReportSettings {
  email: string;
  monthly: boolean;
}

export async function loadReportSettings(): Promise<ReportSettings | null> {
  const { data, error } = await supabase().from("report_settings").select("email,monthly").maybeSingle();
  if (error) throw asError(error);
  return data as ReportSettings | null;
}

export async function setReportMonthly(wanted: boolean): Promise<void> {
  const { error } = await supabase().rpc("set_report_monthly", { wanted });
  if (error) throw asError(error);
}

export async function removeReportEmail(): Promise<void> {
  const { error } = await supabase().rpc("remove_report_email");
  if (error) throw asError(error);
}

/** Calls a reports route as the signed-in person. Returns the JSON body, with `error` set on failure. */
export async function reportsApi<T>(path: string, body: unknown): Promise<T & { error?: string }> {
  const { data } = await supabase().auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { error: "Sign in first." } as T & { error?: string };
  try {
    const res = await fetch(`/api/reports/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    return (await res.json()) as T & { error?: string };
  } catch {
    return { error: "Couldn't reach the server. Check your connection." } as T & { error?: string };
  }
}
