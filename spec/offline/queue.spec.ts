/**
 * Requirements A1-A4: offline-durable match state, write queue with replay, conflict replay, recovery.
 *
 * Module to build: src/lib/offline/queue.ts
 *
 * Contract these tests assume:
 *   type Intent = { id: string; collection: string; docId: string; kind: string; payload: unknown; at: string }
 *   interface QueueStorage { read(): string | null; write(value: string): void }
 *   createQueue(storage: QueueStorage): Queue
 *   queue.enqueue(intent): void          // idempotent on intent.id
 *   queue.pending(docId?): Intent[]      // in enqueue order
 *   queue.flush(send): Promise<FlushResult>   // send(intent) resolves to ok | conflict | fail
 *   queue.unsynced(): string[]           // doc ids with pending intents, for the recovery screen
 *   applyIntent(match, intent): Match    // pure: replays one intent onto any version of the document
 *
 * Why a serialisable intent rather than a queued function: a closure cannot survive a page reload, and
 * surviving a reload is the whole point of A1.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { matchState } from "../../src/lib/rally/engine";
import { addPoint } from "../../src/lib/rally/mutations";
import { applyIntent, createQueue, type Intent, type QueueStorage } from "../../src/lib/offline/queue";
import { liveMatch, ORGANISER, score } from "../fixtures";

/** Stand-in for localStorage: one string, exactly like the real thing. */
function memoryStorage(seed: string | null = null): QueueStorage & { value: string | null } {
  return {
    value: seed,
    read() {
      return this.value;
    },
    write(next: string) {
      this.value = next;
    },
  };
}

function pointIntent(docId: string, side: "A" | "B", id: string): Intent {
  return { id, collection: "matches", docId, kind: "addPoint", payload: { side, by: ORGANISER }, at: new Date().toISOString() };
}

describe("A1/A2 — the queue persists across a reload", () => {
  let storage: ReturnType<typeof memoryStorage>;

  beforeEach(() => {
    storage = memoryStorage();
  });

  it("keeps queued writes when a new queue is built from the same storage", () => {
    const first = createQueue(storage);
    first.enqueue(pointIntent("m1", "A", "i1"));
    first.enqueue(pointIntent("m1", "B", "i2"));

    const afterReload = createQueue(storage);
    expect(afterReload.pending("m1").map((i) => i.id)).toEqual(["i1", "i2"]);
  });

  it("preserves enqueue order across documents", () => {
    const queue = createQueue(storage);
    queue.enqueue(pointIntent("m1", "A", "i1"));
    queue.enqueue(pointIntent("m2", "A", "i2"));
    queue.enqueue(pointIntent("m1", "B", "i3"));

    expect(queue.pending().map((i) => i.id)).toEqual(["i1", "i2", "i3"]);
    expect(queue.pending("m1").map((i) => i.id)).toEqual(["i1", "i3"]);
  });

  it("ignores a re-enqueued intent id, so a retry never double-counts a point", () => {
    const queue = createQueue(storage);
    const intent = pointIntent("m1", "A", "i1");
    queue.enqueue(intent);
    queue.enqueue(intent);

    expect(queue.pending("m1")).toHaveLength(1);
  });

  it("survives storage that throws when full, keeping the in-memory queue usable", () => {
    const hostile: QueueStorage = {
      read: () => null,
      write: () => {
        throw new Error("QuotaExceededError");
      },
    };
    const queue = createQueue(hostile);
    expect(() => queue.enqueue(pointIntent("m1", "A", "i1"))).not.toThrow();
    expect(queue.pending("m1")).toHaveLength(1);
  });
});

describe("A2 — flushing", () => {
  it("sends pending intents in order and clears the ones that were acknowledged", async () => {
    const storage = memoryStorage();
    const queue = createQueue(storage);
    queue.enqueue(pointIntent("m1", "A", "i1"));
    queue.enqueue(pointIntent("m1", "B", "i2"));

    const sent: string[] = [];
    const send = vi.fn(async (intent: Intent) => {
      sent.push(intent.id);
      return { status: "ok" as const };
    });

    await queue.flush(send);

    expect(sent).toEqual(["i1", "i2"]);
    expect(queue.pending("m1")).toHaveLength(0);
  });

  it("keeps an intent queued when the send fails, and stops rather than reordering", async () => {
    const storage = memoryStorage();
    const queue = createQueue(storage);
    queue.enqueue(pointIntent("m1", "A", "i1"));
    queue.enqueue(pointIntent("m1", "B", "i2"));

    const send = vi.fn(async (intent: Intent) =>
      intent.id === "i1" ? { status: "fail" as const } : { status: "ok" as const },
    );

    await queue.flush(send);

    expect(queue.pending("m1").map((i) => i.id)).toEqual(["i1", "i2"]);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("reports whether anything is still pending, so the UI can show a sync indicator", async () => {
    const storage = memoryStorage();
    const queue = createQueue(storage);
    queue.enqueue(pointIntent("m1", "A", "i1"));

    const result = await queue.flush(async () => ({ status: "fail" as const }));
    expect(result.pending).toBe(1);
    expect(result.synced).toBe(0);
  });
});

describe("A3 — conflict replay", () => {
  it("replays queued points onto the server's newer version and reaches the right score", () => {
    // This device scored 3 points for A offline. Meanwhile another scorer's 2 points for B reached the server.
    const base = liveMatch();
    const serverVersion = score(base, "B", 2);

    const intents = ["i1", "i2", "i3"].map((id) => pointIntent(base.id, "A", id));
    const replayed = intents.reduce((match, intent) => applyIntent(match, intent), serverVersion);

    expect(matchState(replayed).sets[0]).toMatchObject({ A: 3, B: 2 });
  });

  it("produces the same result as applying the points directly, so replay is not a special path", () => {
    const base = liveMatch();
    const direct = score(base, "A", 3);
    const replayed = ["i1", "i2", "i3"]
      .map((id) => pointIntent(base.id, "A", id))
      .reduce((match, intent) => applyIntent(match, intent), base);

    expect(matchState(replayed).sets).toEqual(matchState(direct).sets);
  });

  it("applies an intent to a document whose version has moved on, without throwing", () => {
    const base = liveMatch();
    const moved = { ...score(base, "B", 1), version: 7 };
    expect(() => applyIntent(moved, pointIntent(base.id, "A", "i1"))).not.toThrow();
  });
});

describe("A4 — recovery", () => {
  it("lists documents with unsynced writes so the scorer can be offered a resume", () => {
    const storage = memoryStorage();
    const queue = createQueue(storage);
    queue.enqueue(pointIntent("m1", "A", "i1"));
    queue.enqueue(pointIntent("m2", "A", "i2"));

    expect(queue.unsynced().sort()).toEqual(["m1", "m2"]);
  });

  it("drops a document's queue when the scorer chooses to discard it", () => {
    const storage = memoryStorage();
    const queue = createQueue(storage);
    queue.enqueue(pointIntent("m1", "A", "i1"));
    queue.enqueue(pointIntent("m2", "A", "i2"));

    queue.discard("m1");

    expect(queue.unsynced()).toEqual(["m2"]);
    expect(createQueue(storage).unsynced()).toEqual(["m2"]);
  });
});

describe("A1 — the live document itself is restorable", () => {
  it("a match recovered from storage carries the same computed state", () => {
    const match = score(liveMatch(), "A", 11);
    const restored = JSON.parse(JSON.stringify(match));
    expect(matchState(restored).sets).toEqual(matchState(match).sets);
  });

  it("a point added after recovery continues the same log", () => {
    const match = score(liveMatch(), "A", 11);
    const restored = JSON.parse(JSON.stringify(match));
    const next = addPoint(restored, "A", ORGANISER).match;
    expect(matchState(next).sets[0]).toMatchObject({ A: 12, B: 0 });
  });
});
