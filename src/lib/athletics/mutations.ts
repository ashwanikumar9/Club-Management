import { cleanOfficials, type Officials } from "../officials";
import { MutationError } from "../errors/mutation";
import { activeMarks, athleticsState } from "./engine";
import { validateAthleticsRules } from "./rules";
import type {
  Athlete,
  AthleticsEvent,
  AthleticsMark,
  AthleticsRules,
  MarkStatus,
  Round,
} from "./types";

export class AthleticsError extends MutationError {}

const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export const hasAthleticsAccess = (event: AthleticsEvent, by: string) =>
  !!by && (event.organiser === by || event.scorers.includes(by));

function requireAccess(event: AthleticsEvent, by: string) {
  if (!hasAthleticsAccess(event, by)) throw new AthleticsError("You don't have scoring access to this event.");
}

function requireLive(event: AthleticsEvent) {
  if (event.status === "closed") throw new AthleticsError("This event is closed.");
  if (event.status !== "live") throw new AthleticsError("Start the event first.");
}

const nextOrder = (event: AthleticsEvent) => (event.marks.at(-1)?.order ?? 0) + 1;

const stamp = (event: AthleticsEvent, by: string) => ({
  id: newId(),
  order: nextOrder(event),
  by,
  at: new Date().toISOString(),
});

function append(event: AthleticsEvent, mark: AthleticsMark): AthleticsEvent {
  return { ...event, marks: [...event.marks, mark], updatedAt: new Date().toISOString() };
}

export interface NewAthleticsEvent {
  name: string;
  venue: string;
  rules: AthleticsRules;
  athletes: { bib?: string; name: string; club?: string; contact?: string; cardId?: string }[];
  organiser: string;
  heights?: number[];
  schedule?: { date?: string; time?: string; court?: string };
  meet?: { id: string; label: string };
}

export function createAthleticsEvent(input: NewAthleticsEvent): AthleticsEvent {
  const error = validateAthleticsRules(input.rules);
  if (error) throw new AthleticsError(error);
  if (!input.name.trim()) throw new AthleticsError("Give the event a name, such as \u201cMen's 100m\u201d.");

  const athletes: Athlete[] = input.athletes
    .filter((a) => a.name.trim())
    .map((a, i) => ({
      id: newId(),
      // A bib is how an official calls an athlete, so one is given rather than left blank.
      bib: a.bib?.trim() || String(i + 1),
      name: a.name.trim(),
      club: a.club?.trim() || undefined,
      contact: a.contact,
      cardId: a.cardId,
    }));

  // One round to begin with. A meet that needs heats adds them; most school events never do.
  const round: Round = {
    id: newId(),
    name: "Final",
    number: 1,
    kind: "final",
    lanes: {},
    athleteIds: athletes.map((a) => a.id),
    status: "scheduled",
  };

  const now = new Date().toISOString();
  return {
    id: newId(),
    version: 1,
    sport: "athletics",
    name: input.name.trim(),
    venue: input.venue.trim(),
    status: "scheduled",
    createdAt: now,
    updatedAt: now,
    organiser: input.organiser,
    scorers: [],
    rules: input.rules,
    athletes,
    rounds: [round],
    marks: [],
    heights: input.heights,
    schedule: input.schedule,
    meet: input.meet,
    livestreamUrl: "",
  };
}

export function startAthleticsEvent(event: AthleticsEvent, by: string): AthleticsEvent {
  requireAccess(event, by);
  if (event.status !== "scheduled") throw new AthleticsError("This event has already started.");
  if (event.athletes.length === 0) throw new AthleticsError("Add at least one athlete first.");
  return {
    ...event,
    status: "live",
    rounds: event.rounds.map((r, i) => (i === 0 ? { ...r, status: "live" } : r)),
    updatedAt: new Date().toISOString(),
  };
}

const roundOf = (event: AthleticsEvent, roundId: string) => {
  const round = event.rounds.find((r) => r.id === roundId);
  if (!round) throw new AthleticsError("That round is not part of this event.");
  return round;
};

function requireEntered(round: Round, athleteId: string) {
  if (!round.athleteIds.includes(athleteId)) {
    throw new AthleticsError("That athlete is not in this round.");
  }
}

/** A finishing time. */
export function recordTime(
  event: AthleticsEvent,
  by: string,
  input: { roundId: string; athleteId: string; ms: number | null; status?: MarkStatus; reactionMs?: number; reason?: string },
): AthleticsEvent {
  requireAccess(event, by);
  requireLive(event);
  const round = roundOf(event, input.roundId);
  requireEntered(round, input.athleteId);
  if (event.rules.discipline === "horizontal" || event.rules.discipline === "vertical") {
    throw new AthleticsError("This is a field event — record an attempt, not a time.");
  }
  const status = input.status ?? "ok";
  if (status === "ok") {
    if (input.ms === null) throw new AthleticsError("Enter the time, or mark them as not finishing.");
    if (input.ms <= 0) throw new AthleticsError("A time has to be more than zero.");
    // The fastest humans cover 100m in under 10 seconds; anything near half that is a typo that
    // would otherwise stand as the winning time.
    const slowest = event.rules.distanceMetres * 2 * 1000;
    const fastest = Math.max(500, event.rules.distanceMetres * 50);
    if (input.ms < fastest) throw new AthleticsError("That time is too fast for the distance — check it.");
    if (slowest > 0 && input.ms > slowest * 10) throw new AthleticsError("That time is too slow for the distance — check it.");
  }
  const existing = activeMarks(event.marks).find(
    (m) => (m.kind === "time" || m.kind === "status") && m.roundId === input.roundId && m.athleteId === input.athleteId,
  );
  if (existing) throw new AthleticsError("That athlete already has a result in this round. Undo it first.");

  return append(event, {
    ...stamp(event, by),
    kind: "time",
    roundId: input.roundId,
    athleteId: input.athleteId,
    ms: status === "ok" ? input.ms : null,
    status,
    reactionMs: input.reactionMs,
    reason: input.reason?.trim() || undefined,
  });
}

/** One attempt in a jump along the ground, or a throw. */
export function recordAttempt(
  event: AthleticsEvent,
  by: string,
  input: { roundId: string; athleteId: string; attempt: number; cm: number | null; result: "mark" | "foul" | "pass"; wind?: number },
): AthleticsEvent {
  requireAccess(event, by);
  requireLive(event);
  const round = roundOf(event, input.roundId);
  requireEntered(round, input.athleteId);
  if (event.rules.discipline !== "horizontal") {
    throw new AthleticsError("Attempts are for the jumps and throws.");
  }
  if (input.attempt < 1 || input.attempt > event.rules.attempts) {
    throw new AthleticsError(`This event has ${event.rules.attempts} attempts.`);
  }
  if (input.result === "mark") {
    if (input.cm === null) throw new AthleticsError("Enter the distance, or record it as a foul.");
    if (input.cm <= 0 || input.cm > 20000) throw new AthleticsError("That distance is not possible — check it.");
  }
  const already = activeMarks(event.marks).some(
    (m) => m.kind === "attempt" && m.roundId === input.roundId && m.athleteId === input.athleteId && m.attempt === input.attempt,
  );
  if (already) throw new AthleticsError(`Attempt ${input.attempt} is already recorded. Undo it first.`);

  return append(event, {
    ...stamp(event, by),
    kind: "attempt",
    roundId: input.roundId,
    athleteId: input.athleteId,
    attempt: input.attempt,
    cm: input.result === "mark" ? input.cm : null,
    result: input.result,
    wind: event.rules.windLegal ? input.wind : undefined,
  });
}

/** One attempt at one height. */
export function recordHeight(
  event: AthleticsEvent,
  by: string,
  input: { roundId: string; athleteId: string; heightCm: number; result: "clear" | "fail" | "pass" },
): AthleticsEvent {
  requireAccess(event, by);
  requireLive(event);
  const round = roundOf(event, input.roundId);
  requireEntered(round, input.athleteId);
  if (event.rules.discipline !== "vertical") {
    throw new AthleticsError("Heights are for the high jump and the pole vault.");
  }
  if (input.heightCm <= 0 || input.heightCm > 1000) throw new AthleticsError("That height is not possible — check it.");

  const mine = activeMarks(event.marks).filter(
    (m) => m.kind === "height" && m.roundId === input.roundId && m.athleteId === input.athleteId,
  );
  const atThis = mine.filter((m) => m.kind === "height" && m.heightCm === input.heightCm);
  if (atThis.some((m) => m.kind === "height" && m.result === "clear")) {
    throw new AthleticsError("They have already cleared that height.");
  }
  const failures = atThis.filter((m) => m.kind === "height" && m.result === "fail").length;
  if (failures >= event.rules.failuresAllowed) {
    throw new AthleticsError(`Three failures at that height — their competition is over.`);
  }

  return append(event, {
    ...stamp(event, by),
    kind: "height",
    roundId: input.roundId,
    athleteId: input.athleteId,
    heightCm: input.heightCm,
    attempt: atThis.length + 1,
    result: input.result,
  });
}

/** A withdrawal or a disqualification, recorded without a performance. */
export function recordStatus(
  event: AthleticsEvent,
  by: string,
  input: { roundId: string; athleteId: string; status: MarkStatus; reason?: string },
): AthleticsEvent {
  requireAccess(event, by);
  requireLive(event);
  const round = roundOf(event, input.roundId);
  requireEntered(round, input.athleteId);
  if (input.status === "ok") throw new AthleticsError("Record the mark itself rather than a status.");
  return append(event, {
    ...stamp(event, by),
    kind: "status",
    roundId: input.roundId,
    athleteId: input.athleteId,
    status: input.status,
    reason: input.reason?.trim() || undefined,
  });
}

export function undoLastAthletics(event: AthleticsEvent, targetId: string, by: string): AthleticsEvent {
  requireAccess(event, by);
  if (event.status === "closed") throw new AthleticsError("This event is closed.");
  if (!event.marks.some((m) => m.id === targetId)) throw new AthleticsError("That entry is not in this event.");
  if (activeMarks(event.marks).every((m) => m.id !== targetId)) {
    throw new AthleticsError("That entry has already been taken back.");
  }
  return append(event, { ...stamp(event, by), kind: "undo", targetId });
}

export function addAthlete(
  event: AthleticsEvent,
  by: string,
  input: { bib?: string; name: string; club?: string; cardId?: string },
): AthleticsEvent {
  requireAccess(event, by);
  if (event.status === "closed") throw new AthleticsError("This event is closed.");
  const name = input.name.trim();
  if (!name) throw new AthleticsError("Give the athlete a name.");
  const bib = input.bib?.trim() || String(event.athletes.length + 1);
  if (event.athletes.some((a) => a.bib === bib)) throw new AthleticsError(`Bib ${bib} is already taken.`);
  const athlete: Athlete = { id: newId(), bib, name, club: input.club?.trim() || undefined, cardId: input.cardId };
  return {
    ...event,
    athletes: [...event.athletes, athlete],
    // A new athlete joins every round that has not been run yet.
    rounds: event.rounds.map((r) =>
      r.status === "scheduled" ? { ...r, athleteIds: [...r.athleteIds, athlete.id] } : r,
    ),
    updatedAt: new Date().toISOString(),
  };
}

/** The wind reading for a round, which belongs to the race rather than to an athlete. */
export function setRoundWind(event: AthleticsEvent, by: string, roundId: string, wind: number): AthleticsEvent {
  requireAccess(event, by);
  if (event.status === "closed") throw new AthleticsError("This event is closed.");
  if (!event.rules.windLegal) throw new AthleticsError("This event has no wind reading.");
  if (wind < -20 || wind > 20) throw new AthleticsError("A wind reading is between -20 and +20 m/s.");
  roundOf(event, roundId);
  return {
    ...event,
    rounds: event.rounds.map((r) => (r.id === roundId ? { ...r, wind } : r)),
    updatedAt: new Date().toISOString(),
  };
}

export function setLane(event: AthleticsEvent, by: string, roundId: string, athleteId: string, lane: number): AthleticsEvent {
  requireAccess(event, by);
  if (event.status === "closed") throw new AthleticsError("This event is closed.");
  const round = roundOf(event, roundId);
  requireEntered(round, athleteId);
  if (lane < 1 || lane > Math.max(1, event.rules.lanes)) {
    throw new AthleticsError(`This track has ${event.rules.lanes} lanes.`);
  }
  const clash = Object.entries(round.lanes).find(([id, l]) => l === lane && id !== athleteId);
  if (clash) {
    const other = event.athletes.find((a) => a.id === clash[0]);
    throw new AthleticsError(`Lane ${lane} is ${other?.name ?? "already"} taken.`);
  }
  return {
    ...event,
    rounds: event.rounds.map((r) => (r.id === roundId ? { ...r, lanes: { ...r.lanes, [athleteId]: lane } } : r)),
    updatedAt: new Date().toISOString(),
  };
}

/** Adds a heat, and moves the athletes named into it. */
export function addRound(
  event: AthleticsEvent,
  by: string,
  input: { name: string; kind: Round["kind"]; athleteIds: string[] },
): AthleticsEvent {
  requireAccess(event, by);
  if (event.status === "closed") throw new AthleticsError("This event is closed.");
  if (input.athleteIds.length === 0) throw new AthleticsError("Put at least one athlete in the round.");
  for (const id of input.athleteIds) {
    if (!event.athletes.some((a) => a.id === id)) throw new AthleticsError("That athlete is not in this event.");
  }
  const round: Round = {
    id: newId(),
    name: input.name.trim() || `Round ${event.rounds.length + 1}`,
    number: event.rounds.length + 1,
    kind: input.kind,
    lanes: {},
    athleteIds: input.athleteIds,
    status: "scheduled",
  };
  return { ...event, rounds: [...event.rounds, round], updatedAt: new Date().toISOString() };
}

export function setRoundStatus(
  event: AthleticsEvent,
  by: string,
  roundId: string,
  status: Round["status"],
): AthleticsEvent {
  requireAccess(event, by);
  requireLive(event);
  roundOf(event, roundId);
  return {
    ...event,
    rounds: event.rounds.map((r) => (r.id === roundId ? { ...r, status } : r)),
    updatedAt: new Date().toISOString(),
  };
}

/** The heights the bar will go to, in order. */
export function setHeights(event: AthleticsEvent, by: string, heights: number[]): AthleticsEvent {
  requireAccess(event, by);
  if (event.status === "closed") throw new AthleticsError("This event is closed.");
  if (event.rules.discipline !== "vertical") throw new AthleticsError("Only the high jump and pole vault use a bar.");
  const sorted = [...new Set(heights)].sort((a, b) => a - b);
  if (sorted.some((h) => h <= 0 || h > 1000)) throw new AthleticsError("Each height must be between 1 and 1000 cm.");
  return { ...event, heights: sorted, updatedAt: new Date().toISOString() };
}

export function closeAthleticsEvent(event: AthleticsEvent, by: string): AthleticsEvent {
  requireAccess(event, by);
  if (event.status === "closed") throw new AthleticsError("This event is already closed.");
  if (athleticsState(event).overall.every((p) => p.place === null)) {
    throw new AthleticsError("Record at least one result before closing the event.");
  }
  return { ...event, status: "closed", updatedAt: new Date().toISOString() };
}

export function changeAthleticsRules(event: AthleticsEvent, by: string, rules: AthleticsRules): AthleticsEvent {
  requireAccess(event, by);
  if (event.status === "closed") throw new AthleticsError("This event is closed.");
  const error = validateAthleticsRules(rules);
  if (error) throw new AthleticsError(error);
  if (rules.discipline !== event.rules.discipline && activeMarks(event.marks).length > 0) {
    throw new AthleticsError("Results have been recorded, so the kind of event can no longer change.");
  }
  return { ...event, rules, updatedAt: new Date().toISOString() };
}

export function setAthleticsOfficials(event: AthleticsEvent, by: string, officials: Officials): AthleticsEvent {
  requireAccess(event, by);
  return { ...event, officials: cleanOfficials(officials), updatedAt: new Date().toISOString() };
}
