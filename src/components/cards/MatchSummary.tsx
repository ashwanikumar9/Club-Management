"use client";

import { ClosedItself } from "@/components/scorer/Settle";
import { Glyph } from "@/components/Glyph";
import Link from "next/link";
import { ScoreCard } from "@/components/cards/ScoreCard";
import { ShareResult } from "@/components/ShareResult";
import type { MatchState } from "@/lib/rally/engine";
import { describeOutcome } from "@/lib/rally/outcome";
import { SPORTS } from "@/lib/rally/sports";
import type { Match } from "@/lib/rally/types";

/** Shown once a match is closed: who won, the score card, and where to go next. */
export function MatchSummary({ match, state }: { match: Match; state: MatchState }) {
  const winner = state.winner;
  const sport = SPORTS[match.sport];
  const sets = state.sets.filter((s) => s.winner);
  const loser = winner === "A" ? "B" : "A";
  const scoreLine = winner
    ? `${state.setsWon[winner]}–${state.setsWon[loser]} in ${sport.setLabel.toLowerCase()}s${
        sets.length ? ` (${sets.map((s) => `${s[winner]}–${s[loser]}`).join(", ")})` : ""
      }`
    : "";
  const cards = winner ? match.sides[winner].players.filter((p) => p.cardId) : [];

  return (
    <section className="space-y-3">
      {winner ? (
        <div className="winner-card p-5 text-center">
          <Glyph name="trophy" className="mx-auto h-10 w-10 text-[var(--gold)]" />
          <p className="t-label mt-2">Winner</p>
          <p className="text-2xl font-black tracking-tight">{match.sides[winner].name}</p>
          <p className="mt-1 text-sm">{match.outcome ? describeOutcome(match, match.outcome) : `won ${scoreLine}`}</p>
          {match.outcome && scoreLine && <p className="text-xs text-muted">{scoreLine}</p>}
          {cards.length > 0 && (
            <p className="mt-2 text-sm">
              {cards.map((p) => (
                <Link key={p.cardId} href={`/players/${p.cardId}`} className="mx-1 inline-flex min-h-9 items-center gap-1.5 font-medium text-accent underline underline-offset-2">
                  <Glyph name="card" /> {p.name}&rsquo;s card
                </Link>
              ))}
            </p>
          )}
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-surface p-4 text-center">
          <p className="font-semibold">No result</p>
          <p className="text-sm text-muted">The match ended without a winner.</p>
        </div>
      )}
      <ClosedItself doc={match} />
      <ScoreCard match={match} />
      <div className="flex gap-2">
        {match.tournament ? (
          <Link href={`/tournaments/${match.tournament.id}`} className="flex-1 rounded-xl border border-border bg-surface py-3 text-center text-sm font-medium">
            Back to tournament
          </Link>
        ) : match.tie ? (
          <Link href={`/ties/${match.tie.id}`} className="flex-1 rounded-xl border border-border bg-surface py-3 text-center text-sm font-medium">
            Back to the tie
          </Link>
        ) : (
          <Link href="/matches/new" className="flex-1 rounded-xl border border-border bg-surface py-3 text-center text-sm font-medium">
            Start another match
          </Link>
        )}
      </div>
      <ShareResult match={match} />
    </section>
  );
}
