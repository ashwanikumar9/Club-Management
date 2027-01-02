"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { AnySport } from "./sports";
import { inviteCode, joinedByLink, type Scorable } from "./match/access";
import { currentMe, findPerson, localPerson, namesInText, personFor, rememberedMe, setMe } from "./directory";
import { worthRetrying } from "./errors/network";
import { contactsIn, withoutContacts } from "./people";
import { closeIdle, closesAt, isPlayed, type Played, type PlayedCollection } from "./match/autoclose";
import { MutationError } from "./rally/mutations";
import type { Match } from "./rally/types";
import {
  deleteRow,
  ensureMe,
  fetchRow,
  joinScoringRemote,
  loadScorerCode,
  savePlayerDetails,
  saveScorerCode,
  identityOf,
  findPlayerId,
  insertContacts,
  joinTeamRemote,
  insertRows,
  insertRegistration,
  loadContacts,
  loadPlayerDetails,
  loadRegistrations,
  subscribeRegistrations,
  updateRegistration,
  deleteRegistration as deleteRegistrationRow,
  loadCollection,
  remoteEnabled,
  subscribe as subscribeRemote,
  supabase,
  updateRow,
  type CollectionName,
  type Row,
} from "./remote";
import type { Meet, Registration } from "./meet/types";
import { createCard, ownsCard, type ContactRow, type PlayerCard } from "./players/cards";
import { joinTeam, type Team } from "./teams/teams";
import type { Tie } from "./tie/types";
import type { KabaddiMatch } from "./kabaddi/types";
import type { KhoKhoMatch } from "./khokho/types";
import type { FootballMatch } from "./football/types";
import type { CricketMatch } from "./cricket/types";
import type { AthleticsEvent } from "./athletics/types";
import type { Data } from "./tournament/engine";
import type { FixtureDocs } from "./tournament/links";
import { syncTournament } from "./tournament/mutations";
import type { Tournament } from "./tournament/types";

/**
 * Storage for matches, tournaments and ties.
 *
 * - With Supabase configured, data is shared live between devices. Changes are applied to the local copy at
 *   once (so scoring never waits for the network) and then written with a version check; if someone else
 *   changed the record first, the change is re-applied to their version, which works because every change
 *   is a pure function of the record.
 * - Without it (prototype mode), data lives in this browser and syncs between its tabs.
 *
 * Screens only use the hooks and update functions below, so they don't know which mode is active.
 */
export const isRemote = remoteEnabled;

const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

/** Problems found after a change was shown locally (network, permissions, conflicts). */
const syncErrorListeners = new Set<(message: string) => void>();

function reportSyncError(message: string) {
  for (const listener of syncErrorListeners) listener(namesInText(message));
}

export function onSyncError(listener: (message: string) => void) {
  syncErrorListeners.add(listener);
  return () => {
    syncErrorListeners.delete(listener);
  };
}

/**
 * Waits before retrying a write that failed on the network, or until the connection comes back.
 *
 * Backing off avoids hammering a dead connection; waking on `online` means a scorer who walks back
 * into signal does not wait out the rest of the delay.
 */
function waitToRetry(ms: number): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      window.removeEventListener("online", finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    window.addEventListener("online", finish);
  });
}

/** Roughly a minute of retries, spread out: 1s, 2s, 4s, 8s, 16s, 30s. */
const RETRY_DELAYS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000];

/**
 * Whether two copies of a document say the same thing.
 *
 * Key order is ignored, because Postgres hands JSON back in its own, and so is a field set to
 * undefined, because JSON has no way to send one.
 */
export function sameDocument(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    return Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => sameDocument(x, b[i]));
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  return [...keys].every((k) => sameDocument(left[k], right[k]));
}

type Collection<T> = Record<string, T>;
type Versioned = { id: string; version: number };

/** How many quiet matches of each sport to write down at a time. */
const IDLE_BATCH = 5;
/** Closed because nobody touched it, rather than by a person. */
const closedItself = (doc: unknown): boolean => !!(doc as { autoClosed?: boolean }).autoClosed;

function collection<T extends Versioned>(name: CollectionName, localKey: string) {
  let cache: Collection<T> | null = null;
  let loading: Promise<void> | null = null;
  // Whether the database has been read yet. This cannot be inferred from `cache`: the first render
  // calls read(), which fills the cache from browser storage, and if load() treated that as "already
  // loaded" it would never fetch anything. A device that had not scored the match itself would then
  // show an empty app, with no error, for as long as the page stayed open.
  let loaded = false;
  // Whether that reading worked. Without it this phone may be looking at an old copy of a match somebody else
  // is scoring, so it must not go closing anything.
  let fresh = false;

  /**
   * The version we last saw the database holding, per document, kept in storage.
   *
   * Without this, a reload cannot tell a document that is fully saved from one carrying points that
   * never left the phone — both look like "a local copy with a version number". That is what made
   * scoring through an outage lose points for good: after a reload there was nothing to say which
   * matches still owed the database anything, so nothing was ever sent.
   */
  const syncedKey = `${localKey}.synced`;
  let syncedCache: Record<string, number> | null = null;

  const synced = (): Record<string, number> => {
    if (syncedCache) return syncedCache;
    try {
      syncedCache = JSON.parse(localStorage.getItem(syncedKey) ?? "{}") as Record<string, number>;
    } catch {
      syncedCache = {};
    }
    return syncedCache;
  };

  const markSynced = (id: string, version: number) => {
    const next = { ...synced(), [id]: version };
    syncedCache = next;
    try {
      localStorage.setItem(syncedKey, JSON.stringify(next));
    } catch {
      // Keep the in-memory note; the worst case is re-sending a document that was already saved,
      // which the version check makes harmless.
    }
  };

  /** Documents holding changes the database has not acknowledged. */
  const unsent = (): T[] => {
    const now = read();
    const known = synced();
    return Object.values(now).filter((item) => item.version > (known[item.id] ?? -1));
  };

  // --- Matches nobody has touched for an hour (see match/autoclose.ts) ---
  const played: PlayedCollection | null = isPlayed(name) ? name : null;
  /** When the database, or this phone, last saw each document change. Better than the times inside it. */
  const seen = new Map<string, number>();
  /** Closings the database would not have, by when they fell due: a match that has moved on since is asked about again. */
  const refused = new Map<string, number>();
  const due = (item: T) => (played ? closesAt(played, item as unknown as Played[typeof played], seen.get(item.id)) : null);
  const closeNow = (item: T, at: number): T => closeIdle(played!, item as unknown as Played[NonNullable<typeof played>], at) as unknown as T;
  /** The one somebody is looking at, which is the one a change they make is a change to. */
  const asShown = (item: T): T => {
    const at = due(item);
    return at !== null && at <= Date.now() ? closeNow(item, at) : item;
  };
  let view: { from: Collection<T>; until: number; docs: Collection<T> } | null = null;

  /**
   * What every screen is given: the same documents, with any match that should have closed by now closed.
   *
   * Somebody who is only watching cannot write that down, and whoever can may not open the app until tomorrow.
   * Working it out here means nobody is told a match from this morning is live in the meantime.
   */
  const shown = (docs: Collection<T>): Collection<T> => {
    if (!played) return docs;
    const now = Date.now();
    if (view && view.from === docs && now < view.until) return view.docs;
    let out = docs;
    let until = Infinity;
    for (const item of Object.values(docs)) {
      const at = due(item);
      if (at === null) continue;
      if (at > now) until = Math.min(until, at);
      else {
        if (out === docs) out = { ...docs };
        out[item.id] = closeNow(item, at);
      }
    }
    view = { from: docs, until, docs: out };
    return out;
  };

  /**
   * This phone's unsent copy, when the only thing the database has that it does not is the match closing by
   * itself. That happens to a match scored out of signal: nothing reached the database for an hour. What
   * somebody did always beats what nobody did, so theirs carries on from there.
   */
  const outranks = (mine: T | undefined, server: { version: number; data: unknown }): T | null => {
    if (!mine || !closedItself(server.data) || closedItself(mine)) return null;
    const base = synced()[mine.id];
    if (base === undefined || mine.version <= base || server.version !== base + 1) return null;
    return { ...mine, version: Math.max(mine.version, server.version + 1) };
  };

  const readLocal = (): Collection<T> => {
    try {
      return JSON.parse(localStorage.getItem(localKey) ?? "{}") as Collection<T>;
    } catch {
      return {};
    }
  };

  const setCache = (next: Collection<T>) => {
    cache = next;
    // A1: written in both modes. In prototype mode this *is* the storage; in remote mode it is a
    // durable local copy, so a reload with no network still shows the match instead of an empty page.
    try {
      localStorage.setItem(localKey, JSON.stringify(next));
    } catch {
      // Storage full or blocked: keep the in-memory copy so scoring continues in this tab.
    }
    emit();
  };

  const setOne = (item: T) => setCache({ ...read(), [item.id]: item });


  /** Latest copy: from storage in prototype mode (other tabs may have written), else the live cache. */
  function read(): Collection<T> {
    if (!remoteEnabled) return readLocal();
    return cache ?? (cache = readLocal());
  }

  /** Loads the collection from the database once; resolves when it is available. */
  function load(): Promise<void> {
    if (!remoteEnabled || loaded) return Promise.resolve();
    loading ??= loadCollection<T>(name)
      .then((rows) => {
        const local = readLocal();
        const merged: Collection<T> = { ...local };
        for (const row of rows) {
          const server = { ...row.data, version: row.version } as T;
          const mine = local[row.id];
          if (row.updated_at) seen.set(row.id, Date.parse(row.updated_at));
          const kept = outranks(mine, { version: row.version, data: row.data });
          if (kept) {
            merged[row.id] = kept;
            markSynced(row.id, row.version);
            continue;
          }
          // The server wins ties. Local only wins when it holds a strictly newer version, which means
          // it was scored on this device and has not been pushed yet.
          if (!mine || row.version >= mine.version) merged[row.id] = server;
          markSynced(row.id, row.version);
        }
        loaded = true;
        fresh = true;
        setCache(merged);
      })
      .catch((e: Error) => {
        loading = null;
        // Treat a failed load as "we looked": otherwise a page with nothing cached would sit on
        // "Loading…" for ever, which is worse than showing what little is known.
        loaded = true;
        emit();
        reportSyncError(`Couldn't load data: ${e.message}`);
      });
    return loading;
  }

  /** Applies a change pushed from another device. */
  function receive(event: "upsert" | "delete", row: Row<unknown>) {
    if (row.collection !== name || !cache) return;
    if (event === "delete") {
      const next = { ...cache };
      delete next[row.id];
      setCache(next);
      return;
    }
    const mine = cache[row.id];
    if (!mine || row.version > mine.version) seen.set(row.id, Date.now());
    const kept = outranks(mine, { version: row.version, data: row.data });
    markSynced(row.id, row.version);
    if (kept) {
      setOne(kept);
      enqueue(kept.id, () => sendUnsent(kept.id));
      return;
    }
    if (!mine || row.version >= mine.version) setOne({ ...(row.data as T), version: row.version });
  }

  /**
   * One push at a time per document.
   *
   * Two taps in quick succession used to start two overlapping pushes. Each had read the version
   * before the other wrote, so whichever landed second was rejected, re-fetched, and rebased onto a
   * server state that did not yet include the first — and a raid quietly vanished. The scoreboard on
   * the scorer's phone still showed it, because the local copy was already updated, so nobody found
   * out until the match was re-read on another device. Queueing per id makes each push see the
   * result of the one before it, which is what the version check assumed all along.
   */
  const queues = new Map<string, Promise<void>>();

  function enqueue(id: string, run: () => Promise<void>): void {
    const next = (queues.get(id) ?? Promise.resolve()).then(run, run);
    queues.set(id, next);
    // Keep the map from growing forever: drop the entry once this is the last push for that id.
    void next.then(() => {
      if (queues.get(id) === next) queues.delete(id);
    });
  }

  async function push(
    id: string,
    expected: number,
    item: T,
    mutate: (item: T) => T,
    after?: () => void,
    attempt = 0,
    netAttempt = 0,
  ): Promise<void> {
    try {
      if (await updateRow(name, id, expected, item, item.version)) {
        seen.set(id, Date.now());
        markSynced(id, item.version);
        after?.();
        return;
      }
      const latest = await fetchRow<T>(name, id);
      if (!latest) {
        // No row yet. Nearly always this is a change made moments after creating the match — the
        // insert is still in flight, and the toss or the first raid has overtaken it. Reporting
        // "this record no longer exists" and dropping the change lost the start of a match for no
        // reason the scorer could see. Writing the document whole both creates it and carries the
        // change. If it was instead deleted deliberately, this brings it back, which is the lesser
        // harm: a match that reappears can be deleted again, a match that silently loses its first
        // minutes cannot be recovered.
        await insertRows(name, [{ id, version: item.version, data: item }]);
        markSynced(id, item.version);
        after?.();
        return;
      }
      const server = { ...latest.data, version: latest.version };
      if (latest.version === expected + 1 && closedItself(latest.data) && !closedItself(item) && attempt < 4) {
        // The match closed by itself while this was on its way. Somebody is still scoring it, so it had not ended.
        const carriedOn = { ...item, version: latest.version + 1 };
        setOne(carriedOn);
        await push(id, latest.version, carriedOn, mutate, after, attempt + 1, netAttempt);
        return;
      }
      if (latest.version === item.version && sameDocument(latest.data, item)) {
        // It was saved; only the reply was lost on the way back. Treating this as somebody else's
        // change applied it a second time, so one raid on a bad signal went on the board twice.
        markSynced(id, item.version);
        after?.();
        return;
      }
      if (latest.version === expected || attempt >= 4) {
        setOne(server);
        reportSyncError("Your change wasn't saved: you don't have permission to change this.");
        return;
      }
      // Someone else saved first: apply the same change to their version.
      let next: T;
      try {
        next = mutate(asShown(server));
      } catch (e) {
        setOne(server);
        reportSyncError(e instanceof Error ? e.message : String(e));
        return;
      }
      if (next === server) {
        setOne(server);
        after?.();
        return;
      }
      const rebased = { ...next, version: latest.version + 1 };
      setOne(rebased);
      await push(id, latest.version, rebased, mutate, after, attempt + 1, netAttempt);
    } catch (e) {
      // The request itself failed, which on a phone at a sports hall nearly always means the signal
      // went rather than that the change was refused. Dropping it here lost the point silently: the
      // scoreboard kept showing it, so the scorer finished the match believing it was recorded,
      // while the database held a shorter match and every other device agreed with the database.
      // Retrying keeps the point, and because pushes are queued per document the order is kept too.
      if (netAttempt < RETRY_DELAYS.length && worthRetrying(e)) {
        await waitToRetry(RETRY_DELAYS[netAttempt]);
        await push(id, expected, item, mutate, after, attempt, netAttempt + 1);
        return;
      }
      reportSyncError(
        worthRetrying(e)
          ? "No signal for a while. This is saved on your phone and will be sent when the connection is back."
          : `Couldn't save: ${e instanceof Error ? e.message : String(e)}.`,
      );
    }
  }


  /**
   * Rewrites anything scored on this phone before people had ids, and never sent, so that it can be.
   *
   * Everything else on the phone is replaced by the database's own converted copy when it loads.
   */
  async function modernise(): Promise<void> {
    for (const item of unsent()) {
      const contacts = [...new Set(contactsIn(item).map((c) => c.toLowerCase()))];
      if (contacts.length === 0 && sameDocument(item, withoutContacts(item, {}))) continue;
      const ids: Record<string, string> = {};
      for (const contact of contacts) {
        const found = personFor(contact) ?? (await findPerson(contact));
        if (typeof found === "string") ids[contact] = found;
        else if ("id" in found) ids[contact] = found.id;
        else return; // No connection yet. It is tried again with the next flush.
      }
      const latest = read()[item.id];
      if (latest) setOne(withoutContacts(latest, ids));
    }
  }

  /**
   * Sends anything the database has not acknowledged.
   *
   * Called when the app opens, when the connection returns, every few minutes, and when a match is
   * closed — the moments when a phone that has been out of signal is most likely to be back in it.
   * Each document goes through the same per-document queue as ordinary scoring, so a flush can
   * never overtake a write that is already in flight.
   */
  async function flush(): Promise<void> {
    if (!remoteEnabled) return;
    await modernise();
    for (const item of unsent()) {
      await new Promise<void>((resolve) => {
        enqueue(item.id, async () => {
          try {
            await sendUnsent(item.id);
          } finally {
            resolve();
          }
        });
      });
    }
  }

  async function sendUnsent(id: string): Promise<void> {
    const local = read()[id];
    if (!local) return;
    const base = synced()[id];
    if (local.version <= (base ?? -1)) return;

    const latest = await fetchRow<T>(name, id);

    // The document never reached the database at all — created while offline. Insert it whole.
    if (!latest) {
      await insertRows(name, [{ id, version: local.version, data: local }]);
      markSynced(id, local.version);
      emit();
      return;
    }

    // It did arrive, and only the answer was lost.
    if (latest.version === local.version && sameDocument(latest.data, local)) {
      markSynced(id, local.version);
      emit();
      return;
    }

    // The database is where we left it, so our changes simply continue from there.
    if (latest.version === (base ?? latest.version)) {
      if (await updateRow(name, id, latest.version, local, local.version)) {
        seen.set(id, Date.now());
        markSynced(id, local.version);
        emit();
      }
      return;
    }

    // It closed by itself because nothing got through for an hour. What happened here carries on from there.
    const kept = outranks(local, latest);
    if (kept) {
      setOne(kept);
      if (await updateRow(name, id, latest.version, kept, kept.version)) {
        markSynced(id, kept.version);
        emit();
      }
      return;
    }

    // It moved while we were away: another device scored the same match. The individual changes are
    // long gone — only the finished local document survives a reload — so there is nothing honest to
    // rebase. Overwriting would delete the other device's points and keeping the server's would
    // delete this device's, both without telling anyone, so say so and leave both copies alone.
    markSynced(id, latest.version);
    reportSyncError(
      "This was also changed on another device while this one was offline. Your offline changes are still on this device but could not be merged.",
    );
  }

  return {
    name,
    localKey,
    read,
    load,
    flush,
    receive,
    refreshLocal: () => {
      if (!remoteEnabled) cache = readLocal();
    },
    /** Shows a version already saved elsewhere (e.g. by a database function) without writing it again. */
    put: (item: T) => {
      const mine = read()[item.id];
      if (!mine || item.version >= mine.version) setOne(item);
    },
    get: (): Collection<T> | null => {
      if (!remoteEnabled) return shown((cache ??= readLocal()));
      void load();
      // A1: the persisted copy is shown while the first load is in flight, so a cold start offline
      // renders the last known state rather than nothing.
      const local = (cache ??= readLocal());
      // Except when there is no persisted copy at all. An empty collection is indistinguishable
      // from a loaded one, so pages concluded the record was missing and said so — a visitor who
      // had just opened a shared link was told the match or meet did not exist, and anyone who
      // believed it would close the tab. Report "not known yet" until the database has answered.
      if (!loaded && Object.keys(local).length === 0) return null;
      return shown(local);
    },
    /** Whether something on screen has reached its hour since it was last worked out. */
    overdue: () => !!view && Date.now() >= view.until,
    /**
     * Writes down every match that has closed by itself and that this person may write to. Quietly: nobody asked
     * for it, so there is nobody to tell if it does not work, and somebody else's phone may have done it already.
     */
    closeIdle: (may: (item: T) => boolean, after: (item: T) => void) => {
      if (!played) return;
      // A few at a time. Somebody opening the app after a season of never closing anything should not have
      // their phone send a hundred records before it shows them one; every screen has them closed already.
      // Today's first: a bracket may be waiting for that result, and nobody is waiting for last month's.
      const now = Date.now();
      const overdue: { item: T; at: number; waiting: boolean }[] = [];
      for (const item of Object.values(read())) {
        const at = due(item);
        if (at === null || at > now || refused.get(item.id) === at || !may(item)) continue;
        const waiting = item.version > (synced()[item.id] ?? -1);
        // Either this is the database's own copy, or it was scored here and has yet to be sent.
        if (remoteEnabled && !waiting && !fresh) continue;
        overdue.push({ item, at, waiting });
      }
      for (const { item, at, waiting } of overdue.sort((a, b) => b.at - a.at).slice(0, IDLE_BATCH)) {
        const closed = { ...closeNow(item, at), version: item.version + 1 };
        setOne(closed);
        if (!remoteEnabled) after(closed);
        // With more than this still to send, the outbox takes it all together.
        else if (!waiting) {
          enqueue(item.id, async () => {
            try {
              if (await updateRow(name, item.id, item.version, closed, closed.version)) {
                markSynced(item.id, closed.version);
                after(closed);
                return;
              }
            } catch (e) {
              if (worthRetrying(e)) return; // It is in the outbox now.
              refused.set(item.id, at); // Asking again would only keep the others waiting.
            }
            const latest = await fetchRow<T>(name, item.id).catch(() => null);
            if (!latest) return;
            if (latest.updated_at) seen.set(item.id, Date.parse(latest.updated_at));
            markSynced(item.id, latest.version);
            setOne({ ...latest.data, version: latest.version });
          });
        }
      }
    },
    /** Creates or replaces records. Resolves once they are stored in the database (at once in prototype mode). */
    saveMany: async (items: T[]): Promise<void> => {
      if (items.length === 0) return;
      const current = read();
      const stamped = items.map((i) => (current[i.id] ? { ...i, version: Math.max(i.version, current[i.id].version) + 1 } : i));
      const next = { ...current };
      for (const item of stamped) next[item.id] = item;
      setCache(next);
      if (!remoteEnabled) return;

      // One request for the batch, but registered on each document's own queue.
      //
      // Creating a match and immediately recording the toss used to be a race. The toss arrived
      // first, found no row, created one carrying the toss — and then the original insert landed
      // and overwrote it, putting the match back to "not started" with no error anywhere. Queueing
      // the insert means the toss simply waits for the row to exist, which is what it always
      // assumed.
      const request = insertRows(name, stamped.map((i) => ({ id: i.id, version: i.version, data: i })));
      await Promise.all(
        stamped.map(
          (item) =>
            new Promise<void>((resolve) => {
              enqueue(item.id, async () => {
                try {
                  await request;
                  // Record the acknowledgement, or every document ever created in this browser
                  // stays "unsent" for good and the outbox re-uploads all of them on every page
                  // load, every reconnect and every five minutes.
                  markSynced(item.id, item.version);
                } catch (e) {
                  // Deliberately not marked: the outbox sends it when there is a connection again.
                  // Unless the database holds something newer than this. Then this copy is the old
                  // one, and the right thing to show is theirs.
                  const latest = await fetchRow<T>(name, item.id).catch(() => null);
                  if (latest && latest.version >= item.version) {
                    markSynced(item.id, latest.version);
                    setOne({ ...latest.data, version: latest.version });
                    if (sameDocument(latest.data, item)) return;
                  }
                  reportSyncError(
                    worthRetrying(e)
                      ? "No signal. This is saved on your phone and will be sent when the connection is back."
                      : `Couldn't save: ${e instanceof Error ? e.message : String(e)}`,
                  );
                } finally {
                  resolve();
                }
              });
            }),
        ),
      );
    },
    remove: (id: string) => {
      const next = { ...read() };
      delete next[id];
      setCache(next);
      if (remoteEnabled) deleteRow(name, id).catch((e: Error) => reportSyncError(`Couldn't delete: ${e.message}`));
    },
    /**
     * Applies a change to the latest copy. Rule violations come back at once as an error message; `after`
     * runs once the change is saved (immediately in prototype mode).
     */
    update: (id: string, mutate: (item: T) => T, after?: () => void): string | null => {
      const current = read()[id];
      if (!current) return "Not found.";
      let next: T;
      try {
        next = mutate(asShown(current));
      } catch (error) {
        if (error instanceof MutationError) return namesInText(error.message);
        throw error;
      }
      if (next === current) {
        after?.();
        return null;
      }
      const saved = { ...next, version: current.version + 1 };
      setOne(saved);
      if (remoteEnabled) enqueue(id, () => push(id, current.version, saved, mutate, after));
      else after?.();
      return null;
    },
  };
}

const matches = collection<Match>("matches", "cm.matches.v2");
const tournaments = collection<Tournament>("tournaments", "cm.tournaments.v2");
const ties = collection<Tie>("ties", "cm.ties.v1");
// Kabaddi lives in its own collection: a raid log is a different document from a point log, and
// mixing them would make every reader of `matches` discriminate before it could trust the shape.
const kabaddi = collection<KabaddiMatch>("kabaddi", "cm.kabaddi.v1");
// Kho-kho likewise: a turn-by-turn log of runners put out is a third document shape again.
const khokho = collection<KhoKhoMatch>("khokho", "cm.khokho.v1");
// Football likewise: goals, cards and substitutions over periods is a fourth document shape again.
const football = collection<FootballMatch>("football", "cm.football.v1");
// Cricket likewise: a ball-by-ball log with two innings is a fifth document shape again.
const cricket = collection<CricketMatch>("cricket", "cm.cricket.v1");
// Athletics is a sixth shape, and the one that is not a match at all: an event with a field of
// athletes and a log of marks.
const athletics = collection<AthleticsEvent>("athletics", "cm.athletics.v1");
const players = collection<PlayerCard>("players", "cm.players.v1");
const meets = collection<Meet>("meets", "cm.meets.v1");
const teams = collection<Team>("teams", "cm.teams.v1");
// Every synced collection. Leaving one out is silent: it still works on the device that scored the
// match, because the local copy is written either way, and only fails for everyone else.
const all = [matches, tournaments, ties, kabaddi, khokho, football, cricket, athletics, players, meets, teams];

let remoteStarted = false;

/** Live updates from other devices, and the signed-in user, once per page. */
function startRemote() {
  if (!remoteEnabled || remoteStarted) return;
  remoteStarted = true;
  // Load everything up front: closing a match also updates its tournament, even on pages that don't show it.
  for (const c of all) void c.load();
  void contacts.reload();
  void registrations.reload();
  subscribeRemote((event, row) => {
    for (const c of all) c.receive(event, row);
    if (event === "upsert") keepInStep(row);
  });
  startFlushing();

  const auth = supabase().auth;
  // Restoring the sign-in is a round trip of its own, and sending before it finishes means sending
  // as nobody: row-level security refuses the write, a refusal is deliberately not retried, and the
  // work then waits for the next flush five minutes later. Opening the app is a phone's first
  // chance to finish saving a match it scored out of signal, so it must not be wasted on a race.
  const signedIn = auth
    .getSession()
    .then(({ data }) => arrive(identityOf(data.session?.user)))
    .catch(() => undefined);
  void signedIn.then(() => flushPending());
  void signedIn
    .then(() => Promise.all(all.map((c) => c.load())))
    .then(() => {
      closeIdleMatches();
      catchUp();
    });

  auth.onAuthStateChange((_event, session) => {
    // Signing in is the moment work that was refused can finally be accepted. Not before the next turn of
    // the event loop: supabase-js holds a lock while it calls this, and asking it anything here waits for ever.
    const contact = identityOf(session?.user);
    setTimeout(() => void arrive(contact).then(() => contact && flushPending()), 0);
  });
}


/** How often to retry unsent changes. Long enough to be quiet, short enough to catch a half-time break. */
const FLUSH_INTERVAL_MS = 5 * 60 * 1000;

export function flushPending(): void {
  if (!remoteEnabled) return;
  for (const c of all) void c.flush();
}

/**
 * Keeps trying to save what the database has not acknowledged.
 *
 * Three triggers, because they catch different situations: the connection returning covers a short
 * dropout, a timer covers a long one that ends while the app sits open on a bench, and the tab
 * becoming visible again covers a phone that was locked in a pocket for an hour. None of them is
 * reliable on its own on a mobile browser, which throttles timers in the background.
 */
function startFlushing() {
  window.addEventListener("online", flushPending);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") flushPending();
  });
  setInterval(flushPending, FLUSH_INTERVAL_MS);
}

/** How often to look for matches that have been quiet for an hour. */
const IDLE_CHECK_MS = 30 * 1000;
let watchingIdle = false;

/** Closes what nobody closed, here and, for whoever may, in the database. */
function closeIdleMatches() {
  const user = remoteEnabled ? (userCache ?? null) : (currentMe()?.id ?? null);
  const afterwards = (doc: { tournament?: { id: string }; tie?: { id: string } }) => {
    const id = doc.tournament?.id ?? (doc.tie ? ties.read()[doc.tie.id]?.tournament?.id : undefined);
    if (id) syncTournamentById(id);
  };
  const may = (doc: { organiser: string; scorers?: (string | { user: string })[] }) => mayWrite(doc, user);
  if (user) {
    matches.closeIdle(may, afterwards);
    kabaddi.closeIdle(may, afterwards);
    khokho.closeIdle(may, afterwards);
    football.closeIdle(may, afterwards);
    cricket.closeIdle(may, afterwards);
    athletics.closeIdle(may, () => {});
  }
  if (all.some((c) => c.overdue())) emit();
}

function watchIdle() {
  if (watchingIdle) return;
  watchingIdle = true;
  setInterval(closeIdleMatches, IDLE_CHECK_MS);
  setTimeout(closeIdleMatches, 1000);
  // A phone that has been in a pocket since lunch, looked at again.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") closeIdleMatches();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  startRemote();
  watchIdle();
  const onStorage = (e: StorageEvent) => {
    for (const c of all) if (e.key === c.localKey) c.refreshLocal();
    if (e.key === CONTACTS_KEY) contacts.refreshLocal();
    if (e.key === REGISTRATIONS_KEY) registrations.refreshLocal();
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

export function useMatches(): Collection<Match> | null {
  return useSyncExternalStore(subscribe, matches.get, () => null);
}

export function useMatch(id: string): Match | null | undefined {
  const list = useMatches();
  if (list === null) return undefined; // still loading
  return list[id] ?? null;
}

export const saveMatch = (match: Match) => void matches.saveMany([match]);
export const saveMatches = (list: Match[]) => void matches.saveMany(list);
export const deleteMatch = matches.remove;

/**
 * Applies a mutation to the latest copy of a match. Returns an error message instead of throwing.
 * Tournament matches (and matches inside a tournament tie) also bring their tournament up to date,
 * e.g. the winner moves to the next round.
 */
export function updateMatch(id: string, mutate: (match: Match) => Match): string | null {
  const before = matches.read()[id];
  const tournamentId = before?.tournament?.id ?? (before?.tie ? ties.read()[before.tie.id]?.tournament?.id : undefined);
  const message = matches.update(id, mutate, tournamentId ? () => syncTournamentById(tournamentId) : undefined);
  // As with kabaddi: a finished match is about to be read by everyone else, so make a point of
  // sending anything still owed before the scorer walks away.
  if (!message && matches.read()[id]?.status === "closed") flushPending();
  return message;
}

export function useTournaments(): Collection<Tournament> | null {
  return useSyncExternalStore(subscribe, tournaments.get, () => null);
}

export function useTournament(id: string): Tournament | null | undefined {
  const list = useTournaments();
  if (list === null) return undefined;
  return list[id] ?? null;
}

export const saveTournament = (t: Tournament) => void tournaments.saveMany([t]);
export const updateTournament = (id: string, mutate: (t: Tournament) => Tournament) => tournaments.update(id, mutate);

export function useTies(): Collection<Tie> | null {
  return useSyncExternalStore(subscribe, ties.get, () => null);
}

export function useTie(id: string): Tie | null | undefined {
  const list = useTies();
  if (list === null) return undefined;
  return list[id] ?? null;
}

/**
 * Every result a tournament can be read from, or null until they have loaded.
 *
 * Use this wherever a table, a bracket, a champion or a title is worked out. Each screen used to pick the
 * collections it remembered, most remembered only the rally ones, and a finished kabaddi or cricket cup
 * then had no champion on the home page, the meet page or the winners' own cards, without any error.
 */
export function useTournamentData(): Data | null {
  const m = useMatches();
  const t = useTies();
  const k = useKabaddiMatches();
  const kk = useKhoKhoMatches();
  const f = useFootballMatches();
  const c = useCricketMatches();
  return useMemo(() => (m && t && k && kk && f && c ? { matches: m, ties: t, kabaddi: k, khokho: kk, football: f, cricket: c } : null), [m, t, k, kk, f, c]);
}

const readData = (): Data => ({
  matches: matches.read(),
  ties: ties.read(),
  kabaddi: kabaddi.read(),
  khokho: khokho.read(),
  football: football.read(),
  cricket: cricket.read(),
  athletics: athletics.read(),
});

export interface ActionResult<T> {
  item: T;
  matches?: Match[];
  ties?: Tie[];
  /** Kabaddi matches created or changed by the action. */
  kabaddiMatches?: KabaddiMatch[];
  /** Kho-kho matches created or changed by the action. */
  khoKhoMatches?: KhoKhoMatch[];
  /** Football matches created or changed by the action. */
  footballMatches?: FootballMatch[];
  /** Cricket matches created or changed by the action. */
  cricketMatches?: CricketMatch[];
  /** Athletics events created or changed by the action. */
  athleticsEvents?: AthleticsEvent[];
  /** Matches / ties that no longer belong anywhere (e.g. a deleted fixture). */
  deleteDocs?: { docs: FixtureDocs; id: string }[];
}

/** The collection each kind of fixture is played in. */
const fixtureCollections = { matches, ties, kabaddi, khokho, football, cricket } as const;

/**
 * Runs an action that changes a tournament or tie and may create or change matches and ties. The action
 * receives the latest data; new matches and ties are saved once the main change is saved, so a re-applied
 * change after a conflict never leaves duplicates behind.
 */
function runAction<T extends Versioned>(
  col: ReturnType<typeof collection<T>>,
  id: string,
  action: (item: T, data: Data) => ActionResult<T>,
  afterSaved?: () => void,
): string | null {
  let result: ActionResult<T> | null = null;
  return col.update(
    id,
    (item) => {
      result = action(item, readData());
      return result.item;
    },
    () => {
      if (!result) return;
      matches.saveMany(result.matches ?? []);
      ties.saveMany(result.ties ?? []);
      kabaddi.saveMany(result.kabaddiMatches ?? []);
      khokho.saveMany(result.khoKhoMatches ?? []);
      football.saveMany(result.footballMatches ?? []);
      cricket.saveMany(result.cricketMatches ?? []);
      athletics.saveMany(result.athleticsEvents ?? []);
      for (const { docs, id } of result.deleteDocs ?? []) fixtureCollections[docs].remove(id);
      afterSaved?.();
    },
  );
}

/** Runs a tournament action; returns an error message instead of throwing. */
export function runTournamentAction(id: string, action: (t: Tournament, data: Data) => ActionResult<Tournament>): string | null {
  if (!tournaments.read()[id]) return "Tournament not found.";
  return runAction(tournaments, id, action);
}

/** Runs a tie action that may also create or change matches. */
export function runTieAction(id: string, action: (t: Tie, data: Data) => ActionResult<Tie>): string | null {
  const tie = ties.read()[id];
  if (!tie) return "Tie not found.";
  return runAction(ties, id, action, tie.tournament ? () => syncTournamentById(tie.tournament!.id) : undefined);
}

export const saveTie = (tie: Tie) => void ties.saveMany([tie]);

/**
 * Brings a match's tournament up to date once the match is saved.
 *
 * Only the rally sports did this. In the other four a winner was recorded and nothing else happened:
 * the next round never got its teams, so a knockout stopped at the round it was drawn with.
 */
const syncAfter = (match: { tournament?: { id: string } } | undefined) =>
  match?.tournament ? () => syncTournamentById(match.tournament!.id) : undefined;

// ---------------------------------------------------------------------------------------------------------
// Kabaddi

export function useKabaddiMatches(): Collection<KabaddiMatch> | null {
  return useSyncExternalStore(subscribe, kabaddi.get, () => null);
}

export function useKabaddiMatch(id: string): KabaddiMatch | null | undefined {
  const all = useKabaddiMatches();
  if (!all) return undefined;
  return all[id] ?? null;
}

export const saveKabaddiMatch = (match: KabaddiMatch) => void kabaddi.saveMany([match]);

/** Applies a change to a kabaddi match; returns an error message instead of throwing. */
export function updateKabaddiMatch(id: string, mutation: (m: KabaddiMatch) => KabaddiMatch): string | null {
  if (!kabaddi.read()[id]) return "Match not found.";
  const message = runAction(kabaddi, id, (m) => ({ item: mutation(m) }), syncAfter(kabaddi.read()[id]));
  // Closing is the moment the record stops changing and starts being read — by player cards, by
  // the points table, by whoever was sent the link. If anything is still unsent, this is the last
  // good moment to catch it, while the scorer is still standing there.
  if (!message && kabaddi.read()[id]?.status === "closed") flushPending();
  return message;
}

// ---------------------------------------------------------------------------------------------------------
// Kho-kho

export function useKhoKhoMatches(): Collection<KhoKhoMatch> | null {
  return useSyncExternalStore(subscribe, khokho.get, () => null);
}

export function useKhoKhoMatch(id: string): KhoKhoMatch | null | undefined {
  const all = useKhoKhoMatches();
  if (!all) return undefined;
  return all[id] ?? null;
}

export const saveKhoKhoMatch = (match: KhoKhoMatch) => void khokho.saveMany([match]);

/** Applies a change to a kho-kho match; returns an error message instead of throwing. */
export function updateKhoKhoMatch(id: string, mutation: (m: KhoKhoMatch) => KhoKhoMatch): string | null {
  if (!khokho.read()[id]) return "Match not found.";
  const message = runAction(khokho, id, (m) => ({ item: mutation(m) }), syncAfter(khokho.read()[id]));
  // As with kabaddi: closing is the moment the record stops changing and starts being read, so this
  // is the last good moment to send anything still owed, while the scorer is still standing there.
  if (!message && khokho.read()[id]?.status === "closed") flushPending();
  return message;
}

// ---------------------------------------------------------------------------------------------------------
// Football

export function useFootballMatches(): Collection<FootballMatch> | null {
  return useSyncExternalStore(subscribe, football.get, () => null);
}

export function useFootballMatch(id: string): FootballMatch | null | undefined {
  const all = useFootballMatches();
  if (!all) return undefined;
  return all[id] ?? null;
}

export const saveFootballMatch = (match: FootballMatch) => void football.saveMany([match]);

/** Applies a change to a football match; returns an error message instead of throwing. */
export function updateFootballMatch(id: string, mutation: (m: FootballMatch) => FootballMatch): string | null {
  if (!football.read()[id]) return "Match not found.";
  const message = runAction(football, id, (m) => ({ item: mutation(m) }), syncAfter(football.read()[id]));
  // As with the other sports: closing is when the record stops changing and starts being read, so it
  // is the last good moment to send anything still owed while the scorer is standing there.
  if (!message && football.read()[id]?.status === "closed") flushPending();
  return message;
}

// ---------------------------------------------------------------------------------------------------------
// Cricket

export function useCricketMatches(): Collection<CricketMatch> | null {
  return useSyncExternalStore(subscribe, cricket.get, () => null);
}

export function useCricketMatch(id: string): CricketMatch | null | undefined {
  const all = useCricketMatches();
  if (!all) return undefined;
  return all[id] ?? null;
}

export const saveCricketMatch = (match: CricketMatch) => void cricket.saveMany([match]);

/** Applies a change to a cricket match; returns an error message instead of throwing. */
export function updateCricketMatch(id: string, mutation: (m: CricketMatch) => CricketMatch): string | null {
  if (!cricket.read()[id]) return "Match not found.";
  const message = runAction(cricket, id, (m) => ({ item: mutation(m) }), syncAfter(cricket.read()[id]));
  // As with the other sports: closing is when the record stops changing and starts being read, so it
  // is the last good moment to send anything still owed while the scorer is standing there.
  if (!message && cricket.read()[id]?.status === "closed") flushPending();
  return message;
}

// ---------------------------------------------------------------------------------------------------------
// Athletics

export function useAthleticsEvents(): Collection<AthleticsEvent> | null {
  return useSyncExternalStore(subscribe, athletics.get, () => null);
}

export function useAthleticsEvent(id: string): AthleticsEvent | null | undefined {
  const all = useAthleticsEvents();
  if (!all) return undefined;
  return all[id] ?? null;
}

export const saveAthleticsEvent = (event: AthleticsEvent) => void athletics.saveMany([event]);

/** Applies a change to an athletics event; returns an error message instead of throwing. */
export function updateAthleticsEvent(id: string, mutation: (e: AthleticsEvent) => AthleticsEvent): string | null {
  if (!athletics.read()[id]) return "Event not found.";
  const message = runAction(athletics, id, (e) => ({ item: mutation(e) }));
  if (!message && athletics.read()[id]?.status === "closed") flushPending();
  return message;
}

// ---------------------------------------------------------------------------------------------------------
// Player cards and their private contacts

const CONTACTS_KEY = "cm.playerContacts.v1";

/**
 * Contacts linking cards to mobile numbers / emails. With the database, only rows this person added or that
 * are theirs can be read (reloaded when someone signs in); in prototype mode they live in this browser.
 */
const contacts = (() => {
  let cache: ContactRow[] | null = null;
  let latestLoad = 0;
  const whose = (rows: ContactRow[]) => rows.map((r) => ({ ...r, person: personFor(r.contact) }));
  const readLocal = (): ContactRow[] => {
    try {
      return whose(JSON.parse(localStorage.getItem(CONTACTS_KEY) ?? "[]") as ContactRow[]);
    } catch {
      return [];
    }
  };
  const set = (rows: ContactRow[]) => {
    cache = whose(rows);
    if (!remoteEnabled) {
      try {
        localStorage.setItem(CONTACTS_KEY, JSON.stringify(rows));
      } catch {
        // keep the in-memory copy
      }
    }
    emit();
  };
  return {
    get: (): ContactRow[] => (cache ??= remoteEnabled ? [] : readLocal()),
    current: (): ContactRow[] => (remoteEnabled ? (cache ?? []) : readLocal()),
    refreshLocal: () => {
      cache = remoteEnabled ? whose(cache ?? []) : readLocal();
    },
    reload: async () => {
      if (!remoteEnabled) return;
      // Sign-in can finish while an earlier (signed-out) load is still running: only the latest load counts.
      const request = ++latestLoad;
      try {
        const rows = await loadContacts();
        if (request === latestLoad) set(rows);
      } catch (e) {
        reportSyncError(`Couldn't load player contacts: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
    add: async (rows: ContactRow[]) => {
      const current = remoteEnabled ? (cache ?? []) : readLocal();
      set([...current, ...rows.filter((r) => !current.some((c) => c.playerId === r.playerId && c.contact === r.contact))]);
      if (remoteEnabled) {
        await insertContacts(rows).catch((e: Error) => reportSyncError(`Couldn't save the contact: ${e.message}`));
      }
    },
  };
})();

const YEARS_KEY = "cm.birthYears.v1";
type Years = Record<string, number | null>;

/** Years of birth this person may see: on their own card, and on cards they made. Never part of a card. */
const birthYears = (() => {
  let cache: Years | null = null;
  const readLocal = (): Years => {
    try {
      return JSON.parse(localStorage.getItem(YEARS_KEY) ?? "{}") as Years;
    } catch {
      return {};
    }
  };
  const set = (next: Years) => {
    cache = next;
    emit();
  };
  return {
    get: (): Years => (cache ??= remoteEnabled ? {} : readLocal()),
    reload: async () => {
      if (!remoteEnabled) return;
      const who = userCache;
      if (!who) return set({});
      try {
        const rows = await loadPlayerDetails();
        if (who === userCache) set(Object.fromEntries(rows.map((r) => [r.playerId, r.birthYear])));
      } catch {
        // The age is a nicety; the card is complete without it.
      }
    },
    save: async (cardId: string, year: number | null): Promise<string | null> => {
      if (remoteEnabled) {
        try {
          await savePlayerDetails(cardId, year);
        } catch (e) {
          return worthRetrying(e) ? "The year of birth needs a connection to save. Try again when there is signal." : `Couldn't save the year of birth: ${e instanceof Error ? e.message : String(e)}`;
        }
      }
      const next = { ...birthYears.get(), [cardId]: year };
      if (!remoteEnabled) {
        try {
          localStorage.setItem(YEARS_KEY, JSON.stringify(next));
        } catch {
          // keep the in-memory copy
        }
      }
      set(next);
      return null;
    },
  };
})();

const NO_YEARS: Years = {};

/** Years of birth visible to this person, by player card. */
export const useBirthYears = (): Years => useSyncExternalStore(subscribe, birthYears.get, () => NO_YEARS);

/** Saves a year of birth somewhere only the player and the card's creator can read. Returns a message on failure. */
export const saveBirthYear = (cardId: string, year: number | null): Promise<string | null> => birthYears.save(cardId, year);

export function usePlayers(): Collection<PlayerCard> | null {
  return useSyncExternalStore(subscribe, players.get, () => null);
}

export function usePlayer(id: string): PlayerCard | null | undefined {
  const list = usePlayers();
  if (list === null) return undefined;
  return list[id] ?? null;
}

const NO_CONTACTS: ContactRow[] = [];

/** Contacts visible to this person (see `contacts`). */
export function usePlayerContacts(): ContactRow[] {
  return useSyncExternalStore(subscribe, contacts.get, () => NO_CONTACTS);
}

/** Saves a new card, then its contacts (the database only accepts contacts for a card that exists). */
export function savePlayerCard(card: PlayerCard, rows: ContactRow[]): Promise<void> {
  return players.saveMany([card]).then(() => contacts.add(rows));
}

/**
 * Turns "name + mobile / email" into a player card: the card already registered to that contact (made by
 * anyone), or a new one. Every player in a match, team or tournament is entered this way.
 */
export async function ensureCards(
  rows: { name: string; contact: string; jersey?: string }[],
  by: string,
  sport?: AnySport,
): Promise<{ cardId: string; name: string; jersey?: string }[]> {
  const out: { cardId: string; name: string; jersey?: string }[] = [];
  const seen = new Map<string, string>();
  for (const row of rows) {
    let cardId = seen.get(row.contact) ?? contacts.current().find((c) => c.contact === row.contact)?.playerId ?? null;
    if (!cardId && remoteEnabled) cardId = await findPlayerId(row.contact);
    if (!cardId) {
      const r = createCard({ name: row.name, contacts: [row.contact], sports: sport ? [sport] : [], by });
      await savePlayerCard(r.card, r.contacts);
      cardId = r.card.id;
    }
    seen.set(row.contact, cardId);
    const known = players.read()[cardId];
    out.push({ cardId, name: known?.name ?? row.name.trim(), jersey: row.jersey });
  }
  return out;
}



export const updatePlayerCard = (id: string, mutate: (card: PlayerCard) => PlayerCard) => players.update(id, mutate);

/** Links another number or email to a card. The card itself does not change: it says nothing about contacts. */
export const addPlayerContact = (row: ContactRow) => void contacts.add([row]);

/** Creates ready knockout matches / ties, fixes not-yet-started ones after corrections, and updates the phase. */
export function syncTournamentById(id: string) {
  // Somebody given one match to score may not write to the tournament it belongs to, and the database
  // says so. Trying anyway told them their change had not been saved, when it had. Whoever does run
  // the tournament picks the result up instead: see keepInStep.
  if (remoteEnabled && !mayWrite(tournaments.read()[id], userCache ?? null)) return;
  void Promise.all(all.map((c) => c.load())).then(() =>
    runTournamentAction(id, (t, data) => {
      const r = syncTournament(t, data);
      return {
        item: r.tournament,
        matches: [...r.created, ...r.updated],
        ties: [...r.ties, ...r.updatedTies],
        kabaddiMatches: r.kabaddi,
        khoKhoMatches: r.khokho,
        footballMatches: r.football,
        cricketMatches: r.cricket,
      };
    }),
  );
}

/** Whether the database would accept this person's change to a document. The same rule as `can_write`. */
export function mayWrite(doc: { organiser: string; scorers?: (string | { user: string })[] } | undefined, user: string | null): boolean {
  if (!doc || !user) return false;
  return doc.organiser === user || (doc.scorers ?? []).some((s) => (typeof s === "string" ? s : s.user) === user);
}

const pendingSync = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * Carries a result that arrived from another phone on into its tournament.
 *
 * The next round used to be made only on the phone that closed the match, which works when that phone
 * belongs to the organiser. A volunteer who joined through a scoring link could finish both
 * semi-finals and no final would ever appear. Now any open app that may write to the tournament does
 * it. Two of them doing so at once is safe: the second finds the fixture already has its match.
 */
function keepInStep(row: Row<unknown>) {
  if (!(row.collection in fixtureCollections)) return;
  const doc = row.data as { status?: string; tournament?: { id: string }; tie?: { id: string } };
  if (row.collection !== "ties" && doc.status !== "closed") return;
  const id = doc.tournament?.id ?? (doc.tie ? ties.read()[doc.tie.id]?.tournament?.id : undefined);
  if (!id || !mayWrite(tournaments.read()[id], userCache ?? null)) return;
  clearTimeout(pendingSync.get(id));
  pendingSync.set(
    id,
    setTimeout(() => {
      pendingSync.delete(id);
      syncTournamentById(id);
    }, 400),
  );
}

/** The same, for results that came in while this person's app was closed. */
function catchUp() {
  for (const t of Object.values(tournaments.read())) {
    if (t.phase !== "setup" && t.phase !== "complete" && mayWrite(t, userCache ?? null)) syncTournamentById(t.id);
  }
}

// ---------------------------------------------------------------------------------------------------------
// Scoring links

/** The collections holding something a volunteer can be asked to score. */
export type ScoredCollection = "matches" | "kabaddi" | "khokho" | "football" | "cricket" | "athletics";
const scored = { matches, kabaddi, khokho, football, cricket, athletics } as const;
/** Everything with a link that lets somebody in: matches to score, and teams to join. */
export type LinkedCollection = ScoredCollection | "teams";

const LINKS_KEY = "cm.scorerLinks.v1";
const localLinks = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(LINKS_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
};
const rememberLink = (key: string, code: string) => {
  try {
    localStorage.setItem(LINKS_KEY, JSON.stringify({ ...localLinks(), [key]: code }));
  } catch {
    // Storage blocked: the link works for as long as this tab is open.
  }
};

/**
 * The code for a match's scoring link or a team's invite link, made the first time somebody asks for it.
 *
 * It is never part of the record. Records are readable by everyone, so a code kept inside one was an
 * invitation to the whole internet, and the only reason nobody could use it was that joining did not work.
 */
export async function linkCode(collectionName: LinkedCollection, id: string, user: string, fresh = false): Promise<string> {
  const key = `${collectionName}/${id}`;
  if (!fresh) {
    const known = remoteEnabled ? await loadScorerCode(collectionName, id) : localLinks()[key];
    if (known) return known;
  }
  const code = inviteCode();
  if (remoteEnabled) await saveScorerCode(collectionName, id, code, user);
  else rememberLink(key, code);
  return code;
}

/** Joins a match as a scorer through its link. Returns a message when it cannot be done. */
export async function joinScoring(collectionName: ScoredCollection, id: string, code: string, user: string): Promise<string | null> {
  // The collections share the shape this needs; TypeScript cannot see that across a union of generics.
  const col = scored[collectionName] as unknown as ReturnType<typeof collection<Scorable>>;
  const invalid = "This scoring link is no longer valid. Ask the organiser for a new one.";
  if (!remoteEnabled) {
    if (localLinks()[`${collectionName}/${id}`] !== code) return invalid;
    return col.update(id, (m) => joinedByLink(m, user));
  }
  try {
    await joinScoringRemote(collectionName, id, code);
    const row = await fetchRow<Scorable>(collectionName, id);
    if (row) col.put({ ...row.data, version: row.version });
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : invalid;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Signed-in person

/**
 * With Supabase, the person signed in with a one-time code (email or SMS). In prototype mode, sign-in is
 * kept per browser tab (sessionStorage) so two tabs can act as two different people; new tabs start as the
 * last person signed in.
 */
const USER_KEY = "cm.user.v1";
let userCache: string | null | undefined;
let registrationChannel: ReturnType<typeof subscribeRegistrations> | null = null;

function setUserCache(user: string | null) {
  const changed = userCache !== user;
  userCache = user;
  contacts.refreshLocal();
  emit();
  if (changed && remoteEnabled) {
    // Which contacts and registrations are visible depends on who is signed in. Live updates for
    // registrations are filtered by the same rules, using the identity the subscription started with,
    // so it is restarted for the new person.
    void contacts.reload();
    void birthYears.reload();
    void registrations.reload();
    if (registrationChannel) void supabase().removeChannel(registrationChannel);
    registrationChannel = user ? subscribeRegistrations(() => void registrations.reload()) : null;
  }
}

let arrival: { contact: string | null; done: Promise<void> } | null = null;

/**
 * Somebody signed in, or out. Turns the number or email on their sign-in into the id records know them by.
 *
 * supabase-js announces the same person again whenever the tab is looked at, so a second announcement waits
 * for the first instead of asking again.
 */
function arrive(contact: string | null): Promise<void> {
  if (arrival && arrival.contact === contact) return arrival.done;
  const mine: { contact: string | null; done: Promise<void> } = { contact, done: Promise.resolve() };
  arrival = mine;
  if (!contact) {
    setMe(null);
    setUserCache(null);
    return mine.done;
  }

  const ask = async (attempt = 0): Promise<void> => {
    try {
      const found = await ensureMe();
      if (arrival !== mine) return;
      setMe({ ...found, contact });
      setUserCache(found.id);
    } catch (e) {
      if (arrival !== mine) return;
      if (attempt < RETRY_DELAYS.length && worthRetrying(e)) {
        await waitToRetry(RETRY_DELAYS[attempt]);
        if (arrival === mine) await ask(attempt + 1);
        return;
      }
      arrival = null; // The next announcement tries again.
      if (!userCache) reportSyncError(`Couldn't open your account: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const before = rememberedMe();
  if (before?.contact === contact) {
    // Known on this phone, so nothing has to wait for the answer: scoring opens without signal.
    setMe(before);
    setUserCache(before.id);
    void ask();
  } else {
    if (userCache) setUserCache(null);
    mine.done = ask();
  }
  return mine.done;
}

function readUser(): string | null {
  if (remoteEnabled) return null; // filled in by the auth listener
  try {
    return enter(sessionStorage.getItem(USER_KEY) ?? localStorage.getItem(USER_KEY));
  } catch {
    return null;
  }
}

/** Prototype mode: the person a stored number, email or username stands for. */
function enter(key: string | null): string | null {
  if (!key) {
    setMe(null);
    return null;
  }
  const person = localPerson(key, true);
  setMe({ id: person.id, name: person.name ?? null, username: person.username!, chosen: person.chosen, contact: person.contact });
  return person.id;
}

/** The signed-in person's id, as records hold it, or null when signed out. Their own details: useMe(). */
export function useUser(): string | null {
  return useSyncExternalStore(
    subscribe,
    () => (userCache === undefined ? (userCache = readUser()) : userCache),
    () => null,
  );
}

/** Prototype mode only: sign in as anyone, by number, email or username (no verification). */
export function setUser(key: string | null): string | null {
  if (remoteEnabled) {
    if (!key) void supabase().auth.signOut();
    return null;
  }
  try {
    for (const storage of [sessionStorage, localStorage]) {
      if (key) storage.setItem(USER_KEY, key);
      else storage.removeItem(USER_KEY);
    }
  } catch {
    // ignore
  }
  const id = enter(key);
  setUserCache(id);
  return id;
}

/** How a one-time code reaches a phone. Email ignores this. */
export type CodeChannel = "sms" | "whatsapp";

/**
 * Sends a one-time sign-in code.
 *
 * WhatsApp exists here because of Indian telecom rules rather than preference: sending an SMS to an
 * Indian number needs DLT registration with TRAI — an entity, a sender ID and every message
 * template approved in advance — which is weeks of paperwork and a registered business. WhatsApp is
 * not SMS, so none of that applies, and at a club in India every player already has it. The channel
 * only reaches Supabase for a phone number; an email code has one route.
 */
export async function sendSignInCode(identity: string, channel: CodeChannel = "sms"): Promise<string | null> {
  const auth = supabase().auth;
  const byEmail = identity.includes("@");
  const { error } = byEmail
    ? await auth.signInWithOtp({ email: identity, options: { shouldCreateUser: true } })
    : await auth.signInWithOtp({ phone: identity, options: { shouldCreateUser: true, channel } });
  if (!error) return null;
  if (error.status === 429) return "Too many codes requested. Wait a minute and try again.";
  if (error.status === 504 || error.status === 500) {
    // The auth service couldn't hand the message to the sender (SMTP or the SMS / WhatsApp provider).
    const sender = byEmail ? "email" : channel === "whatsapp" ? "WhatsApp" : "SMS";
    return `The code couldn't be sent: the ${sender} sender didn't accept it (error ${error.status}). Please try again later or tell the organiser.`;
  }
  // Supabase says "Unsupported phone provider" when no SMS or WhatsApp provider is configured, which
  // reads to a player as though their number were wrong. Say what it actually means.
  if (/unsupported phone provider/i.test(error.message)) {
    return channel === "whatsapp"
      ? "WhatsApp codes aren't switched on for this app yet. Use email instead."
      : "SMS codes aren't switched on for this app yet. Try WhatsApp, or use email instead.";
  }
  return error.message;
}

export async function verifySignInCode(identity: string, code: string): Promise<string | null> {
  const auth = supabase().auth;
  const { error } = identity.includes("@")
    ? await auth.verifyOtp({ email: identity, token: code.trim(), type: "email" })
    : await auth.verifyOtp({ phone: identity, token: code.trim(), type: "sms" });
  return error ? error.message : null;
}

// ---------------------------------------------------------------------------------------------------------
// Sports meets and team registrations

export function useMeets(): Collection<Meet> | null {
  return useSyncExternalStore(subscribe, meets.get, () => null);
}

export function useMeet(id: string): Meet | null | undefined {
  const list = useMeets();
  if (list === null) return undefined;
  return list[id] ?? null;
}

/** Saves a new meet and the tournament of each event (tournaments first, so the meet never points at nothing). */
export function saveMeet(meet: Meet, eventTournaments: Tournament[], eventAthletics: AthleticsEvent[] = []) {
  // The events first, so the meet never points at something that is not there yet.
  void Promise.all([tournaments.saveMany(eventTournaments), athletics.saveMany(eventAthletics)]).then(() => meets.saveMany([meet]));
}

export const updateMeet = (id: string, mutate: (m: Meet) => Meet) => meets.update(id, mutate);

/** Changes a meet together with one event's tournament (e.g. its admins), or adds / removes an event. */
export function runMeetAction(
  id: string,
  action: (
    m: Meet,
    all: Collection<Tournament>,
    athleticsEvents: Collection<AthleticsEvent>,
  ) => {
    meet: Meet;
    tournament?: Tournament;
    newTournament?: Tournament;
    deleteTournament?: string;
    /** An athletics event created alongside the meet event, for an athletics event. */
    newAthletics?: AthleticsEvent;
    /** An athletics event changed with the meet, such as its admins. */
    athletics?: AthleticsEvent;
    deleteAthletics?: string;
  },
): string | null {
  let result: ReturnType<typeof action> | null = null;
  return meets.update(
    id,
    (m) => {
      result = action(m, tournaments.read(), athletics.read());
      return result.meet;
    },
    () => {
      if (!result) return;
      if (result.newTournament) void tournaments.saveMany([result.newTournament]);
      if (result.tournament) tournaments.update(result.tournament.id, () => result!.tournament!);
      if (result.deleteTournament) tournaments.remove(result.deleteTournament);
      if (result.newAthletics) void athletics.saveMany([result.newAthletics]);
      if (result.athletics) athletics.update(result.athletics.id, () => result!.athletics!);
      if (result.deleteAthletics) athletics.remove(result.deleteAthletics);
    },
  );
}

const REGISTRATIONS_KEY = "cm.registrations.v1";

/**
 * Registrations visible to this person. With the database, the rules decide which (their own requests, and
 * the requests of events they manage), reloaded on sign-in and on every change; in prototype mode all of them.
 */
const registrations = (() => {
  let cache: Registration[] | null = null;
  let latestLoad = 0;
  const readLocal = (): Registration[] => {
    try {
      return JSON.parse(localStorage.getItem(REGISTRATIONS_KEY) ?? "[]") as Registration[];
    } catch {
      return [];
    }
  };
  const set = (rows: Registration[]) => {
    cache = rows;
    if (!remoteEnabled) {
      try {
        localStorage.setItem(REGISTRATIONS_KEY, JSON.stringify(rows));
      } catch {
        // keep the in-memory copy
      }
    }
    emit();
  };
  const current = () => (remoteEnabled ? (cache ?? []) : readLocal());
  return {
    get: (): Registration[] => (cache ??= remoteEnabled ? [] : readLocal()),
    current,
    refreshLocal: () => {
      if (!remoteEnabled) cache = readLocal();
    },
    reload: async () => {
      if (!remoteEnabled) return;
      const request = ++latestLoad;
      try {
        const rows = await loadRegistrations<Registration>();
        if (request === latestLoad) set(rows);
      } catch (e) {
        reportSyncError(`Couldn't load registrations: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
    add: async (reg: Registration): Promise<string | null> => {
      if (remoteEnabled) {
        try {
          await insertRegistration(reg);
        } catch (e) {
          return `Couldn't send the request: ${e instanceof Error ? e.message : String(e)}`;
        }
      }
      set([...current(), reg]);
      return null;
    },
    /** Saves a decision; refuses if someone else decided first. */
    replace: async (reg: Registration, expected: number): Promise<string | null> => {
      if (remoteEnabled) {
        try {
          if (!(await updateRegistration(reg, expected))) {
            void registrations.reload();
            return "Someone else updated this request first. It has been refreshed.";
          }
        } catch (e) {
          return `Couldn't save: ${e instanceof Error ? e.message : String(e)}`;
        }
      }
      set(current().map((r) => (r.id === reg.id ? { ...reg, version: expected + 1 } : r)));
      return null;
    },
    remove: async (id: string): Promise<string | null> => {
      if (remoteEnabled) {
        try {
          await deleteRegistrationRow(id);
        } catch (e) {
          return `Couldn't withdraw: ${e instanceof Error ? e.message : String(e)}`;
        }
      }
      set(current().filter((r) => r.id !== id));
      return null;
    },
  };
})();

const NO_REGISTRATIONS: Registration[] = [];

export function useRegistrations(): Registration[] {
  return useSyncExternalStore(subscribe, registrations.get, () => NO_REGISTRATIONS);
}

export const sendRegistration = (reg: Registration) => registrations.add(reg);
export const withdrawRegistration = (id: string) => registrations.remove(id);

/**
 * Applies a decision on a registration. For an approval, `tournament` adds the team to the event's
 * tournament first; the request is marked approved once that is saved.
 */
export async function decideRegistration(
  reg: Registration,
  decide: (r: Registration, t: Tournament | undefined) => { registration: Registration; tournament?: Tournament },
  tournamentId?: string,
): Promise<string | null> {
  let result: ReturnType<typeof decide> | null = null;
  try {
    result = decide(reg, tournamentId ? tournaments.read()[tournamentId] : undefined);
  } catch (e) {
    if (e instanceof MutationError) return e.message;
    throw e;
  }
  if (result.tournament && tournamentId) {
    const err = tournaments.update(tournamentId, (t) => decide(reg, t).tournament!);
    if (err) return err;
  }
  return registrations.replace(result.registration, reg.version);
}

// ---------------------------------------------------------------------------------------------------------
// Teams

export function useTeams(): Collection<Team> | null {
  return useSyncExternalStore(subscribe, teams.get, () => null);
}

export function useTeam(id: string): Team | null | undefined {
  const list = useTeams();
  if (list === null) return undefined;
  return list[id] ?? null;
}

export const saveTeam = (team: Team) => teams.saveMany([team]);
export const updateTeam = (id: string, mutate: (t: Team) => Team) => teams.update(id, mutate);

/**
 * Joins a team through its invite link as the signed-in person, with their own card (created from their
 * sign-in if they don't have one yet).
 */
export async function joinTeamByLink(team: Team, code: string, name: string, user: string): Promise<string | null> {
  const contact = currentMe()?.contact;
  if (!contact) return "Sign in with your mobile number first.";
  // The database checks the code too, and says the same. Here it saves making a card for nothing.
  if (!remoteEnabled && localLinks()[`teams/${team.id}`] !== code) return "This invite link is no longer valid. Ask the captain for a new one.";
  try {
    const mine = Object.values(players.read()).find((card) => ownsCard(card, contacts.current(), user));
    const [member] = mine ? [{ cardId: mine.id, name: name.trim() || mine.name }] : await ensureCards([{ name, contact }], user, team.sport);
    if (!remoteEnabled) return teams.update(team.id, (t) => joinTeam(t, member));
    const version = await joinTeamRemote(team.id, code, member.cardId, member.name);
    teams.put({ ...joinTeam(team, member), version });
    return null;
  } catch (e) {
    if (e instanceof MutationError) return namesInText(e.message);
    return e instanceof Error ? e.message : String(e);
  }
}
