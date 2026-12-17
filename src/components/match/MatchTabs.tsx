"use client";

/**
 * The tab bar a sport's match page sits under.
 *
 * Borrowed from how Cricbuzz, Sofascore and Google lay a match out: the live score stays pinned at
 * the top and the rest is filed behind a few tabs. What is *not* borrowed is a single fixed tab
 * set — a kabaddi match is read raid by raid, a kho-kho match turn by turn, and a badminton match
 * point by point, so each sport declares its own tabs, its own words for them and its own order.
 * This component only supplies the mechanics: a scrolling tab strip and one panel at a time.
 *
 * Where a sport has the same thing as another sport, it should use the same word for it — Info,
 * Commentary, Summary — so that someone moving between sports is not relearning the furniture.
 */
import { useState } from "react";

export interface MatchTab {
  /** Used for the testid and to remember which tab is open. Lower-case, no spaces. */
  key: string;
  /** The word on the tab, in this sport's own vocabulary: "Scorecard", "Raids", "Turns". */
  label: string;
  content: React.ReactNode;
}

export function MatchTabs({ tabs, initial }: { tabs: MatchTab[]; initial?: string }) {
  // The sport's own order is the order. Nothing is sorted or reordered here.
  const shown = tabs.filter((t) => t.content !== null && t.content !== undefined);
  const [active, setActive] = useState<string>(
    initial && shown.some((t) => t.key === initial) ? initial : (shown[0]?.key ?? ""),
  );
  const current = shown.find((t) => t.key === active) ?? shown[0];
  if (!current) return null;

  return (
    <section>
      {/* Scrolls sideways rather than wrapping: five or six tabs do not fit across a phone, and a
          second row of tabs reads as a second kind of thing. */}
      <div className="-mx-4 overflow-x-auto px-4" role="tablist" aria-label="Match detail">
        <div className="flex w-max gap-1.5 border-b border-border pb-2">
          {shown.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={active === t.key}
              onClick={() => setActive(t.key)}
              data-testid={`tab-${t.key}`}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-semibold ${
                active === t.key ? "btn-grad text-white" : "border border-border bg-surface-2 text-muted"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="pt-3" role="tabpanel" data-testid={`panel-${current.key}`}>
        {current.content}
      </div>
    </section>
  );
}

/** A heading inside a tab, so a long tab reads as sections rather than one slab. */
export function TabSection({
  title,
  hint,
  children,
  testid,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
  testid?: string;
}) {
  return (
    <section className="mb-4" data-testid={testid}>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">{title}</h3>
      {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      <div className="mt-1.5">{children}</div>
    </section>
  );
}

/** Nothing to show yet, said in a way that explains when there will be. */
export function TabEmpty({ children }: { children: React.ReactNode }) {
  return <p className="rounded-xl border border-border bg-surface p-4 text-sm text-muted">{children}</p>;
}
