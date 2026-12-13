"use client";

import { useCallback, useEffect, useState } from "react";
import { clearErrors, errorSummary, listErrors, type ErrorReport } from "@/lib/errors/report";
import { isRemote, useUser } from "@/lib/store";

/**
 * Pre-event check (requirement A6).
 *
 * Problems found at nine in the morning on match day do not get fixed. This page answers, in one
 * place, the questions that otherwise surface mid-match: am I signed in, can this device reach the
 * database, will my work survive losing signal, and is anything still unsent.
 *
 * Every check is performed rather than assumed. A green tick here means something was tried and
 * worked, which is the only kind of reassurance worth printing.
 */
type State = "checking" | "pass" | "warn" | "fail";

interface Check {
  key: string;
  label: string;
  state: State;
  detail: string;
}

const ICON: Record<State, string> = { checking: "…", pass: "✓", warn: "!", fail: "✗" };
const COLOUR: Record<State, string> = {
  checking: "text-muted",
  pass: "text-emerald-600",
  warn: "text-amber-600",
  fail: "text-red-600",
};

export default function CheckPanel() {
  const user = useUser();
  const [checks, setChecks] = useState<Check[]>([]);
  const [running, setRunning] = useState(false);
  const [errors, setErrors] = useState<ErrorReport[]>([]);

  const run = useCallback(async () => {
    setRunning(true);
    const results: Check[] = [];

    results.push(
      user
        ? { key: "signin", label: "Signed in", state: "pass", detail: "You can be given scoring access." }
        : {
            key: "signin",
            label: "Signed in",
            state: "fail",
            detail: "Sign in from the top right. Without it you cannot score or be added as a scorer.",
          },
    );

    // Local storage is what keeps a match alive through a reload with no signal. Private browsing and
    // a full quota both break it silently, so it is worth writing a byte and reading it back.
    let storage: Check;
    try {
      const probe = `rally.check.${Date.now()}`;
      localStorage.setItem(probe, "1");
      const ok = localStorage.getItem(probe) === "1";
      localStorage.removeItem(probe);
      storage = ok
        ? { key: "storage", label: "Offline storage", state: "pass", detail: "A match survives a reload on this device." }
        : {
            key: "storage",
            label: "Offline storage",
            state: "fail",
            detail: "This browser accepted a write but did not keep it. Do not score on this device.",
          };
    } catch {
      storage = {
        key: "storage",
        label: "Offline storage",
        state: "fail",
        detail: "Blocked, probably private browsing. A reload would lose the match. Use a normal window.",
      };
    }
    results.push(storage);

    if (!isRemote) {
      results.push({
        key: "database",
        label: "Database",
        state: "warn",
        detail: "Prototype mode: data stays in this browser and no other device can see it.",
      });
    } else {
      try {
        const response = await fetch("/api/health", { cache: "no-store" });
        const body = (await response.json()) as { database?: string; ms?: number };
        results.push(
          response.ok
            ? {
                key: "database",
                label: "Database",
                state: "pass",
                detail: `Reachable${body.ms ? ` in ${body.ms} ms` : ""}. Live scores will reach other devices.`,
              }
            : {
                key: "database",
                label: "Database",
                state: "fail",
                detail: `Not reachable (${body.database ?? response.status}). Scores will queue on this device until it is.`,
              },
        );
      } catch (error) {
        results.push({
          key: "database",
          label: "Database",
          state: "fail",
          detail: `Could not be reached: ${error instanceof Error ? error.message : "unknown error"}.`,
        });
      }
    }

    results.push(
      navigator.onLine
        ? { key: "network", label: "Network", state: "pass", detail: "This device reports a connection." }
        : {
            key: "network",
            label: "Network",
            state: "warn",
            detail: "Offline. Scoring still works and will sync when the signal returns.",
          },
    );

    setChecks(results);
    setErrors(listErrors(localStorage));
    setRunning(false);
  }, [user]);

  useEffect(() => {
    // Deferred to a microtask so the first setState does not happen synchronously inside the effect
    // body, which React flags as a cascading render. The checks are genuinely asynchronous anyway.
    let cancelled = false;
    queueMicrotask(() => {
      if (!cancelled) void run();
    });
    return () => {
      cancelled = true;
    };
  }, [run]);

  const worst = checks.some((c) => c.state === "fail")
    ? "fail"
    : checks.some((c) => c.state === "warn")
      ? "warn"
      : "pass";

  return (
    <section className="space-y-4">
      <div>
        <h1 className="text-xl font-bold tracking-tight">Pre-event check</h1>
        <p className="mt-1 text-sm text-muted">
          Run this on every phone that will score, before the first match. Each line below was tested just
          now, not assumed.
        </p>
      </div>

      {checks.length > 0 && (
        <p
          data-testid="check-summary"
          className={`rounded-xl border border-border bg-surface p-3 text-sm font-semibold ${COLOUR[worst as State]}`}
        >
          {worst === "pass"
            ? "Ready to score."
            : worst === "warn"
              ? "Usable, with the warnings below."
              : "Not ready. Fix the failures below before the first match."}
        </p>
      )}

      <ul className="space-y-2">
        {checks.map((check) => (
          <li key={check.key} data-testid={`check-${check.key}`} className="rounded-xl border border-border bg-surface p-3">
            <p className="flex items-center gap-2 text-sm font-semibold">
              <span className={COLOUR[check.state]} aria-hidden="true">
                {ICON[check.state]}
              </span>
              {check.label}
            </p>
            <p className="mt-0.5 text-xs text-muted">{check.detail}</p>
          </li>
        ))}
      </ul>

      <section data-testid="error-log" className="rounded-xl border border-border bg-surface p-3">
        <p className="text-sm font-semibold">Problems recorded on this device</p>
        <p className="mt-0.5 text-xs text-muted">
          Anything that went wrong while scoring is written down here, with contacts stripped out, so it
          can be read out or sent on. Nothing leaves this phone on its own.
        </p>
        {errors.length === 0 ? (
          <p className="mt-2 text-xs text-muted">Nothing recorded.</p>
        ) : (
          <>
            <ul className="mt-2 space-y-1">
              {errors.slice(0, 5).map((e) => (
                <li key={e.id} className="rounded-lg bg-surface-2 p-2 text-xs">
                  <span className="text-muted">{e.path}</span> · {e.message}
                </li>
              ))}
            </ul>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                onClick={() => void navigator.clipboard.writeText(errorSummary(errors)).catch(() => undefined)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold"
              >
                Copy for support
              </button>
              <button
                type="button"
                onClick={() => {
                  clearErrors(localStorage);
                  setErrors([]);
                }}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold"
              >
                Clear
              </button>
            </div>
          </>
        )}
      </section>

      <button
        type="button"
        onClick={() => void run()}
        disabled={running}
        className="btn-grad rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
      >
        {running ? "Checking…" : "Run the checks again"}
      </button>
    </section>
  );
}
