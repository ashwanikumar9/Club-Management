"use client";

/** Entering athletes, and the house or club each one runs for. */
import { useState } from "react";

/**
 * Bib, name and house on one line.
 *
 * The house stays filled in after each athlete is added. A sports day is entered house by house, so the
 * next name is nearly always from the same one.
 */
export function AthleteEntry({ houses, onAdd }: { houses: string[]; onAdd: (a: { bib: string; name: string; club: string }) => boolean }) {
  const [bib, setBib] = useState("");
  const [name, setName] = useState("");
  const [club, setClub] = useState("");
  return (
    <form
      className="mt-3 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (onAdd({ bib, name, club })) {
          setBib("");
          setName("");
        }
      }}
    >
      <div className="flex gap-2">
        <input value={bib} onChange={(e) => setBib(e.target.value)} placeholder="Bib" aria-label="Bib number" data-testid="new-bib" className="w-16 shrink-0 tabular-nums" />
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Athlete name" data-testid="new-athlete" className="min-w-0 flex-1" />
      </div>
      <div className="flex gap-2">
        <input
          value={club}
          onChange={(e) => setClub(e.target.value)}
          placeholder="House, school or club (optional)"
          aria-label="House, school or club"
          list="house-names"
          data-testid="new-team"
          className="min-w-0 flex-1"
        />
        <button type="submit" data-testid="add-athlete" className="shrink-0 rounded-lg border border-border px-4 text-sm font-semibold">
          Add
        </button>
      </div>
      <HouseNames houses={houses} />
    </form>
  );
}

const HouseNames = ({ houses }: { houses: string[] }) => (
  <datalist id="house-names">
    {houses.map((h) => (
      <option key={h} value={h} />
    ))}
  </datalist>
);

/** One athlete's house, changed where it is shown. Saved when the box is left. */
export function HouseInput({ name, bib, value, houses, onSave }: { name: string; bib: string; value: string; houses: string[]; onSave: (club: string) => void }) {
  return (
    <span className="w-28 shrink-0">
      <input
        key={value}
        defaultValue={value}
        placeholder="House"
        aria-label={`House for ${name}`}
        list={`houses-${bib}`}
        data-testid={`house-of-${bib}`}
        onBlur={(e) => {
          if (e.target.value.trim() !== value) onSave(e.target.value);
        }}
        className="text-sm"
      />
      <datalist id={`houses-${bib}`}>
        {houses.map((h) => (
          <option key={h} value={h} />
        ))}
      </datalist>
    </span>
  );
}
