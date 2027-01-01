"use client";

import { useId, useState } from "react";
import { chooseUsername, useMe } from "@/lib/directory";
import { checkUsername, suggestUsername } from "@/lib/people";
import { myCards } from "@/lib/players/cards";
import { usePlayerContacts, usePlayers } from "@/lib/store";

/**
 * Picks the name everybody else sees. Starts from the name on the person's own player card when they have one,
 * because that is public already. Never from their number or email.
 */
export function UsernameForm({ onDone, onLater }: { onDone: () => void; onLater?: () => void }) {
  const me = useMe();
  const cards = usePlayers();
  const contacts = usePlayerContacts();
  const field = useId();
  const mine = cards && me ? myCards(Object.values(cards), contacts, me.id)[0] : undefined;
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const value = typed ?? (me?.chosen ? me.username : suggestUsername(mine?.name));
  const checked = checkUsername(value);
  const problem = error ?? (value.trim().length >= 3 && !checked.ok ? checked.error : null);

  async function save() {
    setBusy(true);
    const message = await chooseUsername(value);
    setBusy(false);
    setError(message);
    if (!message) onDone();
  }

  return (
    <div data-testid="username-form">
      <label htmlFor={field} className="mb-1 block text-sm font-medium">
        {me?.chosen ? "Change your username" : "Choose a username"}
      </label>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
            @
          </span>
          <input
            id={field}
            value={value}
            onChange={(e) => {
              setTyped(e.target.value.toLowerCase().replace(/[@\s]/g, ""));
              setError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void save();
              }
            }}
            maxLength={20}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="off"
            placeholder="riya.sharma"
            className="!pl-7"
          />
        </div>
        <button type="button" disabled={busy || !checked.ok} onClick={() => void save()} className="btn-grad shrink-0 rounded-lg px-4 text-sm font-semibold disabled:opacity-40">
          {busy ? "Saving…" : "Save"}
        </button>
      </div>
      {problem ? (
        <p role="alert" className="mt-1.5 text-sm text-danger">
          {problem}
        </p>
      ) : (
        <p className="mt-1.5 text-xs text-muted">Shown on matches you run or score. Your number and email are never shown.</p>
      )}
      {onLater && (
        <button type="button" onClick={onLater} className="mt-3 w-full rounded-xl border border-border py-2.5 text-sm font-medium">
          Later
        </button>
      )}
    </div>
  );
}
