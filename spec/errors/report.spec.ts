/**
 * Requirement A8: client error capture.
 *
 * The negative assertions matter most. This log is designed to be read out or forwarded, so a mobile
 * number quoted inside an error message must not travel with it.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { clearErrors, errorSummary, listErrors, recordError, redact } from "../../src/lib/errors/report";

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => map.get(k) ?? null,
    key: (i: number) => [...map.keys()][i] ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => void map.set(k, v),
  } as Storage;
}

let storage: Storage;
beforeEach(() => {
  storage = memoryStorage();
});

describe("redaction", () => {
  it("removes a mobile number quoted in a message", () => {
    expect(redact("No card for +91 98765 43210")).toBe("No card for [number]");
  });

  it("removes an email", () => {
    expect(redact("riya.sharma@gmail.com is not a scorer")).toBe("[email] is not a scorer");
  });

  it("leaves a score alone", () => {
    expect(redact("Cannot undo at 21-19")).toBe("Cannot undo at 21-19");
  });
});

describe("recording", () => {
  it("stores an error with its path and match", () => {
    recordError({ message: "boom", path: "/matches/m1/score", matchId: "m1" }, storage);
    expect(listErrors(storage)[0]).toMatchObject({ message: "boom", path: "/matches/m1/score", matchId: "m1" });
  });

  it("keeps the newest first", () => {
    recordError({ message: "first", path: "/" }, storage);
    recordError({ message: "second", path: "/" }, storage);
    expect(listErrors(storage).map((e) => e.message)).toEqual(["second", "first"]);
  });

  it("caps the log at 20, so a failure loop cannot fill storage", () => {
    for (let i = 0; i < 40; i += 1) recordError({ message: `e${i}`, path: "/" }, storage);
    expect(listErrors(storage)).toHaveLength(20);
    expect(listErrors(storage)[0].message).toBe("e39");
  });

  it("redacts a contact inside the stored message", () => {
    recordError({ message: "failed for +919876543210", path: "/" }, storage);
    expect(JSON.stringify(listErrors(storage))).not.toContain("919876543210");
  });

  it("truncates an enormous message rather than storing it whole", () => {
    recordError({ message: "x".repeat(5000), path: "/" }, storage);
    expect(listErrors(storage)[0].message.length).toBeLessThanOrEqual(500);
  });

  it("does not throw when storage refuses the write", () => {
    const hostile = {
      ...memoryStorage(),
      setItem() {
        throw new Error("QuotaExceededError");
      },
    } as unknown as Storage;
    expect(() => recordError({ message: "boom", path: "/" }, hostile)).not.toThrow();
  });

  it("recovers from a corrupt log instead of failing every later record", () => {
    storage.setItem("cm.errors.v1", "{not json");
    recordError({ message: "after corruption", path: "/" }, storage);
    expect(listErrors(storage)).toHaveLength(1);
  });
});

describe("summary", () => {
  it("says so plainly when there is nothing to report", () => {
    expect(errorSummary([])).toContain("No errors recorded");
  });

  it("names the path and match for each entry", () => {
    recordError({ message: "boom", path: "/matches/m1/score", matchId: "m1" }, storage);
    const text = errorSummary(listErrors(storage));
    expect(text).toContain("/matches/m1/score");
    expect(text).toContain("match m1");
  });
});

describe("clearing", () => {
  it("empties the log", () => {
    recordError({ message: "boom", path: "/" }, storage);
    clearErrors(storage);
    expect(listErrors(storage)).toEqual([]);
  });
});

/**
 * Every sport's refusal has to be a MutationError, or the store rethrows it and the scorer's tap is
 * swallowed with nothing on screen. This is the regression that cost a scorer a duplicate shirt
 * number: the check fired, the throw escaped, and the error line never appeared.
 */
describe("sport refusals reach the screen", () => {
  it("each sport's error is a MutationError", async () => {
    const { MutationError } = await import("../../src/lib/errors/mutation");
    const [rally, football, kabaddi, khokho] = await Promise.all([
      import("../../src/lib/rally/mutations"),
      import("../../src/lib/football/mutations"),
      import("../../src/lib/kabaddi/mutations"),
      import("../../src/lib/khokho/mutations"),
    ]);
    expect(new rally.MutationError("x")).toBeInstanceOf(MutationError);
    expect(new football.FootballError("x")).toBeInstanceOf(MutationError);
    expect(new kabaddi.KabaddiError("x")).toBeInstanceOf(MutationError);
    expect(new khokho.KhoKhoError("x")).toBeInstanceOf(MutationError);
  });
});
