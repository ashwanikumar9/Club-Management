/**
 * Offline write queue (requirements A1-A4).
 *
 * Scoring must never wait for the network and must never be lost to it. The store already applies a
 * change locally before writing it, which covers a brief blip. This queue covers the rest: a scorer
 * whose phone has no signal for a whole game, or who reloads the page mid-match.
 *
 * The queue holds *intents*, not functions. A closure cannot survive a page reload, and surviving a
 * reload is the entire point: an intent is a small serialisable record of what the scorer did, which can
 * be stored, restored, and replayed onto whatever version of the document the server has by then.
 */
import {
  addPoint,
  changeRules,
  closeMatch,
  deletePoint,
  editPoint,
  insertPoint,
  reopenMatch,
  setDecidingToss,
  setLatestPointDetail,
  setOutcome,
  setToss,
  startMatch,
  undoLast,
  updateSettings,
} from "../rally/mutations";
import type { Match, SideKey } from "../rally/types";

/** One scoring action, in a form that survives a reload. */
export interface Intent {
  id: string;
  collection: string;
  docId: string;
  kind: string;
  payload: unknown;
  at: string;
}

/** The small slice of `localStorage` this module needs, so it can be tested without a browser. */
export interface QueueStorage {
  read(): string | null;
  write(value: string): void;
}

export type SendResult = { status: "ok" } | { status: "conflict" } | { status: "fail" };

export interface FlushResult {
  /** Intents the server accepted in this flush. */
  synced: number;
  /** Intents still waiting afterwards. */
  pending: number;
}

export interface Queue {
  enqueue(intent: Intent): void;
  pending(docId?: string): Intent[];
  flush(send: (intent: Intent) => Promise<SendResult>): Promise<FlushResult>;
  unsynced(): string[];
  discard(docId: string): void;
}

const STORAGE_KEY_NOTE = "The queue owns the whole value it is given, so it is stored as a plain array.";

function parse(raw: string | null): Intent[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? (value as Intent[]) : [];
  } catch {
    // A corrupt queue must not stop the scorer from scoring. Start clean rather than throwing.
    return [];
  }
}

export function createQueue(storage: QueueStorage): Queue {
  void STORAGE_KEY_NOTE;
  let intents: Intent[] = parse(storage.read());

  /**
   * Storage can be full, blocked by private browsing, or simply absent. None of those may interrupt a
   * match, so a failed write leaves the in-memory queue intact and the scorer carries on. The cost is
   * that a reload in that state loses the queue, which is strictly better than refusing the point.
   */
  const persist = () => {
    try {
      storage.write(JSON.stringify(intents));
    } catch {
      // Intentionally ignored; see above.
    }
  };

  return {
    enqueue(intent) {
      // Retries re-enqueue the same intent. Keying on the id is what stops a point being counted twice.
      if (intents.some((existing) => existing.id === intent.id)) return;
      intents = [...intents, intent];
      persist();
    },

    pending(docId) {
      return docId ? intents.filter((intent) => intent.docId === docId) : [...intents];
    },

    async flush(send) {
      let synced = 0;
      // Strictly in order, and stop at the first failure: a later point must never reach the server
      // before an earlier one, or the replayed log would be in the wrong sequence.
      while (intents.length > 0) {
        const [next] = intents;
        const result = await send(next);
        if (result.status === "fail") break;
        intents = intents.slice(1);
        synced += 1;
        persist();
      }
      return { synced, pending: intents.length };
    },

    unsynced() {
      return [...new Set(intents.map((intent) => intent.docId))];
    },

    discard(docId) {
      intents = intents.filter((intent) => intent.docId !== docId);
      persist();
    },
  };
}

type PayloadOf<K extends string> = Record<string, unknown> & { kind?: K };

function field<T>(payload: unknown, key: string): T {
  return (payload as Record<string, T>)[key];
}

/**
 * Replays one intent onto a match document.
 *
 * This is deliberately the same set of mutation functions the live scorer screen calls, rather than a
 * parallel "replay" implementation. Every mutation is a pure function of the document, so applying an
 * intent to the server's newer version produces the same result as if the two scorers had been on one
 * device all along. A second code path here would be a second set of bugs.
 */
export function applyIntent(match: Match, intent: Intent): Match {
  const p = intent.payload as PayloadOf<string>;
  const by = field<string>(p, "by");

  switch (intent.kind) {
    case "startMatch":
      return startMatch(match, by);
    case "setToss":
      return setToss(match, by, field(p, "toss"));
    case "setDecidingToss":
      return setDecidingToss(match, by, field<SideKey>(p, "firstServer"), field<SideKey>(p, "left"));
    case "addPoint":
      return addPoint(match, field<SideKey>(p, "side"), by).match;
    case "setLatestPointDetail":
      return setLatestPointDetail(match, by, field<string>(p, "eventId"), field(p, "detail"));
    case "undoLast":
      return undoLast(match, field<string>(p, "expectedEventId"), by);
    case "closeMatch":
      return closeMatch(match, by, field(p, "outcome"));
    case "setOutcome":
      return setOutcome(match, by, field(p, "outcome"));
    case "reopenMatch":
      return reopenMatch(match, by);
    case "editPoint":
      return editPoint(match, by, field<string>(p, "eventId"), field(p, "changes"));
    case "insertPoint":
      return insertPoint(match, by, field<SideKey>(p, "side"), field<string | null>(p, "beforeEventId"));
    case "deletePoint":
      return deletePoint(match, by, field<string>(p, "eventId"));
    case "changeRules":
      return changeRules(match, field(p, "rules"), by);
    case "updateSettings":
      return updateSettings(match, by, field(p, "settings"));
    default:
      throw new Error(`Unknown intent kind: ${intent.kind}`);
  }
}
