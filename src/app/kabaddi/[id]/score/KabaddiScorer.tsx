"use client";

import Link from "next/link";
import { use, useState } from "react";
import { buildKabaddiCommentary } from "@/lib/kabaddi/commentary";
import { bonusAvailable, kabaddiState, otherSide } from "@/lib/kabaddi/engine";
import { describeKabaddiRules } from "@/lib/kabaddi/rules";
import {
  closeKabaddiMatch,
  hasKabaddiAccess,
  nextHalf,
  recordRaid,
  recordTechnical,
  setFirstRaider,
  startKabaddiMatch,
  undoLastKabaddi,
} from "@/lib/kabaddi/mutations";
import type { KabaddiMatch, KabaddiSide } from "@/lib/kabaddi/types";
import { updateKabaddiMatch, useKabaddiMatch, useUser } from "@/lib/store";

/**
 * Scoring a kabaddi match.
 *
 * One raid is one entry. The screen asks the three things that decide a raid — how many touched,
 * bonus or not, did the raider get back — and derives everything else: whose raid it is, whether a
 * tackle was a super tackle, whether that raid caused an all out, whether the next raid is
 * do-or-die. A scorer at a noisy mat should be answering what they saw, not doing bookkeeping.
 */
export function KabaddiScorer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const match = useKabaddiMatch(id);
  if (match === undefined) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (match === null) return <p className="py-10 text-center text-muted">This match does not exist.</p>;
  return <Scorer match={match} />;
}

function Scorer({ match }: { match: KabaddiMatch }) {
  const user = useUser();
  const [error, setError] = useState<string | null>(null);
  const [touches, setTouches] = useState(0);
  const [bonus, setBonus] = useState(false);

  const state = kabaddiState(match);
  const feed = buildKabaddiCommentary(match, state);
  const run = (mutation: (m: KabaddiMatch) => KabaddiMatch) => {
    const message = updateKabaddiMatch(match.id, mutation);
    setError(message);
    if (!message) {
      setTouches(0);
      setBonus(false);
    }
  };

  const canScore = user && hasKabaddiAccess(match, user);
  const raiding = state.nextRaider;
  const live = match.events.filter((e) => !e.undoneAt && !e.deletedAt).sort((a, b) => a.order - b.order);
  const lastId = live.at(-1)?.id;

  return (
    <section className="space-y-4 pb-10">
      <div className="flex items-baseline justify-between">
        <h1 className="text-sm text-muted">Kabaddi{match.venue ? ` · ${match.venue}` : ""}</h1>
        <Link href={`/kabaddi/${match.id}`} className="text-sm font-medium text-side-a">
          Public view →
        </Link>
      </div>

      {/* Scoreboard: score, who is on the mat, and whose raid it is. */}
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between text-xs text-muted">
          <span>
            Half {match.half} of {match.rules.halves}
          </span>
          <span data-testid="kabaddi-status">
            {match.status === "live" ? "● Live" : match.status === "closed" ? "Final" : "Not started"}
          </span>
        </div>
        {(["A", "B"] as KabaddiSide[]).map((side) => (
          <div key={side} className="mt-2 flex items-center gap-2">
            <span className={`h-6 w-1 rounded ${side === "A" ? "bg-side-a" : "bg-side-b"}`} />
            <span className="font-bold">{match.sides[side].name}</span>
            {raiding === side && match.status === "live" && (
              <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-accent">Raiding</span>
            )}
            <span className="ml-auto text-xs text-muted" data-testid={`on-mat-${side}`}>
              {state.onMat[side]} on mat
            </span>
            <span className="w-10 text-right text-2xl font-bold tabular-nums" data-testid={`score-${side}`}>
              {state.score[side]}
            </span>
          </div>
        ))}
        <p className="mt-2 text-xs text-muted">{describeKabaddiRules(match.rules)}</p>
      </div>

      {error && <p className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {!canScore && <p className="rounded-xl border border-border bg-surface p-3 text-sm text-muted">You can watch, but you do not have scoring access.</p>}

      {canScore && match.status === "scheduled" && (
        <div className="rounded-2xl border border-border bg-surface p-4">
          <h2 className="font-semibold">Toss</h2>
          <p className="mt-0.5 text-xs text-muted">Who raids first?</p>
          <div className="mt-2 flex gap-2">
            {(["A", "B"] as KabaddiSide[]).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => run((m) => setFirstRaider(m, user!, side))}
                className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${
                  match.firstRaider === side ? "border-accent bg-accent/10" : "border-border"
                }`}
              >
                {match.sides[side].name}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={!match.firstRaider}
            onClick={() => run((m) => startKabaddiMatch(m, user!))}
            data-testid="start-kabaddi"
            className="btn-grad mt-3 w-full rounded-xl py-3 font-semibold text-white disabled:opacity-50"
          >
            Start match
          </button>
        </div>
      )}

      {canScore && match.status === "live" && raiding && (
        <div className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{match.sides[raiding].name} raiding</h2>
            {state.nextIsDoOrDie && (
              <span data-testid="do-or-die" className="rounded bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">
                DO OR DIE
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {state.onMat[otherSide(raiding)]} defender(s) on the mat
            {state.onMat[otherSide(raiding)] <= match.rules.superTackleAt ? " · a tackle here is a super tackle" : ""}
          </p>

          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">Defenders touched</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {Array.from({ length: Math.min(state.onMat[otherSide(raiding)], match.rules.playersPerSide) + 1 }, (_, n) => (
              <button
                key={n}
                type="button"
                onClick={() => setTouches(n)}
                data-testid={`touches-${n}`}
                className={`h-11 w-11 rounded-xl text-base font-bold ${
                  touches === n ? "btn-grad text-white" : "border border-border bg-surface-2"
                }`}
              >
                {n}
              </button>
            ))}
          </div>

          {bonusAvailable(state, match.rules, raiding) && (
            <button
              type="button"
              onClick={() => setBonus((v) => !v)}
              data-testid="bonus-toggle"
              className={`mt-3 w-full rounded-xl border px-3 py-2 text-sm font-semibold ${
                bonus ? "border-accent bg-accent/10" : "border-border"
              }`}
            >
              {bonus ? "✓ Bonus taken" : "Bonus point"}
            </button>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => run((m) => recordRaid(m, user!, { touches, bonus, raiderOut: false }).match)}
              data-testid="raider-safe"
              className="btn-grad rounded-xl py-3 text-sm font-semibold text-white"
            >
              Raider home safe
            </button>
            <button
              type="button"
              onClick={() => run((m) => recordRaid(m, user!, { touches, bonus, raiderOut: true }).match)}
              data-testid="raider-out"
              className="rounded-xl border-2 border-side-b py-3 text-sm font-semibold text-side-b"
            >
              Raider out
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {lastId && (
              <button
                type="button"
                onClick={() => run((m) => undoLastKabaddi(m, lastId, user!))}
                data-testid="kabaddi-undo"
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold"
              >
                ↶ Undo last raid
              </button>
            )}
            {(["A", "B"] as KabaddiSide[]).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => run((m) => recordTechnical(m, user!, side, "Technical point"))}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold"
              >
                Technical +1 {match.sides[side].name}
              </button>
            ))}
            {match.half < match.rules.halves && (
              <button
                type="button"
                onClick={() => run((m) => nextHalf(m, user!))}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold"
              >
                Start half {match.half + 1}
              </button>
            )}
            <button
              type="button"
              onClick={() => run((m) => closeKabaddiMatch(m, user!))}
              data-testid="close-kabaddi"
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold"
            >
              Close match
            </button>
          </div>
        </div>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Commentary</h2>
        {feed.length === 0 ? (
          <p className="text-sm text-muted">Nothing yet.</p>
        ) : (
          <ul data-testid="kabaddi-feed" className="space-y-1.5">
            {feed.map((line) => (
              <li
                key={line.id}
                className={`rounded-xl border border-border bg-surface p-3 text-sm ${line.big ? "font-semibold" : ""}`}
              >
                {line.text}
                <span className="ml-2 text-xs text-muted tabular-nums">
                  ({line.scoreAfter.A}–{line.scoreAfter.B})
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  );
}
