"use client";

/**
 * Two teams' numbers, side by side, as a bar split between them.
 *
 * The form every football match page uses, because a split bar answers "who had the better of it"
 * before you have read a single number. Works for any paired count: raids, tackles, outs, shots.
 */
export interface StatPair {
  label: string;
  a: number;
  b: number;
  /** Shows the values as "7/12" style fractions rather than bare counts. */
  outOf?: { a: number; b: number };
  /** Appends a unit, for a percentage or a time. */
  unit?: string;
}

export function TeamStats({
  names,
  rows,
  testid = "team-stats",
}: {
  names: { A: string; B: string };
  rows: StatPair[];
  testid?: string;
}) {
  const shown = rows.filter((r) => r.a !== 0 || r.b !== 0);
  if (shown.length === 0) return null;

  return (
    <div className="rounded-xl border border-border bg-surface p-3" data-testid={testid}>
      <div className="flex justify-between text-xs font-semibold">
        <span className="min-w-0 truncate text-side-a">{names.A}</span>
        <span className="min-w-0 truncate text-right text-side-b">{names.B}</span>
      </div>
      <ul className="mt-2 space-y-2.5">
        {shown.map((r) => {
          const total = r.a + r.b;
          // A goalless, shotless stat would divide by zero; an even split reads correctly there.
          const share = total === 0 ? 50 : Math.round((r.a / total) * 100);
          const text = (v: number, out?: number) =>
            out !== undefined ? `${v}/${out}` : `${v}${r.unit ?? ""}`;
          return (
            <li key={r.label} data-testid={`stat-${r.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`}>
              <div className="flex items-baseline justify-between text-sm">
                <span className="font-semibold tabular-nums">{text(r.a, r.outOf?.a)}</span>
                <span className="px-2 text-center text-xs text-muted">{r.label}</span>
                <span className="font-semibold tabular-nums">{text(r.b, r.outOf?.b)}</span>
              </div>
              <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-surface-2">
                <span className="bg-side-a" style={{ width: `${share}%` }} />
                <span className="bg-side-b" style={{ width: `${100 - share}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
