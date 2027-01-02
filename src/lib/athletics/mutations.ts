import { cleanOfficials, type Officials } from "../officials";
import { MutationError } from "../errors/mutation";
import { mayReopen } from "../match/access";
import { ATTEMPTS_BEFORE_CUT, activeMarks, afterTheCut, athleticsState, qualifiers } from "./engine";
import { combinedEventsOf, validateAthleticsRules } from "./rules";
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
  athletes: { bib?: string; name: string; club?: string; cardId?: string }[];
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
  if (input.attempt > ATTEMPTS_BEFORE_CUT) {
    // Only once everybody has had their three: until then nobody knows who is through.
    const result = athleticsState(event).rounds.find((r) => r.round.id === input.roundId);
    const allHad = result?.placings.every(
      (p) => p.status !== "ok" || (p.attempts ?? []).filter((a) => a.attempt <= ATTEMPTS_BEFORE_CUT).length >= ATTEMPTS_BEFORE_CUT,
    );
    if (result && allHad && !afterTheCut(event, result).includes(input.athleteId)) {
      throw new AthleticsError(`Only the best ${event.rules.cutTo} after three attempts carry on.`);
    }
  }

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
  const entered = athleticsState(event).rounds.find((r) => r.round.id === input.roundId)?.placings.find((p) => p.athleteId === input.athleteId);
  if (entered?.eliminated) throw new AthleticsError(`${entered.name} is out: their competition is over.`);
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

/** One event of a decathlon or heptathlon. Recording it again replaces what was there. */
export function recordCombined(
  event: AthleticsEvent,
  by: string,
  input: { roundId: string; athleteId: string; event: string; value: number | null },
): AthleticsEvent {
  requireAccess(event, by);
  requireLive(event);
  requireEntered(roundOf(event, input.roundId), input.athleteId);
  const def = combinedEventsOf(event).find((e) => e.key === input.event);
  if (!def) throw new AthleticsError("That is not one of this event\u2019s disciplines.");
  if (input.value !== null) {
    const sane = def.kind === "track" ? input.value >= 5_000 && input.value <= 1_200_000 : input.value > 0 && input.value <= 12_000;
    if (!sane) throw new AthleticsError(`That ${def.kind === "track" ? "time" : "mark"} is not possible for the ${def.name}. Check it.`);
  }
  const before = activeMarks(event.marks).find((m) => m.kind === "combined" && m.athleteId === input.athleteId && m.event === input.event);
  const cleared = before ? append(event, { ...stamp(event, by), kind: "undo", targetId: before.id }) : event;
  return append(cleared, { ...stamp(cleared, by), kind: "combined", ...input });
}

/** The number of heats a field needs on this track, and who goes through from them. */
export function heatPlan(event: AthleticsEvent): { heats: number; byPlace: number; byTime: number } | null {
  const { lanes, discipline } = event.rules;
  if (!["track", "relay"].includes(discipline) || lanes < 2 || event.athletes.length <= lanes) return null;
  const heats = Math.ceil(event.athletes.length / lanes);
  // Fill the final: as many as possible on place, keeping at least two lanes for the fastest losers, so a
  // good run in a strong heat is not wasted.
  const byPlace = heats >= lanes ? 1 : Math.max(1, Math.floor((lanes - 2) / heats));
  return { heats, byPlace, byTime: Math.max(0, lanes - byPlace * heats) };
}

/**
 * Splits the field into heats, and draws the lanes.
 *
 * Athletes are dealt out one to each heat in turn, the way a start list is made, so the heats differ by
 * at most one. The organiser can still move a lane afterwards.
 */
export function splitIntoHeats(event: AthleticsEvent, by: string): AthleticsEvent {
  requireAccess(event, by);
  if (event.status === "closed") throw new AthleticsError("This event is closed.");
  if (activeMarks(event.marks).length > 0) throw new AthleticsError("Results have been recorded, so the heats can no longer be drawn.");
  const plan = heatPlan(event);
  if (!plan) throw new AthleticsError("Everyone fits in one race, so no heats are needed.");
  if (plan.heats > event.rules.lanes) throw new AthleticsError(`${event.athletes.length} athletes need more heats than one final can take. Split them into two events.`);
  const groups: string[][] = Array.from({ length: plan.heats }, () => []);
  event.athletes.forEach((a, i) => groups[i % plan.heats].push(a.id));
  return {
    ...event,
    rules: { ...event.rules, qualifyByPlace: plan.byPlace, qualifyByTime: plan.byTime },
    rounds: groups.map((athleteIds, i) => ({
      id: newId(),
      name: `Heat ${i + 1}`,
      number: i + 1,
      kind: "heat",
      lanes: Object.fromEntries(athleteIds.map((id, n) => [id, n + 1])),
      athleteIds,
      status: event.status === "live" ? "live" : "scheduled",
    })),
    updatedAt: new Date().toISOString(),
  };
}

/** Lanes for a final in the order they are given out: the middle of the track to the fastest. */
function seededLanes(lanes: number): number[] {
  const middle = Math.ceil(lanes / 2);
  return Array.from({ length: lanes }, (_, i) => i + 1).sort((a, b) => Math.abs(a - middle - 0.4) - Math.abs(b - middle - 0.4) || a - b);
}

/** Makes the final from the heats, once every heat has been run. */
export function makeFinal(event: AthleticsEvent, by: string): AthleticsEvent {
  requireAccess(event, by);
  requireLive(event);
  const state = athleticsState(event);
  const heats = state.rounds.filter((r) => r.round.kind === "heat");
  if (heats.length === 0) throw new AthleticsError("This event has no heats.");
  if (state.rounds.some((r) => r.round.kind === "final")) throw new AthleticsError("The final has already been made.");
  const unfinished = heats.find((h) => !h.complete);
  if (unfinished) throw new AthleticsError(`${unfinished.round.name} is not finished yet.`);
  const ids = qualifiers(event, state).map((q) => q.athleteId);
  if (ids.length === 0) throw new AthleticsError("Nobody finished a heat, so there is no final.");
  const time = (id: string) => heats.flatMap((h) => h.placings).find((p) => p.athleteId === id)?.ms ?? Infinity;
  const fastest = [...ids].sort((a, b) => time(a) - time(b));
  const lanes = seededLanes(event.rules.lanes);
  const final: Round = {
    id: newId(),
    name: "Final",
    number: event.rounds.length + 1,
    kind: "final",
    lanes: Object.fromEntries(fastest.map((id, i) => [id, lanes[i]]).filter(([, lane]) => lane !== undefined)),
    athleteIds: fastest,
    status: "live",
  };
  return { ...event, rounds: [...event.rounds, final], updatedAt: new Date().toISOString() };
}

/** The winner of a jump-off for first place, or null to let them share it. */
export function setJumpOffWinner(event: AthleticsEvent, by: string, athleteId: string | null): AthleticsEvent {
  requireAccess(event, by);
  if (event.rules.discipline !== "vertical") throw new AthleticsError("Only the high jump and pole vault have a jump-off.");
  if (athleteId) {
    const tied = athleticsState({ ...event, jumpOffWinnerId: undefined }).overall.filter((p) => p.place === 1);
    if (tied.length < 2 || !tied.some((p) => p.athleteId === athleteId)) throw new AthleticsError("Only athletes tied for first can jump off.");
  }
  return { ...event, jumpOffWinnerId: athleteId ?? undefined, updatedAt: new Date().toISOString() };
}

/**
 * Puts an athlete in a house or club.
 *
 * Allowed on a closed event too. At a sports day the houses are often written in afterwards, and the house
 * table is worked out from these, so refusing would leave a finished race that scores for nobody.
 */
export function setAthleteClub(event: AthleticsEvent, by: string, athleteId: string, club: string): AthleticsEvent {
  requireAccess(event, by);
  if (!event.athletes.some((a) => a.id === athleteId)) throw new AthleticsError("That athlete is not in this event.");
  return {
    ...event,
    athletes: event.athletes.map((a) => (a.id === athleteId ? { ...a, club: club.trim() || undefined } : a)),
    updatedAt: new Date().toISOString(),
  };
}

/** Takes somebody off the start list before the event begins. */
export function removeAthlete(event: AthleticsEvent, by: string, athleteId: string): AthleticsEvent {
  requireAccess(event, by);
  if (event.status !== "scheduled") throw new AthleticsError("The event has started. Record them as DNS instead.");
  return {
    ...event,
    athletes: event.athletes.filter((a) => a.id !== athleteId),
    rounds: event.rounds.map((r) => ({
      ...r,
      athleteIds: r.athleteIds.filter((id) => id !== athleteId),
      lanes: Object.fromEntries(Object.entries(r.lanes).filter(([id]) => id !== athleteId)),
    })),
    updatedAt: new Date().toISOString(),
  };
}

export function reopenAthleticsEvent(event: AthleticsEvent, by: string): AthleticsEvent {
  if (!mayReopen(event, by)) throw new AthleticsError("Only the organiser can open a closed event again.");
  if (event.status !== "closed") throw new AthleticsError("This event is not closed.");
  return { ...event, status: "live", autoClosed: undefined, updatedAt: new Date().toISOString() };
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
  // A late entry joins the smallest race nobody has run yet. Once an event is under way there is usually
  // one round and the athlete simply joins it: turning up late to a shot put is normal.
  const run = new Set(activeMarks(event.marks).map((m) => m.roundId));
  const open = event.rounds.filter((r) => !run.has(r.id) || event.rounds.length === 1);
  const target = [...open].sort((a, b) => a.athleteIds.length - b.athleteIds.length)[0];
  if (!target) throw new AthleticsError("Every heat has been run, so nobody can be added now.");
  return {
    ...event,
    athletes: [...event.athletes, athlete],
    rounds: event.rounds.map((r) => (r.id === target.id ? { ...r, athleteIds: [...r.athleteIds, athlete.id] } : r)),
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
