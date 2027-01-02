"use client";

import { ErrorNote, StatusPill } from "@/components/Bits";
import { use, useState } from "react";
import { CricketMatchDetail, requiredRate } from "@/components/cricket/MatchDetail";
import { CricketRulesEditor } from "@/components/cricket/RulesEditor";
import { MatchMissing } from "@/components/match/MatchMissing";
import { OfficialsEditor } from "@/components/match/OfficialsEditor";
import { ControlButton, NextStep, PanelTabs } from "@/components/scorer/Controls";
import { JerseyPicker } from "@/components/players/JerseyPicker";
import { SquadNumbersPanel } from "@/components/players/SquadNumbers";
import {
  availableBatters,
  availableBowlers,
  cricketState,
  currentOver,
} from "@/lib/cricket/engine";
import { ClosedItself, KnockoutDecider, NotPlayedOut, ReopenMatch, TieBreakLine, useKnockoutMatch } from "@/components/scorer/Settle";
import { withTieBreak } from "@/lib/match/tiebreak";
import {
  addCricketPlayer,
  changeCricketRules,
  closeCricketMatch,
  endInnings,
  FREE_HIT_WICKETS,
  hasCricketAccess,
  nextCricketUndo,
  recordBall,
  recordPenalty,
  reopenCricketMatch,
  retireBatter,
  setBatters,
  setCricketOutcome,
  setBowler,
  setMatchOfficials,
  setPlayerJersey,
  setToss,
  startCricketMatch,
  startNextInnings,
  stepBackCricket,
} from "@/lib/cricket/mutations";
import { describeCricketRules, runRate } from "@/lib/cricket/rules";
import { battingLine, bowlingFigures } from "@/lib/cricket/summary";
import {
  DISMISSAL_NAME,
  EXTRA_NAME,
  type CricketMatch,
  type CricketSide,
  type DismissalKind,
  type ExtraKind,
} from "@/lib/cricket/types";
import { updateCricketMatch, useCricketMatch, useUser } from "@/lib/store";
import { ScorersPanel, type Change } from "@/components/ScorersPanel";
import { ScreenTop } from "@/components/scorer/ScreenTop";
import { useFinished } from "@/components/useNow";
import { mayReopen } from "@/lib/match/access";

/**
 * Scoring a cricket match.
 *
 * Built the way a scorer actually works through an over: the runs are the common case and sit under
 * the thumb as one row of buttons; the extras are a second row; a wicket opens a sheet, because it
 * needs two more answers (how, and who did it) and getting those wrong is what ruins a card.
 *
 * Everything else — who is in, who is bowling — is asked for only at the moment it is needed, and
 * the screen refuses to take a ball until it has been answered. That refusal is the feature: a ball
 * scored against the wrong striker is invisible until somebody checks the card at tea.
 */
/** `viewing` is the public page: what everybody else sees, even for somebody who may score it. */
export function CricketScorer({ params, viewing = false }: { params: Promise<{ id: string }>; viewing?: boolean }) {
  const { id } = use(params);
  const match = useCricketMatch(id);
  if (match === undefined) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (match === null) return <MatchMissing sport="cricket" />;
  return <Scorer match={match} viewing={viewing} />;
}

type Panel = "runs" | "wicket" | "extra" | "more";

const PANEL_HINT: Record<Panel, string> = {
  runs: "Runs off the bat. Tap the number the batters ran, or the boundary they hit.",
  extra: "One tap records it. Set the runs run first if they also took some.",
  wicket: "Records a wicket. Say how the batter went and who did it.",
  more: "Penalty runs, a retirement, and ending the innings.",
};

function Scorer({ match, viewing }: { match: CricketMatch; viewing: boolean }) {
  const user = useUser();
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>("runs");
  const [how, setHow] = useState<DismissalKind>("bowled");
  const [fielderId, setFielderId] = useState<string | undefined>();
  const [outId, setOutId] = useState<string | undefined>();
  const [extra, setExtra] = useState<ExtraKind>("wide");
  const [extraRuns, setExtraRuns] = useState(0);
  // A wicket can fall on a ball that also scored: a run out going for the second, or a stumping off a wide.
  const [ranFirst, setRanFirst] = useState(0);
  const [offExtra, setOffExtra] = useState<ExtraKind | undefined>();
  const [newFaces, setNewFaces] = useState<boolean | undefined>();
  const [editingRules, setEditingRules] = useState(false);
  const [pickStriker, setPickStriker] = useState<string | undefined>();

  const state = cricketState(match);
  const innings = state.current;
  const allowed = !!user && hasCricketAccess(match, user);
  const finished = useFinished("cricket", match);
  const canScore = allowed && !viewing;
  const change: Change = (mutation) => updateCricketMatch(match.id, mutation);
  const knockout = useKnockoutMatch(match.tournament);
  const undecided = knockout && state.tied && !match.tieBreak;
  const names = { A: match.sides.A.name, B: match.sides.B.name };
  const per = match.rules.ballsPerOver;

  const run = (mutation: (m: CricketMatch) => CricketMatch) => {
    const message = updateCricketMatch(match.id, mutation);
    setError(message);
    if (!message) {
      setFielderId(undefined);
      setOutId(undefined);
      setExtraRuns(0);
      setRanFirst(0);
      setOffExtra(undefined);
      setNewFaces(undefined);
      setPickStriker(undefined);
      setPanel("runs");
    }
  };

  const batters = innings ? match.sides[innings.battingSide].players : [];
  const fielders = innings ? match.sides[innings.bowlingSide].players : [];
  const nameOf = (id?: string) =>
    [...batters, ...fielders].find((p) => p.id === id)?.name ?? "—";

  const strikerCard = innings?.batting.find((c) => c.playerId === innings.strikerId);
  const nonStrikerCard = innings?.batting.find((c) => c.playerId === innings.nonStrikerId);
  const bowlerCard = innings?.bowling.find((c) => c.playerId === innings.bowlerId);
  const over = innings ? currentOver(innings) : null;

  const strikerName = nameOf(innings?.strikerId);

  /** What to tap next. A scorer new to the app should never have to guess. */
  const step = (() => {
    if (!canScore || match.status === "closed") return null;
    if (match.status === "scheduled") {
      return match.toss
        ? "Tap Start match to begin the first innings."
        : "Record the toss: tap the side that won it, then what they chose.";
    }
    if (!innings) return null;
    if (innings.closed) {
      if (state.complete) {
        return undecided
          ? "The scores are level and this is a knockout. Say who goes through, then close the match."
          : "The match is decided. Close it to record the result.";
      }
      return match.innings < 2
        ? `Innings over. Tap Start second innings — ${state.target} to win.`
        : "Close the match to record the result.";
    }
    if (innings.needsBatter) {
      return !innings.strikerId && !innings.nonStrikerId
        ? "Tap the two batters, the one facing first."
        : "Tap the batter coming in.";
    }
    if (!innings.bowlerId) return "Tap who is bowling this over.";
    if (innings.freeHit) return "Free hit. Only a run out can dismiss the batter on this ball.";
    if (innings.alone) return `${strikerName} bats on alone. Tap the runs off each ball.`;
    return "Tap the runs off each ball. Extras and wickets have their own tabs.";
  })();

  const live = match.status === "live";
  const needBatters = live && !!innings?.needsBatter;
  const needBowler = live && !!innings && !innings.closed && !needBatters && !innings.bowlerId;
  const canBall = live && !!innings && !innings.closed && !needBatters && !!innings.strikerId && !!innings.bowlerId;
  const waiting = innings ? availableBatters(match, innings) : [];

  const pairNeeded = !!innings && !innings.strikerId && !innings.nonStrikerId;
  // The engine leaves the empty place at the end the wicket fell, which is where the new batter goes.
  const newComerFaces = newFaces ?? !innings?.strikerId;

  /** A change that is not a step in the match, so the panel and what was half-filled stay as they are. */
  const keep = (mutation: (m: CricketMatch) => CricketMatch) => {
    const message = updateCricketMatch(match.id, mutation);
    setError(message);
    return !message;
  };

  const ball = (input: Parameters<typeof recordBall>[2]) =>
    run((m) => recordBall(m, user!, input).match);

  const undo = canScore ? nextCricketUndo(match) : null;

  // Shown only when it says more than the scoreboard does.
  const statusLine = (() => {
    if (!innings) return state.status;
    if (state.complete || match.status === "closed") return state.status;
    // A chase is the one running state the big number cannot show.
    if (match.innings > 1 && state.target !== null) return state.status;
    return null;
  })();

  return (
    <section className="space-y-4 pb-10">
      <ScreenTop sport="Cricket" venue={match.venue} base={`/cricket/${match.id}`} allowed={!!allowed} viewing={viewing} />

      {/* The scoreboard: the score, the overs, who is in and who is bowling. Everything a
          spectator glances at, in the order they glance at it. */}
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between text-xs text-muted">
          <span data-testid="cricket-innings">
            {match.status === "closed"
              ? "Result"
              : innings
                ? `${match.sides[innings.battingSide].name} batting${match.innings > 1 ? " · 2nd innings" : ""}`
                : "Not started"}
          </span>
          <StatusPill status={match.status} finished={finished} testid="cricket-status" />
        </div>

        {/* Once there is a second innings, the first one's total is half the story. When it is all over
            both are shown alike, and the run rate goes: nobody needs the rate of a finished match. */}
        {match.status === "closed"
          ? state.innings.map((i) => <InningsTotal key={i.battingSide} name={match.sides[i.battingSide].name} side={i.battingSide} innings={i} final />)
          : match.innings > 1 &&
            state.innings[0] && (
              <InningsTotal
                name={match.sides[state.innings[0].battingSide].name}
                side={state.innings[0].battingSide}
                innings={state.innings[0]}
              />
            )}

        {innings && match.status !== "closed" && (
          <div className="mt-2 flex items-end gap-3">
            <span className="text-3xl font-bold tabular-nums" data-testid="cricket-score">
              {innings.runs}/{innings.wickets}
            </span>
            <span className="pb-1 text-sm tabular-nums text-muted" data-testid="cricket-overs">
              ({innings.overs}
              {match.rules.oversPerInnings ? ` / ${match.rules.oversPerInnings}` : ""})
            </span>
            <span className="ml-auto pb-1 text-right text-xs tabular-nums text-muted">
              <span className="block" data-testid="cricket-crr">
                CRR {runRate(innings.runs, innings.legalBalls, per)}
              </span>
              {requiredRate(match) && (
                <span className="block" data-testid="cricket-rrr">
                  RRR {requiredRate(match)}
                </span>
              )}
            </span>
          </div>
        )}

        {/* The big number above already says the score, so this line only earns its place when it
            adds something: the chase, the result, or the fact that nothing has started. Repeating
            "Patna batting — 5/0 (0.2)" under a 48-point "5/0" is half a phone screen saying nothing. */}
        {statusLine && (
          <p className="mt-2 text-sm font-semibold" data-testid="cricket-state">
            {statusLine}
          </p>
        )}
        <TieBreakLine names={names} tieBreak={state.tied ? match.tieBreak : undefined} />
        <ClosedItself doc={match} />

        {innings && !innings.closed && (innings.strikerId || innings.nonStrikerId) && (
          <div className="mt-3 space-y-1 border-t border-border pt-3 text-sm">
            <div className="flex justify-between" data-testid="at-crease-striker">
              <span>
                <span className="mr-1 text-accent">●</span>
                {nameOf(innings.strikerId)}
              </span>
              <span className="tabular-nums text-muted">{strikerCard ? battingLine(strikerCard) : "—"}</span>
            </div>
            <div className="flex justify-between text-muted" data-testid="at-crease-non-striker">
              <span className="pl-4">{innings.alone ? "Batting alone" : nameOf(innings.nonStrikerId)}</span>
              <span className="tabular-nums">{nonStrikerCard ? battingLine(nonStrikerCard) : "—"}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-1 text-muted" data-testid="current-bowler">
              <span>{nameOf(innings.bowlerId)}</span>
              <span className="tabular-nums">{bowlerCard ? bowlingFigures(bowlerCard, per) : "—"}</span>
            </div>
          </div>
        )}

        {/* This over, as a strip. The thing a scorer checks to see they have not lost a ball. */}
        {over && over.balls.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1 border-t border-border pt-3" data-testid="this-over">
            <span className="mr-1 text-xs font-semibold text-muted">This over</span>
            {over.balls.map((b, i) => (
              <span
                key={i}
                // Every ball gets a chip, dots included: a bare "1" beside a chipped "4" reads as a
                // rendering slip, and a scorer counting the over needs all six to look alike.
                className={`inline-flex h-7 min-w-7 items-center justify-center rounded-full border px-2 text-xs font-bold ${
                  b.includes("W")
                    ? "border-danger/30 bg-danger/15 text-danger"
                    : b === "4" || b === "6"
                      ? "border-accent/30 bg-accent/15 text-accent"
                      : b.startsWith("wd") || b.startsWith("nb")
                        ? "border-border bg-surface-2 text-muted"
                        : "border-border bg-surface-2 text-foreground"
                }`}
              >
                {b}
              </span>
            ))}
          </div>
        )}

        {innings?.freeHit && !innings.closed && (
          <p className="mt-2 rounded-lg bg-accent/10 px-2 py-1 text-xs font-semibold text-accent" data-testid="free-hit">
            Free hit
          </p>
        )}

        {canScore && (
          <div className="mt-3 border-t border-border pt-3">
            <OfficialsEditor
              officials={match.officials}
              labels={{ referee: "Umpire", assistants: "Umpires", tableOfficial: "Match referee" }}
              onSave={(o) => run((m) => setMatchOfficials(m, user!, o))}
            />
            <div className="mt-2" />
            <SquadNumbersPanel
              sides={(["A", "B"] as CricketSide[]).map((s) => ({
                key: s,
                name: match.sides[s].name,
                players: match.sides[s].players,
              }))}
              onAssign={(sideKey, playerId, jersey) =>
                run((m) => setPlayerJersey(m, user!, sideKey as CricketSide, playerId, jersey))
              }
            />
          </div>
        )}

        {!editingRules && (
          <div className="mt-2 flex items-baseline justify-between gap-2">
            <p className="text-xs text-muted">{describeCricketRules(match.rules)}</p>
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
            <CricketRulesEditor rules={match.rules} onChange={(r) => run((m) => changeCricketRules(m, user!, r))} />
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
      {error && <ErrorNote>{error}</ErrorNote>}

      {!allowed && !viewing && (
        <p className="rounded-xl border border-border bg-surface p-3 text-sm text-muted">
          You can watch, but you do not have scoring access.
        </p>
      )}

      {/* The toss decides who bats, so it comes before anything else can be recorded. */}
      {canScore && match.status === "scheduled" && (
        <div className="rounded-2xl border border-border bg-surface p-4" data-testid="toss-panel">
          <h2 className="font-semibold">Toss</h2>
          <p className="mt-0.5 text-xs text-muted">Who won it, and what did they choose?</p>
          {(["A", "B"] as CricketSide[]).map((s) => (
            <div key={s} className="mt-2">
              <p className="text-xs font-semibold">{match.sides[s].name}</p>
              <div className="mt-1 flex gap-2">
                {(["bat", "bowl"] as const).map((chose) => (
                  <button
                    key={chose}
                    type="button"
                    onClick={() => run((m) => setToss(m, user!, s, chose))}
                    data-testid={`toss-${s}-${chose}`}
                    className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${
                      match.toss?.wonBy === s && match.toss.chose === chose
                        ? "border-accent bg-accent/10"
                        : "border-border"
                    }`}
                  >
                    Won, chose to {chose}
                  </button>
                ))}
              </div>
            </div>
          ))}
          {match.battingFirst && (
            <p className="mt-3 text-xs text-muted" data-testid="batting-first">
              {match.sides[match.battingFirst].name} bat first.
            </p>
          )}
          <ControlButton
            testid="start-match"
            label="Start match"
            tone="primary"
            confirm="start"
            disabled={!match.toss}
            onClick={() => run((m) => startCricketMatch(m, user!))}
          />
        </div>
      )}

      {/* Who is in. Asked only when the engine is waiting for it, which is also when it refuses
          to take a ball — so there is never a moment where both are possible. */}
      {canScore && needBatters && innings && (
        <div className="rounded-2xl border border-border bg-surface p-4" data-testid="batters-panel">
          <h2 className="font-semibold">{pairNeeded ? (innings.batting.some((c) => c.batted) ? "New pair" : "Opening pair") : "Next batter"}</h2>
          <p className="mt-0.5 text-xs text-muted">
            {pairNeeded
              ? "Tap the one facing the first ball, then the other."
              : waiting.length > 0
                ? "Tap the batter coming to the crease."
                : "Everyone named has batted. Add another name, or end the innings."}
          </p>
          {waiting.some((p) => p.retiredHurt) && (
            <p className="mt-1 text-xs text-muted">
              {waiting.filter((p) => p.retiredHurt).map((p) => p.name).join(", ")} retired hurt and can come back in.
            </p>
          )}
          {/* After a run out either batter can be at either end, and only the scorer saw which. */}
          {!pairNeeded && waiting.length > 0 && (
            <div className="mt-3">
              <p className="text-xs font-semibold">Who faces the next ball</p>
              <div className="mt-1 grid grid-cols-2 gap-2">
                {[true, false].map((fresh) => (
                  <button
                    key={String(fresh)}
                    type="button"
                    aria-pressed={newComerFaces === fresh}
                    onClick={() => setNewFaces(fresh)}
                    data-testid={fresh ? "faces-new" : "faces-other"}
                    className={`rounded-xl border px-3 py-2 text-sm font-semibold ${newComerFaces === fresh ? "opt-on" : "border-border"}`}
                  >
                    {fresh ? "The new batter" : nameOf(innings.strikerId ?? innings.nonStrikerId)}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="mt-2">
            <JerseyPicker
              players={waiting}
              selected={pickStriker}
              label="Batters"
              testid="batter-pick"
              side={innings.battingSide === "A" ? "a" : "b"}
              onPick={(id) => {
                if (!id) return setPickStriker(undefined);
                if (pairNeeded) {
                  if (!pickStriker) setPickStriker(id);
                  else run((m) => setBatters(m, user!, pickStriker, id));
                  return;
                }
                const other = (innings.strikerId ?? innings.nonStrikerId)!;
                run((m) => (newComerFaces ? setBatters(m, user!, id, other) : setBatters(m, user!, other, id)));
              }}
            />
          </div>
          {pickStriker && (
            <p className="mt-2 text-xs text-muted" data-testid="striker-chosen">
              {nameOf(pickStriker)} faces first. Now tap the other batter.
            </p>
          )}
          <AddPlayer
            key={`bat-${batters.length}`}
            team={match.sides[innings.battingSide].name}
            onAdd={(name, jersey) => keep((m) => addCricketPlayer(m, user!, innings.battingSide, name, jersey))}
          />
          {innings.wickets > 0 && (
            <div className="mt-3">
              <ControlButton
                testid="all-out"
                label="All out"
                hint="Nobody else is going to bat. Ends the innings."
                tone={waiting.length === 0 ? "primary" : "plain"}
                confirm="end the innings, all out"
                onClick={() => run((m) => endInnings(m, user!, "all_out"))}
              />
            </div>
          )}
        </div>
      )}

      {canScore && needBowler && innings && (
        <div className="rounded-2xl border border-border bg-surface p-4" data-testid="bowler-panel">
          <h2 className="font-semibold">Bowler</h2>
          <p className="mt-0.5 text-xs text-muted">Who is bowling the next over?</p>
          <ul className="mt-2 space-y-1">
            {availableBowlers(match, innings).map((b) => (
              <li key={b.playerId}>
                <button
                  type="button"
                  disabled={!!b.reason}
                  onClick={() => run((m) => setBowler(m, user!, b.playerId))}
                  data-testid={`bowler-${b.playerId}`}
                  aria-label={`${b.name}${b.jersey ? `, shirt ${b.jersey}` : ""}${b.reason ? `, ${b.reason}` : ""}`}
                  className={`flex w-full items-baseline justify-between rounded-lg border px-3 py-2 text-left text-sm ${
                    b.reason ? "border-border text-muted opacity-50" : "border-border font-semibold"
                  }`}
                >
                  <span>
                    {b.jersey && <span className="mr-1.5 tabular-nums text-muted">{b.jersey}</span>}
                    {b.name}
                  </span>
                  <span className="text-xs text-muted">
                    {b.reason ??
                      (innings.bowling.find((c) => c.playerId === b.playerId)
                        ? bowlingFigures(innings.bowling.find((c) => c.playerId === b.playerId)!, per)
                        : "")}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <AddPlayer
            key={`bowl-${fielders.length}`}
            team={match.sides[innings.bowlingSide].name}
            onAdd={(name, jersey) => keep((m) => addCricketPlayer(m, user!, innings.bowlingSide, name, jersey))}
          />
        </div>
      )}

      {/* The scoring pad. */}
      {canScore && canBall && innings && (
        <div className="rounded-2xl border border-border bg-surface p-4" data-testid="scoring-pad">
          <PanelTabs
            tabs={(["runs", "extra", "wicket", "more"] as Panel[]).map((p) => ({
              key: p,
              label: p === "runs" ? "Runs" : p === "extra" ? "Extras" : p === "wicket" ? "Wicket" : "More",
            }))}
            active={panel}
            onPick={(k) => setPanel(k as Panel)}
          />
          <p className="mt-2 text-xs text-muted">{PANEL_HINT[panel]}</p>

          {panel === "runs" && (
            <div className="mt-3 grid grid-cols-4 gap-2">
              {[0, 1, 2, 3].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => ball({ batRuns: n })}
                  data-testid={`runs-${n}`}
                  className="rounded-xl border border-border py-3 text-lg font-bold tabular-nums"
                >
                  {n}
                </button>
              ))}
              <button
                type="button"
                onClick={() => ball({ batRuns: 4, boundary: "four" })}
                data-testid="runs-4"
                className="rounded-xl border border-accent bg-accent/10 py-3 text-lg font-bold tabular-nums text-accent"
              >
                4
              </button>
              <button
                type="button"
                onClick={() => ball({ batRuns: 5 })}
                data-testid="runs-5"
                className="rounded-xl border border-border py-3 text-lg font-bold tabular-nums"
              >
                5
              </button>
              <button
                type="button"
                onClick={() => ball({ batRuns: 6, boundary: "six" })}
                data-testid="runs-6"
                className="rounded-xl border border-accent bg-accent/10 py-3 text-lg font-bold tabular-nums text-accent"
              >
                6
              </button>
              <button
                type="button"
                onClick={() => setPanel("wicket")}
                data-testid="open-wicket"
                className="rounded-xl border border-danger/40 bg-danger/10 py-3 text-sm font-bold text-danger"
              >
                Out
              </button>
            </div>
          )}

          {panel === "extra" && (
            <div className="mt-3 space-y-3">
              {/*
                One tap records the extra. A wide happens several times an over, and making the
                common case cost three taps — pick, pick runs, confirm — is how a scorer falls a
                ball behind the game and starts guessing. The runs selector above is set *first*
                on the rare ball where they also ran; it resets itself after each entry.
              */}
              <div>
                <p className="text-xs font-semibold">Runs taken as well</p>
                <div className="mt-1 grid grid-cols-5 gap-2">
                  {[0, 1, 2, 3, 4].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setExtraRuns(n)}
                      data-testid={`extra-runs-${n}`}
                      className={`rounded-xl border py-2 text-sm font-bold tabular-nums ${
                        extraRuns === n ? "border-accent bg-accent/10 text-accent" : "border-border"
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-4 gap-2">
                {(["wide", "no_ball", "bye", "leg_bye"] as ExtraKind[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setExtra(k);
                      ball({ extra: k, extraRuns });
                    }}
                    data-testid={`extra-${k}`}
                    className="rounded-xl border border-border py-3 text-xs font-bold"
                  >
                    {k === "wide" ? "Wide" : k === "no_ball" ? "No ball" : k === "bye" ? "Bye" : "Leg bye"}
                    {extraRuns > 0 && <span className="block text-[10px] font-normal text-muted">+{extraRuns}</span>}
                  </button>
                ))}
              </div>
              {extra === "no_ball" && (
                <div>
                  <p className="text-xs font-semibold">Or runs off the bat</p>
                  <div className="mt-1 grid grid-cols-5 gap-2">
                    {[1, 2, 4, 6].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() =>
                          ball({
                            extra: "no_ball",
                            batRuns: n,
                            boundary: n === 4 ? "four" : n === 6 ? "six" : undefined,
                          })
                        }
                        data-testid={`nb-bat-${n}`}
                        className="rounded-xl border border-border py-2 text-sm font-bold tabular-nums"
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {panel === "wicket" && (
            <div className="mt-3 space-y-3" data-testid="wicket-sheet">
              <div>
                <p className="text-xs font-semibold">How</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {(
                    [
                      "bowled",
                      "caught",
                      "lbw",
                      "run_out",
                      "stumped",
                      "hit_wicket",
                      "obstructing",
                      "hit_twice",
                    ] as DismissalKind[]
                  )
                    .filter((k) => !innings.freeHit || FREE_HIT_WICKETS.includes(k))
                    .map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => {
                        setHow(k);
                        setRanFirst(0);
                        setOffExtra(undefined);
                      }}
                      aria-pressed={how === k}
                      data-testid={`how-${k}`}
                      className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${
                        how === k ? "border-accent bg-accent/10 text-accent" : "border-border"
                      }`}
                    >
                      {DISMISSAL_NAME[k]}
                    </button>
                  ))}
                </div>
              </div>

              {/* A run-out can take either batter, so it is the one dismissal that has to ask. */}
              {["run_out", "obstructing"].includes(how) && !innings.alone && (
                <div>
                  <p className="text-xs font-semibold">Who is out</p>
                  <div className="mt-1 flex gap-2">
                    {[innings.strikerId, innings.nonStrikerId].filter(Boolean).map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setOutId(id)}
                        data-testid={`out-${id}`}
                        aria-pressed={(outId ?? innings.strikerId) === id}
                        className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${
                          (outId ?? innings.strikerId) === id ? "border-accent bg-accent/10 text-accent" : "border-border"
                        }`}
                      >
                        {nameOf(id)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {["run_out", "obstructing"].includes(how) && (
                <div>
                  <p className="text-xs font-semibold">Runs completed before the wicket</p>
                  <div className="mt-1 grid grid-cols-4 gap-2">
                    {[0, 1, 2, 3].map((n) => (
                      <button
                        key={n}
                        type="button"
                        aria-pressed={ranFirst === n}
                        onClick={() => setRanFirst(n)}
                        data-testid={`ran-${n}`}
                        className={`rounded-xl border py-2 text-sm font-bold tabular-nums ${ranFirst === n ? "border-accent bg-accent/10 text-accent" : "border-border"}`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {offChoices(how).length > 0 && (
                <div>
                  <p className="text-xs font-semibold">The ball was</p>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {[undefined, ...offChoices(how)].map((k) => (
                      <button
                        key={k ?? "fair"}
                        type="button"
                        aria-pressed={offExtra === k}
                        onClick={() => setOffExtra(k)}
                        data-testid={`off-${k ?? "fair"}`}
                        className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${offExtra === k ? "border-accent bg-accent/10 text-accent" : "border-border"}`}
                      >
                        {k ? EXTRA_NAME[k] : "An ordinary ball"}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {["caught", "stumped", "run_out"].includes(how) && (
                <div>
                  <p className="text-xs font-semibold">
                    {how === "caught" ? "Caught by" : how === "stumped" ? "Stumped by" : "Thrown by"}
                  </p>
                  <div className="mt-1">
                    <JerseyPicker
                      players={fielders}
                      selected={fielderId}
                      label="Fielders"
                      testid="fielder-pick"
                      side="b"
                      onPick={(id) => setFielderId(id)}
                    />
                  </div>
                </div>
              )}

              <ControlButton
                testid="record-wicket"
                label={`Record ${DISMISSAL_NAME[how].toLowerCase()}`}
                confirm="record the wicket"
                onClick={() =>
                  ball({
                    // Runs off the bat unless the ball was a wide or a bye, where nobody hit it.
                    batRuns: !offExtra || offExtra === "no_ball" ? ranFirst : 0,
                    extraRuns: offExtra && offExtra !== "no_ball" ? ranFirst : 0,
                    extra: offExtra,
                    wicket: {
                      how,
                      playerId: ["run_out", "obstructing"].includes(how) ? (outId ?? innings.strikerId) : undefined,
                      fielderId,
                    },
                  })
                }
              />
            </div>
          )}

          {panel === "more" && (
            <div className="mt-3 space-y-3" data-testid="more-panel">
              <div>
                <p className="text-xs font-semibold">Penalty runs</p>
                <p className="text-[11px] text-muted">
                  Given by the umpire. Runs to the fielding side count in their own innings.
                </p>
                <div className="mt-1 flex gap-2">
                  {(["A", "B"] as CricketSide[]).map((s) => (
                    <ControlButton
                      key={s}
                      testid={`penalty-${s}`}
                      label={`5 to ${match.sides[s].name}`}
                      confirm="award"
                      onClick={() => run((m) => recordPenalty(m, user!, s, 5))}
                    />
                  ))}
                </div>
              </div>
              {!innings.alone && (
                <ControlButton
                  testid="swap-strike"
                  label={`Put ${nameOf(innings.nonStrikerId)} on strike`}
                  hint="For when the wrong batter is shown facing."
                  onClick={() => run((m) => setBatters(m, user!, innings.nonStrikerId!, innings.strikerId))}
                />
              )}
              <div>
                <p className="text-xs font-semibold">Retire</p>
                <div className="mt-1 space-y-1.5">
                  {[innings.strikerId, innings.nonStrikerId].filter(Boolean).map((id) => (
                    <ControlButton
                      key={id}
                      testid={`retire-${id}`}
                      label={`${nameOf(id)} retires hurt`}
                      hint="They can come back in later."
                      confirm="retire"
                      onClick={() => run((m) => retireBatter(m, user!, id!, false))}
                    />
                  ))}
                </div>
              </div>
              <ControlButton
                testid="end-innings"
                label="End the innings"
                confirm="end it"
                onClick={() => run((m) => endInnings(m, user!, "declared"))}
              />
            </div>
          )}
        </div>
      )}

      {/* Undo sits outside the pad on purpose. The pad goes away whenever a batter, a bowler or the next
          innings is being chosen, and that is exactly when a scorer sees the last ball was wrong. */}
      {undo && (
        <ControlButton
          testid="cricket-undo"
          label={`Undo ${undo}`}
          confirm={`undo ${undo}`}
          onClick={() => run((m) => stepBackCricket(m, user!))}
        />
      )}

      {canScore && knockout && state.tied && (
        <KnockoutDecider
          sport="cricket"
          names={names}
          score={String(state.innings[0]?.runs ?? 0)}
          tieBreak={match.tieBreak}
          onChoose={(choice) => keep((m) => withTieBreak(m, user!, choice))}
        />
      )}

      {/* Between the innings, and at the end. */}
      {canScore && innings?.closed && match.status !== "closed" && (
        <div className="rounded-2xl border border-border bg-surface p-4" data-testid="innings-break">
          {match.innings < 2 && !state.complete ? (
            <>
              <h2 className="font-semibold">Innings break</h2>
              <p className="mt-0.5 text-sm text-muted">
                {match.sides[innings.battingSide].name} made {innings.runs}/{innings.wickets}.{" "}
                {match.sides[innings.bowlingSide].name} need {state.target} to win.
              </p>
              <ControlButton
                testid="start-second-innings"
                label="Start second innings"
                tone="primary"
                confirm="start"
                onClick={() => run((m) => startNextInnings(m, user!))}
              />
            </>
          ) : (
            <>
              <h2 className="font-semibold">Match over</h2>
              <p className="mt-0.5 text-sm text-muted">{state.status}</p>
              <ControlButton
                testid="close-match"
                label="Close the match"
                hint={undecided ? "Say who goes through first, just above." : "Writes the result into every player\u2019s record. Left alone, it closes by itself after an hour."}
                tone="primary"
                disabled={undecided}
                confirm="close"
                onClick={() => run((m) => closeCricketMatch(m, user!))}
              />
            </>
          )}
        </div>
      )}

      {canScore && match.status !== "closed" && !innings?.closed && (
        <NotPlayedOut
          names={names}
          started={match.events.length > 0}
          onEnd={(o) => run((m) => setCricketOutcome(m, user!, o))}
        />
      )}
      {canScore && match.status === "closed" && mayReopen(match, user) && (
        <ReopenMatch itself={match.autoClosed} onReopen={() => run((m) => reopenCricketMatch(m, user!))} />
      )}

      {allowed && !viewing && user && (
        <details className="rounded-2xl border border-border bg-surface p-4" data-testid="who-can-score">
          <summary className="cursor-pointer text-sm font-semibold">Who can score this</summary>
          <div className="mt-2">
            <ScorersPanel bare match={match} user={user} collection="cricket" change={change} />
          </div>
        </details>
      )}

      <CricketMatchDetail match={match} />
    </section>
  );
}

/** What kind of ball a wicket can also have fallen on, by how the batter was out. */
function offChoices(how: DismissalKind): ExtraKind[] {
  if (how === "run_out") return ["wide", "no_ball", "bye", "leg_bye"];
  if (how === "stumped" || how === "hit_wicket") return ["wide"];
  if (how === "obstructing") return ["wide", "no_ball"];
  return [];
}

/** A name typed in as the player walks out, for a side whose squad was not entered. */
function AddPlayer({ team, onAdd }: { team: string; onAdd: (name: string, jersey: string) => boolean }) {
  const [name, setName] = useState("");
  const [jersey, setJersey] = useState("");
  return (
    <form
      className="mt-3 border-t border-border pt-3"
      data-testid="add-player"
      onSubmit={(e) => {
        e.preventDefault();
        if (onAdd(name, jersey)) {
          setName("");
          setJersey("");
        }
      }}
    >
      <p className="text-xs font-semibold">Not on the list? Add them to {team}</p>
      <div className="mt-1 flex gap-2">
        <input
          value={jersey}
          onChange={(e) => setJersey(e.target.value)}
          placeholder="#"
          aria-label="Shirt number"
          inputMode="numeric"
          data-testid="add-player-number"
          className="w-14 shrink-0 text-center"
        />
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name"
          aria-label="Player name"
          data-testid="add-player-name"
          className="min-w-0 flex-1"
        />
        <button type="submit" data-testid="add-player-save" className="shrink-0 rounded-lg border border-border px-3 text-sm font-semibold">
          Add
        </button>
      </div>
    </form>
  );
}

/** One side's innings as a line: who, how many, in how long. */
function InningsTotal({
  name,
  side,
  innings,
  final = false,
}: {
  name: string;
  side: CricketSide;
  innings: { runs: number; wickets: number; overs: string };
  final?: boolean;
}) {
  return (
    <div
      data-testid={`innings-total-${side}`}
      className={`mt-2 flex items-center gap-2 ${final ? "" : "text-sm text-muted"}`}
    >
      <span className={`w-1 rounded ${final ? "h-6" : "h-4"} ${side === "A" ? "bg-side-a" : "bg-side-b"}`} />
      <span className={final ? "font-bold" : "font-medium"}>{name}</span>
      <span className={`ml-auto tabular-nums ${final ? "text-2xl font-bold" : "font-semibold"}`}>
        {innings.runs}/{innings.wickets}
      </span>
      <span className="w-12 text-right text-xs tabular-nums text-muted">({innings.overs})</span>
    </div>
  );
}
