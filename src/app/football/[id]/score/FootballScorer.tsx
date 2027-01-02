"use client";

import { ClosedItself, KnockoutDecider, NotPlayedOut, ReopenMatch, TieBreakLine, useKnockoutMatch } from "@/components/scorer/Settle";
import { withTieBreak } from "@/lib/match/tiebreak";
import { ErrorNote, StatusPill } from "@/components/Bits";
import { use, useEffect, useState } from "react";
import { formatClock, formatStoppage, matchClock, periodHasClock } from "@/lib/football/clock";
import { bench, footballState, otherSide } from "@/lib/football/engine";
import { FootballRulesEditor } from "@/components/football/RulesEditor";
import { describeFootballRules, lastPlayingPeriod, periodKind, periodLabel, periodsInMatch } from "@/lib/football/rules";
import { footballHeadline, footballResult } from "@/lib/football/result";

import { JerseyPicker } from "@/components/players/JerseyPicker";
import { MatchMissing } from "@/components/match/MatchMissing";
import { OfficialsEditor } from "@/components/match/OfficialsEditor";
import { SquadNumbersPanel } from "@/components/players/SquadNumbers";
import { FootballMatchDetail } from "@/components/football/MatchDetail";
import { ControlButton, NextStep, PanelTabs } from "@/components/scorer/Controls";
import {
  addExtraTime,
  addPenaltyShootout,
  changeFootballRules,
  closeFootballMatch,
  goToPenalties,
  hasFootballAccess,
  nextPeriod,
  reopenFootballMatch,
  recordAction,
  recordCard,
  recordGoal,
  recordShootoutKick,
  recordSubstitution,
  setKickOff,
  setMatchOfficials,
  setTossWinner,
  setPlayerJersey,
  startFootballMatch,
  toggleFootballClock,
  undoLastFootball,
} from "@/lib/football/mutations";
import { ACTION_KINDS, ACTION_SHORT, GOAL_LABEL, type FootballMatch, type FootballSide, type GoalKind } from "@/lib/football/types";
import { updateFootballMatch, useFootballMatch, useUser } from "@/lib/store";
import { Takeover } from "@/components/Takeover";
import { ScorersPanel, type Change } from "@/components/ScorersPanel";
import { ScreenTop } from "@/components/scorer/ScreenTop";
import { useFinished } from "@/components/useNow";
import { mayReopen } from "@/lib/match/access";

/**
 * Scoring a football match.
 *
 * Football is the sport where the scorer is idle for long stretches and then needs three fields at
 * once, so the screen is organised by what is being recorded rather than by a running tally: pick a
 * side, pick the players, say what it was. The goal panel is the one that has to be fast; cards and
 * substitutions sit behind their own toggles because they are rarer and nobody is in a hurry.
 */
/** `viewing` is the public page: what everybody else sees, even for somebody who may score it. */
export function FootballScorer({ params, viewing = false }: { params: Promise<{ id: string }>; viewing?: boolean }) {
  const { id } = use(params);
  const match = useFootballMatch(id);
  if (match === undefined) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (match === null) return <MatchMissing sport="football" />;
  return <Scorer match={match} viewing={viewing} />;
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
      ? "The shootout is decided. Close the match to record the result."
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

function Scorer({ match, viewing }: { match: FootballMatch; viewing: boolean }) {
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
  const [asking, setAsking] = useState(false);

  const state = footballState(match);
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
    return !message;
  };

  const allowed = user && hasFootballAccess(match, user);
  const finished = useFinished("football", match);
  // One person scores at a time. Everybody else with access is offered the chance to take over, rather than
  // a full set of buttons that each answer "somebody else is scoring".
  const inControl = match.status !== "live" || match.activeScorer === user;
  const canScore = allowed && !viewing && inControl;
  const change: Change = (mutation) => updateFootballMatch(match.id, mutation);

  /** Kicks are taken in turn, so the other side is up next without being asked. */
  const kick = (scored: boolean) => {
    if (run((m) => recordShootoutKick(m, user!, { scored, playerId: scorerId, side }))) setSide(otherSide(side));
  };
  const live = match.events.filter((e) => !e.undoneAt && !e.deletedAt).sort((a, b) => a.order - b.order);
  const lastId = live.at(-1)?.id;
  const inShootout = periodKind(match.rules, match.period) === "shootout";
  const regulationOver = match.period >= Math.max(1, match.rules.halves);
  const levelNow = state.leader === null;
  const names = { A: match.sides.A.name, B: match.sides.B.name };
  const knockout = useKnockoutMatch(match.tournament);
  const undecided = knockout && levelNow && !state.shootoutWinner && !match.tieBreak;

  /** The people who could have done it: those on the pitch first, the bench behind them, nobody sent off. */
  const playing = (s: FootballSide) => {
    const { onPitch, sentOff } = state.sides[s];
    return match.sides[s].players
      .filter((p) => !sentOff.includes(p.id))
      .map((p) => ({ ...p, dimmed: !onPitch.includes(p.id) }))
      .sort((a, b) => Number(a.dimmed) - Number(b.dimmed));
  };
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
      <ScreenTop sport="Football" venue={match.venue} base={`/football/${match.id}`} allowed={!!allowed} viewing={viewing} />

      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between text-xs text-muted">
          <span data-testid="football-period">{match.status === "closed" ? "Full time" : periodLabel(match.rules, match.period)}</span>
          <StatusPill status={match.status} finished={finished} testid="football-status" />
        </div>
        {(["A", "B"] as FootballSide[]).map((s) => (
          <div key={s} className="mt-2 flex items-center gap-2">
            <span className={`h-6 w-1 rounded ${s === "A" ? "bg-side-a" : "bg-side-b"}`} />
            <span className="font-bold">{match.sides[s].name}</span>
            {match.status !== "closed" && state.sides[s].onPitch.length > 0 && (
              <span className="text-xs text-muted">
                <span data-testid={`on-pitch-${s}`}>{state.sides[s].onPitch.length}</span> on
              </span>
            )}
            {state.sides[s].sentOff.length > 0 && (
              <span className="rounded bg-danger/15 px-1.5 py-0.5 text-[10px] font-bold text-danger">
                {state.sides[s].sentOff.length} sent off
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
            {footballHeadline(match, state)}
          </p>
        )}
        <TieBreakLine names={names} tieBreak={levelNow && !state.shootoutWinner ? match.tieBreak : undefined} />
        <ClosedItself doc={match} />

        {match.status !== "closed" && periodHasClock(match.rules, match.period) && (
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
            <OfficialsEditor
              officials={match.officials}
              labels={{ referee: "Referee", assistants: "Assistant referees", tableOfficial: "Fourth official" }}
              onSave={(o) => run((m) => setMatchOfficials(m, user!, o))}
            />
            <div className="mt-2" />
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

          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">Who won the toss</p>
          <p className="text-xs text-muted">
            Optional, and separate from the question above: the side winning the toss often chooses
            ends rather than kick-off. It appears on the Info tab.
          </p>
          <div className="mt-1.5 flex gap-2">
            {(["A", "B"] as FootballSide[]).map((s) => (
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
                players={playing(side)}
                selected={scorerId}
                onPick={setScorerId}
                testid="kick-taker"
                side={side === "A" ? "a" : "b"}
                label="Taker"
              />
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => kick(true)}
                  data-testid="pen-scored"
                  className="btn-grad rounded-xl py-3 text-sm font-semibold text-white"
                >
                  Scored
                </button>
                <button
                  type="button"
                  onClick={() => kick(false)}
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
                players={playing(scoringSquad)}
                selected={scorerId}
                onPick={setScorerId}
                testid="scorer-picker"
                side={scoringSquad === "A" ? "a" : "b"}
                label={how === "own_goal" ? `Own goal by (${match.sides[scoringSquad].name})` : "Scorer"}
              />

              {how !== "own_goal" && how !== "penalty" && (
                <JerseyPicker
                  players={playing(side).filter((p) => p.id !== scorerId)}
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
                players={playing(side)}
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
                players={playing(side)}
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
                  className="card-yellow rounded-xl py-3 text-sm font-semibold"
                >
                  Yellow
                </button>
                <button
                  type="button"
                  onClick={() => run((m) => recordCard(m, user!, { side, playerId: cardPlayer, colour: "red" }))}
                  data-testid="card-red"
                  className="card-red rounded-xl py-3 text-sm font-semibold"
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
              hint={
                undecided
                  ? "The scores are level and this is a knockout, so you will be asked who goes through."
                  : `Writes the result as it stands (${result.score}) into every player's record. Left alone, it closes by itself after an hour.`
              }
              confirm={undecided ? undefined : "close the match"}
              onClick={() => (undecided ? setAsking(true) : run((m) => closeFootballMatch(m, user!)))}
              testid="close-football"
            />
          </div>
        </div>
      )}

      {/* Outside the panels: the goal panel is not on screen during a shootout, which left a kick recorded for
          the wrong side with no way to take it back. */}
      {canScore && match.status === "live" && lastId && (
        <ControlButton
          label={inShootout ? "Undo the last kick" : "Undo the last entry"}
          hint="Takes back whatever was recorded most recently. The score goes back with it."
          onClick={() => run((m) => undoLastFootball(m, lastId, user!))}
          testid="football-undo"
        />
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

      {canScore && knockout && levelNow && !state.shootoutWinner && (asking || match.tieBreak || match.status === "closed") && (
        <KnockoutDecider
          sport="football"
          names={names}
          score={result.score}
          tieBreak={match.tieBreak}
          onChoose={(choice) => void run((m) => withTieBreak(m, user!, choice))}
        />
      )}
      {canScore && match.status !== "closed" && (
        <NotPlayedOut names={names} started={match.events.length > 0} onEnd={(o) => void run((m) => closeFootballMatch(m, user!, o))} />
      )}
      {canScore && match.status === "closed" && mayReopen(match, user) && <ReopenMatch itself={match.autoClosed} onReopen={() => void run((m) => reopenFootballMatch(m, user!))} />}

      {allowed && !viewing && user && (
        <details className="rounded-2xl border border-border bg-surface p-4" data-testid="who-can-score">
          <summary className="cursor-pointer text-sm font-semibold">Who can score this</summary>
          <div className="mt-2">
            <ScorersPanel bare match={match} user={user} collection="football" change={change} />
          </div>
        </details>
      )}

      <FootballMatchDetail match={match} />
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
              ? tappable
                ? "Running · tap to pause"
                : "Clock running"
              : unstarted
                ? tappable
                  ? "Tap to start"
                  : "Not started"
                : tappable
                    ? "Paused · tap to restart"
                    : "Clock paused"}
      </p>
    </div>
  );
}
