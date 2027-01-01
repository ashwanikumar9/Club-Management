"use client";

import { SportGlyph } from "@/components/SportGlyph";
import type { AthleticsCareer } from "@/lib/athletics/career";

/**
 * The athletics panel on a player card.
 *
 * Personal bests lead, because in athletics that is the career: a sprinter is their 100m time in a
 * way a footballer is not any single number. Wins and podiums sit above as counts, but the table
 * of bests is the thing an athlete actually comes back to look at.
 */
function Figure({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="flex-1 px-2 py-2 text-center">
      <p className="text-xl font-bold tabular-nums">{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}

export function AthleticsCareerCard({ career }: { career: AthleticsCareer }) {
  if (career.events === 0) return null;

  return (
    <section data-testid="athletics-career">
      <h2 className="t-label mb-2 flex items-center gap-2">
        <SportGlyph sport="athletics" className="h-4 w-4" /> Athletics
      </h2>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="flex divide-x divide-border border-b border-border">
          <Figure value={career.events} label="Events" />
          <Figure value={career.wins} label="Wins" />
          <Figure value={career.podiums} label="Podiums" />
          {career.nonFinishes > 0 && <Figure value={career.nonFinishes} label="DNF / DQ" />}
        </div>

        {career.bests.length > 0 && (
          <div className="p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Personal bests</p>
            <table className="tabular mt-1.5 w-full text-sm">
              <tbody>
                {career.bests.map((b) => (
                  <tr key={b.eventId} data-testid={`pb-${b.eventId}`}>
                    <td className="py-0.5 pr-2">
                      <span className="block truncate">{b.event}</span>
                      {b.venue && <span className="block text-[11px] text-muted">{b.venue}</span>}
                    </td>
                    <td className="py-0.5 text-right">
                      <span className="font-semibold tabular-nums">{b.mark}</span>
                      {b.windAssisted && (
                        <span className="ml-1 text-[10px] font-bold text-warn" title="over the wind limit">
                          w
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <p className="mt-1.5 text-xs text-muted">
        A best is the best mark recorded in a closed event. A w marks one set over the wind limit: a
        real performance, but not one that can stand as a record.
      </p>
    </section>
  );
}
