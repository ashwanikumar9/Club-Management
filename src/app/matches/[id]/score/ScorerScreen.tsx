"use client";

import { BackLabel } from "@/components/Bits";
import { Glyph } from "@/components/Glyph";
import Link from "next/link";
import { use, useState } from "react";
import { CommentaryFeed, MatchGate, Scoreboard, matchSubtitle, sideFill, useMatchView } from "@/components/match-ui";
import { OfficialsEditor } from "@/components/match/OfficialsEditor";
import { JerseyPicker } from "@/components/players/JerseyPicker";
import { RallyMatchDetail } from "@/components/rally/MatchDetail";
import { NextStep } from "@/components/scorer/Controls";
import { SquadNumbersPanel } from "@/components/players/SquadNumbers";
import { Sheet } from "@/components/Sheet";
import { describePoint } from "@/lib/rally/commentary";
import { decidingTossDue, intervalDue, other, type MatchState } from "@/lib/rally/engine";
import { OutcomePicker } from "@/components/OutcomePicker";
import { MatchSummary } from "@/components/cards/MatchSummary";
import { TossPanel } from "@/components/TossPanel";
import { RulesFields } from "@/components/RulesFields";
import { ScorersPanel, type Change } from "@/components/ScorersPanel";
import { ReopenMatch } from "@/components/scorer/Settle";
import { TakeoverCard, TakeoverPrompt, useTakeoverSettler } from "@/components/Takeover";
import {
  addPoint,
  changeRules,
  closeMatch,
  hasScoringAccess,
  isOrganiser,
  setDecidingToss,
  setLatestPointDetail,
  startMatch,
  undoLast,
  updateSettings,
  setMatchOfficials,
  setPlayerJersey,
  reopenMatch,
} from "@/lib/rally/mutations";
import { describeRules } from "@/lib/rally/rules";
import { SPORTS } from "@/lib/rally/sports";
import type { ActionCredit, Match, RallyRules, SideKey } from "@/lib/rally/types";
import { useMe } from "@/lib/directory";
import { mayReopen } from "@/lib/match/access";
import { updateMatch, useUser } from "@/lib/store";

type Pending = { eventId: string; side: SideKey; step: "how" | "who"; credit: ActionCredit };

export function ScorerScreen({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { match, state, commentary } = useMatchView(id);
  return (
    <MatchGate match={match}>
      {(m) => <Scorer match={m} state={state!} commentary={commentary} />}
    </MatchGate>
  );
}

function Scorer({
  match,
  state,
  commentary,
}: {
  match: Match;
  state: MatchState;
  commentary: ReturnType<typeof useMatchView>["commentary"];
}) {
  const user = useUser();
  const me = useMe();
  const by = user ?? "";
  const organiser = isOrganiser(match, user);
  const inControl = !!user && match.activeScorer === user;
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmClose, setConfirmClose] = useState(false);
  const sport = SPORTS[match.sport];
  const change: Change = (mutation) => updateMatch(match.id, mutation);
  useTakeoverSettler(match, change);

  const enabledActions = match.actions.filter((a) => a.enabled);
  const canAskHow = match.settings.askHow && enabledActions.length > 0;
  const canAskWho = match.settings.askWho && match.format !== "singles";
  const lastPoint = state.points.at(-1);

  function run(mutation: (m: Match) => Match) {
    setError(updateMatch(match.id, mutation));
  }

  function score(side: SideKey) {
    let eventId = null as string | null;
    const err = updateMatch(match.id, (m) => {
      const result = addPoint(m, side, by);
      eventId = result.event.id;
      return result.match;
    });
    setError(err);
    if (err || !eventId) return;
    navigator.vibrate?.(15);
    if (canAskHow) setPending({ eventId, side, step: "how", credit: "winner" });
    else if (canAskWho && match.sides[side].players.length > 0) setPending({ eventId, side, step: "who", credit: "winner" });
  }

  function chooseAction(actionKey: string, credit: ActionCredit) {
    if (!pending) return;
    const err = updateMatch(match.id, (m) => setLatestPointDetail(m, by, pending.eventId, { actionKey }));
    if (err) {
      setError(err);
      setPending(null);
      return;
    }
    const whoSide = credit === "error" ? other(pending.side) : pending.side;
    if (canAskWho && match.sides[whoSide].players.length > 0) setPending({ ...pending, step: "who", credit });
    else setPending(null);
  }

  function choosePlayer(actorId: string) {
    if (!pending) return;
    setError(updateMatch(match.id, (m) => setLatestPointDetail(m, by, pending.eventId, { actorId })));
    setPending(null);
  }

  if (!user || !hasScoringAccess(match, user)) {
    return (
      <div className="space-y-4">
        <Header match={match} />
        <Scoreboard match={match} state={state} />
        <div className="rounded-2xl border border-border bg-surface p-4 text-sm">
          <p className="font-semibold">{user ? "You don't have scoring access" : "Sign in to score"}</p>
          <p className="mt-1 text-muted">
            {user
              ? `Ask the organiser or a scorer of this match to add you. Your username is @${me?.username ?? "…"}.`
              : "Sign in (top right) with the mobile number or email you were added with."}
          </p>
        </div>
      </div>
    );
  }

  if (match.status === "scheduled") {
    return (
      <div className="space-y-4">
        <Header match={match} />
        <Scoreboard match={match} state={state} />

        <OfficialsEditor
          officials={match.officials}
          labels={{ referee: "Umpire", assistants: "Line umpires", tableOfficial: "Scorer at the table" }}
          onSave={(o) => setError(updateMatch(match.id, (m) => setMatchOfficials(m, by, o)))}
        />

        <SquadNumbersPanel
          sides={(["A", "B"] as SideKey[]).map((key) => ({
            key,
            name: match.sides[key].name,
            players: match.sides[key].players,
          }))}
          onAssign={(sideKey, playerId, jersey) =>
            setError(updateMatch(match.id, (m) => setPlayerJersey(m, by, sideKey as SideKey, playerId, jersey)))
          }
        />
        <RulesPanel match={match} state={state} by={by} />
        <TossPanel match={match} by={by} />
        {error && <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
        <button
          type="button"
          onClick={() => run((m) => startMatch(m, by))}
          className="w-full rounded-2xl bg-accent-fill py-5 text-lg font-bold text-white"
        >
          Start match
        </button>
        <p className="-mt-2 text-center text-xs text-muted">You will be the scorer. Anyone below can take over later.</p>
        <button type="button" onClick={() => setConfirmClose(true)} className="w-full text-sm text-muted underline">
          Record a walkover or no result instead
        </button>

        <RallyMatchDetail match={match} />
        {confirmClose && (
          <Sheet title="Match not played" onClose={() => setConfirmClose(false)}>
            <OutcomePicker
              match={match}
              kinds={["walkover"]}
              confirmLabel="Record result"
              onCancel={() => setConfirmClose(false)}
              onConfirm={(outcome) => {
                run((m) => closeMatch(m, by, outcome));
                setConfirmClose(false);
              }}
            />
          </Sheet>
        )}
        <SettingsBar match={match} by={by} />
        <ScorersPanel match={match} user={user} collection="matches" change={change} />
      </div>
    );
  }

  if (match.status === "closed") {
    return (
      <div className="space-y-4">
        <Header match={match} />
        <MatchSummary match={match} state={state} />
        <div className="rounded-2xl border border-border bg-surface p-4 text-sm">
          <p className="font-semibold">This match is closed.</p>
          {organiser ? (
            <p className="mt-1 text-muted">As organiser you can correct points or re-open the match.</p>
          ) : (
            <p className="mt-1 text-muted">
              {match.autoClosed ? "If play has started again, you can carry on." : "Scores can no longer be changed by scorers. Ask the organiser for corrections."}
            </p>
          )}
          {organiser && (
            <Link href={`/matches/${match.id}/edit`} className="btn-grad mt-3 inline-block rounded-lg px-4 py-2 font-semibold">
              Edit points
            </Link>
          )}
        </div>
        {match.autoClosed && mayReopen(match, user) && <ReopenMatch itself onReopen={() => run((m) => reopenMatch(m, by))} />}
        <CommentaryFeed match={match} lines={commentary} />
      </div>
    );
  }

  if (!inControl) {
    return (
      <div className="space-y-4 pb-6">
        <Header match={match} />
        <Scoreboard match={match} state={state} compact />
        <TakeoverCard match={match} user={user} change={change} />
        <ScorersPanel match={match} user={user} collection="matches" change={change} />
        <section>
          <h2 className="mb-2 mt-4 text-sm font-semibold uppercase tracking-wide text-muted">Commentary</h2>
          <CommentaryFeed match={match} lines={commentary} limit={12} />
        </section>
      </div>
    );
  }

  const interval = intervalDue(match, state);
  const tossDue = decidingTossDue(match, state);
  // Said plainly, so a volunteer handed the phone mid-match knows what the screen wants next.
  const rallyNextStep = tossDue
    ? "Record who serves the deciding set and which side starts on the left."
    : state.winner
      ? "Undo if the last point was a mistake, otherwise close the match to confirm the result."
      : pending
        ? "Add the detail if you know it, or skip — the point is already counted either way."
        : "Tap the side that won the point. The buttons follow the court, so the left button is the side on your left.";
  const pendingSide = pending ? (pending.step === "who" && pending.credit === "error" ? other(pending.side) : pending.side) : null;

  return (
    <div className="space-y-3 pb-6">
      <Header match={match} />
      <Scoreboard match={match} state={state} compact />
      <RulesPanel match={match} state={state} by={by} />

      {rallyNextStep && <NextStep>{rallyNextStep}</NextStep>}

      {error && (
        <button type="button" onClick={() => setError(null)} className="w-full rounded-lg bg-danger/10 px-3 py-2 text-left text-sm text-danger">
          {error} <Glyph name="close" className="float-right h-4 w-4" />
        </button>
      )}

      {lastPoint?.endsChanged && !state.winner && (
        <p className="rounded-xl bg-live/10 px-4 py-2 text-center text-sm font-semibold text-live">
          ⇄ Change of ends. The buttons have swapped to match the court.
        </p>
      )}
      {interval && (
        <p className="rounded-xl bg-surface-2 px-4 py-2 text-center text-sm">
          <Glyph name="clock" className="mr-1 inline h-4 w-4" />
          {interval.between ? `Interval between ${sport.setLabel.toLowerCase()}s` : "Interval"}: up to {formatSeconds(interval.seconds)}
        </p>
      )}
      {match.toss && !state.winner && state.points.length === 0 && (
        <p className="text-center text-xs text-muted">{match.sides[match.toss.firstServer].name} serves first</p>
      )}
      {tossDue ? (
        <DecidingToss match={match} state={state} onConfirm={(server, left) => run((m) => setDecidingToss(m, by, server, left))} />
      ) : state.winner ? (
        <div className="rounded-2xl border-2 border-accent bg-accent/10 p-4 text-center">
          <p className="font-bold">{match.sides[state.winner].name} wins the match</p>
          <p className="text-sm text-muted">Undo if the last point was a mistake, otherwise close the match to confirm the result. Left alone, it closes by itself after an hour.</p>
          <button type="button" onClick={() => setConfirmClose(true)} className="mt-3 w-full rounded-xl bg-accent-fill py-3 font-bold text-white">
            Close match
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {/* With a toss, buttons follow the court: the side on the scorer's left is the left button. */}
          {(match.toss ? [state.left, other(state.left)] : (["A", "B"] as const)).map((side) => (
            <button
              key={side}
              type="button"
              onClick={() => score(side)}
              className={`flex h-40 flex-col items-center justify-center rounded-2xl text-white shadow-sm active:scale-[0.98] sm:h-48 ${sideFill[side]}`}
            >
              <span className="text-5xl font-black">+1</span>
              <span className="mt-2 max-w-full truncate px-2 text-sm font-semibold opacity-90">{match.sides[side].name}</span>
            </button>
          ))}
        </div>
      )}

      <button
        type="button"
        disabled={!lastPoint}
        onClick={() => lastPoint && run((m) => undoLast(m, lastPoint.event.id, by))}
        className="flex w-full items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-left disabled:opacity-40"
      >
        <span className="text-xl" aria-hidden>
          <Glyph name="undo" className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">Undo</span>
          <span className="block truncate text-xs text-muted">
            {lastPoint
              ? `${describePoint(match, lastPoint.event)} · ${lastPoint.score.A}–${lastPoint.score.B}`
              : "Nothing to undo yet"}
          </span>
        </span>
      </button>

      <SettingsBar match={match} by={by} />

      <ScorersPanel match={match} user={user} collection="matches" change={change} />
      <TakeoverPrompt match={match} user={user} change={change} />

      <RallyMatchDetail match={match} />

      {!state.winner && (
        <button
          type="button"
          onClick={() => setConfirmClose(true)}
          className="w-full rounded-xl border border-border py-3 text-sm font-medium text-muted"
        >
          Close match early…
        </button>
      )}

      {pending && pendingSide && (
        <Sheet
          title={
            pending.step === "how"
              ? `Point to ${match.sides[pending.side].name}: how?`
              : pending.credit === "error"
                ? `Who made the error? (${match.sides[pendingSide].name})`
                : `Who scored? (${match.sides[pendingSide].name})`
          }
          onClose={() => setPending(null)}
        >
          {pending.step === "how" ? (
            <div className="space-y-3">
              {(["winner", "error"] as const).map((credit) => {
                const list = enabledActions.filter((a) => a.credit === credit);
                if (list.length === 0) return null;
                return (
                  <div key={credit}>
                    <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted">
                      {credit === "winner" ? `Winning shot by ${match.sides[pending.side].name}` : `Error by ${match.sides[other(pending.side)].name}`}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {list.map((a) => (
                        <button
                          key={a.key}
                          type="button"
                          onClick={() => chooseAction(a.key, a.credit)}
                          className="rounded-xl border border-border bg-surface-2 px-3 py-3 text-left text-sm font-medium"
                        >
                          {a.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <JerseyPicker
              players={match.sides[pendingSide].players}
              onPick={(id) => id && choosePlayer(id)}
              testid="who-picker"
              side={pendingSide === "A" ? "a" : "b"}
              label="Who"
            />
          )}
          <button type="button" onClick={() => setPending(null)} className="btn-grad mt-4 w-full rounded-xl py-3 font-semibold">
            Skip · keep as plain point
          </button>
          <p className="mt-2 text-center text-xs text-muted">The point is already counted. This only adds detail for commentary.</p>
        </Sheet>
      )}

      {confirmClose && (
        <Sheet title={state.winner ? "Close match?" : "How did the match end?"} onClose={() => setConfirmClose(false)}>
          {state.winner ? (
            <>
              <p className="text-sm">
                Final result: {match.sides[state.winner].name} wins {state.setsWon[state.winner]}–{state.setsWon[other(state.winner)]}.
              </p>
              <p className="mt-2 text-sm text-muted">After closing, undo is turned off and only the organiser can edit the score.</p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setConfirmClose(false)} className="rounded-xl border border-border py-3 font-medium">
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    run((m) => closeMatch(m, by));
                    setConfirmClose(false);
                  }}
                  className="rounded-xl bg-accent-fill py-3 font-bold text-white"
                >
                  Close match
                </button>
              </div>
            </>
          ) : (
            <>
              <p className="mb-3 text-sm text-muted">
                The match isn&rsquo;t finished ({sport.setLabel.toLowerCase()}s {state.setsWon.A}–{state.setsWon.B}). The score so far is kept.
                The organiser can change this later.
              </p>
              <OutcomePicker
                match={match}
                kinds={state.points.length > 0 ? ["retired"] : ["retired", "walkover"]}
                confirmLabel="Close match"
                onCancel={() => setConfirmClose(false)}
                onConfirm={(outcome) => {
                  run((m) => closeMatch(m, by, outcome));
                  setConfirmClose(false);
                }}
              />
            </>
          )}
        </Sheet>
      )}
    </div>
  );
}

/**
 * Rules in force, editable by the scorer: before the start (e.g. local format or weather) and at any
 * time during the match. Live changes apply from the current set onwards.
 */
function RulesPanel({ match, state, by }: { match: Match; state: MatchState; by: string }) {
  const [draft, setDraft] = useState<RallyRules | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sport = SPORTS[match.sport];
  const label = sport.setLabel;
  const live = match.status === "live";
  const current = state.currentSet + 1;

  function save() {
    if (!draft) return;
    const err = updateMatch(match.id, (m) => changeRules(m, draft, by));
    setError(err);
    if (!err) setDraft(null);
  }

  return (
    <>
      <div
        className={`flex items-center gap-3 rounded-xl border border-border bg-surface px-4 ${live ? "py-2" : "py-3"}`}
      >
        <div className="min-w-0 flex-1">
          {!live && <p className="text-sm font-semibold">Match rules</p>}
          <p className="text-xs text-muted">{describeRules(state.rules, label)}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setError(null);
            setDraft({ ...state.rules });
          }}
          className="shrink-0 rounded-lg border border-border px-3 py-1.5 text-sm font-medium"
        >
          {live ? "Change" : "Edit rules"}
        </button>
      </div>
      {draft && (
        <Sheet title={live ? "Change rules during the match" : "Match rules"} onClose={() => setDraft(null)}>
          <p className="mb-3 text-sm text-muted">
            {live
              ? `New rules apply to ${label.toLowerCase()} ${current} (in progress) and every later ${label.toLowerCase()}. Finished ${label.toLowerCase()}s keep their scores.`
              : "Set the rules for this match, e.g. a local points format or shorter games because of the weather. You can still change them during the match."}
          </p>
          <RulesFields rules={draft} setLabel={label} onChange={setDraft} sport={match.sport} />
          {error && <p className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
          <div className="mt-4 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => setDraft(null)} className="rounded-xl border border-border py-3 font-medium">
              Cancel
            </button>
            <button type="button" onClick={save} className="btn-grad rounded-xl py-3 font-bold">
              Save rules
            </button>
          </div>
        </Sheet>
      )}
    </>
  );
}

function Header({ match }: { match: Match }) {
  return (
    <>
      {match.tie && (
        <Link href={`/ties/${match.tie.id}`} className="-mb-2 block text-sm font-medium text-side-a">
          <BackLabel>Team tie · {match.tie.teams.A} vs {match.tie.teams.B}</BackLabel>
        </Link>
      )}
    <div className="flex items-center justify-between gap-3">
      <p className="min-w-0 truncate text-sm text-muted">{matchSubtitle(match)}</p>
      <Link href={`/matches/${match.id}`} className="inline-flex shrink-0 items-center gap-1 text-sm font-medium text-side-a">
        Public view
        <Glyph name="chevron" className="h-3.5 w-3.5" />
      </Link>
    </div>
    </>
  );
}

function SettingsBar({ match, by }: { match: Match; by: string }) {
  const toggle = (key: "askHow" | "askWho") =>
    updateMatch(match.id, (m) => updateSettings(m, by, { [key]: !m.settings[key] }));
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted">Ask after each point:</span>
      <button
        type="button"
        aria-pressed={match.settings.askHow}
        onClick={() => toggle("askHow")}
        className={`rounded-full border px-3 py-1 ${match.settings.askHow ? "opt-on font-semibold" : "border-border text-muted"}`}
      >
        How {match.settings.askHow ? "on" : "off"}
      </button>
      {match.format !== "singles" && (
        <button
          type="button"
          aria-pressed={match.settings.askWho}
          onClick={() => toggle("askWho")}
          className={`rounded-full border px-3 py-1 ${match.settings.askWho ? "opt-on font-semibold" : "border-border text-muted"}`}
        >
          Who {match.settings.askWho ? "on" : "off"}
        </button>
      )}
      <Link href={`/matches/${match.id}/settings`} className="ml-auto font-medium text-side-a">
        Shot types
      </Link>
    </div>
  );
}

function formatSeconds(seconds: number) {
  return seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds} s`;
}

/** New toss before the deciding set (volleyball): the scorer records who serves and which side starts on the left. */
function DecidingToss({
  match,
  state,
  onConfirm,
}: {
  match: Match;
  state: MatchState;
  onConfirm: (server: SideKey, left: SideKey) => void;
}) {
  const [server, setServer] = useState<SideKey>(state.server ?? "A");
  const [left, setLeft] = useState<SideKey>(state.left);
  const choice = (value: SideKey, current: SideKey, set: (s: SideKey) => void) => (
    <button
      key={value}
      type="button"
      onClick={() => set(value)}
      className={`truncate rounded-lg border px-2 py-2 text-sm ${current === value ? "opt-on font-semibold" : "border-border bg-surface"}`}
    >
      {match.sides[value].name}
    </button>
  );
  return (
    <div className="space-y-3 rounded-2xl border-2 border-accent bg-accent/10 p-4">
      <div>
        <p className="font-bold">New toss for the deciding set</p>
        <p className="text-sm text-muted">The rules call for a fresh toss before the deciding set. Record the result to continue.</p>
      </div>
      <div>
        <p className="mb-1 text-sm font-medium">Serves first</p>
        <div className="grid grid-cols-2 gap-2">{(["A", "B"] as const).map((s) => choice(s, server, setServer))}</div>
      </div>
      <div>
        <p className="mb-1 text-sm font-medium">On your left</p>
        <div className="grid grid-cols-2 gap-2">{(["A", "B"] as const).map((s) => choice(s, left, setLeft))}</div>
      </div>
      <button type="button" onClick={() => onConfirm(server, left)} className="w-full rounded-xl bg-accent-fill py-3 font-bold text-white">
        Start the deciding set
      </button>
    </div>
  );
}
