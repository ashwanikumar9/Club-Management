"use client";

import { kabaddiResultText } from "@/lib/kabaddi/summary";
import { withTieBreak } from "@/lib/match/tiebreak";
import { ClosedItself, KnockoutDecider, NotPlayedOut, ReopenMatch, TieBreakLine, useKnockoutMatch } from "@/components/scorer/Settle";
import { ErrorNote, StatusPill } from "@/components/Bits";
import { use, useEffect, useState } from "react";
import { formatClock, matchClock } from "@/lib/kabaddi/clock";
import { bonusAvailable, kabaddiState, otherSide } from "@/lib/kabaddi/engine";
import { JerseyMultiPicker, JerseyPicker } from "@/components/players/JerseyPicker";
import { MatchMissing } from "@/components/match/MatchMissing";
import { OfficialsEditor } from "@/components/match/OfficialsEditor";
import { SquadNumbersPanel } from "@/components/players/SquadNumbers";
import { KabaddiMatchDetail } from "@/components/kabaddi/MatchDetail";
import { ControlButton, NextStep } from "@/components/scorer/Controls";
import { KabaddiRulesEditor } from "@/components/kabaddi/RulesEditor";
import { describeKabaddiRules } from "@/lib/kabaddi/rules";

import {
  closeKabaddiMatch,
  hasKabaddiAccess,
  nextHalf,
  reopenKabaddiMatch,
  recordRaid,
  recordTechnical,
  setFirstRaider,
  setMatchOfficials,
  setPlayerJersey,
  setTossWinner,
  changeKabaddiRules,
  toggleKabaddiClock,
  startKabaddiMatch,
  undoLastKabaddi,
} from "@/lib/kabaddi/mutations";
import type { KabaddiMatch, KabaddiSide } from "@/lib/kabaddi/types";
import { updateKabaddiMatch, useKabaddiMatch, useUser } from "@/lib/store";
import { Takeover } from "@/components/Takeover";
import { ScorersPanel, type Change } from "@/components/ScorersPanel";
import { ScreenTop } from "@/components/scorer/ScreenTop";
import { useFinished } from "@/components/useNow";
import { mayReopen } from "@/lib/match/access";

/**
 * Scoring a kabaddi match.
 *
 * One raid is one entry. The screen asks the three things that decide a raid — how many touched,
 * bonus or not, did the raider get back — and derives everything else: whose raid it is, whether a
 * tackle was a super tackle, whether that raid caused an all out, whether the next raid is
 * do-or-die. A scorer at a noisy mat should be answering what they saw, not doing bookkeeping.
 */
/** `viewing` is the public page: what everybody else sees, even for somebody who may score it. */
export function KabaddiScorer({ params, viewing = false }: { params: Promise<{ id: string }>; viewing?: boolean }) {
  const { id } = use(params);
  const match = useKabaddiMatch(id);
  if (match === undefined) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (match === null) return <MatchMissing sport="kabaddi" />;
  return <Scorer match={match} viewing={viewing} />;
}

function Scorer({ match, viewing }: { match: KabaddiMatch; viewing: boolean }) {
  const user = useUser();
  const [error, setError] = useState<string | null>(null);
  const [touches, setTouches] = useState(0);
  const [bonus, setBonus] = useState(false);
  const [raiderId, setRaiderId] = useState<string | undefined>();
  const [tacklerIds, setTacklerIds] = useState<string[]>([]);
  const [editingRules, setEditingRules] = useState(false);
  const [asking, setAsking] = useState(false);

  const state = kabaddiState(match);
  // What to tap next, so a volunteer handed the phone at the toss can follow the match unaided.
  const kabaddiNextStep =
    match.status === "closed"
      ? null
      : match.status === "scheduled"
        ? match.firstRaider
          ? "Tap Start match to begin the first half."
          : "Tap the team raiding first, then Start match."
        : state.nextIsDoOrDie
          ? "Do-or-die: two empty raids in a row, so this one has to score or the raider is out."
          : "Set the touches and bonus for this raid, tap the raider and any tacklers, then record how it ended.";
  const run = (mutation: (m: KabaddiMatch) => KabaddiMatch) => {
    const message = updateKabaddiMatch(match.id, mutation);
    setError(message);
    if (!message) {
      setTouches(0);
      setBonus(false);
      setRaiderId(undefined);
      setTacklerIds([]);
    }
  };

  const allowed = user && hasKabaddiAccess(match, user);
  const finished = useFinished("kabaddi", match);
  // One person scores at a time. Everybody else with access is offered the chance to take over, rather than
  // a full set of buttons that each answer "somebody else is scoring".
  const inControl = match.status !== "live" || match.activeScorer === user;
  const canScore = allowed && !viewing && inControl;
  const change: Change = (mutation) => updateKabaddiMatch(match.id, mutation);
  const names = { A: match.sides.A.name, B: match.sides.B.name };
  const knockout = useKnockoutMatch(match.tournament);
  const level = state.leader === null;
  const undecided = knockout && level && !match.tieBreak;
  // Nothing touched, no bonus, and the raid has to score: "home safe" would be the wrong thing to offer.
  const mustScore = state.nextIsDoOrDie && touches === 0 && !bonus;
  const raiding = state.nextRaider;
  const live = match.events.filter((e) => !e.undoneAt && !e.deletedAt).sort((a, b) => a.order - b.order);
  const lastId = live.at(-1)?.id;

  return (
    <section className="space-y-4 pb-10">
      <ScreenTop sport="Kabaddi" venue={match.venue} base={`/kabaddi/${match.id}`} allowed={!!allowed} viewing={viewing} />

      {/* Scoreboard: score, who is on the mat, and whose raid it is. */}
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between text-xs text-muted">
          <span>
            {match.status === "closed" ? "Full time" : `Half ${match.half} of ${match.rules.halves}`}
          </span>
          <StatusPill status={match.status} finished={finished} testid="kabaddi-status" />
        </div>
        {(["A", "B"] as KabaddiSide[]).map((side) => (
          <div key={side} className="mt-2 flex items-center gap-2">
            <span className={`h-6 w-1 rounded ${side === "A" ? "bg-side-a" : "bg-side-b"}`} />
            <span className="font-bold">{match.sides[side].name}</span>
            {raiding === side && match.status === "live" && (
              <span className="rounded bg-accent/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-accent">Raiding</span>
            )}
            {match.status !== "closed" && (
              <span className="ml-auto text-xs text-muted" data-testid={`on-mat-${side}`}>
                {state.onMat[side]} on mat
              </span>
            )}
            <span className="ml-auto w-10 text-right text-2xl font-bold tabular-nums" data-testid={`score-${side}`}>
              {state.score[side]}
            </span>
          </div>
        ))}
        {match.status === "closed" && (
          <p className="mt-3 border-t border-border pt-3 text-sm font-semibold" data-testid="kabaddi-result">
            {kabaddiResultText(match, state)}
          </p>
        )}
        <TieBreakLine names={names} tieBreak={level ? match.tieBreak : undefined} />
        <ClosedItself doc={match} />
        {match.status !== "closed" && (
          <MatchClock match={match} canScore={!!canScore} onToggle={() => run((m) => toggleKabaddiClock(m, user!))} />
        )}

        {canScore && (
          <div className="mt-3 border-t border-border pt-3">
            <OfficialsEditor
              officials={match.officials}
              labels={{ referee: "Referee", assistants: "Umpires", tableOfficial: "Scorer at the table" }}
              onSave={(o) => run((m) => setMatchOfficials(m, user!, o))}
            />
            <div className="mt-2" />
            <SquadNumbersPanel
              sides={(["A", "B"] as KabaddiSide[]).map((s) => ({
                key: s,
                name: match.sides[s].name,
                players: match.sides[s].players,
              }))}
              onAssign={(sideKey, playerId, jersey) =>
                run((m) => setPlayerJersey(m, user!, sideKey as KabaddiSide, playerId, jersey))
              }
            />
          </div>
        )}

        {!editingRules && (
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <p className="text-xs text-muted">{describeKabaddiRules(match.rules)}</p>
            {canScore && match.status !== "closed" && (
              <button
                type="button"
                onClick={() => setEditingRules(true)}
                data-testid="open-rules"
                className="shrink-0 text-xs font-semibold text-side-a"
              >
                Change
              </button>
            )}
          </div>
        )}
        {editingRules && (
          <div className="mt-3 border-t border-border pt-3" data-testid="scorer-rules">
            <KabaddiRulesEditor rules={match.rules} onChange={(r) => run((m) => changeKabaddiRules(m, user!, r))} />
            <button
              type="button"
              onClick={() => setEditingRules(false)}
              data-testid="close-rules"
              className="mt-2 text-xs font-semibold text-side-a"
            >
              Done
            </button>
          </div>
        )}
      </div>

      {canScore && kabaddiNextStep && <NextStep>{kabaddiNextStep}</NextStep>}

      {allowed && !viewing && user && <Takeover match={match} user={user} change={change} />}
      {error && <ErrorNote>{error}</ErrorNote>}

      {!allowed && !viewing && <p className="rounded-xl border border-border bg-surface p-3 text-sm text-muted">You can watch, but you do not have scoring access.</p>}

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
                data-testid={`toss-${side}`}
                className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${
                  match.firstRaider === side ? "border-accent bg-accent/10" : "border-border"
                }`}
              >
                {match.sides[side].name}
              </button>
            ))}
          </div>

          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">Who won the toss</p>
          <p className="text-xs text-muted">
            Optional, and separate from the question above: the side winning the toss often takes
            court rather than the raid. It appears on the Info tab.
          </p>
          <div className="mt-1.5 flex gap-2">
            {(["A", "B"] as KabaddiSide[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => run((m) => setTossWinner(m, user!, s))}
                data-testid={`toss-won-${s}`}
                className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${
                  match.tossWonBy === s ? "border-accent bg-accent/10" : "border-border"
                }`}
              >
                {match.sides[s].name}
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
              <span data-testid="do-or-die" className="rounded-full bg-danger/15 px-2.5 py-0.5 text-xs font-bold text-danger">
                DO OR DIE
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {state.onMat[otherSide(raiding)]} defender{state.onMat[otherSide(raiding)] === 1 ? "" : "s"} on the mat
            {state.onMat[otherSide(raiding)] <= match.rules.superTackleAt ? ". A tackle here is a super tackle." : ""}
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

          <JerseyPicker
            players={match.sides[raiding].players}
            selected={raiderId}
            onPick={setRaiderId}
            testid="raider-picker"
            side={raiding === "A" ? "a" : "b"}
            label="Raider"
          />

          <JerseyMultiPicker
            players={match.sides[otherSide(raiding)].players}
            selected={tacklerIds}
            onToggle={(id) =>
              setTacklerIds(tacklerIds.includes(id) ? tacklerIds.filter((x) => x !== id) : [...tacklerIds, id])
            }
            testid="tackler-picker"
            side={otherSide(raiding) === "A" ? "a" : "b"}
            label="Tackled by"
            note="The first tapped gets the point; the rest are assists."
          />

          {bonusAvailable(state, match.rules, raiding) && (
            <button
              type="button"
              onClick={() => setBonus((v) => !v)}
              data-testid="bonus-toggle"
              className={`mt-3 w-full rounded-xl border px-3 py-2 text-sm font-semibold ${
                bonus ? "border-accent bg-accent/10" : "border-border"
              }`}
            >
              {bonus ? "Bonus taken" : "Bonus point"}
            </button>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => run((m) => recordRaid(m, user!, { touches, bonus, raiderOut: false, raiderId }).match)}
              data-testid="raider-safe"
              className="btn-grad rounded-xl py-3 text-sm font-semibold text-white"
            >
              {mustScore ? "Back with nothing: out" : "Raider home safe"}
            </button>
            <button
              type="button"
              onClick={() => run((m) => recordRaid(m, user!, { touches, bonus, raiderOut: true, raiderId, tacklerIds }).match)}
              data-testid="raider-out"
              className="rounded-xl border-2 border-side-b py-3 text-sm font-semibold text-side-b"
            >
              {mustScore ? "Tackled: out" : "Raider out"}
            </button>
          </div>

          <div className="mt-4 space-y-2 border-t border-border pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Match controls</p>

            {lastId && (
              <ControlButton
                label="Undo the last raid"
                hint="Takes back the raid just recorded, with its points and any players it revived."
                onClick={() => run((m) => undoLastKabaddi(m, lastId, user!))}
                testid="kabaddi-undo"
              />
            )}

            <div className="grid grid-cols-2 gap-2">
              {(["A", "B"] as KabaddiSide[]).map((side) => (
                <ControlButton
                  key={side}
                  label={`Technical +1 ${match.sides[side].name}`}
                  onClick={() => run((m) => recordTechnical(m, user!, side, "Technical point"))}
                  testid={`technical-${side}`}
                />
              ))}
            </div>
            <p className="px-1 text-xs text-muted">
              A point awarded by the referee rather than won in a raid, for an infringement by the other
              side.
            </p>

            {match.half < match.rules.halves && (
              <ControlButton
                label={`Start half ${match.half + 1}`}
                hint="Ends this half and moves the match on. The clock starts again when you tap it."
                confirm={`start half ${match.half + 1}`}
                onClick={() => run((m) => nextHalf(m, user!))}
                testid="next-half"
              />
            )}

            <ControlButton
              label="Close the match"
              hint={
                undecided
                  ? "The scores are level and this is a knockout, so you will be asked who goes through."
                  : "Writes the result as it stands into every player's record. Left alone, it closes by itself after an hour."
              }
              confirm={undecided ? undefined : "close the match"}
              onClick={() => (undecided ? setAsking(true) : run((m) => closeKabaddiMatch(m, user!)))}
              testid="close-kabaddi"
            />
          </div>
        </div>
      )}

      {canScore && knockout && level && (asking || match.tieBreak || match.status === "closed") && (
        <KnockoutDecider
          sport="kabaddi"
          names={names}
          score={`${state.score.A}–${state.score.B}`}
          tieBreak={match.tieBreak}
          onChoose={(choice) => run((m) => withTieBreak(m, user!, choice))}
        />
      )}
      {canScore && match.status !== "closed" && (
        <NotPlayedOut names={names} started={match.events.length > 0} onEnd={(o) => run((m) => closeKabaddiMatch(m, user!, o))} />
      )}
      {canScore && match.status === "closed" && mayReopen(match, user) && <ReopenMatch itself={match.autoClosed} onReopen={() => run((m) => reopenKabaddiMatch(m, user!))} />}

      {allowed && !viewing && user && (
        <details className="rounded-2xl border border-border bg-surface p-4" data-testid="who-can-score">
          <summary className="cursor-pointer text-sm font-semibold">Who can score this</summary>
          <div className="mt-2">
            <ScorersPanel bare match={match} user={user} collection="kabaddi" change={change} />
          </div>
        </details>
      )}

      <KabaddiMatchDetail match={match} />
    </section>
  );
}

function MatchClock({ match, canScore, onToggle }: { match: KabaddiMatch; canScore: boolean; onToggle: () => void }) {
  const [asOf, setAsOf] = useState(() => Date.now());
  const clock = matchClock(match, asOf);
  const live = match.status === "live";

  useEffect(() => {
    if (!live || !clock.running) return;
    // A half-second tick: a one-second interval drifts against the wall clock and the last second
    // visibly sticks. The work per tick is one pass over a handful of stamps.
    const t = setInterval(() => setAsOf(Date.now()), 500);
    return () => clearInterval(t);
  }, [live, clock.running]);

  const label = formatClock(clock.remainingMs);
  const tappable = canScore && live;

  return (
    <div className="mt-3 flex items-center gap-3 border-t border-border pt-3">
      <button
        type="button"
        disabled={!tappable}
        onClick={onToggle}
        data-testid="kabaddi-clock"
        data-running={clock.running ? "yes" : "no"}
        aria-label={clock.running ? `Pause the clock at ${label}` : `Start the clock at ${label}`}
        className={`rounded-xl px-3 py-1.5 text-3xl font-bold tabular-nums transition ${
          clock.expired ? "text-danger" : clock.running ? "text-foreground" : "text-muted"
        } ${tappable ? "active:scale-95 hover:bg-surface-2" : ""}`}
      >
        {label}
      </button>
      <p className="text-xs text-muted">
        {!live
          ? `${match.rules.halfMinutes} min a half`
          : clock.expired
            ? "Half over on the clock — end the half when play stops."
            : clock.running
              ? tappable
                ? "Running · tap to pause"
                : "Clock running"
              : clock.unstarted
                ? "Tap to start the half"
                : tappable
                    ? "Paused · tap to restart"
                    : "Clock paused"}
      </p>
    </div>
  );
}
