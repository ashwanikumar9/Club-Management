"use client";

import { SportGlyph } from "@/components/SportGlyph";
import type { KhoKhoCareer } from "@/lib/ledger/khokho-career";

/**
 * The kho-kho panel on a player card.
 *
 * Split into chasing and defending, like the kabaddi panel, because that is how a kho-kho player is
 * read: a pole diver and a runner who never gets caught are two different reputations.
 *
 * No invented badge sits at the top. Kabaddi's panel leads with Super 10s and High 5s because those
 * are real, named milestones a crowd quotes; kho-kho has no published equivalent, so this leads with
 * the dives, which are the thing people actually remember and count.
 */
function Figure({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="flex-1 px-2 py-2 text-center">
      <p className="text-xl font-bold tabular-nums">{value}</p>
      <p className="text-[10px] uppercase tracking-wide text-muted">{label}</p>
    </div>
  );
}

export function KhoKhoCard({ career }: { career: KhoKhoCareer }) {
  if (career.matches === 0) return null;
  const dives = career.poleDives + career.skyDives;

  return (
    <section data-testid="khokho-career">
      <h2 className="t-label mb-2 flex items-center gap-2">
        <SportGlyph sport="kho_kho" className="h-4 w-4" /> Kho-kho
      </h2>

      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <div className="flex divide-x divide-border border-b border-border">
          <Figure value={career.matches} label="Matches" />
          <Figure value={career.outs} label="Outs" />
          <Figure value={dives} label="Dives" />
          {career.dreamRuns > 0 && <Figure value={career.dreamRuns} label="Dream runs" />}
        </div>

        <div className="grid grid-cols-2 divide-x divide-border">
          <div className="p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Chasing</p>
            <dl className="mt-1.5 space-y-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Chase points</dt>
                <dd className="font-semibold tabular-nums">{career.chasePoints}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Pole dives</dt>
                <dd className="tabular-nums">{career.poleDives || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Sky dives</dt>
                <dd className="tabular-nums">{career.skyDives || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Best in a match</dt>
                <dd className="tabular-nums">{career.bestChase || "—"}</dd>
              </div>
            </dl>
          </div>

          <div className="p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Defending</p>
            <dl className="mt-1.5 space-y-1 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted">Dream run points</dt>
                <dd className="font-semibold tabular-nums">{career.dreamRunPoints}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Dream runs</dt>
                <dd className="tabular-nums">{career.dreamRuns || "—"}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted">Best in a match</dt>
                <dd className="tabular-nums">{career.bestDefence || "—"}</dd>
              </div>
            </dl>
          </div>
        </div>
      </div>

      <p className="mt-1.5 text-xs text-muted">
        Chase points come from runners this player put out, so a runner who stepped out or gave
        themselves up is counted for the team and not for a chaser. Dream run points are shared by
        every runner in the surviving batch, so they do not add up to the team&apos;s total.
      </p>
    </section>
  );
}
