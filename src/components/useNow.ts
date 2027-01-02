import { useCallback, useSyncExternalStore } from "react";
import { isFinished, type Played, type PlayedCollection } from "@/lib/match/autoclose";

/**
 * Current time, moving on every `everyMs` while `active`, and to the last `everyMs` it passed.
 *
 * Nothing (0) while a page is being built on the server: what time it was then is no use to whoever opens it.
 */
export function useNow(active: boolean, everyMs = 250): number {
  const subscribe = useCallback(
    (tick: () => void) => {
      if (!active) return () => {};
      const timer = setInterval(tick, everyMs);
      return () => clearInterval(timer);
    },
    [active, everyMs],
  );
  return useSyncExternalStore(
    subscribe,
    () => Math.floor(Date.now() / everyMs) * everyMs,
    () => 0,
  );
}

/** Whether play is over in a match that is still open. In kabaddi and kho-kho the clock alone decides that. */
export function useFinished<K extends PlayedCollection>(kind: K, doc: Played[K]): boolean {
  const now = useNow(doc.status === "live", 2000);
  return isFinished(kind, doc, now);
}
