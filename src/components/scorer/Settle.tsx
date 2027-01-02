"use client";

/**
 * How a match ends when it does not end by itself.
 *
 * Three things happen at every tournament that the scoring pad has no button for: a knockout match
 * finishes level, a side does not turn up, and somebody closes the wrong match. Each one used to
 * leave a bracket stuck in the team sports, so they live here once and every sport uses the same.
 */
import { useState } from "react";
import { ControlButton } from "@/components/scorer/Controls";
import { TIEBREAK_WAYS, type TieBreak } from "@/lib/match/tiebreak";
import { useTournament } from "@/lib/store";
import type { AnySport } from "@/lib/sports";

type Side = "A" | "B";
type Names = Record<Side, string>;

/** Whether this match is a knockout fixture, where somebody has to go through. */
export function useKnockoutMatch(tournament: { id: string; fixtureId: string } | undefined): boolean {
  const t = useTournament(tournament?.id ?? "");
  if (!tournament || !t) return false;
  const fixture = t.fixtures.find((f) => f.id === tournament.fixtureId);
  if (!fixture || fixture.stage !== "knockout") return false;
  // One-off matches are stored beside the knockout but decide nothing, so they may end level.
  const stage = fixture.stageId ? (t.stages ?? []).find((s) => s.id === fixture.stageId) : undefined;
  return !stage || stage.kind === "knockout";
}

/** Asked when a knockout match is level: who goes through, and how that was settled. */
export function KnockoutDecider({
  sport,
  names,
  score,
  tieBreak,
  onChoose,
}: {
  sport: AnySport;
  names: Names;
  /** "28-28", shown so the scorer can see what will be kept. */
  score: string;
  tieBreak?: TieBreak;
  onChoose: (choice: { winner: Side; how: string } | null) => void;
}) {
  const ways = TIEBREAK_WAYS[sport] ?? ["Toss"];
  const [how, setHow] = useState(tieBreak?.how ?? ways[0]);
  return (
    <section className="rounded-2xl border-2 border-accent bg-surface p-4" data-testid="knockout-decider">
      <h2 className="font-semibold">Level at {score}. Who goes through?</h2>
      <p className="mt-0.5 text-xs text-muted">
        This is a knockout match, so the next round needs a team. The score stays {score}; this only
        says who goes on and how it was settled.
      </p>
      <p className="mt-3 text-xs font-semibold">Settled by</p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {ways.map((w) => (
          <button
            key={w}
            type="button"
            aria-pressed={how === w}
            onClick={() => {
              setHow(w);
              if (tieBreak) onChoose({ winner: tieBreak.winner, how: w });
            }}
            className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${how === w ? "opt-on" : "border-border"}`}
          >
            {w}
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {(["A", "B"] as Side[]).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={tieBreak?.winner === s}
            onClick={() => onChoose({ winner: s, how })}
            data-testid={`goes-through-${s}`}
            className={`rounded-xl border px-3 py-3 text-sm font-semibold ${tieBreak?.winner === s ? "opt-on" : "border-border"}`}
          >
            {names[s]}
          </button>
        ))}
      </div>
    </section>
  );
}

/** The line under a level result that says who went on. */
export function TieBreakLine({ names, tieBreak }: { names: Names; tieBreak?: TieBreak }) {
  if (!tieBreak) return null;
  return (
    <p className="mt-1 text-sm font-semibold text-accent" data-testid="tie-break">
      {names[tieBreak.winner]} go through · {tieBreak.how}
    </p>
  );
}

/** A side that did not turn up, or a match that was called off. */
export function NotPlayedOut({
  names,
  started,
  onEnd,
}: {
  names: Names;
  /** Once play has begun this is an abandoned match or a side walking off, not a no-show. */
  started: boolean;
  onEnd: (outcome: { type: "forfeit"; winner: Side } | { type: "no_result" }) => void;
}) {
  return (
    <details className="rounded-2xl border border-border bg-surface p-4" data-testid="not-played-out">
      <summary className="cursor-pointer text-sm font-semibold">
        {started ? "The match can\u2019t be finished" : "A side didn\u2019t turn up"}
      </summary>
      <p className="mt-1 text-xs text-muted">Closes the match without playing it out. The organiser can open it again.</p>
      <div className="mt-3 space-y-2">
        {(["A", "B"] as Side[]).map((s) => (
          <ControlButton
            key={s}
            testid={`walkover-${s}`}
            label={`${names[s]} win by walkover`}
            confirm={`give ${names[s]} the match`}
            onClick={() => onEnd({ type: "forfeit", winner: s })}
          />
        ))}
        <ControlButton
          testid="no-result"
          label="No result"
          hint="Rain, light or an injury stopped it, and neither side won."
          confirm="record no result"
          onClick={() => onEnd({ type: "no_result" })}
        />
      </div>
    </details>
  );
}

/** Said under the result of a match that nobody closed, to everybody who looks at it. */
export function ClosedItself({ doc }: { doc: { autoClosed?: boolean; outcome?: unknown } }) {
  if (!doc.autoClosed) return null;
  return (
    <p className="mt-1 text-xs text-muted" data-testid="closed-itself">
      Closed automatically, as nothing changed for an hour.{doc.outcome ? " It wasn\u2019t finished, so there is no result." : ""}
    </p>
  );
}

/** On a closed match: the way back from closing it too soon, or from it closing by itself. See mayReopen. */
export function ReopenMatch({ itself = false, onReopen }: { itself?: boolean; onReopen: () => void }) {
  return (
    <ControlButton
      testid="reopen-match"
      label={itself ? "Carry on scoring" : "Open the match again"}
      hint={itself ? "Opens the match again from where it stopped." : "Use this if it was closed by mistake. Scoring carries on from where it stopped."}
      confirm={itself ? "carry on" : "open it again"}
      onClick={onReopen}
    />
  );
}
