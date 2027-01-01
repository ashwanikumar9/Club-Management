"use client";

import { Glyph } from "@/components/Glyph";
import { useEffect, useState } from "react";
import { useMe } from "@/lib/directory";
import { IDENTITY_ICON, identityKind } from "@/lib/identity";
import { isRemote, onSyncError, sendSignInCode, setUser, useUser, verifySignInCode } from "@/lib/store";
import type { CodeChannel } from "@/lib/store";
import { IdentityForm } from "./IdentityForm";
import { ProfileForm } from "./Profile";
import { Sheet } from "./Sheet";

export function UserMenu() {
  const user = useUser();
  const me = useMe();
  const [open, setOpen] = useState(false);
  // Right after signing in, somebody new is asked what to call them before the sheet closes.
  const [arriving, setArriving] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const show = open && !(arriving && me?.chosen);
  const start = (arrive: boolean) => {
    setArriving(arrive);
    setRenaming(false);
    setOpen(true);
  };
  const close = () => setOpen(false);

  return (
    <>
      {user && me?.name ? (
        <button
          type="button"
          onClick={() => start(false)}
          aria-label={`Signed in as ${me.name}`}
          title={me.name}
          className="btn-grad grid h-9 w-9 shrink-0 place-items-center rounded-full text-sm font-bold uppercase"
        >
          {[...me.name][0]}
        </button>
      ) : user ? (
        // Anything they score says "no name yet" until they do this, so it stays in sight.
        <button type="button" onClick={() => start(true)} aria-label="Signed in. Add your name" className="shrink-0 rounded-lg border border-accent px-3 py-1.5 text-sm font-semibold text-accent">
          Add name
        </button>
      ) : (
        <button type="button" onClick={() => start(false)} className="btn-grad shrink-0 rounded-lg px-3 py-1.5 text-sm font-semibold">
          Sign in
        </button>
      )}
      {show && (
        <Sheet title={arriving ? "Welcome" : user ? "Signed in" : "Sign in"} onClose={close}>
          {arriving ? (
            me ? (
              <ProfileForm onDone={close} />
            ) : (
              <p className="text-sm text-muted">Opening your account…</p>
            )
          ) : (
            <>
              {user && me && (
                <div className="mb-4 space-y-3">
                  <div className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-lg font-bold" data-testid="my-name">
                        {me.name}
                      </p>
                      <p className="text-sm text-muted">
                        Your username is{" "}
                        <span className="font-semibold text-foreground" data-testid="my-username">
                          @{me.username}
                        </span>
                        . Organisers can add you with it.
                      </p>
                    </div>
                    {!renaming && (
                      <button type="button" onClick={() => setRenaming(true)} className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-xs font-semibold">
                        Change
                      </button>
                    )}
                  </div>
                  {me.contact && (
                    <p className="text-sm text-muted">
                      <Glyph name={IDENTITY_ICON[identityKind(me.contact)]} className="mr-1.5 inline h-4 w-4" />
                      You sign in with <span className="break-all">{me.contact}</span>. Only you can see it.
                    </p>
                  )}
                  {renaming && <ProfileForm onDone={() => setRenaming(false)} />}
                </div>
              )}
              {isRemote ? (
                !user && <CodeSignIn onDone={() => start(true)} />
              ) : (
                <>
                  <p className="mb-3 text-sm text-muted">
                    {user ? "Switch to another person to try the scorer hand-over on one device:" : "Use your mobile number (or a username, in this prototype)."}
                  </p>
                  <IdentityForm
                    submitLabel={user ? "Switch" : "Sign in"}
                    autoFocus={!user}
                    onSubmit={(key) => {
                      setUser(key);
                      start(true);
                      return null;
                    }}
                  />
                  <p className="mt-3 text-xs text-muted">
                    Prototype mode: no verification code, and data stays in this browser. Connect the database to share live
                    scores between phones and sign in with a one-time code.
                  </p>
                </>
              )}
              {user && (
                <button
                  type="button"
                  onClick={() => {
                    setUser(null);
                    close();
                  }}
                  className="mt-4 w-full rounded-xl border border-border py-2.5 text-sm font-medium"
                >
                  Sign out
                </button>
              )}
            </>
          )}
        </Sheet>
      )}
    </>
  );
}

/**
 * Mobile number → one-time code by SMS → signed in. Email sign-in stays available behind a small link until
 * SMS codes are switched on for the database (email is otherwise only used for reports).
 */
function CodeSignIn({ onDone }: { onDone: () => void }) {
  const [identity, setIdentity] = useState<string | null>(null);
  const [byEmail, setByEmail] = useState(false);
  // WhatsApp first for phone numbers: sending an SMS to an Indian number needs DLT registration,
  // so for most clubs here WhatsApp is the channel that actually works.
  const [channel, setChannel] = useState<CodeChannel>("whatsapp");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!identity) {
    return (
      <>
        <p className="mb-3 text-sm text-muted">
          {byEmail
            ? "We’ll email you a one-time code. Other people see your name, never your email."
            : channel === "whatsapp"
              ? "We’ll send a one-time code on WhatsApp. Other people see your name, never your number."
              : "We’ll text you a one-time code. Other people see your name, never your number."}
        </p>
        {!byEmail && (
          <div className="mb-3 flex gap-2" data-testid="channel-picker">
            {(["whatsapp", "sms"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  setChannel(c);
                  setError(null);
                }}
                data-testid={`channel-${c}`}
                aria-pressed={channel === c}
                className={`flex-1 rounded-xl border px-3 py-2 text-sm font-medium ${
                  channel === c ? "border-accent bg-accent/10 text-accent" : "border-border bg-surface text-muted"
                }`}
              >
                {c === "whatsapp" ? "WhatsApp" : "SMS"}
              </button>
            ))}
          </div>
        )}
        <IdentityForm
          key={byEmail ? "email" : "phone"}
          submitLabel="Send code"
          autoFocus
          allowUsername={false}
          only={byEmail ? "email" : "phone"}
          onSubmit={(key) => {
            setBusy(true);
            setError(null);
            void sendSignInCode(key, channel).then((err) => {
              setBusy(false);
              if (err) setError(err);
              else setIdentity(key);
            });
            return null;
          }}
        />
        {busy && <p className="mt-2 text-sm text-muted">Sending…</p>}
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
        <button
          type="button"
          onClick={() => {
            setByEmail(!byEmail);
            setError(null);
          }}
          className="mt-4 text-xs text-muted underline"
        >
          {byEmail ? "Use my mobile number" : "Can’t get an SMS? Use email instead"}
        </button>
      </>
    );
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        void verifySignInCode(identity, code).then((err) => {
          setBusy(false);
          if (err) setError(err);
          else onDone();
        });
      }}
    >
      <p className="mb-2 text-sm">
        Enter the code sent to <strong>{identity}</strong>
        {!identity.includes("@") && channel === "whatsapp" ? " on WhatsApp" : ""}.
      </p>
      <div className="flex gap-2">
        <input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="6-digit code"
          aria-label="Sign-in code"
          autoFocus
        />
        <button type="submit" disabled={busy || code.trim().length < 6} className="btn-grad shrink-0 rounded-lg px-4 text-sm font-semibold disabled:opacity-40">
          {busy ? "Checking…" : "Sign in"}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      <button type="button" onClick={() => setIdentity(null)} className="mt-3 text-sm text-muted underline">
        Use a different number
      </button>
    </form>
  );
}

/** Shows problems saving a change made on this device (e.g. no connection, no permission). */
export function SyncNotice() {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => onSyncError(setMessage), []);
  if (!message) return null;
  return (
    <div className="fixed inset-x-0 bottom-0 z-50 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <button
        type="button"
        onClick={() => setMessage(null)}
        className="mx-auto block w-full max-w-lg rounded-xl bg-danger-fill px-4 py-3 text-left text-sm font-medium text-white shadow-lg"
      >
        {message} <Glyph name="close" className="float-right h-4 w-4" />
      </button>
    </div>
  );
}
