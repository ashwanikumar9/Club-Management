/**
 * Who may score a match, and who is scoring it now. One set of rules for every sport.
 *
 * These began as the racket sports' own. The sports added later copied the message "take over scoring to
 * continue" and not the means of doing it, so a volunteer whose phone died took the match with them, and
 * nobody but the person who made a match could be let in to score it at all.
 */
import { MutationError } from "../errors/mutation";
import type { AnySport } from "../sports";
import type { TakeoverRequest } from "../rally/types";

type ScorerRef = string | { user: string; addedBy: string; addedAt: string };

export interface Scorable {
  id: string;
  version: number;
  sport: AnySport;
  organiser: string;
  status: "scheduled" | "live" | "closed";
  scorers: ScorerRef[];
  activeScorer?: string;
  takeoverRequest?: TakeoverRequest;
  history?: { id: string; at: string; by: string; kind: string; summary: string }[];
}

const now = () => new Date().toISOString();
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

/** Cricket and athletics keep a plain list of people, and let any of them record at any time. */
export const oneScorerAtATime = (m: Pick<Scorable, "sport">) => m.sport !== "cricket" && m.sport !== "athletics";

const userOf = (s: ScorerRef) => (typeof s === "string" ? s : s.user);

/** Everybody listed on the match besides the organiser, however the sport stores them. */
export const scorersOf = (m: Scorable): { user: string; addedBy?: string }[] =>
  m.scorers.map((s) => (typeof s === "string" ? { user: s } : { user: s.user, addedBy: s.addedBy }));

function audit<T extends Scorable>(m: T, by: string, summary: string): T {
  if (!m.history) return m;
  return { ...m, history: [...m.history, { id: newId(), at: now(), by, kind: "scorer", summary }] };
}

const withScorer = <T extends Scorable>(m: T, user: string, addedBy: string): T =>
  ({ ...m, scorers: [...m.scorers, oneScorerAtATime(m) ? { user, addedBy, addedAt: now() } : user] }) as T;

export function isOrganiser(m: Pick<Scorable, "organiser">, user: string | null): boolean {
  return !!user && m.organiser === user;
}

/** The organiser, or anyone given scoring access. */
export function hasScoringAccess(m: Pick<Scorable, "organiser" | "scorers">, user: string | null): boolean {
  return !!user && (isOrganiser(m, user) || m.scorers.some((s) => userOf(s) === user));
}

/**
 * Who may open a closed match again: the organiser always, and anybody who was scoring it if it closed by
 * itself. Rain can hold up a game for longer than an hour, and the organiser may be at another ground.
 */
export function mayReopen(m: Pick<Scorable, "organiser" | "scorers"> & { autoClosed?: boolean }, user: string | null): boolean {
  return isOrganiser(m, user) || (!!m.autoClosed && hasScoringAccess(m, user));
}

function requireAccess(m: Scorable, by: string) {
  if (!hasScoringAccess(m, by)) {
    throw new MutationError("You don't have scoring access to this match. Ask the organiser or a scorer to add you.");
  }
}

/** The secret part of a scoring link. Long enough not to be guessed, from a generator meant for secrets. */
export function inviteCode(): string {
  const letters = "abcdefghijkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => letters[b % letters.length]).join("");
}

/**
 * Somebody let in by the scoring link, once its code has been checked.
 *
 * Joining grants access, not control: the person still has to take over scoring, so a late arrival
 * cannot silently seize a live match.
 */
export function joinedByLink<T extends Scorable>(m: T, user: string): T {
  if (m.status === "closed") throw new MutationError("This match is closed.");
  if (hasScoringAccess(m, user)) return m;
  return audit(withScorer(m, user, m.organiser), user, `${user} joined as a scorer through the link`);
}

export function addScorer<T extends Scorable>(m: T, by: string, user: string): T {
  requireAccess(m, by);
  if (m.status === "closed") throw new MutationError("Scorers can't be added after the match is closed.");
  if (hasScoringAccess(m, user)) throw new MutationError(`${user} already has scoring access.`);
  return audit(withScorer(m, user, by), by, `${by} gave scoring access to ${user}`);
}

export function removeScorer<T extends Scorable>(m: T, by: string, user: string): T {
  if (!isOrganiser(m, by)) throw new MutationError("Only the organiser can remove scorers.");
  if (!m.scorers.some((s) => userOf(s) === user)) throw new MutationError(`${user} is not a scorer on this match.`);
  const updated = {
    ...voidTakeover(m),
    scorers: m.scorers.filter((s) => userOf(s) !== user),
    activeScorer: m.activeScorer === user ? undefined : m.activeScorer,
  };
  return audit(updated, by, `${by} removed scoring access for ${user}`);
}

/** Seconds the active scorer has to decline a take-over request before scoring passes automatically. */
export const TAKEOVER_SECONDS = 15;

export function pendingTakeover(m: Scorable): TakeoverRequest | undefined {
  return m.takeoverRequest?.status === "pending" ? m.takeoverRequest : undefined;
}

function decideTakeover<T extends Scorable>(m: T, status: TakeoverRequest["status"], at: Date): T {
  return { ...m, takeoverRequest: { ...m.takeoverRequest!, status, decidedAt: at.toISOString() } };
}

/** Cancels a pending request when control changes some other way (hand-over, removal, close). */
export function voidTakeover<T extends Scorable>(m: T, at: Date = new Date()): T {
  return pendingTakeover(m) ? decideTakeover(m, "cancelled", at) : m;
}

/**
 * Asks to take over scoring. With nobody scoring, or when the organiser asks, control is taken immediately.
 * Otherwise the active scorer gets TAKEOVER_SECONDS to allow or decline; silence counts as allowing
 * (see settleTakeover).
 */
export function requestTakeover<T extends Scorable>(m: T, by: string, at: Date = new Date()): T {
  requireAccess(m, by);
  if (m.status !== "live") throw new MutationError("Scoring can only be taken over while the match is live.");
  if (m.activeScorer === by) return m;
  if (!m.activeScorer) {
    return audit({ ...voidTakeover(m, at), activeScorer: by }, by, `${by} took over scoring`);
  }
  if (isOrganiser(m, by)) {
    // The organiser never needs permission; this also overrides any pending request.
    return audit({ ...voidTakeover(m, at), activeScorer: by }, by, `${by} took over scoring from ${m.activeScorer} as organiser`);
  }
  const pending = pendingTakeover(m);
  if (pending) {
    throw new MutationError(
      pending.from === by ? "You have already asked to take over." : `${pending.from} has already asked to take over. Try again shortly.`,
    );
  }
  const request: TakeoverRequest = {
    id: newId(),
    from: by,
    to: m.activeScorer,
    requestedAt: at.toISOString(),
    expiresAt: new Date(at.getTime() + TAKEOVER_SECONDS * 1000).toISOString(),
    status: "pending",
  };
  return { ...m, takeoverRequest: request };
}

/** The active scorer allows or declines a pending take-over request. */
export function respondToTakeover<T extends Scorable>(m: T, by: string, allow: boolean, at: Date = new Date()): T {
  const settled = settleTakeover(m, at);
  if (settled !== m) return settled; // already timed out: scoring has passed on
  const pending = pendingTakeover(m);
  if (!pending) throw new MutationError("There is no take-over request to answer.");
  if (pending.to !== by || m.activeScorer !== by) throw new MutationError("Only the current scorer can answer this request.");
  if (!allow) {
    return audit(decideTakeover(m, "declined", at), by, `${by} declined ${pending.from}'s request to take over scoring`);
  }
  return audit({ ...decideTakeover(m, "allowed", at), activeScorer: pending.from }, by, `${by} handed scoring over to ${pending.from} on request`);
}

export function cancelTakeover<T extends Scorable>(m: T, by: string, at: Date = new Date()): T {
  const pending = pendingTakeover(m);
  if (!pending || pending.from !== by) throw new MutationError("You have no pending take-over request.");
  return decideTakeover(m, "cancelled", at);
}

/**
 * Completes a pending request whose time is up. Any device with the match open may call this; it returns
 * the same match object when there is nothing to do.
 */
export function settleTakeover<T extends Scorable>(m: T, at: Date = new Date()): T {
  const pending = pendingTakeover(m);
  if (!pending || at.getTime() < new Date(pending.expiresAt).getTime()) return m;
  if (m.status !== "live" || m.activeScorer !== pending.to || !hasScoringAccess(m, pending.from)) {
    return decideTakeover(m, "cancelled", at);
  }
  return audit(
    { ...decideTakeover(m, "auto", at), activeScorer: pending.from },
    pending.from,
    `${pending.from} took over scoring from ${pending.to} (no response within ${TAKEOVER_SECONDS} seconds)`,
  );
}

/** The current scorer passes control to another person with scoring access. */
export function handOverScoring<T extends Scorable>(m: T, by: string, to: string): T {
  requireAccess(m, by);
  if (m.activeScorer !== by) throw new MutationError("Only whoever is scoring now can hand it over.");
  if (!hasScoringAccess(m, to)) throw new MutationError(`${to} doesn't have scoring access.`);
  if (to === by) return m;
  return audit({ ...voidTakeover(m), activeScorer: to }, by, `${by} handed scoring over to ${to}`);
}
