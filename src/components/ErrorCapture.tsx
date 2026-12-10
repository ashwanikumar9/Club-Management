"use client";

import { useEffect } from "react";
import { recordError } from "@/lib/errors/report";

/**
 * Catches what would otherwise be a silent failure (requirement A8).
 *
 * A scorer whose screen stops responding does not file a bug report. Mounting this once means that
 * whatever went wrong is at least written down, with the page it happened on, ready for the
 * organiser to read off the pre-event check page afterwards.
 */
export function ErrorCapture() {
  useEffect(() => {
    // The path is read at the moment of the error rather than through usePathname. This component is
    // mounted in the root layout, and a navigation hook there forces every page to render
    // dynamically, which broke prerendering of the match pages.
    const where = () => {
      const path = window.location.pathname;
      return { path, matchId: path.match(/\/matches\/([^/]+)/)?.[1] };
    };

    const onError = (event: ErrorEvent) => {
      const { path, matchId } = where();
      recordError(
        {
          message: event.message || "Unknown error",
          path,
          matchId,
          stack: event.error instanceof Error ? event.error.stack : undefined,
          userAgent: navigator.userAgent,
        },
        localStorage,
      );
    };

    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const { path, matchId } = where();
      recordError(
        {
          message: reason instanceof Error ? reason.message : String(reason),
          path,
          matchId,
          stack: reason instanceof Error ? reason.stack : undefined,
          userAgent: navigator.userAgent,
        },
        localStorage,
      );
    };

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);

  return null;
}
