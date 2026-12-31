"use client";

/**
 * Who ran the match, typed in by the scorer.
 *
 * Folded away by default: on the day, nobody fills this in before the first whistle. It stays
 * open-able after the match is closed, because officials are usually written on a paper sheet
 * during play and typed up afterwards, and a result sheet with no referee on it is incomplete.
 */
import { useState } from "react";
import type { Officials } from "@/lib/officials";

export function OfficialsEditor({
  officials,
  labels,
  onSave,
  closedLabel,
}: {
  officials: Officials | undefined;
  /** This sport's words: referee or umpire, assistants or line umpires. */
  labels: { referee: string; assistants: string; tableOfficial: string };
  onSave: (next: Officials) => void;
  /** The words on the closed toggle. Athletics has judges and no match number. */
  closedLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Officials>({
    referee: officials?.referee ?? "",
    assistants: officials?.assistants ?? [],
    tableOfficial: officials?.tableOfficial ?? "",
    matchNumber: officials?.matchNumber ?? "",
  });

  const field = (
    key: "referee" | "tableOfficial" | "matchNumber",
    label: string,
    placeholder: string,
  ) => (
    <label className="block">
      <span className="text-xs font-semibold text-muted">{label}</span>
      <input
        value={draft[key] ?? ""}
        onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
        placeholder={placeholder}
        data-testid={`official-${key}`}
        className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm"
      />
    </label>
  );

  return (
    <div data-testid="officials-editor">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        data-testid="officials-toggle"
        className="text-xs font-semibold text-side-a"
      >
        {open ? "Hide officials" : (closedLabel ?? "Officials & match number")}
      </button>

      {open && (
        <div className="mt-2 space-y-2 rounded-xl border border-border bg-surface-2 p-3">
          {field("referee", labels.referee, "Name")}
          <label className="block">
            <span className="text-xs font-semibold text-muted">{labels.assistants}</span>
            <input
              value={(draft.assistants ?? []).join(", ")}
              onChange={(e) => setDraft({ ...draft, assistants: e.target.value.split(",").map((x) => x.trim()) })}
              placeholder="Separate names with commas"
              data-testid="official-assistants"
              className="mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm"
            />
          </label>
          {field("tableOfficial", labels.tableOfficial, "Name")}
          {field("matchNumber", "Match number", "e.g. Match 12, or Quarter-final 2")}

          <button
            type="button"
            onClick={() => {
              onSave(draft);
              setOpen(false);
            }}
            data-testid="officials-save"
            className="btn-grad w-full rounded-lg py-2 text-sm font-semibold text-white"
          >
            Save
          </button>
          <p className="text-xs text-muted">
            None of this changes the score. It appears on the match&rsquo;s Info tab, and can be filled in
            after the match as easily as before it.
          </p>
        </div>
      )}
    </div>
  );
}
