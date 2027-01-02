/**
 * Recording a kabaddi match. Pure functions over the match document, like the rally mutations, so
 * every change can be replayed onto another device's version without a second code path.
 */
import { matchClock } from "./clock";
import { cleanOfficials, type Officials } from "../officials";
import type { KabaddiClockEvent } from "./clock";
import { bonusAvailable, computeKabaddiState, kabaddiState, otherSide } from "./engine";
import { KABADDI_RULES } from "./rules";
import type { KabaddiEvent, KabaddiMatch, KabaddiRules, KabaddiSide, KabaddiTeam } from "./types";

import { MutationError } from "../errors/mutation";
import { mayReopen } from "../match/access";

/** Refusals the scorer is shown: KabaddiError is a MutationError so the store surfaces it rather than throwing. */
export class KabaddiError extends MutationError {}

const now = () => new Date().toISOString();
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export interface NewKabaddiMatchInput {
  title: string;
  venue: string;
  livestreamUrl: string;
  rules: KabaddiRules;
  sides: Record<KabaddiSide, { name: string; players: { name: string; jersey?: string; cardId?: string }[] }>;
  organiser: string;
  scorers?: string[];
}

export function createKabaddiMatch(input: NewKabaddiMatchInput): KabaddiMatch {
  const side = (key: KabaddiSide): KabaddiTeam => ({
    name: input.sides[key].name.trim() || (key === "A" ? "Side A" : "Side B"),
    players: input.sides[key].players
      .filter((p) => p.name.trim())
      .map((p) => ({ id: newId(), name: p.name.trim(), jersey: p.jersey?.trim() || undefined, cardId: p.cardId })),
  });

  return {
    id: newId(),
    sport: "kabaddi",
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
    half: 1,
    events: [],
    history: [],
    createdAt: now(),
    version: 0,
  };
}

function audit(match: KabaddiMatch, kind: string, by: string, summary: string): KabaddiMatch {
  return { ...match, history: [...match.history, { id: newId(), at: now(), by, kind, summary }] };
}

const requireLive = (match: KabaddiMatch) => {
  if (match.status !== "live") throw new KabaddiError("Scoring is only possible while the match is live.");
};

export function isKabaddiOrganiser(match: KabaddiMatch, user: string | null): boolean {
  return !!user && match.organiser === user;
}

export function hasKabaddiAccess(match: KabaddiMatch, user: string | null): boolean {
  return !!user && (isKabaddiOrganiser(match, user) || match.scorers.some((s) => s.user === user));
}

function requireActiveScorer(match: KabaddiMatch, by: string) {
  if (!hasKabaddiAccess(match, by)) throw new KabaddiError("You don't have scoring access to this match.");
  if (match.activeScorer !== by) {
    throw new KabaddiError(
      match.activeScorer
        ? `${match.activeScorer} is scoring this match. Take over scoring to continue.`
        : "Nobody is scoring this match. Take over scoring to continue.",
    );
  }
}

/** The toss decides who raids first, so it is required before play starts. */
export function setFirstRaider(match: KabaddiMatch, by: string, side: KabaddiSide): KabaddiMatch {
  if (!hasKabaddiAccess(match, by)) throw new KabaddiError("You don't have scoring access to this match.");
  if (match.status === "closed") throw new KabaddiError("This match is closed.");
  return audit({ ...match, firstRaider: side }, "toss", by, `${match.sides[side].name} raids first`);
}

export function startKabaddiMatch(match: KabaddiMatch, by: string): KabaddiMatch {
  if (!hasKabaddiAccess(match, by)) throw new KabaddiError("You don't have scoring access to this match.");
  if (match.status !== "scheduled") throw new KabaddiError("This match has already started.");
  if (!match.firstRaider) throw new KabaddiError("Record the toss before starting: who raids first?");
  // The clock starts with the match: a scorer who has just pressed "Start match" should not have
  // to press a second button before the first raid.
  const started = { ...match, status: "live" as const, startedAt: now(), activeScorer: by };
  return audit(withClock(started, "start", by), "start", by, "Match started");
}

export interface RaidInput {
  touches?: number;
  bonus?: boolean;
  raiderOut?: boolean;
  raiderId?: string;
  tacklerIds?: string[];
  note?: string;
}

/**
 * Records one raid.
 *
 * The side is derived rather than asked for: raids alternate, so asking the scorer which side is
 * raiding is a question the app can already answer and one more thing to get wrong at speed.
 */
export function recordRaid(match: KabaddiMatch, by: string, input: RaidInput): { match: KabaddiMatch; raid: KabaddiEvent } {
  requireLive(match);
  requireActiveScorer(match, by);

  const state = kabaddiState(match);
  const side = state.nextRaider;
  if (!side) throw new KabaddiError("Record the toss first: who raids first?");

  const touches = Math.max(0, Math.floor(input.touches ?? 0));
  if (touches > state.onMat[otherSide(side)]) {
    throw new KabaddiError(
      `Only ${state.onMat[otherSide(side)]} defender(s) are on the mat, so the raider cannot touch ${touches}.`,
    );
  }

  const bonus = !!input.bonus;
  if (bonus && !bonusAvailable(state, match.rules, side)) {
    throw new KabaddiError(
      match.rules.bonusEnabled
        ? `A bonus needs at least ${match.rules.bonusMinDefenders} defenders on the mat.`
        : "The bonus line is not in use for this match.",
    );
  }

  const order = match.events.reduce((max, e) => Math.max(max, e.order), 0) + 1;
  const raid: KabaddiEvent = {
    kind: "raid",
    id: newId(),
    order,
    side,
    touches,
    bonus,
    raiderOut: !!input.raiderOut,
    raiderId: input.raiderId,
    tacklerIds: input.tacklerIds,
    note: input.note,
    half: match.half,
    createdAt: now(),
    createdBy: by,
  };

  return { match: { ...match, events: [...match.events, raid] }, raid };
}

/** A point outside a raid: an opponent stepping out, a card, a penalty. */
export function recordTechnical(match: KabaddiMatch, by: string, side: KabaddiSide, reason: string, points = 1): KabaddiMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  const order = match.events.reduce((max, e) => Math.max(max, e.order), 0) + 1;
  return {
    ...match,
    events: [
      ...match.events,
      { kind: "technical", id: newId(), order, side, points, reason, half: match.half, createdAt: now(), createdBy: by },
    ],
  };
}

/**
 * Undo, with the id of what the scorer believes they are undoing.
 *
 * The id is checked rather than trusted, because two scorers can be looking at the same match and
 * undoing a point someone else just recorded is the one mistake with no trace afterwards.
 */
export function undoLastKabaddi(match: KabaddiMatch, expectedId: string, by: string): KabaddiMatch {
  if (match.status === "closed") throw new KabaddiError("Re-open the match to change it.");
  requireActiveScorer(match, by);
  const live = match.events.filter((e) => !e.undoneAt && !e.deletedAt).sort((a, b) => a.order - b.order);
  const last = live.at(-1);
  if (!last) throw new KabaddiError("There is nothing to undo.");
  if (last.id !== expectedId) throw new KabaddiError("The log has changed. Check the latest entry and try again.");
  return {
    ...match,
    events: match.events.map((e) => (e.id === last.id ? { ...e, undoneAt: now(), undoneBy: by } : e)),
  };
}

export function nextHalf(match: KabaddiMatch, by: string): KabaddiMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  if (match.half >= match.rules.halves) throw new KabaddiError("This is the last half.");
  // Stop the old half before moving on, or its clock keeps running in the background and the
  // half-time interval is counted as play.
  const stopped = stopClock(match, by);
  const next = { ...stopped, half: stopped.half + 1 };
  // The new half starts paused. Teams change ends and the scorer starts it when the whistle goes.
  return audit(next, "half", by, `Half ${next.half} started`);
}

export function closeKabaddiMatch(match: KabaddiMatch, by: string, outcome?: KabaddiMatch["outcome"]): KabaddiMatch {
  if (!hasKabaddiAccess(match, by)) throw new KabaddiError("You don't have scoring access to this match.");
  if (match.status === "closed") throw new KabaddiError("This match is already closed.");
  const halted = stopClock(match, by);
  return audit(
    { ...halted, status: "closed" as const, closedAt: now(), closedBy: by, outcome, activeScorer: undefined },
    "close",
    by,
    outcome ? `Match closed: ${outcome.type}` : "Match closed",
  );
}

export function reopenKabaddiMatch(match: KabaddiMatch, by: string): KabaddiMatch {
  if (!mayReopen(match, by)) throw new KabaddiError("Only the organiser can re-open a closed match.");
  if (match.status !== "closed") throw new KabaddiError("This match is not closed.");
  return audit(
    { ...match, status: "live", autoClosed: undefined, closedAt: undefined, closedBy: undefined, outcome: undefined, activeScorer: by },
    "reopen",
    by,
    "Match re-opened",
  );
}

/** Rules can change mid-match, as in the other sports, but not after the match is closed. */
export function changeKabaddiRules(match: KabaddiMatch, by: string, rules: KabaddiRules): KabaddiMatch {
  if (match.status === "closed") throw new KabaddiError("Re-open the match to change its rules.");
  if (!hasKabaddiAccess(match, by)) throw new KabaddiError("You don't have scoring access to this match.");
  const state = computeKabaddiState(match.events, rules, match.firstRaider);
  void state;
  return audit({ ...match, rules: { ...rules } }, "rules", by, "Rules changed");
}


// --- Match clock -------------------------------------------------------------------------------
// The clock is a log of stamps rather than a stored countdown; see src/lib/kabaddi/clock.ts for why.

function withClock(match: KabaddiMatch, action: "start" | "pause", by: string): KabaddiMatch {
  const event: KabaddiClockEvent = { id: newId(), half: match.half, action, at: now(), by };
  return { ...match, clock: [...(match.clock ?? []), event] };
}

/** Pauses the clock if it is running, and does nothing if it is not. Used when a half or match ends. */
function stopClock(match: KabaddiMatch, by: string): KabaddiMatch {
  return matchClock(match, Date.now()).running ? withClock(match, "pause", by) : match;
}

export function startKabaddiClock(match: KabaddiMatch, by: string): KabaddiMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  if (matchClock(match, Date.now()).running) return match;
  return withClock(match, "start", by);
}

export function pauseKabaddiClock(match: KabaddiMatch, by: string): KabaddiMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  if (!matchClock(match, Date.now()).running) return match;
  return withClock(match, "pause", by);
}

/**
 * One tap on the clock stops or starts it.
 *
 * A kabaddi clock stops many times in a half — an injury, a review, a long argument over a bonus —
 * and the scorer's hands are already busy. A tap on the number they are looking at is the shortest
 * path there is, so the timer itself is the button.
 */
export function toggleKabaddiClock(match: KabaddiMatch, by: string): KabaddiMatch {
  return matchClock(match, Date.now()).running ? pauseKabaddiClock(match, by) : startKabaddiClock(match, by);
}

export const DEFAULT_KABADDI_RULES = KABADDI_RULES;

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
  match: KabaddiMatch,
  by: string,
  side: KabaddiSide,
  playerId: string,
  jersey: string,
): KabaddiMatch {
  if (!hasKabaddiAccess(match, by)) throw new KabaddiError("You don't have scoring access to this match.");
  const clean = jersey.trim();
  if (clean && !/^[0-9]{1,3}$/.test(clean)) throw new KabaddiError("A shirt number is up to three digits.");
  if (!match.sides[side].players.some((p) => p.id === playerId)) {
    throw new KabaddiError("That player is not in this side's squad.");
  }
  // Two players in the same shirt is a scoresheet nobody can read, so it is refused rather than
  // silently allowed and discovered later from the match report.
  const clash = match.sides[side].players.find((p) => p.id !== playerId && (p.jersey ?? "") === clean);
  if (clean && clash) throw new KabaddiError(`${clash.name} already has shirt ${clean}.`);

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
export function setMatchOfficials(match: KabaddiMatch, by: string, officials: Officials): KabaddiMatch {
  if (!hasKabaddiAccess(match, by)) throw new KabaddiError("You don't have scoring access to this match.");
  return { ...match, officials: cleanOfficials(officials) };
}

/** Records which side won the toss. What they chose with it is already stored above. */
export function setTossWinner(match: KabaddiMatch, by: string, side: KabaddiSide): KabaddiMatch {
  if (!hasKabaddiAccess(match, by)) throw new KabaddiError("You don't have scoring access to this match.");
  if (match.status === "closed") throw new KabaddiError("This match is closed.");
  return { ...match, tossWonBy: side };
}
