"use client";

/**
 * The result of one round, as a result sheet prints it.
 *
 * Deliberately not the shared ScorecardTable: that is built for two sides of players with the same
 * columns, and an athletics sheet is one field ranked against itself, where the columns change with
 * the discipline — lanes and a time for a race, six attempt boxes for a throw, a row of heights for
 * the high jump.
 */
import { Place } from "@/components/Bits";
import { COMBINED_EVENTS } from "@/lib/athletics/combined";
import { formatMark, formatWind } from "@/lib/athletics/rules";
import type { Placing } from "@/lib/athletics/engine";
import type { Discipline } from "@/lib/athletics/types";

const SHORT: Record<string, string> = Object.fromEntries(Object.values(COMBINED_EVENTS).flat().map((e) => [e.key, e.short]));

/** 1st, 2nd, 3rd, and nothing at all for an athlete without a place. */
const PlaceOrDash = ({ place }: { place: number | null }) => (place === null ? <span className="text-muted">–</span> : <Place place={place} />);

export function ResultTable({
  placings,
  discipline,
  attempts,
  heights,
  testid = "result-table",
  caption,
}: {
  placings: Placing[];
  discipline: Discipline;
  /** How many attempt boxes to draw, for a horizontal event. */
  attempts?: number;
  /** The bar heights, in order, for a vertical event. */
  heights?: number[];
  testid?: string;
  caption?: string;
}) {
  if (placings.length === 0) {
    return <p className="rounded-xl border border-border bg-surface p-3 text-sm text-muted">No athletes yet.</p>;
  }

  const showLane = discipline === "track" || discipline === "relay";
  const showAttempts = discipline === "horizontal" && (attempts ?? 0) > 0;
  const showHeights = discipline === "vertical" && (heights?.length ?? 0) > 0;

  return (
    <div className="overflow-x-auto rounded-2xl border border-border bg-surface" data-testid={testid}>
      {caption && <p className="border-b border-border px-3 py-2 text-xs font-semibold uppercase tracking-wide text-muted">{caption}</p>}
      <table className="tabular w-full text-sm">
        <thead className="text-xs text-muted">
          <tr>
            <th className="px-2 py-2 text-left">#</th>
            <th className="px-2 py-2 text-left">Bib</th>
            <th className="px-2 py-2 text-left">Athlete</th>
            {showLane && <th className="px-2 py-2 text-right" title="lane">Ln</th>}
            {showAttempts &&
              Array.from({ length: attempts ?? 0 }, (_, i) => (
                <th key={i} className="px-1.5 py-2 text-right">
                  {i + 1}
                </th>
              ))}
            {showHeights &&
              (heights ?? []).map((h) => (
                <th key={h} className="px-1.5 py-2 text-right">
                  {formatMark(h)}
                </th>
              ))}
            <th className="px-2 py-2 text-right">Mark</th>
          </tr>
        </thead>
        <tbody>
          {placings.map((p) => (
            <tr
              key={p.athleteId}
              data-testid={`placing-${p.bib}`}
              className={`border-t border-border ${p.status !== "ok" ? "text-muted" : ""}`}
            >
              <td className="px-2 py-2">
                <PlaceOrDash place={p.place} />
              </td>
              <td className="px-2 py-2 tabular-nums text-muted">{p.bib}</td>
              <td className="min-w-0 px-2 py-2">
                <span className={`block truncate ${p.place === 1 ? "font-bold" : "font-medium"}`}>{p.name}</span>
                {p.club && <span className="block truncate text-[11px] text-muted">{p.club}</span>}
                {p.events && p.events.length > 0 && (
                  <span className="block text-[11px] leading-snug text-muted" data-testid={`events-${p.bib}`}>
                    {p.events.map((e) => `${SHORT[e.key] ?? e.key} ${e.points}`).join(" · ")}
                  </span>
                )}
              </td>
              {showLane && <td className="px-2 py-2 text-right tabular-nums text-muted">{p.lane ?? "–"}</td>}
              {showAttempts &&
                Array.from({ length: attempts ?? 0 }, (_, i) => {
                  const a = (p.attempts ?? []).find((x) => x.attempt === i + 1);
                  return (
                    <td key={i} className="px-1.5 py-2 text-right tabular-nums" data-testid={`attempt-${p.bib}-${i + 1}`}>
                      {!a ? (
                        <span className="text-muted">·</span>
                      ) : a.result === "foul" ? (
                        <span className="text-danger">X</span>
                      ) : a.result === "pass" ? (
                        <span className="text-muted">–</span>
                      ) : (
                        formatMark(a.cm)
                      )}
                    </td>
                  );
                })}
              {showHeights &&
                (heights ?? []).map((h) => {
                  const v = (p.heights ?? []).find((x) => x.heightCm === h);
                  return (
                    <td
                      key={h}
                      className={`px-1.5 py-2 text-right text-xs font-bold ${
                        v?.cleared ? "text-accent" : v ? "text-danger" : "text-muted"
                      }`}
                      data-testid={`height-${p.bib}-${h}`}
                    >
                      {v?.notation ?? "·"}
                    </td>
                  );
                })}
              <td className="px-2 py-2 text-right">
                <span className={`tabular-nums ${p.place === 1 ? "font-bold" : "font-semibold"}`}>{p.mark}</span>
                {p.wind !== undefined && (
                  <span className="ml-1 text-[11px] text-muted">{formatWind(p.wind)}</span>
                )}
                {p.windAssisted && (
                  <span className="ml-1 text-[10px] font-bold text-warn" title="over the wind limit: not record-eligible">
                    w
                  </span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="border-t border-border px-3 py-2 text-[11px] text-muted">
        {showHeights && "O cleared · X failed · – passed · NH no height. "}
        {showAttempts && "X foul · – passed · NM no mark. "}
        {(discipline === "track" || discipline === "horizontal") && "A w marks a mark over the wind limit: it stands, but it cannot be a record."}
        {discipline === "combined" && "Points for each event in the order they are held, then the total."}
      </p>
    </div>
  );
}
