"use client";

import Link from "next/link";
import { use, useEffect, useState } from "react";
import { buildFootballCommentary } from "@/lib/football/commentary";
import { formatClock, formatStoppage, matchClock, periodHasClock } from "@/lib/football/clock";
import { bench, footballState, otherSide } from "@/lib/football/engine";
import { FootballRulesEditor } from "@/components/football/RulesEditor";
import { describeFootballRules, lastPlayingPeriod, periodKind, periodLabel, periodsInMatch } from "@/lib/football/rules";
import { footballResult } from "@/lib/football/result";
import { notableStats } from "@/lib/football/stats";
import { JerseyPicker } from "@/components/players/JerseyPicker";
import { SquadNumbersPanel } from "@/components/players/SquadNumbers";
import { ControlButton, NextStep, PanelTabs } from "@/components/scorer/Controls";
import {
  addExtraTime,
  addPenaltyShootout,
  changeFootballRules,
  closeFootballMatch,
  goToPenalties,
  hasFootballAccess,
  nextPeriod,
  recordAction,
  recordCard,
  recordGoal,
  recordShootoutKick,
  recordSubstitution,
  setKickOff,
  setPlayerJersey,
  startFootballMatch,
  toggleFootballClock,
  undoLastFootball,
} from "@/lib/football/mutations";
import { ACTION_KINDS, ACTION_SHORT, GOAL_LABEL, type FootballMatch, type FootballSide, type GoalKind } from "@/lib/football/types";
import { updateFootballMatch, useFootballMatch, useUser } from "@/lib/store";

/**
 * Scoring a football match.
 *
 * Football is the sport where the scorer is idle for long stretches and then needs three fields at
 * once, so the screen is organised by what is being recorded rather than by a running tally: pick a
 * side, pick the players, say what it was. The goal panel is the one that has to be fast; cards and
 * substitutions sit behind their own toggles because they are rarer and nobody is in a hurry.
 */
export function FootballScorer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const match = useFootballMatch(id);
  if (match === undefined) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (match === null) return <p className="py-10 text-center text-muted">This match does not exist.</p>;
  return <Scorer match={match} />;
}


/**
 * The one thing to do next. A scorer who has never used this before should be able to follow the
 * match without being told anything beforehand, so the screen keeps saying what the next tap is.
 */
function nextStepText(args: {
  status: string;
  kickOff: boolean;
  inShootout: boolean;
  shootoutDecided: boolean;
  clockUnstarted: boolean;
  regulationOver: boolean;
  level: boolean;
}): string | null {
  if (args.status === "closed") return null;
  if (args.status === "scheduled") {
    return args.kickOff ? "Tap Kick off to start the first half." : "Tap the team kicking off, then Kick off.";
  }
  if (args.inShootout) {
    return args.shootoutDecided
      ? "The shootout is decided — close the match to record the result."
      : "Pick the side taking the kick and tap the taker's shirt, then Scored or Missed.";
  }
  if (args.clockUnstarted) return "Tap the clock to start it when the half kicks off.";
  if (args.regulationOver && args.level) {
    return "The sides are level. Add extra time, add a shootout, or close the match as a draw.";
  }
  return "Record goals, cards and substitutions as they happen. End the half when the whistle goes.";
}

type Panel = "goal" | "card" | "sub" | "action";

/** What each tab records, said plainly: a scorer should not have to tap one to find out. */
const PANEL_HINT: Record<Panel, string> = {
  goal: "Adds a goal to the score. Pick who scored, and who set it up if anyone did.",
  action: "Records what a player did — a shot, a save, a dribble — without changing the score.",
  card: "Books or sends off a player. A second yellow sends them off on its own.",
  sub: "Takes one player off and brings another on. Minutes played follow the change.",
};

function Scorer({ match }: { match: FootballMatch }) {
  const user = useUser();
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>("goal");
  const [side, setSide] = useState<FootballSide>("A");
  const [scorerId, setScorerId] = useState<string | undefined>();
  const [assistId, setAssistId] = useState<string | undefined>();
  const [how, setHow] = useState<GoalKind>("open_play");
  const [cardPlayer, setCardPlayer] = useState<string | undefined>();
  const [actionPlayer, setActionPlayer] = useState<string | undefined>();
  const [offId, setOffId] = useState<string | undefined>();
  const [onId, setOnId] = useState<string | undefined>();
  const [editingRules, setEditingRules] = useState(false);

  const state = footballState(match);
  const feed = buildFootballCommentary(match, state);
  const result = footballResult(match, state);

  const [now, setNow] = useState(() => Date.now());
  const clock = matchClock(match, now);
  const ticking = match.status === "live" && clock.running;
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [ticking]);

  const run = (mutation: (m: FootballMatch) => FootballMatch) => {
    const message = updateFootballMatch(match.id, mutation);
    setError(message);
    if (!message) {
      setScorerId(undefined);
      setAssistId(undefined);
      setCardPlayer(undefined);
      setActionPlayer(undefined);
      setOffId(undefined);
      setOnId(undefined);
      setHow("open_play");
    }
  };

  const canScore = user && hasFootballAccess(match, user);
  const live = match.events.filter((e) => !e.undoneAt && !e.deletedAt).sort((a, b) => a.order - b.order);
  const lastId = live.at(-1)?.id;
  const inShootout = periodKind(match.rules, match.period) === "shootout";
  const regulationOver = match.period >= Math.max(1, match.rules.halves);
  const levelNow = state.leader === null;
  // An own goal is scored by a player on the other side, so the picker has to switch squads.
  const scoringSquad = how === "own_goal" ? otherSide(side) : side;
  const step = nextStepText({
    status: match.status,
    kickOff: !!match.kickOff,
    inShootout,
    shootoutDecided: !!state.shootoutWinner,
    clockUnstarted: clock.unstarted && periodHasClock(match.rules, match.period),
    regulationOver,
    level: levelNow,
  });

  return (
    <section className="space-y-4 pb-10">
      <div className="flex items-baseline justify-between">
        <h1 className="text-sm text-muted">Football{match.venue ? ` · ${match.venue}` : ""}</h1>
        <Link href={`/football/${match.id}`} className="text-sm font-medium text-side-a">
          Public view →
        </Link>
      </div>

      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between text-xs text-muted">
          <span data-testid="football-period">{periodLabel(match.rules, match.period)}</span>
          <span data-testid="football-status">
            {match.status === "live" ? "● Live" : match.status === "closed" ? "Final" : "Not started"}
          </span>
        </div>
        {(["A", "B"] as FootballSide[]).map((s) => (
          <div key={s} className="mt-2 flex items-center gap-2">
            <span className={`h-6 w-1 rounded ${s === "A" ? "bg-side-a" : "bg-side-b"}`} />
            <span className="font-bold">{match.sides[s].name}</span>
            <span className="text-xs text-muted" data-testid={`on-pitch-${s}`}>
              {state.sides[s].onPitch.length}
            </span>
            {state.sides[s].sentOff.length > 0 && (
              <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                −{state.sides[s].sentOff.length}
              </span>
            )}
            {inShootout && (
              <span className="ml-auto text-sm tabular-nums text-muted" data-testid={`pens-${s}`}>
                pens {state.sides[s].shootoutScore}
              </span>
            )}
            <span
              className={`${inShootout ? "ml-2" : "ml-auto"} w-10 text-right text-2xl font-bold tabular-nums`}
              data-testid={`score-${s}`}
            >
              {state.score[s]}
            </span>
          </div>
        ))}

        {/* The result, written once in one place: see src/lib/football/result.ts. */}
        {match.status === "closed" && (
          <p className="mt-3 border-t border-border pt-3 text-sm font-semibold" data-testid="football-result">
            {result.text}
          </p>
        )}

        {periodHasClock(match.rules, match.period) && (
          <MatchClock
            label={formatClock(clock.totalMs)}
            stoppage={formatStoppage(clock.stoppageMs)}
            running={clock.running}
            unstarted={clock.unstarted}
            halfMinutes={match.rules.halfMinutes}
            live={match.status === "live"}
            canScore={!!canScore}
            onToggle={() => run((m) => toggleFootballClock(m, user!))}
          />
        )}

        {canScore && (
          <div className="mt-3 border-t border-border pt-3">
            <SquadNumbersPanel
              sides={(["A", "B"] as FootballSide[]).map((s) => ({
                key: s,
                name: match.sides[s].name,
                players: match.sides[s].players,
              }))}
              onAssign={(sideKey, playerId, jersey) =>
                run((m) => setPlayerJersey(m, user!, sideKey as FootballSide, playerId, jersey))
              }
            />
          </div>
        )}

        {!editingRules && (
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <p className="text-xs text-muted">{describeFootballRules(match.rules)}</p>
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
            <FootballRulesEditor rules={match.rules} onChange={(r) => run((m) => changeFootballRules(m, user!, r))} />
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

      {canScore && step && <NextStep>{step}</NextStep>}

      {error && <p className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {!canScore && (
        <p className="rounded-xl border border-border bg-surface p-3 text-sm text-muted">
          You can watch, but you do not have scoring access.
        </p>
      )}

      {canScore && match.status === "scheduled" && (
        <div className="rounded-2xl border border-border bg-surface p-4">
          <h2 className="font-semibold">Toss</h2>
          <p className="mt-0.5 text-xs text-muted">Who kicks off?</p>
          <div className="mt-2 flex gap-2">
            {(["A", "B"] as FootballSide[]).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => run((m) => setKickOff(m, user!, s))}
                data-testid={`toss-${s}`}
                className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${
                  match.kickOff === s ? "border-accent bg-accent/10" : "border-border"
                }`}
              >
                {match.sides[s].name}
              </button>
            ))}
          </div>
          <button
            type="button"
            disabled={!match.kickOff}
            onClick={() => run((m) => startFootballMatch(m, user!))}
            data-testid="start-football"
            className="btn-grad mt-3 w-full rounded-xl py-3 font-semibold text-white disabled:opacity-50"
          >
            Kick off
          </button>
        </div>
      )}

      {canScore && match.status === "live" && inShootout && (
        <div className="rounded-2xl border border-border bg-surface p-4" data-testid="shootout-panel">
          <h2 className="font-semibold">Penalty shootout</h2>
          <p className="mt-0.5 text-xs text-muted">
            {state.sides.A.shootoutScore}–{state.sides.B.shootoutScore} after{" "}
            {state.sides.A.shootoutTaken + state.sides.B.shootoutTaken} kicks
            {state.shootoutWinner ? ` · ${match.sides[state.shootoutWinner].name} win it` : ""}
          </p>
          {!state.shootoutWinner && (
            <>
              <SidePicker match={match} side={side} onPick={setSide} />
              <JerseyPicker
                players={match.sides[side].players}
                selected={scorerId}
                onPick={setScorerId}
                testid="kick-taker"
                side={side === "A" ? "a" : "b"}
                label="Taker"
              />
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => run((m) => recordShootoutKick(m, user!, { scored: true, playerId: scorerId, side }))}
                  data-testid="pen-scored"
                  className="btn-grad rounded-xl py-3 text-sm font-semibold text-white"
                >
                  Scored
                </button>
                <button
                  type="button"
                  onClick={() => run((m) => recordShootoutKick(m, user!, { scored: false, playerId: scorerId, side }))}
                  data-testid="pen-missed"
                  className="rounded-xl border-2 border-side-b py-3 text-sm font-semibold text-side-b"
                >
                  Missed
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {canScore && match.status === "live" && !inShootout && (
        <div className="rounded-2xl border border-border bg-surface p-4">
          <PanelTabs
            tabs={[
              { key: "goal" as const, label: "Goal" },
              { key: "action" as const, label: "On the ball" },
              { key: "card" as const, label: "Card" },
              { key: "sub" as const, label: "Sub" },
            ]}
            active={panel}
            onPick={setPanel}
            hint={PANEL_HINT[panel]}
          />

          <SidePicker match={match} side={side} onPick={setSide} />

          {panel === "goal" && (
            <>
              <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">How</p>
              <div className="mt-1 flex flex-wrap gap-1.5">
                {(Object.keys(GOAL_LABEL) as GoalKind[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setHow(k);
                      setScorerId(undefined);
                      setAssistId(undefined);
                    }}
                    data-testid={`how-${k}`}
                    className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                      how === k ? "btn-grad text-white" : "border border-border bg-surface-2"
                    }`}
                  >
                    {GOAL_LABEL[k]}
                  </button>
                ))}
              </div>

              <JerseyPicker
                players={match.sides[scoringSquad].players}
                selected={scorerId}
                onPick={setScorerId}
                testid="scorer-picker"
                side={scoringSquad === "A" ? "a" : "b"}
                label={how === "own_goal" ? `Own goal by (${match.sides[scoringSquad].name})` : "Scorer"}
              />

              {how !== "own_goal" && how !== "penalty" && (
                <JerseyPicker
                  players={match.sides[side].players.filter((p) => p.id !== scorerId)}
                  selected={assistId}
                  onPick={setAssistId}
                  testid="assist-picker"
                  side={side === "A" ? "a" : "b"}
                  label="Assist (optional)"
                />
              )}

              <button
                type="button"
                onClick={() => run((m) => recordGoal(m, user!, { side, how, scorerId, assistId }).match)}
                data-testid="record-goal"
                className="btn-grad mt-3 w-full rounded-xl py-3 text-sm font-semibold text-white"
              >
                Goal to {match.sides[side].name}
              </button>
            </>
          )}

          {panel === "action" && (
            <>
              <JerseyPicker
                players={match.sides[side].players}
                selected={actionPlayer}
                onPick={setActionPlayer}
                testid="action-picker"
                side={side === "A" ? "a" : "b"}
                label="Player"
              />
              <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">What happened</p>
              <div className="mt-1 grid grid-cols-3 gap-1.5">
                {ACTION_KINDS.map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => run((m) => recordAction(m, user!, { side, how: k, playerId: actionPlayer }))}
                    data-testid={`action-${k}`}
                    className="rounded-lg border border-border bg-surface-2 px-2 py-2 text-xs font-semibold"
                  >
                    {ACTION_SHORT[k]}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-xs text-muted">
                None of these change the score. There is no pass button: a match has hundreds, and a
                scorer counting them would miss the goals — a key pass is the one that set up a shot.
              </p>
            </>
          )}

          {panel === "card" && (
            <>
              <JerseyPicker
                players={match.sides[side].players}
                selected={cardPlayer}
                onPick={setCardPlayer}
                testid="card-picker"
                side={side === "A" ? "a" : "b"}
                label="Player"
              />
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => run((m) => recordCard(m, user!, { side, playerId: cardPlayer, colour: "yellow" }))}
                  data-testid="card-yellow"
                  className="rounded-xl border-2 border-amber-400 bg-amber-50 py-3 text-sm font-semibold text-amber-800"
                >
                  Yellow
                </button>
                <button
                  type="button"
                  onClick={() => run((m) => recordCard(m, user!, { side, playerId: cardPlayer, colour: "red" }))}
                  data-testid="card-red"
                  className="rounded-xl border-2 border-red-500 bg-red-50 py-3 text-sm font-semibold text-red-700"
                >
                  Red
                </button>
              </div>
              <p className="mt-1.5 text-xs text-muted">
                A second yellow sends the player off on its own — there is no need to add a red as well.
              </p>
            </>
          )}

          {panel === "sub" && (
            <>
              <JerseyPicker
                players={match.sides[side].players.filter((p) => state.sides[side].onPitch.includes(p.id))}
                selected={offId}
                onPick={setOffId}
                testid="sub-off"
                side={side === "A" ? "a" : "b"}
                label="Off"
              />
              <JerseyPicker
                players={match.sides[side].players.filter((p) => bench(state, side, match.sides[side].players).includes(p.id))}
                selected={onId}
                onPick={setOnId}
                testid="sub-on"
                side={side === "A" ? "a" : "b"}
                label="On"
                emptyNote="Nobody on the bench."
              />
              <button
                type="button"
                onClick={() => run((m) => recordSubstitution(m, user!, { side, offId, onId }))}
                data-testid="record-sub"
                className="btn-grad mt-3 w-full rounded-xl py-3 text-sm font-semibold text-white"
              >
                Substitute
              </button>
              <p className="mt-1.5 text-xs text-muted">
                {state.sides[side].subsLeft >= 99
                  ? "Rolling substitutions"
                  : `${state.sides[side].subsLeft} of ${match.rules.substitutions} left`}
              </p>
            </>
          )}

          <div className="mt-4 space-y-2 border-t border-border pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted">Match controls</p>

            {lastId && (
              <ControlButton
                label="↶ Undo the last entry"
                hint="Takes back whatever was recorded most recently. The score goes back with it."
                onClick={() => run((m) => undoLastFootball(m, lastId, user!))}
                testid="football-undo"
              />
            )}

            {match.period < periodsInMatch(match.rules) && !(regulationOver && !levelNow) && (
              <ControlButton
                label={`End ${periodLabel(match.rules, match.period).toLowerCase()}`}
                hint={`Stops the clock and moves the match on to ${periodLabel(match.rules, match.period + 1).toLowerCase()}.`}
                confirm={`end ${periodLabel(match.rules, match.period).toLowerCase()}`}
                onClick={() => run((m) => nextPeriod(m, user!))}
                testid="end-period"
              />
            )}

            {/* Extra time and penalties can be added to a match already under way. */}
            {regulationOver && levelNow && !match.rules.extraTime && (
              <ControlButton
                label="+ Add extra time"
                hint={`Adds two halves of ${match.rules.extraHalfMinutes} minutes. The match is level, so without this or penalties it ends a draw.`}
                tone="caution"
                onClick={() => run((m) => addExtraTime(m, user!))}
                testid="add-extra-time"
              />
            )}
            {regulationOver && levelNow && !match.rules.penaltyShootout && (
              <ControlButton
                label="+ Add a penalty shootout"
                hint={`If the sides are still level at the end, ${match.rules.shootoutKicks} kicks each decide it, then sudden death.`}
                tone="caution"
                onClick={() => run((m) => addPenaltyShootout(m, user!))}
                testid="add-penalties"
              />
            )}
            {regulationOver && levelNow && match.period <= lastPlayingPeriod(match.rules) && (
              <ControlButton
                label="Go straight to penalties"
                hint="Skips any extra time still to come and starts the shootout now."
                tone="caution"
                confirm="start the shootout now"
                onClick={() => run((m) => goToPenalties(m, user!))}
                testid="go-to-penalties"
              />
            )}

            <ControlButton
              label="Close the match"
              hint={`Writes the result as it stands — ${result.text} — into every player's record. Nothing more can be scored after this.`}
              confirm="close the match"
              onClick={() => run((m) => closeFootballMatch(m, user!))}
              testid="close-football"
            />
          </div>
        </div>
      )}

      {canScore && match.status === "live" && inShootout && state.shootoutWinner && (
        <ControlButton
          label={`Close match — ${match.sides[state.shootoutWinner].name} win on penalties`}
          hint={`Records the result as ${result.text} — the score stands as a draw, with the shootout in brackets.`}
          tone="primary"
          confirm="close the match"
          onClick={() => run((m) => closeFootballMatch(m, user!))}
          testid="close-football"
        />
      )}

      <StatLine match={match} />

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Commentary</h2>
        {feed.length === 0 ? (
          <p className="text-sm text-muted">Nothing yet.</p>
        ) : (
          <ul data-testid="football-feed" className="space-y-1.5">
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

function SidePicker({ match, side, onPick }: { match: FootballMatch; side: FootballSide; onPick: (s: FootballSide) => void }) {
  return (
    <div className="mt-3 flex gap-2">
      {(["A", "B"] as FootballSide[]).map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => onPick(s)}
          data-testid={`side-${s}`}
          className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${
            side === s ? "border-accent bg-accent/10" : "border-border"
          }`}
        >
          {match.sides[s].name}
        </button>
      ))}
    </div>
  );
}

/** The match stat line: goals, assists, cards and minutes. */
function StatLine({ match }: { match: FootballMatch }) {
  const stats = notableStats(match);
  if (stats.length === 0) return null;

  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Players</h2>
      <div className="-mx-4 overflow-x-auto px-4">
        <table data-testid="football-stats" className="w-full min-w-[26rem] border-collapse text-sm">
          <thead>
            <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted">
              <th className="py-2 pr-3 font-semibold">Player</th>
              <th className="py-2 pr-3 text-right font-semibold">G</th>
              <th className="py-2 pr-3 text-right font-semibold">A</th>
              <th className="py-2 pr-3 text-right font-semibold">OG</th>
              <th className="py-2 font-semibold">Cards</th>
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
                <td className="py-2 pr-3 text-right tabular-nums">{s.goals || "—"}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{s.assists || "—"}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{s.ownGoals || "—"}</td>
                <td className="py-2 whitespace-nowrap">
                  {s.yellows > 0 && (
                    <span data-testid="badge-yellow" className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                      {s.yellows}Y
                    </span>
                  )}
                  {s.sentOff && (
                    <span data-testid="badge-off" className="ml-1 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-700">
                      OFF
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-1.5 text-xs text-muted">
        G goals · A assists · OG own goals. An own goal is recorded against the player who scored it
        and never counted as a goal. Only players the scorer named are credited.
      </p>
    </section>
  );
}

/**
 * The match clock, which is also the button that stops it.
 *
 * It counts up and keeps going past the half, showing the stoppage-time indicator beside it, which
 * is what a football scoreboard does and what the other two timed sports in this app cannot do.
 */
function MatchClock({
  label,
  stoppage,
  running,
  unstarted,
  halfMinutes,
  live,
  canScore,
  onToggle,
}: {
  label: string;
  stoppage: string | null;
  running: boolean;
  unstarted: boolean;
  halfMinutes: number;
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
        data-testid="football-clock"
        data-running={running ? "yes" : "no"}
        aria-label={running ? `Pause the clock at ${label}` : `Start the clock at ${label}`}
        className={`rounded-xl px-3 py-1.5 text-3xl font-bold tabular-nums transition ${
          running ? "text-foreground" : "text-muted"
        } ${tappable ? "active:scale-95 hover:bg-surface-2" : ""}`}
      >
        {label}
        {stoppage && <span className="ml-1 align-top text-base text-danger" data-testid="football-stoppage">{stoppage}</span>}
      </button>
      <p className="text-xs text-muted">
        {!live
          ? `${halfMinutes} min a half`
          : stoppage
            ? "Stoppage time — end the half when the referee does."
            : running
              ? "Running · tap to pause"
              : unstarted
                ? "Tap to start"
                : "Paused · tap to restart"}
      </p>
    </div>
  );
}
