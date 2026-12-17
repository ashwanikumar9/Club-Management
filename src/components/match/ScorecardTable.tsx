"use client";

/**
 * A per-player table, one per side, in the shape of a cricket scorecard.
 *
 * Columns are given by the sport, because a raider's row and a goalkeeper's row have nothing in
 * common — but the frame around them, the ordering and the shirt-and-name cell do, and that is
 * what makes four sports' scorecards readable by the same person.
 */
import { Shirt } from "@/components/players/JerseyPicker";

export interface ScorecardColumn {
  key: string;
  /** Short enough for a phone: R, W, Pts, Gls. */
  label: string;
  /** The long form, read out by screen readers and shown in the key below the table. */
  title: string;
}

export interface ScorecardRow {
  id: string;
  name: string;
  jersey?: string;
  /**
   * Small labels under the name: "Super 10", "sent off", "sub". Each can carry its own testid so a
   * milestone is assertable on its own rather than as a slice of one joined string.
   */
  badges?: { label: string; testid?: string }[];
  values: Record<string, number | string>;
  /** Dims the row: nobody who never came on should read as a blank performance. */
  didNotPlay?: boolean;
}

export function ScorecardTable({
  side,
  name,
  columns,
  rows,
  testid,
  note,
}: {
  side: "a" | "b";
  name: string;
  columns: ScorecardColumn[];
  rows: ScorecardRow[];
  testid?: string;
  note?: string;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-border bg-surface" data-testid={testid}>
      <p className={`px-3 py-2 text-sm font-bold ${side === "a" ? "text-side-a" : "text-side-b"}`}>{name}</p>
      {rows.length === 0 ? (
        <p className="border-t border-border px-3 py-3 text-sm text-muted">
          No players were named for this side, so there is nothing to break down.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-t border-border text-sm">
            <thead>
              <tr className="text-xs text-muted">
                <th className="px-3 py-1.5 text-left font-semibold">Player</th>
                {columns.map((c) => (
                  <th key={c.key} title={c.title} className="px-2 py-1.5 text-right font-semibold tabular-nums">
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={`border-t border-border ${r.didNotPlay ? "opacity-50" : ""}`} data-testid={`row-${r.id}`}>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-2">
                      <span className="shrink-0 scale-75">
                        <Shirt label={r.jersey || "—"} side={side} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-medium">{r.name}</span>
                        {(r.badges ?? []).length > 0 && (
                          <span className="flex flex-wrap gap-1">
                            {(r.badges ?? []).map((b) => (
                              <span
                                key={b.label}
                                data-testid={b.testid}
                                className="text-[10px] uppercase tracking-wide text-muted"
                              >
                                {b.label}
                              </span>
                            ))}
                          </span>
                        )}
                      </span>
                    </span>
                  </td>
                  {columns.map((c) => (
                    <td key={c.key} className="px-2 py-2 text-right tabular-nums">
                      {r.values[c.key] === 0 || r.values[c.key] === undefined ? "—" : r.values[c.key]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="border-t border-border px-3 py-2 text-[11px] text-muted">
        {note ? `${note} · ` : ""}
        {columns.map((c) => `${c.label} ${c.title}`).join(" · ")}
      </p>
    </div>
  );
}
