"use client";

import { ALL_SPORTS, SPORT_ICON, SPORT_LABEL, type AnySport } from "@/lib/sports";

/** Sport choice as coloured tiles: the chosen sport fills with its gradient. */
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
            className={`sport-${key} ${on ? "sport-tile shadow-md" : "sport-soft"} rounded-2xl border px-2 py-3 text-center active:scale-[0.98]`}
          >
            <span className="block text-2xl" aria-hidden>
              {SPORT_ICON[key]}
            </span>
            <span className="mt-1 block text-sm font-semibold">{SPORT_LABEL[key]}</span>
          </button>
        );
      })}
    </div>
  );
}
