"use client";

import { LEVEL_LABEL, LEVEL_NOTE, isVerifiedLevel, type EventLevel } from "@/lib/integrity/levels";
import type { FormResult } from "@/lib/ledger/career";
import type { RecordRow } from "@/lib/ledger/record";

const SPORT_LABEL: Record<string, string> = {
  badminton: "Badminton",
  table_tennis: "Table tennis",
  volleyball: "Volleyball",
};

const pct = (value: number) => `${Math.round(value * 100)}%`;

const FORM_COLOUR: Record<FormResult, string> = {
  W: "bg-accent-fill",
  L: "bg-danger-fill",
  // A draw is its own outcome, not a pale loss: kabaddi ties outside knockouts.
  D: "bg-[#5b6471]",
};

function Form({ form }: { form: FormResult[] }) {
  if (form.length === 0) return <span className="text-muted">—</span>;
  return (
    <span className="inline-flex gap-0.5">
      {form.map((r, i) => (
        <span
          key={i}
          className={`grid h-4 w-4 place-items-center rounded text-[10px] font-bold text-white ${FORM_COLOUR[r]}`}
        >
          {r}
        </span>
      ))}
    </span>
  );
}

/**
 * The record, one row per level.
 *
 * Laid out the way cricket statistics are, because the convention already teaches the reader what
 * to do with it: never one blended total, always a row per grade of competition, so a number can be
 * judged by the company it was earned in.
 */
export function RecordTable({
  rows,
  caption,
  kind,
}: {
  rows: RecordRow[];
  caption: string;
  kind: "level" | "sport";
}) {
  if (rows.length === 0) return null;
  // The drawn column only appears when there is a draw to show, so racket-sport cards stay narrow.
  const anyDrawn = rows.some((r) => r.drawn > 0);

  const label = (row: RecordRow) =>
    kind === "level"
      ? row.level === "all"
        ? "All"
        : LEVEL_LABEL[row.level as EventLevel]
      : SPORT_LABEL[row.sport] ?? row.sport;

  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{caption}</h2>
      <div className="-mx-4 overflow-x-auto px-4">
        <table data-testid={`record-${kind}`} className="w-full min-w-[34rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
              <th className="py-2 pr-3 font-semibold">{kind === "level" ? "Level" : "Sport"}</th>
              <th className="py-2 pr-3 text-right font-semibold">Pld</th>
              <th className="py-2 pr-3 text-right font-semibold">W</th>
              <th className="py-2 pr-3 text-right font-semibold">L</th>
              {anyDrawn && <th className="py-2 pr-3 text-right font-semibold">D</th>}
              <th className="py-2 pr-3 text-right font-semibold">Win%</th>
              <th className="py-2 pr-3 text-right font-semibold">Games</th>
              <th className="py-2 pr-3 text-right font-semibold">Points</th>
              <th className="py-2 pr-3 text-right font-semibold">Titles</th>
              <th className="py-2 font-semibold">Form</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const isAll = row.level === "all" && kind === "level";
              return (
                <tr
                  key={`${row.level}-${row.sport}`}
                  className={`border-b border-border/60 ${isAll ? "font-semibold" : ""}`}
                >
                  <td className="py-2 pr-3 whitespace-nowrap">
                    {label(row)}
                    {kind === "level" && row.level !== "all" && !isVerifiedLevel(row.level as EventLevel) && (
                      <span className="ml-1.5 rounded bg-surface-2 px-1 py-0.5 text-[10px] font-normal text-muted">
                        self-reported
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">{row.played}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{row.won}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{row.lost}</td>
                  {anyDrawn && <td className="py-2 pr-3 text-right tabular-nums">{row.drawn || "—"}</td>}
                  <td className="py-2 pr-3 text-right tabular-nums">{row.played ? pct(row.winRate) : "—"}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {row.setsWon}–{row.setsLost}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">
                    {row.pointsFor}–{row.pointsAgainst}
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">{row.titles || "—"}</td>
                  <td className="py-2">
                    <Form form={row.form} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {kind === "level" && (
        <p data-testid="level-note" className="mt-2 text-xs text-muted">
          {rows.some((r) => r.level !== "all" && isVerifiedLevel(r.level as EventLevel))
            ? "Verified rows come from events run by an organiser a recognised body has verified. Every other row is self-reported."
            : LEVEL_NOTE.club}{" "}
          The record is worked out from scored matches and cannot be edited.
        </p>
      )}
    </section>
  );
}
