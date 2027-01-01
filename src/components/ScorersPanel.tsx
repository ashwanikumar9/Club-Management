"use client";

import { Glyph } from "@/components/Glyph";
import { useEffect, useState } from "react";
import { IDENTITY_ICON, identityKind } from "@/lib/identity";
import { addScorer, handOverScoring, isOrganiser, oneScorerAtATime, removeScorer, scorersOf, type Scorable } from "@/lib/match/access";
import { scorerCode, type ScoredCollection } from "@/lib/store";
import { IdentityForm } from "./IdentityForm";

/** Applies a change to the match on screen; returns a message when it is refused. */
export type Change = (mutation: <T extends Scorable>(m: T) => T) => string | null;

/**
 * Who may score this match and who is scoring now. Anyone with access can add a backup scorer
 * (e.g. when their battery is low); the current scorer can hand over; the organiser can remove people.
 */
export function ScorersPanel({
  match,
  user,
  collection,
  change,
  bare = false,
}: {
  match: Scorable;
  user: string;
  collection: ScoredCollection;
  change: Change;
  /** Inside something that already has a border and a heading. */
  bare?: boolean;
}) {
  const [error, setError] = useState<string | null>(null);
  const organiser = isOrganiser(match, user);
  const turns = oneScorerAtATime(match);
  const inControl = turns && match.activeScorer === user;
  const people = [
    { user: match.organiser, note: "Organiser" },
    ...scorersOf(match).map((s) => ({ user: s.user, note: s.addedBy ? `Added by ${s.addedBy === user ? "you" : s.addedBy}` : "Scorer" })),
  ];
  const run: Change = (mutation) => {
    const message = change(mutation);
    setError(message);
    return message;
  };

  return (
    <section className={bare ? "" : "rounded-2xl border border-border bg-surface p-4"} data-testid="scorers-panel">
      {!bare && <h2 className="font-semibold">Scoring access</h2>}
      <p className="mt-0.5 text-xs text-muted">
        {turns
          ? "One person scores at a time. Anyone listed can take over from the current score."
          : "Anyone listed can record. Agree who is tapping, so nothing goes in twice."}
      </p>

      {match.status !== "closed" && <ScorerLink key={match.id} id={match.id} collection={collection} user={user} organiser={organiser} />}

      <ul className="mt-3 divide-y divide-border">
        {people.map((p) => {
          const active = match.activeScorer === p.user;
          return (
            <li key={p.user} className="flex items-center gap-2 py-2 text-sm">
              <Glyph name={IDENTITY_ICON[identityKind(p.user)]} className="h-4 w-4 shrink-0 text-muted" />
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">
                  {p.user}
                  {p.user === user && <span className="font-normal text-muted"> (you)</span>}
                </div>
                <div className="text-xs text-muted">{p.note}</div>
              </div>
              {active && (
                <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-semibold text-accent">Scoring now</span>
              )}
              {inControl && !active && match.status === "live" && (
                <button
                  type="button"
                  onClick={() => run((m) => handOverScoring(m, user, p.user))}
                  className="shrink-0 rounded-lg border border-border px-2.5 py-1 text-xs font-medium"
                >
                  Hand over
                </button>
              )}
              {organiser && p.user !== match.organiser && (
                <button
                  type="button"
                  aria-label={`Remove ${p.user}`}
                  onClick={() => run((m) => removeScorer(m, user, p.user))}
                  className="shrink-0 rounded px-1.5 text-danger"
                >
                  <Glyph name="close" className="h-4 w-4" />
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {match.status !== "closed" && (
        <div className="mt-3">
          <p className="mb-1.5 text-sm font-medium">Give someone scoring access</p>
          <IdentityForm submitLabel="Add" onSubmit={(key) => change((m) => addScorer(m, user, key))} />
        </div>
      )}
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </section>
  );
}

/**
 * The one link that onboards a scorer (A5). Copying it is the common case at an event, so the button
 * is a copy rather than a QR code or an invitation flow: it has to work from a phone, in a hall, into
 * WhatsApp, in one tap.
 */
function ScorerLink({ id, collection, user, organiser }: { id: string; collection: ScoredCollection; user: string; organiser: boolean }) {
  const [copied, setCopied] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let here = true;
    scorerCode(collection, id, user)
      .then((c) => here && setCode(c))
      .catch(() => here && setFailed(true));
    return () => {
      here = false;
    };
  }, [collection, id, user]);

  const onRotate = () => {
    scorerCode(collection, id, user, true)
      .then((c) => {
        setCode(c);
        setFailed(false);
      })
      .catch(() => setFailed(true));
  };
  const url = code && typeof window !== "undefined" ? `${window.location.origin}/${collection}/${id}/join/${code}` : "";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard access is refused in some mobile browsers, so the link stays visible to copy by hand.
      setCopied(false);
    }
  };

  return (
    <div className="mt-3 rounded-xl border border-border bg-surface-2 p-3">
      <p className="text-sm font-semibold">Scoring link</p>
      <p className="mt-0.5 text-xs text-muted">
        Anyone who opens this signed in can score this match. They do not take over until they choose to.
      </p>
      {url ? (
        <p data-testid="scorer-link" className="mt-2 break-all rounded-lg bg-surface p-2 text-xs text-muted">
          {url}
        </p>
      ) : (
        <p className="mt-2 rounded-lg bg-surface p-2 text-xs text-muted">
          {failed ? "The link needs a connection. Add people by mobile number below, or try again when there is signal." : "Making the link…"}
        </p>
      )}
      <div className="mt-2 flex gap-2">
        <button type="button" disabled={!url} onClick={() => void copy()} className="btn-grad rounded-lg px-3 py-1.5 text-xs font-semibold text-white">
          {copied ? "Copied" : "Copy link"}
        </button>
        {organiser && (
          <button type="button" onClick={onRotate} className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold">
            New link
          </button>
        )}
      </div>
    </div>
  );
}
