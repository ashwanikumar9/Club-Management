"use client";

import { useState } from "react";
import type { JerseyPlayer } from "./JerseyPicker";

/**
 * Assigning shirt numbers to a squad, on the scorer's screen.
 *
 * Numbers typed in when the match was created are a guess: teams turn up in whatever shirts they
 * have, a squad list arrives without numbers, and two players swap. The scorer is the person
 * standing there who can see the actual backs, so they are the person who should be able to fix it —
 * without re-creating the match.
 *
 * Changing a number never changes who did what. The number is a label on a player, and every event
 * already recorded points at the player's id, so correcting a shirt at half time leaves the first
 * half's goals exactly where they were.
 */
export function SquadNumbers({
  players,
  onAssign,
  disabled = false,
  testid = "squad-numbers",
}: {
  players: JerseyPlayer[];
  onAssign: (playerId: string, jersey: string) => void;
  disabled?: boolean;
  testid?: string;
}) {
  // Edits are held locally until committed, so a half-typed "1" on the way to "11" is not saved and
  // then shown back as a different player's number.
  const [draft, setDraft] = useState<Record<string, string>>({});

  if (players.length === 0) return <p className="text-xs text-muted">No players in this squad yet.</p>;

  const commit = (id: string) => {
    const next = (draft[id] ?? "").trim();
    onAssign(id, next);
    // Drop this player's draft so the committed value is read back from the match itself.
    setDraft((d) => Object.fromEntries(Object.entries(d).filter(([key]) => key !== id)));
  };

  return (
    <ul className="space-y-1.5" data-testid={testid}>
      {players.map((p) => {
        const value = draft[p.id] ?? p.jersey ?? "";
        const dirty = draft[p.id] !== undefined && draft[p.id].trim() !== (p.jersey ?? "");
        return (
          <li key={p.id} className="flex items-center gap-2">
            <input
              type="text"
              inputMode="numeric"
              maxLength={3}
              disabled={disabled}
              value={value}
              aria-label={`Shirt number for ${p.name}`}
              data-testid={`jersey-input-${p.id}`}
              onChange={(e) => setDraft((d) => ({ ...d, [p.id]: e.target.value.replace(/[^0-9]/g, "") }))}
              onBlur={() => dirty && commit(p.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  commit(p.id);
                }
              }}
              className="w-14 rounded-lg border border-border bg-surface px-2 py-1.5 text-center text-sm tabular-nums"
            />
            <span className="min-w-0 flex-1 truncate text-sm">{p.name}</span>
            {dirty && (
              <button
                type="button"
                onClick={() => commit(p.id)}
                data-testid={`jersey-save-${p.id}`}
                className="shrink-0 rounded-lg border border-accent px-2 py-1 text-xs font-semibold text-accent"
              >
                Save
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** A side's squad with its numbers, behind a toggle, for the scorer screen. */
export function SquadNumbersPanel({
  sides,
  onAssign,
  disabled = false,
}: {
  sides: { key: string; name: string; players: JerseyPlayer[] }[];
  onAssign: (sideKey: string, playerId: string, jersey: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(sides[0]?.key ?? "");

  if (sides.length === 0) return null;
  const side = sides.find((s) => s.key === active) ?? sides[0];

  return (
    <div data-testid="squad-panel">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        data-testid="squad-numbers-toggle"
        className="text-xs font-semibold text-side-a"
      >
        {open ? "Hide shirt numbers" : "Shirt numbers"}
      </button>

      {open && (
        <div className="mt-2 rounded-xl border border-border bg-surface-2 p-3">
          <div className="mb-2 flex gap-2">
            {sides.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setActive(s.key)}
                data-testid={`squad-side-${s.key}`}
                className={`flex-1 truncate rounded-lg px-2 py-1.5 text-xs font-semibold ${
                  side.key === s.key ? "btn-grad text-white" : "border border-border bg-surface"
                }`}
              >
                {s.name}
              </button>
            ))}
          </div>
          <SquadNumbers
            players={side.players}
            disabled={disabled}
            onAssign={(playerId, jersey) => onAssign(side.key, playerId, jersey)}
          />
          <p className="mt-2 text-xs text-muted">
            Changing a number never moves a goal or a card: those are recorded against the player, not
            the shirt.
          </p>
        </div>
      )}
    </div>
  );
}
