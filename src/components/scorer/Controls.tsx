"use client";

/**
 * The parts of a scorer screen that tell a first-time scorer what is about to happen.
 *
 * A scorer is usually standing at the side of a pitch holding someone else's phone, with a match
 * going on in front of them. They have not read any documentation and they will not go looking for
 * any. So every control that changes the shape of a match says, in a line underneath it, what it
 * will do — and the ones that cannot be undone by tapping "undo" ask for a second tap first.
 *
 * Shared by all four sports, so the same tap means the same thing wherever a scorer finds it.
 */
import { useEffect, useState } from "react";

/** The one thing to do next, at the top of the controls. Keep it to a short sentence. */
export function NextStep({ children, testid = "next-step" }: { children: React.ReactNode; testid?: string }) {
  return (
    <p
      data-testid={testid}
      className="rounded-xl border border-accent/40 bg-accent/5 px-3 py-2 text-sm text-foreground"
    >
      <span className="mr-1.5 font-semibold text-accent">Next</span>
      {children}
    </p>
  );
}

/** A titled group of controls with one line saying what the group is for. */
export function ControlGroup({
  title,
  hint,
  children,
  testid,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
  testid?: string;
}) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-4" data-testid={testid}>
      <h2 className="text-sm font-semibold">{title}</h2>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      <div className="mt-3 space-y-2">{children}</div>
    </section>
  );
}

type Tone = "plain" | "primary" | "caution";

/**
 * A control that says what it does.
 *
 * With `confirm`, the first tap arms it and shows that text; the second tap runs it. The armed
 * state clears itself after a few seconds, because a scorer who armed something by accident will
 * put the phone down and look at the match, not hunt for a cancel button.
 */
export function ControlButton({
  label,
  hint,
  confirm,
  onClick,
  testid,
  tone = "plain",
  disabled = false,
}: {
  label: string;
  hint?: string;
  /** What the second tap will do. Omit for anything a scorer can simply undo. */
  confirm?: string;
  onClick: () => void;
  testid: string;
  tone?: Tone;
  disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const t = setTimeout(() => setArmed(false), 6000);
    return () => clearTimeout(t);
  }, [armed]);

  const base =
    tone === "primary"
      ? "btn-grad text-white"
      : tone === "caution"
        ? "border border-accent bg-surface text-accent"
        : "border border-border bg-surface-2";

  return (
    <div>
      <button
        type="button"
        disabled={disabled}
        data-testid={testid}
        aria-describedby={hint ? `${testid}-hint` : undefined}
        onClick={() => {
          if (confirm && !armed) {
            setArmed(true);
            return;
          }
          setArmed(false);
          onClick();
        }}
        className={`w-full rounded-xl px-3 py-2.5 text-left text-sm font-semibold disabled:opacity-50 ${
          armed ? "border-2 border-danger bg-danger/10 text-danger" : base
        }`}
      >
        {armed ? `Tap again to ${confirm}` : label}
      </button>
      {hint && !armed && (
        <p id={`${testid}-hint`} data-testid={`${testid}-hint`} className="mt-1 px-1 text-xs text-muted">
          {hint}
        </p>
      )}
      {armed && (
        <button
          type="button"
          onClick={() => setArmed(false)}
          data-testid={`${testid}-cancel`}
          className="mt-1 px-1 text-xs font-semibold text-muted underline"
        >
          Cancel
        </button>
      )}
    </div>
  );
}

/** A row of tabs where each tab says what it records. */
export function PanelTabs<T extends string>({
  tabs,
  active,
  onPick,
  hint,
}: {
  tabs: { key: T; label: string }[];
  active: T;
  onPick: (key: T) => void;
  /** One line describing what the open tab records. */
  hint?: string;
}) {
  return (
    <div>
      <div className="flex gap-1.5" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={active === t.key}
            // Selecting a tab selects it. Toggling the active one closed meant a scorer tapping
            // "Goal" to record a goal could be left with no panel at all.
            onClick={() => onPick(t.key)}
            data-testid={`panel-${t.key}`}
            className={`flex-1 rounded-lg px-2 py-2 text-sm font-semibold ${
              active === t.key ? "btn-grad text-white" : "border border-border bg-surface-2"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      {hint && (
        <p className="mt-1.5 text-xs text-muted" data-testid="panel-hint">
          {hint}
        </p>
      )}
    </div>
  );
}
