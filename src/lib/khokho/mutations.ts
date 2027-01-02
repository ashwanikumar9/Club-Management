/**
 * Recording a kho-kho match. Pure functions over the match document, as in the rally and kabaddi
 * mutations, so a change can be replayed onto another device's version without a second code path.
 */
import { matchClock, turnLengthMs } from "./clock";
import { cleanOfficials, type Officials } from "../officials";
import type { KhoKhoClockEvent } from "./clock";
import { canDeclare, chasingIn, khoKhoState, otherSide } from "./engine";
import { KHO_KHO_RULES, turnsInMatch } from "./rules";
import type { KhoKhoEvent, KhoKhoMatch, KhoKhoRules, KhoKhoSide, KhoKhoTeam, OutKind } from "./types";

import { MutationError } from "../errors/mutation";
import { mayReopen } from "../match/access";

/** Refusals the scorer is shown: KhoKhoError is a MutationError so the store surfaces it rather than throwing. */
export class KhoKhoError extends MutationError {}

const now = () => new Date().toISOString();
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export interface NewKhoKhoMatchInput {
  title: string;
  venue: string;
  livestreamUrl: string;
  rules: KhoKhoRules;
  sides: Record<KhoKhoSide, { name: string; players: { name: string; jersey?: string; cardId?: string }[] }>;
  organiser: string;
  scorers?: string[];
}

export function createKhoKhoMatch(input: NewKhoKhoMatchInput): KhoKhoMatch {
  const side = (key: KhoKhoSide): KhoKhoTeam => ({
    name: input.sides[key].name.trim() || (key === "A" ? "Side A" : "Side B"),
    players: input.sides[key].players
      .filter((p) => p.name.trim())
      .map((p) => ({ id: newId(), name: p.name.trim(), jersey: p.jersey?.trim() || undefined, cardId: p.cardId })),
  });

  return {
    id: newId(),
    sport: "kho_kho",
    title: input.title.trim(),
    venue: input.venue.trim(),
    livestreamUrl: input.livestreamUrl.trim(),
    rules: { ...input.rules },
    sides: { A: side("A"), B: side("B") },
    organiser: input.organiser,
    scorers: [...new Set(input.scorers ?? [])]
      .filter((u) => u !== input.organiser)
      .map((user) => ({ user, addedBy: input.organiser, addedAt: now() })),
    status: "scheduled",
    turn: 1,
    declaredTurns: [],
    events: [],
    history: [],
    createdAt: now(),
    version: 0,
  };
}

function audit(match: KhoKhoMatch, kind: string, by: string, summary: string): KhoKhoMatch {
  return { ...match, history: [...match.history, { id: newId(), at: now(), by, kind, summary }] };
}

const requireLive = (match: KhoKhoMatch) => {
  if (match.status !== "live") throw new KhoKhoError("Scoring is only possible while the match is live.");
};

export function isKhoKhoOrganiser(match: KhoKhoMatch, user: string | null): boolean {
  return !!user && match.organiser === user;
}

export function hasKhoKhoAccess(match: KhoKhoMatch, user: string | null): boolean {
  return !!user && (isKhoKhoOrganiser(match, user) || match.scorers.some((s) => s.user === user));
}

function requireActiveScorer(match: KhoKhoMatch, by: string) {
  if (!hasKhoKhoAccess(match, by)) throw new KhoKhoError("You don't have scoring access to this match.");
  if (match.activeScorer !== by) {
    throw new KhoKhoError(
      match.activeScorer
        ? `${match.activeScorer} is scoring this match. Take over scoring to continue.`
        : "Nobody is scoring this match. Take over scoring to continue.",
    );
  }
}

const nextOrder = (match: KhoKhoMatch) => match.events.reduce((max, e) => Math.max(max, e.order), 0) + 1;

/** The toss decides who chases first, so it is required before play starts. */
export function setFirstChaser(match: KhoKhoMatch, by: string, side: KhoKhoSide): KhoKhoMatch {
  if (!hasKhoKhoAccess(match, by)) throw new KhoKhoError("You don't have scoring access to this match.");
  if (match.status === "closed") throw new KhoKhoError("This match is closed.");
  return audit({ ...match, firstChaser: side }, "toss", by, `${match.sides[side].name} chase first`);
}

export function startKhoKhoMatch(match: KhoKhoMatch, by: string): KhoKhoMatch {
  if (!hasKhoKhoAccess(match, by)) throw new KhoKhoError("You don't have scoring access to this match.");
  if (match.status !== "scheduled") throw new KhoKhoError("This match has already started.");
  if (!match.firstChaser) throw new KhoKhoError("Record the toss before starting: who chases first?");
  // The clock starts with the match, as in kabaddi: a scorer who has just pressed "Start match"
  // should not have to find a second button before the first out.
  const started = { ...match, status: "live" as const, startedAt: now(), activeScorer: by };
  return audit(withClock(started, "start", by), "start", by, "Match started");
}

export interface OutInput {
  how?: OutKind;
  chaserId?: string;
  runnerId?: string;
  note?: string;
  /** Clock reading inside the turn, in milliseconds. Defaults to where the clock stands now. */
  atMs?: number;
}

/**
 * Records one runner out.
 *
 * The chasing side is derived from the turn rather than asked for. A self-out and an out of bounds
 * are still recorded here, and still score for the chasing side, because that is how they are
 * scored: the runner is out and the chasers get the point, whoever caused it.
 */
export function recordOut(
  match: KhoKhoMatch,
  by: string,
  input: OutInput = {},
): { match: KhoKhoMatch; out: KhoKhoEvent } {
  requireLive(match);
  requireActiveScorer(match, by);
  if (!match.firstChaser) throw new KhoKhoError("Record the toss first: who chases first?");

  const chasing = chasingIn(match.turn, match.firstChaser);
  const out: KhoKhoEvent = {
    kind: "out",
    id: newId(),
    order: nextOrder(match),
    side: chasing,
    how: input.how ?? "touch",
    chaserId: input.chaserId,
    runnerId: input.runnerId,
    note: input.note,
    turn: match.turn,
    atMs: input.atMs ?? matchClock(match, Date.now()).elapsedMs,
    createdAt: now(),
    createdBy: by,
  };

  return { match: { ...match, events: [...match.events, out] }, out };
}

/**
 * Awards a Dream Run to the defending side.
 *
 * The scorer taps it; the app only works out whether one is owed (see `dreamRunsOwed`). The split is
 * deliberate and matches how the kabaddi bonus works: the rule is arithmetic the app can do, but
 * whether the batch genuinely survived — through a paused clock, a disputed substitution, an
 * official's intervention — is a judgement only the person watching can make.
 */
export function recordDreamRun(
  match: KhoKhoMatch,
  by: string,
  input: { batch: number; survivedMs?: number; runnerIds?: string[]; points?: number } ,
): KhoKhoMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  if (!match.rules.dreamRunEnabled) throw new KhoKhoError("Dream Runs are not in use for this match.");
  if (!match.firstChaser) throw new KhoKhoError("Record the toss first: who chases first?");

  const defending = otherSide(chasingIn(match.turn, match.firstChaser));
  return {
    ...match,
    events: [
      ...match.events,
      {
        kind: "dream_run",
        id: newId(),
        order: nextOrder(match),
        side: defending,
        points: Math.max(1, Math.floor(input.points ?? match.rules.dreamRunPoints)),
        batch: Math.max(1, Math.floor(input.batch)),
        survivedMs: input.survivedMs,
        runnerIds: input.runnerIds,
        turn: match.turn,
        createdAt: now(),
        createdBy: by,
      },
    ],
  };
}

/** A point outside play: a foul, a card, an official's penalty. */
export function recordKhoKhoTechnical(
  match: KhoKhoMatch,
  by: string,
  side: KhoKhoSide,
  reason: string,
  points = 1,
): KhoKhoMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  return {
    ...match,
    events: [
      ...match.events,
      { kind: "technical", id: newId(), order: nextOrder(match), side, points, reason, turn: match.turn, createdAt: now(), createdBy: by },
    ],
  };
}

/**
 * Undo, with the id of what the scorer believes they are undoing.
 *
 * Checked rather than trusted: two scorers can be watching the same match, and undoing a point
 * somebody else just recorded is the one mistake that leaves no trace afterwards.
 */
export function undoLastKhoKho(match: KhoKhoMatch, expectedId: string, by: string): KhoKhoMatch {
  if (match.status === "closed") throw new KhoKhoError("Re-open the match to change it.");
  requireActiveScorer(match, by);
  const live = match.events.filter((e) => !e.undoneAt && !e.deletedAt).sort((a, b) => a.order - b.order);
  const last = live.at(-1);
  if (!last) throw new KhoKhoError("There is nothing to undo.");
  if (last.id !== expectedId) throw new KhoKhoError("The log has changed. Check the latest entry and try again.");
  return {
    ...match,
    events: match.events.map((e) => (e.id === last.id ? { ...e, undoneAt: now(), undoneBy: by } : e)),
  };
}

/**
 * Ends the turn and starts the next.
 *
 * `declared` records that the chasing captain ended it early rather than the clock running out,
 * which is a real distinction in kho-kho: a declaration is a tactical choice and it is what the
 * scoresheet reports.
 */
export function nextTurn(match: KhoKhoMatch, by: string, declared = false): KhoKhoMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  if (match.turn >= turnsInMatch(match.rules)) throw new KhoKhoError("This is the last turn.");

  if (declared) {
    const state = khoKhoState(match);
    if (state.current && !canDeclare(state.current, match.rules)) {
      throw new KhoKhoError(
        `A first-innings turn can only be ended early after more than ${match.rules.declareAfterPoints} points.`,
      );
    }
  }

  // Stop the old turn's clock before moving on, or it keeps running in the background and the
  // interval between turns is counted as play — which would also hand out Dream Runs nobody earned.
  const stopped = stopClock(match, by);
  const next: KhoKhoMatch = {
    ...stopped,
    turn: stopped.turn + 1,
    declaredTurns: declared ? [...new Set([...(stopped.declaredTurns ?? []), stopped.turn])] : stopped.declaredTurns,
  };
  // The new turn starts paused: the sides swap ends and the scorer starts it on the whistle.
  return audit(
    next,
    "turn",
    by,
    declared ? `Turn ${stopped.turn} declared · turn ${next.turn} started` : `Turn ${next.turn} started`,
  );
}

/**
 * Adds an innings to a tied match.
 *
 * KKFI separates a tie by playing one more innings — a turn each way — rather than by a count-back.
 * Adding it as a rules change rather than a special state means the extra innings is scored by
 * exactly the same engine, counts in exactly the same totals, and needs no code of its own.
 */
export function addExtraInnings(match: KhoKhoMatch, by: string): KhoKhoMatch {
  if (!hasKhoKhoAccess(match, by)) throw new KhoKhoError("You don't have scoring access to this match.");
  if (match.status === "closed") throw new KhoKhoError("Re-open the match to add an innings.");
  const rules = { ...match.rules, innings: match.rules.innings + 1 };
  return audit({ ...match, rules }, "rules", by, `Extra innings added (innings ${rules.innings})`);
}

export function closeKhoKhoMatch(match: KhoKhoMatch, by: string, outcome?: KhoKhoMatch["outcome"]): KhoKhoMatch {
  if (!hasKhoKhoAccess(match, by)) throw new KhoKhoError("You don't have scoring access to this match.");
  if (match.status === "closed") throw new KhoKhoError("This match is already closed.");
  const halted = stopClock(match, by);
  return audit(
    { ...halted, status: "closed" as const, closedAt: now(), closedBy: by, outcome, activeScorer: undefined },
    "close",
    by,
    outcome ? `Match closed: ${outcome.type}` : "Match closed",
  );
}

export function reopenKhoKhoMatch(match: KhoKhoMatch, by: string): KhoKhoMatch {
  if (!mayReopen(match, by)) throw new KhoKhoError("Only the organiser can re-open a closed match.");
  if (match.status !== "closed") throw new KhoKhoError("This match is not closed.");
  return audit(
    { ...match, status: "live", autoClosed: undefined, closedAt: undefined, closedBy: undefined, outcome: undefined, activeScorer: by },
    "reopen",
    by,
    "Match re-opened",
  );
}

/** Rules can change mid-match, as in the other sports, but not after the match is closed. */
export function changeKhoKhoRules(match: KhoKhoMatch, by: string, rules: KhoKhoRules): KhoKhoMatch {
  if (match.status === "closed") throw new KhoKhoError("Re-open the match to change its rules.");
  if (!hasKhoKhoAccess(match, by)) throw new KhoKhoError("You don't have scoring access to this match.");
  if (turnsInMatch(rules) < match.turn) {
    // Shortening the match below the turn being played would leave the current turn outside the
    // structure: the scoreboard would show "turn 4 of 2" and the engine would have to invent a turn
    // to hold the events. Refusing is clearer than quietly rewinding play.
    throw new KhoKhoError(`Turn ${match.turn} is being played, so the match needs at least ${Math.ceil(match.turn / 2)} innings.`);
  }
  return audit({ ...match, rules: { ...rules } }, "rules", by, "Rules changed");
}

// --- Turn clock --------------------------------------------------------------------------------
// A log of stamps rather than a stored countdown; see src/lib/khokho/clock.ts for why.

function withClock(match: KhoKhoMatch, action: "start" | "pause", by: string): KhoKhoMatch {
  const event: KhoKhoClockEvent = { id: newId(), turn: match.turn, action, at: now(), by };
  return { ...match, clock: [...(match.clock ?? []), event] };
}

/** Pauses the clock if it is running, and does nothing if it is not. Used when a turn or match ends. */
function stopClock(match: KhoKhoMatch, by: string): KhoKhoMatch {
  return matchClock(match, Date.now()).running ? withClock(match, "pause", by) : match;
}

export function startKhoKhoClock(match: KhoKhoMatch, by: string): KhoKhoMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  if (matchClock(match, Date.now()).running) return match;
  return withClock(match, "start", by);
}

export function pauseKhoKhoClock(match: KhoKhoMatch, by: string): KhoKhoMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  if (!matchClock(match, Date.now()).running) return match;
  return withClock(match, "pause", by);
}

/**
 * One tap on the clock stops or starts it.
 *
 * The same reasoning as kabaddi's clock, and more of it: a kho-kho turn stops for every injury and
 * every pole dispute, and because a Dream Run is measured in seconds, a clock left running through a
 * stoppage does not just look wrong — it hands the defending side points.
 */
export function toggleKhoKhoClock(match: KhoKhoMatch, by: string): KhoKhoMatch {
  return matchClock(match, Date.now()).running ? pauseKhoKhoClock(match, by) : startKhoKhoClock(match, by);
}

export const DEFAULT_KHO_KHO_RULES = KHO_KHO_RULES;
export { turnLengthMs };

/**
 * Assigns or clears a player's shirt number.
 *
 * The scorer is the person standing at the ground who can see the actual shirts, so they can correct
 * a number at any point — including after the match, since a scoresheet with the wrong numbers is
 * worth fixing.
 *
 * A number is a label on a player and nothing else: every event already recorded points at the
 * player's id, so changing a shirt at half time leaves the first half's events exactly where they
 * were. Passing an empty string clears it, which is how a wrongly entered number is removed.
 */
export function setPlayerJersey(
  match: KhoKhoMatch,
  by: string,
  side: KhoKhoSide,
  playerId: string,
  jersey: string,
): KhoKhoMatch {
  if (!hasKhoKhoAccess(match, by)) throw new KhoKhoError("You don't have scoring access to this match.");
  const clean = jersey.trim();
  if (clean && !/^[0-9]{1,3}$/.test(clean)) throw new KhoKhoError("A shirt number is up to three digits.");
  if (!match.sides[side].players.some((p) => p.id === playerId)) {
    throw new KhoKhoError("That player is not in this side's squad.");
  }
  // Two players in the same shirt is a scoresheet nobody can read, so it is refused rather than
  // silently allowed and discovered later from the match report.
  const clash = match.sides[side].players.find((p) => p.id !== playerId && (p.jersey ?? "") === clean);
  if (clean && clash) throw new KhoKhoError(`${clash.name} already has shirt ${clean}.`);

  return {
    ...match,
    sides: {
      ...match.sides,
      [side]: {
        ...match.sides[side],
        players: match.sides[side].players.map((p) =>
          p.id === playerId ? { ...p, jersey: clean || undefined } : p,
        ),
      },
    },
  };
}


/**
 * Who ran the match, and who won the toss.
 *
 * Recorded separately from scoring, and editable after the final whistle: officials are often
 * confirmed on the day, written on a sheet, and typed in afterwards. None of it touches the score,
 * so unlike a goal or a raid it is stored on the match rather than appended as an event.
 */
export function setMatchOfficials(match: KhoKhoMatch, by: string, officials: Officials): KhoKhoMatch {
  if (!hasKhoKhoAccess(match, by)) throw new KhoKhoError("You don't have scoring access to this match.");
  return { ...match, officials: cleanOfficials(officials) };
}

/** Records which side won the toss. What they chose with it is already stored above. */
export function setTossWinner(match: KhoKhoMatch, by: string, side: KhoKhoSide): KhoKhoMatch {
  if (!hasKhoKhoAccess(match, by)) throw new KhoKhoError("You don't have scoring access to this match.");
  if (match.status === "closed") throw new KhoKhoError("This match is closed.");
  return { ...match, tossWonBy: side };
}
