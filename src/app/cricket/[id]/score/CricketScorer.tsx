"use client";

import Link from "next/link";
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
  lastUndoable,
} from "@/lib/cricket/engine";
import {
  changeCricketRules,
  closeCricketMatch,
  endInnings,
  hasCricketAccess,
  recordBall,
  recordPenalty,
  retireBatter,
  setBatters,
  setBowler,
  setMatchOfficials,
  setPlayerJersey,
  setToss,
  startCricketMatch,
  startNextInnings,
  undoLastCricket,
} from "@/lib/cricket/mutations";
import { describeCricketRules, runRate } from "@/lib/cricket/rules";
import { battingLine, bowlingFigures } from "@/lib/cricket/summary";
import {
  DISMISSAL_NAME,
  type CricketMatch,
  type CricketSide,
  type DismissalKind,
  type ExtraKind,
} from "@/lib/cricket/types";
import { updateCricketMatch, useCricketMatch, useUser } from "@/lib/store";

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
export function CricketScorer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const match = useCricketMatch(id);
  if (match === undefined) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (match === null) return <MatchMissing sport="cricket" />;
  return <Scorer match={match} />;
}

type Panel = "runs" | "wicket" | "extra" | "more";

const PANEL_HINT: Record<Panel, string> = {
  runs: "Runs off the bat. Tap the number the batters ran, or the boundary they hit.",
  extra: "One tap records it. Set the runs run first if they also took some.",
  wicket: "Records a wicket. Say how the batter went and who did it.",
  more: "Penalty runs, a retirement, and ending the innings.",
};

function Scorer({ match }: { match: CricketMatch }) {
  const user = useUser();
  const [error, setError] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>("runs");
  const [how, setHow] = useState<DismissalKind>("bowled");
  const [fielderId, setFielderId] = useState<string | undefined>();
  const [outId, setOutId] = useState<string | undefined>();
  const [extra, setExtra] = useState<ExtraKind>("wide");
  const [extraRuns, setExtraRuns] = useState(0);
  const [editingRules, setEditingRules] = useState(false);
  const [pickStriker, setPickStriker] = useState<string | undefined>();

  const state = cricketState(match);
  const innings = state.current;
  const canScore = !!user && hasCricketAccess(match, user);
  const per = match.rules.ballsPerOver;

  const run = (mutation: (m: CricketMatch) => CricketMatch) => {
    const message = updateCricketMatch(match.id, mutation);
    setError(message);
    if (!message) {
      setFielderId(undefined);
      setOutId(undefined);
      setExtraRuns(0);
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
      if (state.complete) return "The match is decided — close it to record the result.";
      return match.innings < 2
        ? `Innings over. Tap Start second innings — ${state.target} to win.`
        : "Close the match to record the result.";
    }
    if (!innings.strikerId || !innings.nonStrikerId) {
      return innings.wickets === 0 && !innings.strikerId
        ? "Tap the two opening batters, striker first."
        : "Tap the batter coming in.";
    }
    if (!innings.bowlerId) return "Tap who is bowling this over.";
    if (innings.freeHit) return "Free hit — only a run out can dismiss the batter on this ball.";
    return "Tap the runs off each ball. Extras and wickets have their own tabs.";
  })();

  const needBatters = !!innings && !innings.closed && (!innings.strikerId || !innings.nonStrikerId);
  const needBowler = !!innings && !innings.closed && !!innings.strikerId && !innings.bowlerId;
  const canBall = !!innings && !innings.closed && !!innings.strikerId && !!innings.bowlerId;

  const ball = (input: Parameters<typeof recordBall>[2]) =>
    run((m) => recordBall(m, user!, input).match);

  const undoId = lastUndoable(match.events);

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
      <div className="flex items-baseline justify-between">
        <h1 className="text-sm text-muted">Cricket{match.venue ? ` · ${match.venue}` : ""}</h1>
        {canScore && (
          <Link href={`/cricket/${match.id}`} className="text-sm font-medium text-side-a">
            Public view →
          </Link>
        )}
      </div>

      {/* The scoreboard: the score, the overs, who is in and who is bowling. Everything a
          spectator glances at, in the order they glance at it. */}
      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between text-xs text-muted">
          <span data-testid="cricket-innings">
            {innings ? `${match.sides[innings.battingSide].name} batting` : "Not started"}
            {match.innings > 1 ? " · 2nd innings" : ""}
          </span>
          <span data-testid="cricket-status">
            {match.status === "live" ? "● Live" : match.status === "closed" ? "Final" : "Not started"}
          </span>
        </div>

        {innings && (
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

        {innings && !innings.closed && (
          <div className="mt-3 space-y-1 border-t border-border pt-3 text-sm">
            <div className="flex justify-between" data-testid="at-crease-striker">
              <span>
                <span className="mr-1 text-accent">●</span>
                {nameOf(innings.strikerId)}
              </span>
              <span className="tabular-nums text-muted">{strikerCard ? battingLine(strikerCard) : "—"}</span>
            </div>
            <div className="flex justify-between text-muted" data-testid="at-crease-non-striker">
              <span className="pl-4">{nameOf(innings.nonStrikerId)}</span>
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
                    ? "border-red-200 bg-red-100 text-red-700"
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
      {error && <p className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {!canScore && (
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
            confirm="Tap again to start"
            disabled={!match.toss}
            onClick={() => run((m) => startCricketMatch(m, user!))}
          />
        </div>
      )}

      {/* Who is in. Asked only when the engine is waiting for it, which is also when it refuses
          to take a ball — so there is never a moment where both are possible. */}
      {canScore && needBatters && innings && (
        <div className="rounded-2xl border border-border bg-surface p-4" data-testid="batters-panel">
          <h2 className="font-semibold">{!innings.strikerId && !innings.nonStrikerId ? "Opening pair" : "Next batter"}</h2>
          <p className="mt-0.5 text-xs text-muted">
            {!innings.strikerId && !innings.nonStrikerId
              ? "Tap the striker, then the non-striker."
              : "Tap the batter coming to the crease."}
          </p>
          <div className="mt-2">
            <JerseyPicker
              players={availableBatters(match, innings)}
              selected={pickStriker}
              label="Batters"
              testid="batter-pick"
              side="a"
              onPick={(id) => {
                if (!id) return;
                if (!innings.strikerId && !innings.nonStrikerId) {
                  if (!pickStriker) setPickStriker(id);
                  else run((m) => setBatters(m, user!, pickStriker, id));
                } else if (!innings.strikerId) {
                  run((m) => setBatters(m, user!, id, innings.nonStrikerId));
                } else {
                  run((m) => setBatters(m, user!, innings.strikerId!, id));
                }
              }}
            />
          </div>
          {pickStriker && (
            <p className="mt-2 text-xs text-muted" data-testid="striker-chosen">
              {nameOf(pickStriker)} on strike. Now tap the non-striker.
            </p>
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
                className="rounded-xl border border-red-300 bg-red-50 py-3 text-sm font-bold text-red-700"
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
                      "timed_out",
                    ] as DismissalKind[]
                  ).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setHow(k)}
                      data-testid={`how-${k}`}
                      className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                        how === k ? "border-accent bg-accent/10 text-accent" : "border-border"
                      }`}
                    >
                      {DISMISSAL_NAME[k]}
                    </button>
                  ))}
                </div>
              </div>

              {/* A run-out can take either batter, so it is the one dismissal that has to ask. */}
              {how === "run_out" && (
                <div>
                  <p className="text-xs font-semibold">Who is out</p>
                  <div className="mt-1 flex gap-2">
                    {[innings.strikerId, innings.nonStrikerId].filter(Boolean).map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setOutId(id)}
                        data-testid={`out-${id}`}
                        className={`flex-1 rounded-xl border px-3 py-2 text-sm font-semibold ${
                          outId === id ? "border-accent bg-accent/10 text-accent" : "border-border"
                        }`}
                      >
                        {nameOf(id)}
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
                confirm="Tap again to record the wicket"
                onClick={() =>
                  ball({
                    wicket: {
                      how,
                      playerId: how === "run_out" ? (outId ?? innings.strikerId) : undefined,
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
                <div className="mt-1 flex gap-2">
                  {(["A", "B"] as CricketSide[]).map((s) => (
                    <ControlButton
                      key={s}
                      testid={`penalty-${s}`}
                      label={`5 to ${match.sides[s].name}`}
                      confirm="Tap again to award"
                      onClick={() => run((m) => recordPenalty(m, user!, s, 5))}
                    />
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-semibold">Retire</p>
                <div className="mt-1 space-y-1.5">
                  {[innings.strikerId, innings.nonStrikerId].filter(Boolean).map((id) => (
                    <ControlButton
                      key={id}
                      testid={`retire-${id}`}
                      label={`${nameOf(id)} retires hurt`}
                      confirm="Tap again to retire"
                      onClick={() => run((m) => retireBatter(m, user!, id!, false))}
                    />
                  ))}
                </div>
              </div>
              <ControlButton
                testid="end-innings"
                label="End the innings"
                confirm="Tap again to end it"
                onClick={() => run((m) => endInnings(m, user!, "declared"))}
              />
            </div>
          )}

          {undoId && (
            <div className="mt-3 border-t border-border pt-3">
              <ControlButton
                testid="cricket-undo"
                label="Undo the last entry"
                confirm="Tap again to undo"
                onClick={() => run((m) => undoLastCricket(m, undoId, user!))}
              />
            </div>
          )}
        </div>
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
                confirm="Tap again to start"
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
                confirm="Tap again to close"
                onClick={() => run((m) => closeCricketMatch(m, user!))}
              />
            </>
          )}
        </div>
      )}

      <CricketMatchDetail match={match} />
    </section>
  );
}
