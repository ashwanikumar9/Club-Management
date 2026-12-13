/**
 * Client error capture (requirement A8).
 *
 * You cannot support a pilot you cannot see failing. A volunteer scorer will not file a bug report;
 * they will put the phone down and go back to paper. This keeps a short local log of what went wrong
 * and where, so the organiser can read it out or send it afterwards.
 *
 * Deliberately local-only. Shipping errors to a third-party service would mean sending match content
 * and identities off-device for a product whose whole privacy story is that contacts stay put.
 */
export interface ErrorReport {
  id: string;
  at: string;
  message: string;
  /** Where in the app it happened, e.g. "/matches/abc/score". */
  path: string;
  /** The match being scored when it happened, when there is one. */
  matchId?: string;
  stack?: string;
  userAgent?: string;
}

const KEY = "cm.errors.v1";
const LIMIT = 20;

/**
 * Redacts anything that looks like a contact.
 *
 * An error message often quotes the value that caused it, and in this app that value is frequently a
 * mobile number or an email. A log the organiser might forward must not carry them.
 */
export function redact(text: string): string {
  return text
    .replace(/\+?\d[\d\s-]{8,}\d/g, "[number]")
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[email]");
}

function readAll(storage: Storage): ErrorReport[] {
  try {
    const raw = storage.getItem(KEY);
    const value: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? (value as ErrorReport[]) : [];
  } catch {
    return [];
  }
}

export function recordError(
  input: { message: string; path: string; matchId?: string; stack?: string; userAgent?: string },
  storage: Storage,
  now: Date = new Date(),
): ErrorReport {
  const report: ErrorReport = {
    id: `${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`,
    at: now.toISOString(),
    message: redact(input.message).slice(0, 500),
    path: input.path,
    matchId: input.matchId,
    stack: input.stack ? redact(input.stack).slice(0, 2000) : undefined,
    userAgent: input.userAgent,
  };

  // Newest first and capped: a failure loop must not fill storage and take the match down with it.
  const next = [report, ...readAll(storage)].slice(0, LIMIT);
  try {
    storage.setItem(KEY, JSON.stringify(next));
  } catch {
    // If storage is full, the error log is the first thing to sacrifice.
  }
  return report;
}

export function listErrors(storage: Storage): ErrorReport[] {
  return readAll(storage);
}

export function clearErrors(storage: Storage): void {
  try {
    storage.removeItem(KEY);
  } catch {
    // Nothing to do; the list is already unreadable.
  }
}

/** A plain-text summary the organiser can paste into a message. */
export function errorSummary(reports: ErrorReport[]): string {
  if (reports.length === 0) return "No errors recorded on this device.";
  return reports
    .map((r) => `${r.at} · ${r.path}${r.matchId ? ` · match ${r.matchId}` : ""}\n${r.message}`)
    .join("\n\n");
}
