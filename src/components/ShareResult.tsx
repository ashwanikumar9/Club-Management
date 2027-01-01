"use client";

import { useState } from "react";
import { shareText } from "@/lib/share/share";
import type { Match } from "@/lib/rally/types";

/**
 * Sharing a result (requirement A7).
 *
 * The thing an organiser actually wants after a match is the line they can paste into a group. The
 * native share sheet is used where the browser has one, because on a phone that is one tap to
 * WhatsApp; clipboard is the fallback, and the text itself is always visible so it can be copied by
 * hand if both are refused.
 *
 * The text carries no contact details by construction (see share.ts), which matters because this is
 * the one output designed to leave the app.
 */
export function ShareResult({ match }: { match: Match }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? undefined : `${window.location.origin}/matches/${match.id}`;
  const text = shareText(match, { url });

  const share = async () => {
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await (navigator as Navigator & { share: (d: { text: string }) => Promise<void> }).share({ text });
        return;
      } catch {
        // Cancelled, or refused by the browser. Fall through to the clipboard.
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="rounded-2xl border border-border bg-surface p-4">
      <h2 className="font-semibold">Share the result</h2>
      <p data-testid="share-text" className="mt-2 rounded-lg bg-surface-2 p-2 text-sm text-muted wrap-anywhere">
        {text}
      </p>
      <button
        type="button"
        data-testid="share-button"
        onClick={() => void share()}
        className="btn-grad mt-2 rounded-lg px-4 py-2 text-sm font-semibold text-white"
      >
        {copied ? "Copied" : "Share"}
      </button>
    </section>
  );
}
