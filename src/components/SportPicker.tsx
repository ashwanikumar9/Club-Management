"use client";

import { SportBadge } from "@/components/SportGlyph";
import { ALL_SPORTS, SPORT_LABEL, type AnySport } from "@/lib/sports";

/** Sport choice: each sport's own mark and colour, with the chosen one outlined in it. */
export function SportPicker({
  value,
  onChange,
  sports = ALL_SPORTS,
}: {
  value: AnySport | null;
  onChange: (sport: AnySport) => void;
  sports?: AnySport[];
}) {
  return (
    <div className={`grid gap-2 ${sports.length === 2 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-4"}`}>
      {sports.map((key) => {
        const on = value === key;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(key)}
            className={`sport-${key} sport-pick flex items-center gap-3 rounded-2xl p-2.5 text-left active:scale-[0.98]`}
          >
            <SportBadge sport={key} />
            <span className="min-w-0 text-sm font-semibold leading-tight">{SPORT_LABEL[key]}</span>
          </button>
        );
      })}
    </div>
  );
}
