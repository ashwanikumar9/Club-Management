/**
 * Whether a failed request is worth sending again.
 *
 * Only transport failures are. Retrying anything else is not merely useless: writes to one document
 * are queued, so a minute of pointless retries holds up every change made after it. A match whose
 * first write hit a real error would sit there with its toss and its opening raids stuck behind a
 * request that was never going to succeed.
 */
export function worthRetrying(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  // fetch() rejects with a TypeError when it cannot reach the host at all; a server that answered,
  // even to refuse, gives a structured error instead.
  // Safari says "Load failed", Firefox "NetworkError", Chrome "Failed to fetch".
  return error instanceof TypeError || (error instanceof Error && /fetch|network|timeout|load failed|did not answer/i.test(error.message));
}
