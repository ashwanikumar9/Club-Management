"use client";

import { SportGlyph } from "@/components/SportGlyph";
import type { KabaddiCareer } from "@/lib/ledger/kabaddi-career";

/**
 * The kabaddi panel on a player card.
 *
 * Kabaddi players are read as raiders or defenders, so the card splits the two rather than showing
 * one blended total — the same reason cricket never puts batting and bowling in one row. Super 10s
 * and High 5s lead, because those are the numbers a kabaddi crowd actually quotes about a player.
 */
function Figure({ value, label, hint }: { value: number | string; label: string; hint?: string }) {
  return (
    <div className="flex-1 px-2 py-2 text-center">
      <p className="text-xl font-bold tabular-nums">{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
      {hint && <p className="text-[10px] text-muted">{hint}</p>}
    </div>
  );
}

export function KabaddiCard({ career }: { career: KabaddiCareer }) {
  if (career.matches === 0) return null;

  return (
    <section data-testid="kabaddi-career">
      <h2 className="t-label mb-2 flex items-center gap-2">
        <SportGlyph sport="kabaddi" className="h-4 w-4" /> Kabaddi
      </h2>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="flex divide-x divide-border border-b border-border">
          <Figure value={career.matches} label="Matches" />
          <Figure value={career.superTens} label="Super 10s" />
          <Figure value={career.highFives} label="High 5s" />
          {career.doubles > 0 && <Figure value={career.doubles} label="Doubles" />}
        </div>

        <div className="grid grid-cols-2 divide-x divide-border">
          <div className="p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Raiding</p>
            <dl className="mt-1.5 space-y-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Raid points</dt>
                <dd className="font-semibold tabular-nums">{career.raidPoints}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Super raids</dt>
                <dd className="tabular-nums">{career.superRaids || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Best in a match</dt>
                <dd className="tabular-nums">{career.bestRaid || "—"}</dd>
              </div>
            </dl>
          </div>

          <div className="p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Defending</p>
            <dl className="mt-1.5 space-y-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Tackle points</dt>
                <dd className="font-semibold tabular-nums">{career.tacklePoints}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Super tackles</dt>
                <dd className="tabular-nums">{career.superTackles || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Best in a match</dt>
                <dd className="tabular-nums">{career.bestDefence || "—"}</dd>
              </div>
            </dl>
          </div>
        </div>

        {career.allOuts > 0 && (
          <p className="border-t border-border px-3 py-2 text-xs text-muted">
            On the mat for {career.allOuts} all out{career.allOuts === 1 ? "" : "s"}.
          </p>
        )}
      </div>

      <p className="mt-1.5 text-xs text-muted">
        A Super 10 is 10 or more raid points in a match; a High 5 is 5 or more tackle points. Counted
        per match, from scored raids where the scorer named the player.
      </p>
    </section>
  );
}
