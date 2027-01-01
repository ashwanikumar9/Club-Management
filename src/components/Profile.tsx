"use client";

import { useId, useState } from "react";
import { saveProfile, useMe } from "@/lib/directory";
import { checkName, checkUsername, suggestUsername } from "@/lib/people";
import { myCards } from "@/lib/players/cards";
import { usePlayerContacts, usePlayers } from "@/lib/store";

/**
 * The name everybody sees, and the username others type to add this person. Only the name needs thought: the
 * username follows it until somebody types their own.
 *
 * Starts from the name on the person's own player card when they have one, which is public already. Never from
 * their number or email.
 */
export function ProfileForm({ onDone }: { onDone: () => void }) {
  const me = useMe();
  const cards = usePlayers();
  const contacts = usePlayerContacts();
  const nameField = useId();
  const usernameField = useId();
  const card = cards && me ? myCards(Object.values(cards), contacts, me.id)[0] : undefined;
  const [typedName, setName] = useState<string | null>(null);
  const [typedUsername, setUsername] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const name = typedName ?? me?.name ?? card?.name ?? "";
  const username = typedUsername ?? (me?.chosen ? me.username : suggestUsername(name));
  const checkedName = checkName(name);
  const checkedUsername = username ? checkUsername(username) : null;
  const nameProblem = name.trim().length > 1 && !checkedName.ok ? checkedName.error : null;
  const usernameProblem = username.length >= 3 && checkedUsername && !checkedUsername.ok ? checkedUsername.error : null;
  const ready = checkedName.ok && (!checkedUsername || checkedUsername.ok);

  async function save() {
    if (busy || !ready) return;
    setBusy(true);
    const message = await saveProfile(name, username, typedUsername === null);
    setBusy(false);
    setError(message);
    if (!message) onDone();
  }

  const onEnter = (e: React.KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    void save();
  };

  return (
    <div data-testid="profile-form" className="space-y-4">
      <div>
        <label htmlFor={nameField} className="mb-1 block text-sm font-medium">
          Your name
        </label>
        <input
          id={nameField}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          onKeyDown={onEnter}
          maxLength={60}
          autoComplete="name"
          autoCapitalize="words"
          placeholder="e.g. Riya Sharma"
        />
        {nameProblem ? (
          <p role="alert" className="mt-1.5 text-sm text-danger">
            {nameProblem}
          </p>
        ) : (
          <p className="mt-1.5 text-xs text-muted">Everyone sees this on matches you run or score. Nobody sees your number or email.</p>
        )}
      </div>

      <div>
        <label htmlFor={usernameField} className="mb-1 block text-sm font-medium">
          Username
        </label>
        <div className="relative">
          <span aria-hidden className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted">
            @
          </span>
          <input
            id={usernameField}
            value={username}
            onChange={(e) => {
              setUsername(e.target.value.toLowerCase().replace(/[@\s]/g, ""));
              setError(null);
            }}
            onKeyDown={onEnter}
            maxLength={20}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="off"
            placeholder={me?.username}
            className="!pl-7"
          />
        </div>
        {usernameProblem ? (
          <p role="alert" className="mt-1.5 text-sm text-danger">
            {usernameProblem}
          </p>
        ) : (
          <p className="mt-1.5 text-xs text-muted">Organisers type this to add you as a scorer. It isn&rsquo;t shown on matches.</p>
        )}
      </div>

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <button type="button" disabled={busy || !ready} onClick={() => void save()} className="btn-grad w-full rounded-xl py-3 text-sm font-semibold disabled:opacity-40">
        {busy ? "Saving…" : "Save"}
      </button>
    </div>
  );
}
