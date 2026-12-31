"use client";

import Link from "next/link";
import { use, useState } from "react";
import { ResultTable } from "@/components/athletics/ResultTable";
import { MatchMissing } from "@/components/match/MatchMissing";
import { MatchTabs, TabEmpty, TabSection } from "@/components/match/MatchTabs";
import { InfoTab } from "@/components/match/InfoTab";
import { OfficialsEditor } from "@/components/match/OfficialsEditor";
import { ControlButton, NextStep } from "@/components/scorer/Controls";
import { athleticsState, barStatus, nextAttempt, qualifiers } from "@/lib/athletics/engine";
import {
  addAthlete,
  closeAthleticsEvent,
  hasAthleticsAccess,
  recordAttempt,
  recordHeight,
  recordStatus,
  recordTime,
  setAthleticsOfficials,
  setHeights,
  setLane,
  setRoundWind,
  startAthleticsEvent,
  undoLastAthletics,
} from "@/lib/athletics/mutations";
import { lastUndoable } from "@/lib/athletics/engine";
import { describeEvent, formatMark, formatTime, parseMark, parseTime } from "@/lib/athletics/rules";
import type { AthleticsEvent, MarkStatus } from "@/lib/athletics/types";
import { updateAthleticsEvent, useAthleticsEvent, useUser } from "@/lib/store";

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
export function AthleticsScorer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const event = useAthleticsEvent(id);
  if (event === undefined) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (event === null) return <MatchMissing sport="athletics" />;
  return <Scorer event={event} />;
}

function Scorer({ event }: { event: AthleticsEvent }) {
  const user = useUser();
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string | undefined>();
  const [newName, setNewName] = useState("");
  const [newBib, setNewBib] = useState("");
  const [heightText, setHeightText] = useState("");

  const state = athleticsState(event);
  const canScore = !!user && hasAthleticsAccess(event, user);
  const round = state.current;
  const { discipline } = event.rules;

  const run = (mutation: (e: AthleticsEvent) => AthleticsEvent) => {
    const message = updateAthleticsEvent(event.id, mutation);
    setError(message);
    if (!message) {
      setText("");
      setPicked(undefined);
      setNewName("");
      setNewBib("");
    }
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
    if (!round) return "Add a round to record results in.";
    if (discipline === "vertical") {
      if (!event.heights?.length) return "Set the heights the bar will go to.";
      return bar?.heightCm
        ? `Bar at ${formatMark(bar.heightCm)}. Tap an athlete, then cleared, failed or passed.`
        : "Every athlete has finished at the heights set. Add another height or close the event.";
    }
    if (discipline === "horizontal") {
      return up
        ? `Attempt ${up.attempt} — ${event.athletes.find((a) => a.id === up.athleteId)?.name}. Enter the distance, or record a foul.`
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
      <div className="flex items-baseline justify-between">
        <h1 className="text-sm text-muted">Athletics{event.venue ? ` · ${event.venue}` : ""}</h1>
        {canScore && (
          <Link href={`/athletics/${event.id}`} className="text-sm font-medium text-side-a">
            Public view →
          </Link>
        )}
      </div>

      <div className="rounded-2xl border border-border bg-surface p-4">
        <div className="flex items-center justify-between text-xs text-muted">
          <span data-testid="athletics-round">{round?.round.name ?? "No round"}</span>
          <span data-testid="athletics-status">
            {event.status === "live" ? "● Live" : event.status === "closed" ? "Final" : "Not started"}
          </span>
        </div>
        <h2 className="mt-1 text-xl font-bold tracking-tight" data-testid="athletics-name">
          {event.name}
        </h2>
        <p className="mt-1 text-sm font-semibold" data-testid="athletics-state">
          {state.status}
        </p>
        <p className="mt-1 text-xs text-muted">{describeEvent(event.rules)}</p>

        {event.rules.windLegal && round && canScore && event.status === "live" && (
          <div className="mt-3 flex items-center gap-2 border-t border-border pt-3">
            <label className="text-xs font-semibold">Wind (m/s)</label>
            <input
              type="number"
              step="0.1"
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
      {error && <p className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      {!canScore && (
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
          <ul className="mt-2 space-y-1">
            {event.athletes.map((a) => (
              <li key={a.id} className="flex items-baseline gap-2 text-sm" data-testid={`entrant-${a.bib}`}>
                <span className="w-9 shrink-0 tabular-nums text-muted">{a.bib}</span>
                <span className="font-medium">{a.name}</span>
                {a.club && <span className="text-xs text-muted">{a.club}</span>}
              </li>
            ))}
            {event.athletes.length === 0 && <li className="text-sm text-muted">Nobody entered yet.</li>}
          </ul>
          <div className="mt-3 flex gap-2">
            <input
              value={newBib}
              onChange={(e) => setNewBib(e.target.value)}
              placeholder="Bib"
              data-testid="new-bib"
              className="w-16 rounded-lg border border-border bg-surface px-2 py-2 text-sm tabular-nums"
            />
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Name"
              data-testid="new-athlete"
              className="min-w-0 flex-1 rounded-lg border border-border bg-surface px-2 py-2 text-sm"
            />
            <button
              type="button"
              onClick={() => run((e) => addAthlete(e, user!, { name: newName, bib: newBib }))}
              data-testid="add-athlete"
              className="shrink-0 rounded-lg border border-border px-3 py-2 text-sm font-semibold"
            >
              Add
            </button>
          </div>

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
            confirm="Tap again to start"
            disabled={event.athletes.length === 0}
            onClick={() => run((e) => startAthleticsEvent(e, user!))}
          />
        </div>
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
                  className="shrink-0 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white"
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
                Attempt {up.attempt} — {athleteName(up.athleteId)}
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Everyone takes this attempt before anybody takes the next, which is how the event is run.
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
                  className="shrink-0 rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white"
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
                      r === "foul" ? "border-red-300 bg-red-50 text-red-700" : "border-border"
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
            Three failures at a height and that athlete is out, so each attempt is recorded, not just the best.
          </p>
          {!event.heights?.length && (
            <p className="mt-2 text-sm text-muted">Set the heights first, on the entry screen.</p>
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
                          ? "border-red-300 bg-red-50 text-red-700"
                          : "border-border text-muted"
                    }`}
                  >
                    {r === "clear" ? "O" : r === "fail" ? "X" : "–"}
                  </button>
                ))}
              </li>
            ))}
            {bar && bar.remaining.length === 0 && (
              <li className="text-sm text-muted">Every athlete has finished.</li>
            )}
          </ul>
        </div>
      )}

      {canScore && event.status === "live" && (
        <div className="space-y-2">
          {undoId && (
            <ControlButton
              testid="athletics-undo"
              label="Undo the last entry"
              confirm="Tap again to undo"
              onClick={() => run((e) => undoLastAthletics(e, undoId, user!))}
            />
          )}
          <ControlButton
            testid="close-event"
            label="Close the event"
            confirm="Tap again to close"
            onClick={() => run((e) => closeAthleticsEvent(e, user!))}
          />
        </div>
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
                      className="flex items-baseline gap-2 rounded-lg border border-border bg-surface px-3 py-2 text-sm"
                    >
                      <span className="w-9 shrink-0 tabular-nums text-muted">{a.bib}</span>
                      <span className="min-w-0 flex-1 truncate font-medium">{a.name}</span>
                      {a.club && <span className="shrink-0 text-xs text-muted">{a.club}</span>}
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
