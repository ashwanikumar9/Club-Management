"use client";

import { khoKhoResultText } from "@/lib/khokho/summary";
import { withTieBreak } from "@/lib/match/tiebreak";
import { ClosedItself, KnockoutDecider, NotPlayedOut, ReopenMatch, TieBreakLine, useKnockoutMatch } from "@/components/scorer/Settle";
import { ErrorNote, StatusPill } from "@/components/Bits";
import { use, useEffect, useState } from "react";
import { formatClock, formatElapsed, matchClock } from "@/lib/khokho/clock";
import { batchSurvivedMs, canDeclare, dreamRunsOwed, khoKhoState, runnersOnField } from "@/lib/khokho/engine";
import { JerseyPicker } from "@/components/players/JerseyPicker";
import { MatchMissing } from "@/components/match/MatchMissing";
import { OfficialsEditor } from "@/components/match/OfficialsEditor";
import { SquadNumbersPanel } from "@/components/players/SquadNumbers";
import { KhoKhoMatchDetail } from "@/components/khokho/MatchDetail";
import { ControlButton, NextStep } from "@/components/scorer/Controls";
import { KhoKhoRulesEditor } from "@/components/khokho/RulesEditor";
import { describeKhoKhoRules, inningsOfTurn, turnsInMatch } from "@/lib/khokho/rules";

import {
  addExtraInnings,
  changeKhoKhoRules,
  closeKhoKhoMatch,
  hasKhoKhoAccess,
  nextTurn,
  recordDreamRun,
  reopenKhoKhoMatch,
  recordKhoKhoTechnical,
  recordOut,
  setFirstChaser,
  setMatchOfficials,
  setPlayerJersey,
  setTossWinner,
  startKhoKhoMatch,
  toggleKhoKhoClock,
  undoLastKhoKho,
} from "@/lib/khokho/mutations";
import type { KhoKhoMatch, KhoKhoSide, OutKind } from "@/lib/khokho/types";
import { updateKhoKhoMatch, useKhoKhoMatch, useUser } from "@/lib/store";
import { Takeover } from "@/components/Takeover";
import { ScorersPanel, type Change } from "@/components/ScorersPanel";
import { ScreenTop } from "@/components/scorer/ScreenTop";
import { useFinished } from "@/components/useNow";
import { mayReopen } from "@/lib/match/access";

/**
 * Scoring a kho-kho match.
 *
 * One runner out is one entry. The screen asks only what the scorer saw — a runner is out, and how —
 * and derives the rest: which side is chasing, which batch is on the field, how many of it are left,
 * whether the turn can be declared, whether the defending side is owed a Dream Run.
 *
 * The ordering on screen follows how fast each thing has to be reached. "Running touch" is most of
 * what happens and it is the biggest button; a pole dive and a sky dive are rarer but they are the
 * moments worth recording properly, so they sit beside it rather than behind a menu; the two ways a
 * runner puts themselves out are smaller again, because they are rare and nobody is in a hurry.
 */
/** `viewing` is the public page: what everybody else sees, even for somebody who may score it. */
export function KhoKhoScorer({ params, viewing = false }: { params: Promise<{ id: string }>; viewing?: boolean }) {
  const { id } = use(params);
  const match = useKhoKhoMatch(id);
  if (match === undefined) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (match === null) return <MatchMissing sport="kho-kho" />;
  return <Scorer match={match} viewing={viewing} />;
}

function Scorer({ match, viewing }: { match: KhoKhoMatch; viewing: boolean }) {
  const user = useUser();
  const [error, setError] = useState<string | null>(null);
  const [chaserId, setChaserId] = useState<string | undefined>();
  const [runnerId, setRunnerId] = useState<string | undefined>();
  const [editingRules, setEditingRules] = useState(false);
  const [asking, setAsking] = useState(false);

  const state = khoKhoState(match);

  // One ticking "now" for the whole screen, because two things depend on it: the turn clock counting
  // down and the current batch's survival time counting up. Two independent tickers would drift
  // apart on screen and could disagree about whether a Dream Run is owed. Seeded in the initialiser
  // rather than read during render, so the render stays a pure function of its inputs.
  const [now, setNow] = useState(() => Date.now());
  const clock = matchClock(match, now);
  const ticking = match.status === "live" && clock.running;
  useEffect(() => {
    if (!ticking) return;
    // A half-second tick: a one-second interval drifts against the wall clock and the last second
    // visibly sticks. The work per tick is one pass over a handful of stamps.
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [ticking]);

  const run = (mutation: (m: KhoKhoMatch) => KhoKhoMatch) => {
    const message = updateKhoKhoMatch(match.id, mutation);
    setError(message);
    if (!message) {
      setChaserId(undefined);
      setRunnerId(undefined);
    }
  };

  const allowed = user && hasKhoKhoAccess(match, user);
  const finished = useFinished("khokho", match);
  // One person scores at a time. Everybody else with access is offered the chance to take over, rather than
  // a full set of buttons that each answer "somebody else is scoring".
  const inControl = match.status !== "live" || match.activeScorer === user;
  const canScore = allowed && !viewing && inControl;
  const change: Change = (mutation) => updateKhoKhoMatch(match.id, mutation);
  const names = { A: match.sides.A.name, B: match.sides.B.name };
  const knockout = useKnockoutMatch(match.tournament);
  const level = state.leader === null;
  const undecided = knockout && level && !match.tieBreak;
  const turn = state.current;
  // The next tap, said out loud. A scorer should never have to guess what the screen wants.
  const khoKhoNextStep =
    match.status === "closed"
      ? null
      : match.status === "scheduled"
        ? match.firstChaser
          ? "Tap Start match to begin turn 1."
          : "Tap the team chasing first, then Start match."
        : clock.unstarted
          ? "Tap the clock to start this turn — a new turn always begins paused."
          : state.needsExtraInnings
            ? "The sides are level. Add an extra innings, or close the match as a tie."
            : "Tap the chaser, then the runner they put out. The clock keeps the turn's time.";
  const live = match.events.filter((e) => !e.undoneAt && !e.deletedAt).sort((a, b) => a.order - b.order);
  const lastId = live.at(-1)?.id;
  const totalTurns = turnsInMatch(match.rules);

  const owed = turn ? dreamRunsOwed(turn, match.rules, clock.elapsedMs) : 0;
  const survived = turn ? batchSurvivedMs(turn, clock.elapsedMs) : 0;

  const out = (how: OutKind) =>
    run((m) => recordOut(m, user!, { how, chaserId, runnerId, atMs: matchClock(m, Date.now()).elapsedMs }).match);

  return (
    <section className="space-y-4 pb-10">
      <ScreenTop sport="Kho-kho" venue={match.venue} base={`/khokho/${match.id}`} allowed={!!allowed} viewing={viewing} />

      {/* Scoreboard: score, who is chasing, and where the turn stands. */}
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between text-xs text-muted">
          <span data-testid="khokho-turn">
            {match.status === "closed"
              ? "Full time"
              : `Turn ${match.turn} of ${totalTurns} · innings ${inningsOfTurn(match.turn)}`}
          </span>
          <StatusPill status={match.status} finished={finished} testid="khokho-status" />
        </div>
        {(["A", "B"] as KhoKhoSide[]).map((side) => (
          <div key={side} className="mt-2 flex items-center gap-2">
            <span className={`h-6 w-1 rounded ${side === "A" ? "bg-side-a" : "bg-side-b"}`} />
            <span className="font-bold">{match.sides[side].name}</span>
            {turn && match.status === "live" && (
              <span
                className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                  turn.chasing === side ? "bg-accent/15 text-accent" : "bg-surface-2 text-muted"
                }`}
                data-testid={`role-${side}`}
              >
                {turn.chasing === side ? "Chasing" : "Defending"}
              </span>
            )}
            <span className="ml-auto w-10 text-right text-2xl font-bold tabular-nums" data-testid={`score-${side}`}>
              {state.score[side]}
            </span>
          </div>
        ))}

        {match.status === "closed" && (
          <p className="mt-3 border-t border-border pt-3 text-sm font-semibold" data-testid="khokho-result">
            {khoKhoResultText(match, state)}
          </p>
        )}
        <TieBreakLine names={names} tieBreak={level ? match.tieBreak : undefined} />
        <ClosedItself doc={match} />

        {match.status !== "closed" && (
          <MatchClock
            label={formatClock(clock.remainingMs)}
            running={clock.running}
            expired={clock.expired}
            unstarted={clock.unstarted}
            turnMinutes={match.rules.turnMinutes}
            live={match.status === "live"}
            canScore={!!canScore}
            onToggle={() => run((m) => toggleKhoKhoClock(m, user!))}
          />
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
              sides={(["A", "B"] as KhoKhoSide[]).map((s) => ({
                key: s,
                name: match.sides[s].name,
                players: match.sides[s].players,
              }))}
              onAssign={(sideKey, playerId, jersey) =>
                run((m) => setPlayerJersey(m, user!, sideKey as KhoKhoSide, playerId, jersey))
              }
            />
          </div>
        )}

        {!editingRules && (
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <p className="text-xs text-muted">{describeKhoKhoRules(match.rules)}</p>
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
            <KhoKhoRulesEditor rules={match.rules} onChange={(r) => run((m) => changeKhoKhoRules(m, user!, r))} />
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

      {canScore && khoKhoNextStep && <NextStep>{khoKhoNextStep}</NextStep>}

      {allowed && !viewing && user && <Takeover match={match} user={user} change={change} />}
      {error && <ErrorNote>{error}</ErrorNote>}

      {!allowed && !viewing && (
        <p className="rounded-xl border border-border bg-surface p-3 text-sm text-muted">
          You can watch, but you do not have scoring access.
        </p>
      )}

      {canScore && match.status === "scheduled" && (
        <div className="rounded-2xl border border-border bg-surface p-4">
          <h2 className="font-semibold">Toss</h2>
          <p className="mt-0.5 text-xs text-muted">Who chases first? They chase again in every odd turn.</p>
          <div className="mt-2 flex gap-2">
            {(["A", "B"] as KhoKhoSide[]).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => run((m) => setFirstChaser(m, user!, side))}
                data-testid={`toss-${side}`}
                className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${
                  match.firstChaser === side ? "border-accent bg-accent/10" : "border-border"
                }`}
              >
                {match.sides[side].name}
              </button>
            ))}
          </div>

          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">Who won the toss</p>
          <p className="text-xs text-muted">
            Optional, and separate from the question above: the toss decides who picks, and the
            winner may choose to defend first. It appears on the Info tab.
          </p>
          <div className="mt-1.5 flex gap-2">
            {(["A", "B"] as KhoKhoSide[]).map((s) => (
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
            disabled={!match.firstChaser}
            onClick={() => run((m) => startKhoKhoMatch(m, user!))}
            data-testid="start-khokho"
            className="btn-grad mt-3 w-full rounded-xl py-3 font-semibold text-white disabled:opacity-50"
          >
            Start match
          </button>
        </div>
      )}

      {canScore && match.status === "live" && turn && (
        <div className="rounded-2xl border border-border bg-surface p-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{match.sides[turn.chasing].name} chasing</h2>
            <span className="text-xs text-muted" data-testid="khokho-batch">
              Batch {turn.batch} · {runnersOnField(turn, match.rules)} of {Math.min(match.rules.batchSize, match.rules.playersOnField)} still in
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted">
            {turn.chasePoints} from this turn
            {turn.allOuts > 0 ? ` · ${turn.allOuts} all out${turn.allOuts === 1 ? "" : "s"}` : ""}
            {match.rules.dreamRunEnabled ? ` · batch on for ${formatElapsed(survived)}` : ""}
          </p>

          <JerseyPicker
            players={match.sides[turn.chasing].players}
            selected={chaserId}
            onPick={setChaserId}
            testid="chaser-picker"
            side={turn.chasing === "A" ? "a" : "b"}
            label="Chaser"
          />

          <JerseyPicker
            players={match.sides[turn.defending].players}
            selected={runnerId}
            onPick={setRunnerId}
            testid="runner-picker"
            side={turn.defending === "A" ? "a" : "b"}
            label="Runner out"
          />

          <button
            type="button"
            onClick={() => out("touch")}
            data-testid="out-touch"
            className="btn-grad mt-3 w-full rounded-xl py-3 text-sm font-semibold text-white"
          >
            Running touch: out
          </button>

          <div className="mt-2 grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => out("pole_dive")}
              data-testid="out-pole_dive"
              className="rounded-xl border-2 border-side-a py-3 text-sm font-semibold text-side-a"
            >
              Pole dive
            </button>
            <button
              type="button"
              onClick={() => out("sky_dive")}
              data-testid="out-sky_dive"
              className="rounded-xl border-2 border-side-b py-3 text-sm font-semibold text-side-b"
            >
              Sky dive
            </button>
          </div>

          {owed > 0 && (
            <button
              type="button"
              onClick={() =>
                run((m) =>
                  recordDreamRun(m, user!, {
                    batch: turn.batch,
                    survivedMs: survived,
                    runnerIds: runnerId ? [runnerId] : undefined,
                    points: match.rules.dreamRunPoints,
                  }),
                )
              }
              data-testid="dream-run"
              className="mt-2 w-full rounded-xl border-2 border-accent bg-accent/10 py-3 text-sm font-semibold text-accent"
            >
              Dream run: {owed} owed to {match.sides[turn.defending].name} ({formatElapsed(survived)} on the field)
            </button>
          )}

          <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-muted">
            Outs with no chaser to credit
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => out("boundary")}
              data-testid="out-boundary"
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold"
            >
              Out of bounds
            </button>
            <button
              type="button"
              onClick={() => out("self_out")}
              data-testid="out-self_out"
              className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold"
            >
              Self out
            </button>
            {(["A", "B"] as KhoKhoSide[]).map((side) => (
              <button
                key={side}
                type="button"
                onClick={() => run((m) => recordKhoKhoTechnical(m, user!, side, "Technical point"))}
                className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold"
              >
                Technical +1 {match.sides[side].name}
              </button>
            ))}
          </div>

          <div className="mt-4 space-y-2 border-t border-border pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Match controls</p>

            {lastId && (
              <ControlButton
                label="Undo the last entry"
                hint="Takes back whatever was recorded most recently, and the point with it."
                onClick={() => run((m) => undoLastKhoKho(m, lastId, user!))}
                testid="khokho-undo"
              />
            )}

            {match.turn < totalTurns && (
              <>
                <ControlButton
                  label={`End turn ${match.turn}`}
                  hint={`The ${match.rules.turnMinutes} minutes are up: the sides swap and turn ${match.turn + 1} begins, paused until you start the clock.`}
                  confirm={`end turn ${match.turn}`}
                  onClick={() => run((m) => nextTurn(m, user!))}
                  testid="end-turn"
                />
                {canDeclare(turn, match.rules) && (
                  <ControlButton
                    label="Declare the turn closed"
                    hint={`${match.sides[turn.chasing].name} are far enough ahead to end the turn early and keep the points already taken.`}
                    tone="caution"
                    confirm="declare the turn closed"
                    onClick={() => run((m) => nextTurn(m, user!, true))}
                    testid="declare-turn"
                  />
                )}
              </>
            )}

            {state.needsExtraInnings && (
              <ControlButton
                label="+ Add an extra innings"
                hint="The sides finished level. Without this the match is recorded as a tie."
                tone="caution"
                onClick={() => run((m) => addExtraInnings(m, user!))}
                testid="extra-innings"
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
              onClick={() => (undecided ? setAsking(true) : run((m) => closeKhoKhoMatch(m, user!)))}
              testid="close-khokho"
            />
          </div>
        </div>
      )}

      {canScore && knockout && level && (asking || match.tieBreak || match.status === "closed") && (
        <KnockoutDecider
          sport="kho_kho"
          names={names}
          score={`${state.score.A}–${state.score.B}`}
          tieBreak={match.tieBreak}
          onChoose={(choice) => run((m) => withTieBreak(m, user!, choice))}
        />
      )}
      {canScore && match.status !== "closed" && (
        <NotPlayedOut names={names} started={match.events.length > 0} onEnd={(o) => run((m) => closeKhoKhoMatch(m, user!, o))} />
      )}
      {canScore && match.status === "closed" && mayReopen(match, user) && <ReopenMatch itself={match.autoClosed} onReopen={() => run((m) => reopenKhoKhoMatch(m, user!))} />}

      {allowed && !viewing && user && (
        <details className="rounded-2xl border border-border bg-surface p-4" data-testid="who-can-score">
          <summary className="cursor-pointer text-sm font-semibold">Who can score this</summary>
          <div className="mt-2">
            <ScorersPanel bare match={match} user={user} collection="khokho" change={change} />
          </div>
        </details>
      )}

      <KhoKhoMatchDetail match={match} />
    </section>
  );
}

/**
 * The turn clock, which is also the button that stops it.
 *
 * The same reasoning as kabaddi's clock, and more of it. A kho-kho turn stops for every injury and
 * every pole dispute, and because a Dream Run is measured in seconds, a clock left running through a
 * stoppage does not merely look wrong — it hands the defending side points nobody earned. So the
 * number the scorer is already looking at is the thing they can hit.
 *
 * The displayed time is recomputed from the stored stamps rather than counted down in state, so a
 * reload, a backgrounded tab and a second scorer's phone all show the same number.
 */
function MatchClock({
  label,
  running,
  expired,
  unstarted,
  turnMinutes,
  live,
  canScore,
  onToggle,
}: {
  label: string;
  running: boolean;
  expired: boolean;
  unstarted: boolean;
  turnMinutes: number;
  live: boolean;
  canScore: boolean;
  onToggle: () => void;
}) {
  const tappable = canScore && live;

  return (
    <div className="mt-3 flex items-center gap-3 border-t border-border pt-3">
      <button
        type="button"
        disabled={!tappable}
        onClick={onToggle}
        data-testid="khokho-clock"
        data-running={running ? "yes" : "no"}
        aria-label={running ? `Pause the clock at ${label}` : `Start the clock at ${label}`}
        className={`rounded-xl px-3 py-1.5 text-3xl font-bold tabular-nums transition ${
          expired ? "text-danger" : running ? "text-foreground" : "text-muted"
        } ${tappable ? "active:scale-95 hover:bg-surface-2" : ""}`}
      >
        {label}
      </button>
      <p className="text-xs text-muted">
        {!live
          ? `${turnMinutes} min a turn`
          : expired
            ? "Turn over on the clock — end the turn when play stops."
            : running
              ? tappable
                ? "Running · tap to pause"
                : "Clock running"
              : unstarted
                ? "Tap to start the turn"
                : tappable
                    ? "Paused · tap to restart"
                    : "Clock paused"}
      </p>
    </div>
  );
}
