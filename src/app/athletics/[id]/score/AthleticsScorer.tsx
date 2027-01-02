"use client";

import { ErrorNote, StatusPill } from "@/components/Bits";
import { Glyph } from "@/components/Glyph";
import { use, useState } from "react";
import { ResultTable } from "@/components/athletics/ResultTable";
import { MatchMissing } from "@/components/match/MatchMissing";
import { MatchTabs, TabEmpty, TabSection } from "@/components/match/MatchTabs";
import { InfoTab } from "@/components/match/InfoTab";
import { OfficialsEditor } from "@/components/match/OfficialsEditor";
import { ControlButton, NextStep } from "@/components/scorer/Controls";
import { athleticsState, ATTEMPTS_BEFORE_CUT, barStatus, nextAttempt, qualifiers } from "@/lib/athletics/engine";
import { ClosedItself, ReopenMatch } from "@/components/scorer/Settle";
import { CombinedPanel } from "@/components/athletics/CombinedPanel";
import { AthleteEntry, HouseInput } from "@/components/athletics/Entry";
import {
  addAthlete,
  closeAthleticsEvent,
  hasAthleticsAccess,
  heatPlan,
  makeFinal,
  recordAttempt,
  recordCombined,
  recordHeight,
  recordStatus,
  recordTime,
  removeAthlete,
  reopenAthleticsEvent,
  setAthleteClub,
  setAthleticsOfficials,
  setHeights,
  setJumpOffWinner,
  setLane,
  setRoundWind,
  splitIntoHeats,
  startAthleticsEvent,
  undoLastAthletics,
} from "@/lib/athletics/mutations";
import { lastUndoable } from "@/lib/athletics/engine";
import { describeEvent, formatMark, formatTime, parseMark, parseTime } from "@/lib/athletics/rules";
import type { AthleticsEvent, MarkStatus } from "@/lib/athletics/types";
import { updateAthleticsEvent, useAthleticsEvent, useUser } from "@/lib/store";
import { ScorersPanel, type Change } from "@/components/ScorersPanel";
import { ScreenTop } from "@/components/scorer/ScreenTop";
import { useFinished } from "@/components/useNow";
import { mayReopen } from "@/lib/match/access";

/**
 * Scoring an athletics event.
 *
 * The screen is different for each discipline because the job is different: a race is one time per
 * athlete typed in finishing order; a throw is six boxes filled a round at a time, everyone before
 * anyone takes a second; a high jump is one athlete at one bar saying cleared or failed.
 *
 * Building one screen that covered all three would have meant a screen that suited none of them,
 * so there are three, and the event's own rules decide which the official sees.
 */
/** `viewing` is the public page: what everybody else sees, even for somebody who may score it. */
export function AthleticsScorer({ params, viewing = false }: { params: Promise<{ id: string }>; viewing?: boolean }) {
  const { id } = use(params);
  const event = useAthleticsEvent(id);
  if (event === undefined) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (event === null) return <MatchMissing sport="athletics" />;
  return <Scorer event={event} viewing={viewing} />;
}

function Scorer({ event, viewing }: { event: AthleticsEvent; viewing: boolean }) {
  const user = useUser();
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string | undefined>();
  const [roundId, setRoundId] = useState<string | undefined>();
  const [heightText, setHeightText] = useState("");

  const state = athleticsState(event);
  const { discipline } = event.rules;
  const allowed = !!user && hasAthleticsAccess(event, user);
  const finished = useFinished("athletics", event);
  const canScore = allowed && !viewing;
  const change: Change = (mutation) => updateAthleticsEvent(event.id, mutation);
  // The next race by default; a scorer whose second heat ran first can pick it.
  const round = state.rounds.find((r) => r.round.id === roundId) ?? state.current;
  const plan = heatPlan(event);
  const heats = state.rounds.filter((r) => r.round.kind === "heat");
  const readyForFinal = heats.length > 0 && heats.every((h) => h.complete) && !state.rounds.some((r) => r.round.kind === "final");
  const houses = [...new Set(event.athletes.map((a) => a.club).filter((c): c is string => !!c))];
  // Asked without the jump-off already recorded, so the answer can still be changed.
  const tiedFirst = discipline === "vertical" ? athleticsState({ ...event, jumpOffWinnerId: undefined }).overall.filter((p) => p.place === 1) : [];

  const run = (mutation: (e: AthleticsEvent) => AthleticsEvent) => {
    const message = updateAthleticsEvent(event.id, mutation);
    setError(message);
    if (!message) {
      setText("");
      setPicked(undefined);
    }
    return !message;
  };

  const undoId = lastUndoable(event.marks);
  const up = discipline === "horizontal" && round ? nextAttempt(event, round) : null;
  const bar = discipline === "vertical" && round ? barStatus(event, round) : null;
  const through = qualifiers(event, state);

  const step = (() => {
    if (!canScore || event.status === "closed") return null;
    if (event.status === "scheduled") {
      return event.athletes.length === 0
        ? "Add the athletes, then tap Start event."
        : "Tap Start event when the athletes are on their marks.";
    }
    if (readyForFinal) return "Every heat is finished. Make the final, or close the event to rank everyone on their heat times.";
    if (!round) return "Add a round to record results in.";
    if (discipline === "combined") return "Pick an event, then type each athlete\u2019s mark. The points are worked out for you.";
    if (discipline === "vertical") {
      if (!event.heights?.length) return "Set the heights the bar will go to.";
      if (state.complete) {
        return tiedFirst.length > 1
          ? "Two are level for first. They can share it, or you can record a jump-off."
          : "Everyone is out. Close the event to publish the result.";
      }
      return bar?.heightCm && bar.remaining.length > 0
        ? `Bar at ${formatMark(bar.heightCm)}. Tap an athlete, then cleared, failed or passed.`
        : "Everyone still in has finished at this height. Set the next one.";
    }
    if (discipline === "horizontal") {
      return up
        ? `Attempt ${up.attempt}, ${event.athletes.find((a) => a.id === up.athleteId)?.name}. Enter the distance, or record a foul.`
        : "Every attempt is in. Close the event to publish the result.";
    }
    const left = round.placings.filter((p) => p.mark === "—").length;
    return left > 0
      ? `Type each athlete's time as they cross: ${left} still to record.`
      : "Every time is in. Close the event to publish the result.";
  })();

  const athleteName = (id?: string) => event.athletes.find((a) => a.id === id)?.name ?? "—";

  /** The time, distance or height typed in, read the way an official would write it. */
  const readNumber = () => (discipline === "track" || discipline === "road" || discipline === "relay" ? parseTime(text) : parseMark(text));

  const status = (athleteId: string, s: MarkStatus) =>
    run((e) => recordStatus(e, user!, { roundId: round!.round.id, athleteId, status: s }));

  return (
    <section className="space-y-4 pb-10">
      <ScreenTop sport="Athletics" venue={event.venue} base={`/athletics/${event.id}`} allowed={!!allowed} viewing={viewing} />

      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between text-xs text-muted">
          <span data-testid="athletics-round">{round?.round.name ?? "No round"}</span>
          <StatusPill status={event.status} finished={finished} testid="athletics-status" over="Finished" />
        </div>
        <h2 className="mt-1 text-xl font-bold tracking-tight" data-testid="athletics-name">
          {event.name}
        </h2>
        <p className="mt-1 text-sm font-semibold" data-testid="athletics-state">
          {state.status}
        </p>
        <ClosedItself doc={event} />
        <p className="mt-1 text-xs text-muted">{describeEvent(event.rules)}</p>

        {event.rules.windLegal && round && canScore && event.status === "live" && (
          <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
            <label className="text-xs font-semibold">Wind (m/s)</label>
            <input
              type="number"
              step="0.1"
              key={round.round.id}
              defaultValue={round.round.wind ?? ""}
              data-testid="wind-input"
              onBlur={(e) => {
                const value = Number(e.target.value);
                if (!Number.isNaN(value) && e.target.value !== "") {
                  run((x) => setRoundWind(x, user!, round.round.id, value));
                }
              }}
              className="w-20 rounded-lg border border-border bg-surface px-2 py-1 text-sm tabular-nums"
            />
            <span className="text-[11px] text-muted">
              Over +{event.rules.windLimit.toFixed(1)} the mark stands but cannot be a record.
            </span>
          </div>
        )}

        {canScore && (
          <div className="mt-3 border-t border-border pt-3">
            <OfficialsEditor
              officials={event.officials}
              labels={{ referee: "Referee", assistants: "Judges", tableOfficial: "Starter" }}
              closedLabel="Referee, judges & starter"
              onSave={(o) => run((e) => setAthleticsOfficials(e, user!, o))}
            />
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

      {/* Before the gun: the field, and the heights if there is a bar. */}
      {canScore && event.status === "scheduled" && (
        <div className="rounded-2xl border border-border bg-surface p-4" data-testid="entry-panel">
          <h2 className="font-semibold">Athletes</h2>
          <p className="mt-0.5 text-xs text-muted">
            A bib number is how an official calls an athlete, so one is given if you leave it blank.
          </p>
          <ul className="mt-2 divide-y divide-border">
            {event.athletes.map((a) => (
              <li key={a.id} className="flex items-center gap-2 py-1.5 text-sm" data-testid={`entrant-${a.bib}`}>
                <span className="w-9 shrink-0 tabular-nums text-muted">{a.bib}</span>
                <span className="min-w-0 flex-1 truncate font-medium">{a.name}</span>
                <HouseInput name={a.name} bib={a.bib} value={a.club ?? ""} houses={houses} onSave={(club) => run((e) => setAthleteClub(e, user!, a.id, club))} />
                <button
                  type="button"
                  aria-label={`Remove ${a.name}`}
                  onClick={() => run((e) => removeAthlete(e, user!, a.id))}
                  className="grid h-9 w-8 shrink-0 place-items-center text-muted"
                >
                  <Glyph name="close" className="h-4 w-4" />
                </button>
              </li>
            ))}
            {event.athletes.length === 0 && <li className="py-1.5 text-sm text-muted">Nobody entered yet.</li>}
          </ul>
          <AthleteEntry houses={houses} onAdd={(a) => run((e) => addAthlete(e, user!, a))} />

          {heats.length > 0 ? (
            <p className="mt-3 border-t border-border pt-3 text-xs text-muted" data-testid="heats-set">
              {heats.length} heats drawn: {heats.map((h) => h.round.athleteIds.length).join(", ")} athletes. First {event.rules.qualifyByPlace} in each
              {event.rules.qualifyByTime > 0 ? ` and the next ${event.rules.qualifyByTime} fastest` : ""} go to the final.
            </p>
          ) : (
            plan && (
              <div className="mt-3 border-t border-border pt-3">
                <ControlButton
                  testid="split-heats"
                  label={`Split into ${plan.heats} heats`}
                  hint={`${event.athletes.length} athletes on ${event.rules.lanes} lanes. First ${plan.byPlace} in each heat${plan.byTime > 0 ? ` and the next ${plan.byTime} fastest` : ""} go to the final.`}
                  tone="primary"
                  onClick={() => run((e) => splitIntoHeats(e, user!))}
                />
              </div>
            )
          )}

          {discipline === "vertical" && (
            <div className="mt-3 border-t border-border pt-3">
              <p className="text-xs font-semibold">Heights (cm, in order)</p>
              <div className="mt-1 flex gap-2">
                <input
                  value={heightText}
                  onChange={(e) => setHeightText(e.target.value)}
                  placeholder="150 155 160 165"
                  data-testid="heights-input"
                  className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 py-2 text-sm tabular-nums"
                />
                <button
                  type="button"
                  onClick={() =>
                    run((e) =>
                      setHeights(
                        e,
                        user!,
                        heightText
                          .split(/[\s,]+/)
                          .map((n) => Number(n))
                          .filter((n) => !Number.isNaN(n) && n > 0),
                      ),
                    )
                  }
                  data-testid="save-heights"
                  className="shrink-0 rounded-lg border border-border px-3 py-2 text-sm font-semibold"
                >
                  Set
                </button>
              </div>
              {event.heights && event.heights.length > 0 && (
                <p className="mt-1 text-xs text-muted" data-testid="heights-set">
                  {event.heights.map((h) => formatMark(h)).join(" · ")}
                </p>
              )}
            </div>
          )}

          <ControlButton
            testid="start-event"
            label="Start event"
            tone="primary"
            confirm="start"
            disabled={event.athletes.length === 0}
            onClick={() => run((e) => startAthleticsEvent(e, user!))}
          />
        </div>
      )}

      {/* More than one race: which one is being recorded. */}
      {canScore && event.status === "live" && state.rounds.length > 1 && (
        <div className="flex gap-2 overflow-x-auto" data-testid="round-picker">
          {state.rounds.map((r) => (
            <button
              key={r.round.id}
              type="button"
              aria-pressed={round?.round.id === r.round.id}
              onClick={() => {
                setRoundId(r.round.id);
                setPicked(undefined);
              }}
              data-testid={`pick-round-${r.round.number}`}
              className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${
                round?.round.id === r.round.id ? "opt-on" : "border-border bg-surface"
              }`}
            >
              {r.complete && <Glyph name="check" className="h-3.5 w-3.5" />}
              {r.round.name}
            </button>
          ))}
        </div>
      )}
      {canScore && event.status === "live" && readyForFinal && (
        <div className="rounded-2xl border-2 border-accent bg-surface p-4" data-testid="final-panel">
          <h2 className="font-semibold">Ready for the final</h2>
          <p className="mt-0.5 text-sm text-muted">
            {through.map((q) => `${athleteName(q.athleteId)} (${q.how === "place" ? "Q" : "q"})`).join(", ")}
          </p>
          <p className="mt-1 text-xs text-muted">Q went through on place, q on time. The fastest get the middle lanes.</p>
          <div className="mt-3">
            <ControlButton
              testid="make-final"
              label={`Make the final with ${through.length}`}
              tone="primary"
              onClick={() => {
                if (run((e) => makeFinal(e, user!))) setRoundId(undefined);
              }}
            />
          </div>
        </div>
      )}

      {canScore && event.status === "live" && round && discipline === "combined" && (
        <CombinedPanel
          event={event}
          placings={round.placings}
          onError={setError}
          onSave={(athleteId, key, value) => run((e) => recordCombined(e, user!, { roundId: round.round.id, athleteId, event: key, value }))}
        />
      )}

      {/* A race: one time per athlete. */}
      {canScore && event.status === "live" && round && (discipline === "track" || discipline === "road" || discipline === "relay") && (
        <div className="rounded-2xl border border-border bg-surface p-4" data-testid="time-panel">
          <h2 className="font-semibold">Times</h2>
          <p className="mt-0.5 text-xs text-muted">
            Type it as you would write it: 10.49, or 4:03.22 over a minute.
          </p>
          <ul className="mt-2 space-y-1.5">
            {round.placings.map((p) => (
              <li key={p.athleteId} className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPicked(p.athleteId)}
                  data-testid={`pick-${p.bib}`}
                  className={`min-w-0 flex-1 rounded-lg border px-2.5 py-2 text-left text-sm ${
                    picked === p.athleteId ? "border-accent bg-accent/10" : "border-border"
                  } ${p.mark !== "—" ? "opacity-60" : ""}`}
                >
                  <span className="mr-2 tabular-nums text-muted">{p.bib}</span>
                  <span className="font-medium">{p.name}</span>
                  <span className="float-right tabular-nums">{p.mark}</span>
                </button>
                {/* The lane belongs to the round, not the athlete: the same runner is in a
                    different lane in the final than in their heat. */}
                {event.rules.lanes > 0 && (
                  <span className="shrink-0 text-[10px] font-semibold uppercase text-muted">Ln</span>
                )}
                {event.rules.lanes > 0 && (
                  <input
                    type="number"
                    min={1}
                    max={event.rules.lanes}
                    key={`${round.round.id}-${p.lane ?? ""}`}
                    defaultValue={p.lane ?? ""}
                    aria-label={`Lane for ${p.name}`}
                    data-testid={`lane-${p.bib}`}
                    onBlur={(e) => {
                      const lane = Number(e.target.value);
                      if (e.target.value !== "" && !Number.isNaN(lane)) {
                        run((x) => setLane(x, user!, round.round.id, p.athleteId, lane));
                      }
                    }}
                    className="w-12 shrink-0 rounded-lg border border-border bg-surface px-1.5 py-2 text-center text-sm tabular-nums"
                  />
                )}
              </li>
            ))}
          </ul>
          {picked && (
            <div className="mt-3 border-t border-border pt-3" data-testid="time-entry">
              <p className="text-xs font-semibold">{athleteName(picked)}</p>
              <div className="mt-1 flex gap-2">
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="10.49"
                  inputMode="decimal"
                  data-testid="time-input"
                  className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 py-2 text-sm tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => {
                    const ms = readNumber();
                    if (ms === null) {
                      setError("That is not a time I can read. Try 10.49 or 4:03.22.");
                      return;
                    }
                    run((e) => recordTime(e, user!, { roundId: round.round.id, athleteId: picked, ms }));
                  }}
                  data-testid="save-time"
                  className="shrink-0 rounded-lg bg-accent-fill px-3 py-2 text-sm font-semibold text-white"
                >
                  Record
                </button>
              </div>
              <div className="mt-2 flex gap-2">
                {(["dnf", "dns", "dq"] as MarkStatus[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => status(picked, s)}
                    data-testid={`status-${s}`}
                    className="flex-1 rounded-lg border border-border py-1.5 text-xs font-semibold uppercase"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* A throw or a jump along the ground: the field takes attempt 1, then attempt 2. */}
      {canScore && event.status === "live" && round && discipline === "horizontal" && (
        <div className="rounded-2xl border border-border bg-surface p-4" data-testid="attempt-panel">
          {up ? (
            <>
              <h2 className="font-semibold">
                Attempt {up.attempt}: {athleteName(up.athleteId)}
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                {up.attempt > ATTEMPTS_BEFORE_CUT && round.placings.length > event.rules.cutTo && event.rules.cutTo > 0
                  ? `The best ${event.rules.cutTo} after three attempts, with the leader last.`
                  : "Everyone takes this attempt before anybody takes the next."}
              </p>
              <div className="mt-2 flex gap-2">
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="7.42"
                  inputMode="decimal"
                  data-testid="mark-input"
                  className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 py-2 text-sm tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => {
                    const cm = readNumber();
                    if (cm === null) {
                      setError("That is not a distance I can read. Try 7.42.");
                      return;
                    }
                    run((e) =>
                      recordAttempt(e, user!, {
                        roundId: round.round.id,
                        athleteId: up.athleteId,
                        attempt: up.attempt,
                        cm,
                        result: "mark",
                      }),
                    );
                  }}
                  data-testid="save-mark"
                  className="shrink-0 rounded-lg bg-accent-fill px-3 py-2 text-sm font-semibold text-white"
                >
                  Record
                </button>
              </div>
              <div className="mt-2 flex gap-2">
                {(["foul", "pass"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() =>
                      run((e) =>
                        recordAttempt(e, user!, {
                          roundId: round.round.id,
                          athleteId: up.athleteId,
                          attempt: up.attempt,
                          cm: null,
                          result: r,
                        }),
                      )
                    }
                    data-testid={`attempt-${r}`}
                    className={`flex-1 rounded-lg border py-2 text-sm font-semibold ${
                      r === "foul" ? "border-danger/40 bg-danger/10 text-danger" : "border-border"
                    }`}
                  >
                    {r === "foul" ? "Foul" : "Pass"}
                  </button>
                ))}
              </div>
            </>
          ) : (
            <p className="text-sm text-muted">Every attempt is recorded.</p>
          )}
        </div>
      )}

      {/* A bar: one athlete at one height. */}
      {canScore && event.status === "live" && round && discipline === "vertical" && (
        <div className="rounded-2xl border border-border bg-surface p-4" data-testid="height-panel">
          <h2 className="font-semibold">
            Bar at {bar?.heightCm ? formatMark(bar.heightCm) : "—"}
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            {event.rules.failuresAllowed} failures in a row, at one height or across several, and that athlete is out.
          </p>
          {(bar?.remaining.length ?? 0) === 0 && !state.complete && (
            <NextHeight heights={event.heights ?? []} onSet={(cm) => run((e) => setHeights(e, user!, [...(e.heights ?? []), cm]))} />
          )}
          <ul className="mt-2 space-y-1.5">
            {(bar?.remaining ?? []).map((p) => (
              <li key={p.athleteId} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm">
                  <span className="mr-2 tabular-nums text-muted">{p.bib}</span>
                  <span className="font-medium">{p.name}</span>
                </span>
                {(["clear", "fail", "pass"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    disabled={!bar?.heightCm}
                    onClick={() =>
                      run((e) =>
                        recordHeight(e, user!, {
                          roundId: round.round.id,
                          athleteId: p.athleteId,
                          heightCm: bar!.heightCm!,
                          result: r,
                        }),
                      )
                    }
                    data-testid={`height-${p.bib}-${r}`}
                    className={`h-9 w-9 shrink-0 rounded-lg border text-sm font-bold disabled:opacity-40 ${
                      r === "clear"
                        ? "border-accent/40 bg-accent/10 text-accent"
                        : r === "fail"
                          ? "border-danger/40 bg-danger/10 text-danger"
                          : "border-border text-muted"
                    }`}
                  >
                    <span className="sr-only">{`${p.name} ${r === "clear" ? "cleared it" : r === "fail" ? "failed" : "passes"}`}</span>
                    <span aria-hidden="true">{r === "clear" ? "O" : r === "fail" ? "X" : "–"}</span>
                  </button>
                ))}
              </li>
            ))}
            {state.complete && <li className="text-sm text-muted">Everyone is out.</li>}
          </ul>
        </div>
      )}

      {canScore && event.status !== "scheduled" && discipline === "vertical" && state.complete && tiedFirst.length > 1 && (
        <div className="rounded-2xl border-2 border-accent bg-surface p-4" data-testid="jump-off">
          <h2 className="font-semibold">Level for first on {tiedFirst[0].mark}</h2>
          <p className="mt-0.5 text-xs text-muted">They can share it, or hold a jump-off. If there was one, tap who won it.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={!event.jumpOffWinnerId}
              onClick={() => run((e) => setJumpOffWinner(e, user!, null))}
              data-testid="share-first"
              className={`rounded-xl border px-3 py-2.5 text-sm font-semibold ${!event.jumpOffWinnerId ? "opt-on" : "border-border"}`}
            >
              Share first place
            </button>
            {tiedFirst.map((p) => (
              <button
                key={p.athleteId}
                type="button"
                aria-pressed={event.jumpOffWinnerId === p.athleteId}
                onClick={() => run((e) => setJumpOffWinner(e, user!, p.athleteId))}
                data-testid={`jump-off-${p.bib}`}
                className={`rounded-xl border px-3 py-2.5 text-sm font-semibold ${event.jumpOffWinnerId === p.athleteId ? "opt-on" : "border-border"}`}
              >
                {p.name} won it
              </button>
            ))}
          </div>
        </div>
      )}

      {canScore && event.status === "live" && (
        <details className="rounded-2xl border border-border bg-surface p-4" data-testid="late-entry">
          <summary className="cursor-pointer text-sm font-semibold">Somebody arrived late?</summary>
          <AthleteEntry houses={houses} onAdd={(a) => run((e) => addAthlete(e, user!, a))} />
        </details>
      )}

      {canScore && event.status === "closed" && mayReopen(event, user) && <ReopenMatch itself={event.autoClosed} onReopen={() => run((e) => reopenAthleticsEvent(e, user!))} />}

      {canScore && event.status === "live" && (
        <div className="space-y-2">
          {undoId && (
            <ControlButton
              testid="athletics-undo"
              label="Undo the last entry"
              confirm="undo"
              onClick={() => run((e) => undoLastAthletics(e, undoId, user!))}
            />
          )}
          <ControlButton
            testid="close-event"
            label="Close the event"
            hint="Publishes the result. Once it is complete and left alone, it closes by itself after an hour."
            confirm="close"
            onClick={() => run((e) => closeAthleticsEvent(e, user!))}
          />
        </div>
      )}

      {allowed && !viewing && user && (
        <details className="rounded-2xl border border-border bg-surface p-4" data-testid="who-can-score">
          <summary className="cursor-pointer text-sm font-semibold">Who can score this</summary>
          <div className="mt-2">
            <ScorersPanel bare match={event} user={user} collection="athletics" change={change} />
          </div>
        </details>
      )}

      <MatchTabs
        key={event.status}
        initial={event.status === "scheduled" ? "info" : "result"}
        tabs={[
          {
            key: "result",
            label: "Result",
            content: (
              <ResultTable
                placings={state.overall}
                discipline={discipline}
                attempts={event.rules.attempts}
                heights={event.heights}
                caption={state.rounds.length > 1 ? "Overall" : undefined}
              />
            ),
          },
          ...(state.rounds.length > 1
            ? [
                {
                  key: "rounds",
                  label: "Rounds",
                  content: (
                    <div className="space-y-4" data-testid="rounds-tab">
                      {state.rounds.map((r) => (
                        <TabSection key={r.round.id} title={r.round.name}>
                          <ResultTable
                            placings={r.placings}
                            discipline={discipline}
                            attempts={event.rules.attempts}
                            heights={event.heights}
                            testid={`round-${r.round.number}`}
                          />
                        </TabSection>
                      ))}
                      {through.length > 0 && (
                        <p className="text-xs text-muted" data-testid="qualifiers">
                          Through to the next round:{" "}
                          {through
                            .map((q) => `${athleteName(q.athleteId)} (${q.how === "place" ? "Q" : "q"})`)
                            .join(", ")}
                          . A capital Q is a place, a small q a time.
                        </p>
                      )}
                    </div>
                  ),
                },
              ]
            : []),
          {
            key: "field",
            label: "Field",
            content:
              event.athletes.length === 0 ? (
                <TabEmpty>Nobody has entered yet.</TabEmpty>
              ) : (
                <ul className="space-y-1" data-testid="field-tab">
                  {event.athletes.map((a) => (
                    <li
                      key={a.id}
                      className="flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm"
                    >
                      <span className="w-9 shrink-0 tabular-nums text-muted">{a.bib}</span>
                      <span className="min-w-0 flex-1 truncate font-medium">{a.name}</span>
                      {canScore ? (
                        <HouseInput name={a.name} bib={a.bib} value={a.club ?? ""} houses={houses} onSave={(club) => run((e) => setAthleteClub(e, user!, a.id, club))} />
                      ) : (
                        a.club && <span className="shrink-0 text-xs text-muted">{a.club}</span>
                      )}
                    </li>
                  ))}
                </ul>
              ),
          },
          {
            key: "info",
            label: "Info",
            content: (
              <InfoTab
                sport="Athletics"
                status={event.status}
                venue={event.venue}
                schedule={event.schedule}
                officials={event.officials}
                officialLabels={{ referee: "Referee", assistants: "Judges", tableOfficial: "Starter" }}
                toss={null}
                format={describeEvent(event.rules)}
                extra={[
                  { label: "Event", value: event.name },
                  { label: "Field", value: `${event.athletes.length} entered` },
                  ...(event.rules.windLegal && round?.round.wind !== undefined
                    ? [{ label: "Wind", value: `${round.round.wind.toFixed(1)} m/s` }]
                    : []),
                ]}
                matchId={event.id}
              />
            ),
          },
        ]}
      />
    </section>
  );
}

/** The winning mark, for a card. */
export const winningMark = (event: AthleticsEvent) =>
  athleticsState(event).overall.find((p) => p.place === 1)?.mark ?? "—";

export { formatTime };

/** The next bar, offered at the step the last two heights were apart. */
function NextHeight({ heights, onSet }: { heights: number[]; onSet: (cm: number) => boolean }) {
  const last = heights.at(-1);
  const gap = heights.length > 1 ? heights[heights.length - 1] - heights[heights.length - 2] : 5;
  const [text, setText] = useState("");
  const value = text || (last ? String(last + gap) : "");
  return (
    <form
      className="mt-3 flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        // Typed the way it is called out: 155, or 1.55.
        const n = Number(value);
        if (onSet(Math.round(n > 0 && n < 10 ? n * 100 : n))) setText("");
      }}
    >
      <label className="min-w-0 flex-1">
        <span className="text-xs font-semibold">{last ? "Raise the bar to (cm)" : "First height (cm)"}</span>
        <input value={value} onChange={(e) => setText(e.target.value)} inputMode="decimal" placeholder="150" data-testid="next-height" className="mt-1 tabular-nums" />
      </label>
      <button type="submit" data-testid="set-next-height" className="btn-grad shrink-0 rounded-lg px-4 py-2.5 text-sm font-semibold">
        Set
      </button>
    </form>
  );
}
