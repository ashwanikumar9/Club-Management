"use client";

/**
 * The Summary tab: the match in the dozen lines that mattered.
 *
 * Commentary says everything; summary says only what changed the score or the shape of the game.
 * Google's match pages and Sofascore's "Details" both do this, and it is the tab most people
 * actually read — so it is ordered oldest-first, like a report, rather than newest-first like a feed.
 */
import { SportGlyph } from "@/components/SportGlyph";
import { Glyph } from "@/components/Glyph";
import { TabEmpty, TabSection } from "./MatchTabs";

export type SummaryMark = "goal" | "yellow" | "red" | "sub" | "star" | "clock" | "dot";

export function Mark({ mark }: { mark: SummaryMark }) {
  if (mark === "yellow" || mark === "red") {
    return <span className={`mr-1.5 inline-block h-3.5 w-2.5 rounded-[2px] align-[-2px] ${mark === "red" ? "bg-danger-fill" : "bg-[#f5c400]"}`} aria-hidden="true" />;
  }
  if (mark === "goal") return <SportGlyph sport="football" className="mr-1.5 inline h-4 w-4 align-[-3px]" />;
  if (mark === "dot") return null;
  return <Glyph name={mark === "sub" ? "swap" : mark} className="mr-1.5 inline h-4 w-4 align-[-3px] text-muted" />;
}

export interface SummaryEvent {
  id: string;
  /** "45+2'", "Turn 2", "Set 1" — whatever this sport counts in. */
  when: string;
  text: string;
  /** Which side it belongs to, for the colour bar. */
  side?: "A" | "B";
  /** What kind of moment it was, where a picture says it faster than the sentence. */
  mark?: SummaryMark;
  /** The score straight after, written by the sport. */
  score?: string;
  /** Picks it out as one of the moments the match turned on. */
  big?: boolean;
}

export function SummaryTab({
  result,
  insights,
  periods,
  events,
  awards,
  emptyHint,
}: {
  /** The one-line result, already written by the sport's own result code. */
  result?: string;
  /** What a commentator would point out — counts, never characterisations. */
  insights?: { id: string; text: string }[];
  /** Half-time, turn-by-turn, set-by-set: the score at each staging post. */
  periods?: { label: string; score: string }[];
  events: SummaryEvent[];
  /** Top performers, the way a league match report names them. */
  awards?: { label: string; value: string }[];
  emptyHint: string;
}) {
  return (
    <div data-testid="summary-tab">
      {result && (
        <p className="winner-card mb-4 p-3 text-sm font-semibold" data-testid="summary-result">
          {result}
        </p>
      )}

      {insights && insights.length > 0 && (
        <TabSection title="Worth noting" testid="summary-insights">
          <ul className="space-y-1.5">
            {insights.map((i) => (
              <li key={i.id} className="rounded-xl border border-border bg-surface px-3 py-2 text-sm">
                {i.text}
              </li>
            ))}
          </ul>
        </TabSection>
      )}

      {periods && periods.length > 0 && (
        <TabSection title="Progress" testid="summary-periods">
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {periods.map((p) => (
              <li key={p.label} className="flex justify-between px-3 py-2 text-sm">
                <span className="text-muted">{p.label}</span>
                <span className="font-semibold tabular-nums">{p.score}</span>
              </li>
            ))}
          </ul>
        </TabSection>
      )}

      <TabSection title="Key moments">
        {events.length === 0 ? (
          <TabEmpty>{emptyHint}</TabEmpty>
        ) : (
          <ul className="space-y-1.5" data-testid="summary-events">
            {events.map((e) => (
              <li
                key={e.id}
                className={`flex items-start gap-2.5 rounded-xl border border-border bg-surface p-3 text-sm ${
                  e.big ? "font-semibold" : ""
                }`}
              >
                {e.side && <span className={`mt-0.5 h-5 w-1 shrink-0 rounded ${e.side === "A" ? "bg-side-a" : "bg-side-b"}`} />}
                <span className="w-14 shrink-0 text-xs tabular-nums text-muted">{e.when}</span>
                <span className="min-w-0 flex-1">
                  {e.mark && <Mark mark={e.mark} />}
                  {e.text}
                </span>
                {e.score && <span className="shrink-0 text-xs tabular-nums text-muted">{e.score}</span>}
              </li>
            ))}
          </ul>
        )}
      </TabSection>

      {awards && awards.length > 0 && (
        <TabSection title="Standing out" testid="summary-awards">
          <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
            {awards.map((a) => (
              <li key={a.label} className="flex justify-between gap-3 px-3 py-2 text-sm">
                <span className="text-muted">{a.label}</span>
                <span className="min-w-0 text-right font-medium">{a.value}</span>
              </li>
            ))}
          </ul>
        </TabSection>
      )}
    </div>
  );
}
