/**
 * Recording a kabaddi match. Pure functions over the match document, like the rally mutations, so
 * every change can be replayed onto another device's version without a second code path.
 */
import { bonusAvailable, computeKabaddiState, kabaddiState, otherSide } from "./engine";
import { KABADDI_RULES } from "./rules";
import type { KabaddiEvent, KabaddiMatch, KabaddiRules, KabaddiSide, KabaddiTeam } from "./types";

export class KabaddiError extends Error {}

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
    scorerCode: newId(),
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
  return audit({ ...match, status: "live", startedAt: now(), activeScorer: by }, "start", by, "Match started");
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
  return audit({ ...match, half: match.half + 1 }, "half", by, `Half ${match.half + 1} started`);
}

export function closeKabaddiMatch(match: KabaddiMatch, by: string, outcome?: KabaddiMatch["outcome"]): KabaddiMatch {
  if (!hasKabaddiAccess(match, by)) throw new KabaddiError("You don't have scoring access to this match.");
  if (match.status === "closed") throw new KabaddiError("This match is already closed.");
  return audit(
    { ...match, status: "closed", closedAt: now(), closedBy: by, outcome, activeScorer: undefined },
    "close",
    by,
    outcome ? `Match closed: ${outcome.type}` : "Match closed",
  );
}

export function reopenKabaddiMatch(match: KabaddiMatch, by: string): KabaddiMatch {
  if (!isKabaddiOrganiser(match, by)) throw new KabaddiError("Only the organiser can re-open a closed match.");
  if (match.status !== "closed") throw new KabaddiError("This match is not closed.");
  return audit(
    { ...match, status: "live", closedAt: undefined, closedBy: undefined, outcome: undefined, activeScorer: by },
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

export const DEFAULT_KABADDI_RULES = KABADDI_RULES;
