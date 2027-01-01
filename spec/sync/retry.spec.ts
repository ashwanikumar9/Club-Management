import { afterEach, describe, expect, it, vi } from "vitest";
import { asError } from "@/lib/remote";
import { worthRetrying } from "@/lib/errors/network";

/**
 * Which failed writes are worth retrying.
 *
 * This decides more than it looks like it does. Writes to one match are queued, so retrying for a
 * minute holds up every change made after it — a match whose first write hit a real error once sat
 * with its toss and opening raids stuck behind a request that was never going to succeed. So the
 * rule has to be narrow: retry when the request could not reach the server, and not when the
 * server answered and said no.
 */
afterEach(() => {
  vi.unstubAllGlobals();
});

const offline = (value: boolean) => vi.stubGlobal("navigator", { onLine: value });

describe("worthRetrying", () => {
  it("retries when the browser says there is no connection, whatever the error", () => {
    offline(false);
    expect(worthRetrying(new Error("row-level security"))).toBe(true);
  });

  it("retries a fetch that could not reach the host", () => {
    offline(true);
    // fetch() rejects with a TypeError when the request never reached a server at all.
    expect(worthRetrying(new TypeError("Failed to fetch"))).toBe(true);
  });

  it("retries errors that name the network or a timeout", () => {
    offline(true);
    expect(worthRetrying(new Error("network request failed"))).toBe(true);
    expect(worthRetrying(new Error("Request timeout after 30s"))).toBe(true);
  });

  it("does not retry a refusal the server actually sent", () => {
    offline(true);
    // These answered. Retrying is useless and blocks every later change to the same match.
    expect(worthRetrying(new Error("new row violates row-level security policy"))).toBe(false);
    expect(worthRetrying(new Error('duplicate key value violates unique constraint "documents_pkey"'))).toBe(false);
    expect(worthRetrying(new Error("JWT expired"))).toBe(false);
  });

  it("does not retry something that is not an error at all", () => {
    offline(true);
    expect(worthRetrying("nope")).toBe(false);
    expect(worthRetrying(undefined)).toBe(false);
    expect(worthRetrying(null)).toBe(false);
  });

  it("copes where there is no navigator, as in a server render", () => {
    vi.stubGlobal("navigator", undefined);
    expect(() => worthRetrying(new Error("whatever"))).not.toThrow();
    expect(worthRetrying(new TypeError("Failed to fetch"))).toBe(true);
  });

  it("recognises a lost connection in the shape the database client really reports it", () => {
    offline(true);
    // Not an Error at all: a plain object, which is why none of these were ever retried.
    const reported = (message: string) => ({ message, details: "", hint: "", code: "" });
    for (const message of ["TypeError: Failed to fetch", "TypeError: Load failed", "TypeError: NetworkError when attempting to fetch resource."]) {
      expect(worthRetrying(reported(message))).toBe(false);
      expect(worthRetrying(asError(reported(message)))).toBe(true);
      expect(asError(reported(message)).message).toBe(message);
    }
  });

  it("still does not retry a refusal reported the same way", () => {
    offline(true);
    expect(worthRetrying(asError({ message: "new row violates row-level security policy", code: "42501" }))).toBe(false);
  });
});
