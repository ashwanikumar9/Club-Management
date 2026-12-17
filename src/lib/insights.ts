/**
 * Short observations a commentator would make, for a viewer who just opened the page.
 *
 * The rule for everything in here: it must be true of the match, not of a team the writer likes.
 * So an insight names both sides where both are involved, counts rather than characterises, and
 * never says who is "dominant" or "under pressure" — it says what happened and lets the reader
 * draw that conclusion. A line that would read as needling if your side were on the wrong end of
 * it has been written wrong.
 */

export interface Insight {
  id: string;
  text: string;
}

/**
 * The longest unbroken run at the end of a sequence, and who holds it.
 *
 * Shared because every sport has the same question — who has the momentum right now — and the
 * same honest answer: the last N scoring events all went one way.
 */
export function currentRun<T>(events: T[], sideOf: (e: T) => string | null): { side: string; length: number } | null {
  let side: string | null = null;
  let length = 0;
  for (let i = events.length - 1; i >= 0; i--) {
    const s = sideOf(events[i]);
    if (s === null) continue;
    if (side === null) {
      side = s;
      length = 1;
    } else if (s === side) {
      length += 1;
    } else break;
  }
  return side && length >= 2 ? { side, length } : null;
}

/** How many times the lead changed hands, which is the honest measure of a close match. */
export function leadChanges(scores: { A: number; B: number }[]): number {
  let changes = 0;
  let leader: "A" | "B" | null = null;
  for (const s of scores) {
    const now = s.A > s.B ? "A" : s.B > s.A ? "B" : null;
    if (now && leader && now !== leader) changes += 1;
    if (now) leader = now;
  }
  return changes;
}

/** "3 points", "1 point" — the small grammar that makes a generated line read as written. */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}
