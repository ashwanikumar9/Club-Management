"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { buildKhoKhoCommentary } from "@/lib/khokho/commentary";
import { formatClock, formatElapsed, matchClock } from "@/lib/khokho/clock";
import { batchSurvivedMs, canDeclare, dreamRunsOwed, khoKhoState, runnersOnField } from "@/lib/khokho/engine";
import { JerseyPicker } from "@/components/players/JerseyPicker";
import { SquadNumbersPanel } from "@/components/players/SquadNumbers";
import { ControlButton, NextStep } from "@/components/scorer/Controls";
import { KhoKhoRulesEditor } from "@/components/khokho/RulesEditor";
import { describeKhoKhoRules, inningsOfTurn, turnsInMatch } from "@/lib/khokho/rules";
import { notableStats } from "@/lib/khokho/stats";
import {
  addExtraInnings,
  changeKhoKhoRules,
  closeKhoKhoMatch,
  hasKhoKhoAccess,
  nextTurn,
  recordDreamRun,
  recordKhoKhoTechnical,
  recordOut,
  setFirstChaser,
  setPlayerJersey,
  startKhoKhoMatch,
  toggleKhoKhoClock,
  undoLastKhoKho,
} from "@/lib/khokho/mutations";
import type { KhoKhoMatch, KhoKhoSide, OutKind } from "@/lib/khokho/types";
import { updateKhoKhoMatch, useKhoKhoMatch, useUser } from "@/lib/store";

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
export function KhoKhoScorer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const match = useKhoKhoMatch(id);
  if (match === undefined) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (match === null) return <p className="py-10 text-center text-muted">This match does not exist.</p>;
  return <Scorer match={match} />;
}

function Scorer({ match }: { match: KhoKhoMatch }) {
  const user = useUser();
  const [error, setError] = useState<string | null>(null);
  const [chaserId, setChaserId] = useState<string | undefined>();
  const [runnerId, setRunnerId] = useState<string | undefined>();
  const [editingRules, setEditingRules] = useState(false);

  const state = khoKhoState(match);
  const feed = buildKhoKhoCommentary(match, state);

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

  const canScore = user && hasKhoKhoAccess(match, user);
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
      <div className="flex items-baseline justify-between">
        <h1 className="text-sm text-muted">Kho-kho{match.venue ? ` · ${match.venue}` : ""}</h1>
        <Link href={`/khokho/${match.id}`} className="text-sm font-medium text-side-a">
          Public view →
        </Link>
      </div>

      {/* Scoreboard: score, who is chasing, and where the turn stands. */}
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between text-xs text-muted">
          <span data-testid="khokho-turn">
            Turn {match.turn} of {totalTurns} · innings {inningsOfTurn(match.turn)}
          </span>
          <span data-testid="khokho-status">
            {match.status === "live" ? "● Live" : match.status === "closed" ? "Final" : "Not started"}
          </span>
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

        {canScore && (
          <div className="mt-3 border-t border-border pt-3">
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

      {error && <p className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {!canScore && (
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
            Running touch — out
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
              Dream run — {owed} owed to {match.sides[turn.defending].name} ({formatElapsed(survived)} on the field)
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
                label="↶ Undo the last entry"
                hint="Takes back whatever was recorded most recently, and the point with it."
                onClick={() => run((m) => undoLastKhoKho(m, lastId, user!))}
                testid="khokho-undo"
              />
            )}

            {match.turn < totalTurns && (
              <>
                <ControlButton
                  label={`End turn ${match.turn}`}
                  hint={`The nine minutes are up: the sides swap and turn ${match.turn + 1} begins, paused until you start the clock.`}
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
              hint="Writes the result as it stands into every player's record. Nothing more can be scored after this."
              confirm="close the match"
              onClick={() => run((m) => closeKhoKhoMatch(m, user!))}
              testid="close-khokho"
            />
          </div>
        </div>
      )}

      <TurnTable match={match} state={state} />
      <StatLine match={match} />

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Commentary</h2>
        {feed.length === 0 ? (
          <p className="text-sm text-muted">Nothing yet.</p>
        ) : (
          <ul data-testid="khokho-feed" className="space-y-1.5">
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

/**
 * The turn-by-turn breakdown.
 *
 * A kho-kho score is unreadable without it. "34–30" says nothing on its own: what a reader wants is
 * that one side took twenty in a single turn and the other clawed it back, which is exactly what a
 * scoresheet shows and exactly what the two totals hide.
 */
function TurnTable({ match, state }: { match: KhoKhoMatch; state: ReturnType<typeof khoKhoState> }) {
  const played = state.turns.filter((t) => t.outs.length > 0 || t.dreamRunPoints > 0 || t.turn < match.turn);
  if (played.length === 0) return null;

  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Turns</h2>
      <table data-testid="khokho-turns" className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
            <th className="py-2 pr-3 font-semibold">Turn</th>
            <th className="py-2 pr-3 font-semibold">Chasing</th>
            <th className="py-2 pr-3 text-right font-semibold">Outs</th>
            <th className="py-2 pr-3 text-right font-semibold">Chase</th>
            <th className="py-2 text-right font-semibold">Dream</th>
          </tr>
        </thead>
        <tbody>
          {played.map((t) => (
            <tr key={t.turn} className="border-b border-border/60">
              <td className="py-2 pr-3 whitespace-nowrap">
                {t.turn}
                {t.declared && <span className="ml-1 text-[10px] font-bold uppercase text-accent">dec</span>}
              </td>
              <td className="py-2 pr-3 truncate">
                <span className={`mr-1.5 inline-block h-3 w-1 rounded ${t.chasing === "A" ? "bg-side-a" : "bg-side-b"}`} />
                {match.sides[t.chasing].name}
              </td>
              <td className="py-2 pr-3 text-right tabular-nums">{t.outs.length || "—"}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{t.chasePoints || "—"}</td>
              <td className="py-2 text-right tabular-nums">{t.dreamRunPoints || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-1.5 text-xs text-muted">
        Chase points go to the side chasing that turn; dream run points go to the side defending it.
        <span className="ml-1">dec marks a turn the chasing captain ended early.</span>
      </p>
    </section>
  );
}

/**
 * The match stat line.
 *
 * Attacker and defender of the match are badges rather than columns, because those are the two
 * awards the league actually gives out and the only per-player honours kho-kho has. There is no
 * invented threshold here: a badge means "best in this match", which is a claim that stays true.
 */
function StatLine({ match }: { match: KhoKhoMatch }) {
  const stats = notableStats(match);
  if (stats.length === 0) return null;

  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Players</h2>
      <div className="-mx-4 overflow-x-auto px-4">
        <table data-testid="khokho-stats" className="w-full min-w-[26rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
              <th className="py-2 pr-3 font-semibold">Player</th>
              <th className="py-2 pr-3 text-right font-semibold">Chase</th>
              <th className="py-2 pr-3 text-right font-semibold">Outs</th>
              <th className="py-2 pr-3 text-right font-semibold">Dives</th>
              <th className="py-2 pr-3 text-right font-semibold">Dream</th>
              <th className="py-2 font-semibold">&nbsp;</th>
            </tr>
          </thead>
          <tbody>
            {stats.map((s) => (
              <tr key={s.playerId} className="border-b border-border/60">
                <td className="py-2 pr-3 whitespace-nowrap">
                  <span className={`mr-1.5 inline-block h-3 w-1 rounded ${s.side === "A" ? "bg-side-a" : "bg-side-b"}`} />
                  {s.jersey ? `#${s.jersey} ` : ""}
                  {s.name}
                </td>
                <td className="py-2 pr-3 text-right tabular-nums">{s.chasePoints || "—"}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{s.outs || "—"}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{s.poleDives + s.skyDives || "—"}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{s.dreamRunPoints || "—"}</td>
                <td className="py-2 whitespace-nowrap">
                  {s.topAttacker && (
                    <span
                      data-testid="badge-attacker"
                      className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800"
                    >
                      ATTACKER
                    </span>
                  )}
                  {s.topDefender && (
                    <span
                      data-testid="badge-defender"
                      className="ml-1 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-800"
                    >
                      DEFENDER
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-xs text-muted">
        Attacker and defender of the match are the best chase and dream run figures in this match.
        Only players the scorer named are credited; a runner who stepped out or gave themselves up
        scores for the chasing team but for no chaser. Dives count pole dives and sky dives together.
      </p>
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
              ? "Running · tap to pause"
              : unstarted
                ? "Tap to start the turn"
                : "Paused · tap to restart"}
      </p>
    </div>
  );
}
