"use client";

/**
 * Shirt numbers while a squad is still being typed, at match creation.
 *
 * The squad is a block of text until the match exists, so there is nothing to attach a number to
 * yet. Rather than hold a second copy of the squad in parallel state — which goes stale the moment
 * someone edits the textarea — this edits the text itself: setting a number rewrites that line's
 * leading digits, which is exactly the form `parseSquad` reads back. The textarea stays the single
 * source of truth, so a scorer can use whichever of the two they find quicker.
 */
import { useState } from "react";
import { parseSquad } from "@/lib/players/squad";
import { initials, Shirt } from "./JerseyPicker";

interface Props {
  text: string;
  onChange: (text: string) => void;
  side: "a" | "b";
  label: string;
  testid: string;
}

/** Puts `jersey` at the front of a squad line, replacing any number already there. */
export function withJersey(line: string, jersey: string): string {
  const body = line.trim().replace(/^\d{1,3}[.)\s]+/, "");
  return jersey.trim() ? `${jersey.trim()} ${body}` : body;
}

export function SquadDraftNumbers({ text, onChange, side, label, testid }: Props) {
  const [open, setOpen] = useState(false);
  const lines = text.split("\n");
  // Only the lines that actually name someone can carry a number, and parseSquad drops the rest,
  // so the two are walked together to keep each row pointing at its own line.
  const rows = lines
    .map((line, index) => ({ line, index, player: parseSquad(line)[0] }))
    .filter((r) => r.player);

  if (rows.length === 0) return null;

  function set(index: number, jersey: string) {
    const next = [...lines];
    next[index] = withJersey(next[index], jersey);
    onChange(next.join("\n"));
  }

  return (
    <div className="rounded-xl border border-border bg-surface-2 p-3">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        data-testid={`${testid}-toggle`}
        className="flex w-full items-center justify-between gap-2 text-left text-sm font-semibold"
      >
        {/* A team name can be ninety characters long, and an untruncated one pushes the form's own
            buttons off the screen — so the label is clipped rather than allowed to set the width. */}
        <span className="min-w-0 flex-1 truncate">
          {label} · shirt numbers{" "}
          <span className="font-normal text-muted">({rows.length})</span>
        </span>
        <span className="shrink-0 text-muted">{open ? "Hide" : "Edit"}</span>
      </button>

      {open && (
        <div className="mt-3 space-y-2">
          {rows.map((r) => (
            <div key={r.index} className="flex items-center gap-3">
              <Shirt label={r.player!.jersey || initials(r.player!.name)} side={side} />
              <span className="flex-1 truncate text-sm">{r.player!.name}</span>
              <input
                inputMode="numeric"
                value={r.player!.jersey ?? ""}
                onChange={(e) => set(r.index, e.target.value.replace(/\D/g, "").slice(0, 3))}
                data-testid={`${testid}-input-${r.index}`}
                aria-label={`Shirt number for ${r.player!.name}`}
                className="w-16 rounded-lg border border-border bg-surface px-2 py-1.5 text-center text-sm tabular-nums"
              />
            </div>
          ))}
          <p className="text-xs text-muted">
            The number is written back into the squad above, so either place works.
          </p>
        </div>
      )}
    </div>
  );
}
