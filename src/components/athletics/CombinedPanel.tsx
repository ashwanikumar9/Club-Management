"use client";

/**
 * Scoring a decathlon or heptathlon: one event at a time, everybody in it.
 *
 * That is how it is run, so the official picks the event being held and types down the list. Points appear
 * beside each mark as it is saved, and a mark can be typed again to correct it.
 */
import { useState } from "react";
import { Glyph } from "@/components/Glyph";
import type { Placing } from "@/lib/athletics/engine";
import { combinedEventsOf, formatMark, formatTime, parseMark, parseTime } from "@/lib/athletics/rules";
import type { AthleticsEvent } from "@/lib/athletics/types";

export function CombinedPanel({
  event,
  placings,
  onSave,
  onError,
}: {
  event: AthleticsEvent;
  placings: Placing[];
  onSave: (athleteId: string, eventKey: string, value: number | null) => boolean;
  onError: (message: string) => void;
}) {
  const list = combinedEventsOf(event);
  const recorded = (key: string) => placings.filter((p) => p.events?.some((e) => e.key === key)).length;
  const active = placings.filter((p) => p.status === "ok").length;
  const firstOpen = list.find((e) => recorded(e.key) < active) ?? list[list.length - 1];
  const [picked, setPicked] = useState<string | undefined>();
  const current = list.find((e) => e.key === picked) ?? firstOpen;
  // The start list, so the rows hold still while points change the order.
  const rows = event.athletes.map((a) => placings.find((p) => p.athleteId === a.id)).filter((p): p is Placing => !!p && p.status === "ok");

  return (
    <div className="rounded-2xl border border-border bg-surface p-4" data-testid="combined-panel">
      <h2 className="font-semibold">{current.name}</h2>
      <p className="mt-0.5 text-xs text-muted">
        Event {list.indexOf(current) + 1} of {list.length}. Type each mark like {current.example}.
      </p>
      <div className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1">
        {list.map((e) => (
          <button
            key={e.key}
            type="button"
            aria-pressed={e.key === current.key}
            aria-label={e.name}
            onClick={() => setPicked(e.key)}
            data-testid={`combined-${e.key}`}
            className={`inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border px-3 text-xs font-semibold ${e.key === current.key ? "opt-on" : "border-border"}`}
          >
            {recorded(e.key) >= active && active > 0 && <Glyph name="check" className="h-3.5 w-3.5" />}
            {e.short}
          </button>
        ))}
      </div>
      <ul className="mt-3 divide-y divide-border">
        {rows.map((p) => {
          const done = p.events?.find((e) => e.key === current.key);
          return (
            <li key={`${p.athleteId}-${current.key}-${done?.value ?? ""}`} className="flex items-center gap-2 py-2">
              <span className="min-w-0 flex-1 text-sm">
                <span className="block truncate font-medium">{p.name}</span>
                <span className="block text-xs text-muted">{p.points ?? 0} points so far</span>
              </span>
              <input
                defaultValue={done ? (done.value === null ? "" : current.kind === "track" ? formatTime(done.value) : formatMark(done.value)) : ""}
                placeholder={done ? "No mark" : current.example}
                inputMode="decimal"
                aria-label={`${current.name} for ${p.name}`}
                data-testid={`combined-mark-${p.bib}`}
                onBlur={(e) => {
                  const text = e.target.value.trim();
                  if (!text) return;
                  const value = current.kind === "track" ? parseTime(text) : parseMark(text);
                  if (value === null) return onError(`${text} is not a mark I can read. Type it like ${current.example}.`);
                  if (value !== done?.value) onSave(p.athleteId, current.key, value);
                }}
                className="w-24 shrink-0 text-right text-sm tabular-nums"
              />
              <span className="w-12 shrink-0 text-right text-sm font-semibold tabular-nums" data-testid={`combined-points-${p.bib}`}>
                {done ? done.points : "–"}
              </span>
              <button
                type="button"
                onClick={() => onSave(p.athleteId, current.key, null)}
                className="h-9 shrink-0 rounded-lg border border-border px-2 text-xs font-semibold text-muted"
                aria-label={`${p.name} has no mark in the ${current.name}`}
              >
                None
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
