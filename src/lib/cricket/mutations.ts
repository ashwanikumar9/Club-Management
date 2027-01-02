import { cleanOfficials, type Officials } from "../officials";
import { MutationError } from "../errors/mutation";
import { mayReopen } from "../match/access";
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
import { activeEvents, battingSideOf, cricketState, isLegal } from "./engine";
import { ballsInInnings, validateCricketRules } from "./rules";
import { CRICKET_RULES } from "./rules";
import type {
  CricketBall,
  CricketEvent,
  CricketMatch,
  CricketRules,
  CricketSide,
  CricketPlayer,
  Dismissal,
  ExtraKind,
} from "./types";
import { EXTRA_NAME, otherSide } from "./types";

/** Refusals the scorer is shown: a MutationError so the store surfaces it rather than throwing. */
export class CricketError extends MutationError {}

export function hasCricketAccess(match: CricketMatch, by: string): boolean {
  return !!by && (match.organiser === by || match.scorers.includes(by));
}

function requireAccess(match: CricketMatch, by: string) {
  if (!hasCricketAccess(match, by)) throw new CricketError("You don't have scoring access to this match.");
}

function requireLive(match: CricketMatch) {
  if (match.status === "closed") throw new CricketError("This match is closed.");
  if (match.status !== "live") throw new CricketError("Start the match first.");
}

const nextOrder = (match: CricketMatch) => (match.events.at(-1)?.order ?? 0) + 1;

function append(match: CricketMatch, event: CricketEvent): CricketMatch {
  return { ...match, events: [...match.events, event], updatedAt: new Date().toISOString() };
}

const stamp = (match: CricketMatch, by: string) => ({
  id: newId(),
  order: nextOrder(match),
  by,
  at: new Date().toISOString(),
});

export interface NewCricketMatch {
  title: string;
  venue: string;
  livestreamUrl: string;
  rules: CricketRules;
  sides: Record<CricketSide, { name: string; players: { name: string; jersey?: string; cardId?: string }[] }>;
  organiser: string;
  schedule?: { date?: string; time?: string; court?: string };
  tournament?: { id: string; fixtureId: string; label: string };
  entryIds?: Partial<Record<CricketSide, string>>;
}

export function createCricketMatch(input: NewCricketMatch): CricketMatch {
  const error = validateCricketRules(input.rules);
  if (error) throw new CricketError(error);
  const side = (s: { name: string; players: NewCricketMatch["sides"]["A"]["players"] }, fallback: string) => ({
    name: s.name.trim() || fallback,
    players: s.players
      .filter((p) => p.name.trim())
      .map<CricketPlayer>((p) => ({
        id: newId(),
        name: p.name.trim(),
        jersey: p.jersey?.trim() || undefined,
        cardId: p.cardId,
      })),
  });

  const now = new Date().toISOString();
  return {
    id: newId(),
    version: 1,
    sport: "cricket",
    title: input.title.trim(),
    venue: input.venue.trim(),
    livestreamUrl: input.livestreamUrl.trim(),
    status: "scheduled",
    createdAt: now,
    updatedAt: now,
    organiser: input.organiser,
    scorers: [],
    rules: input.rules,
    sides: { A: side(input.sides.A, "Side A"), B: side(input.sides.B, "Side B") },
    innings: 1,
    events: [],
    schedule: input.schedule,
    tournament: input.tournament,
    entryIds: input.entryIds,
  };
}

/** The toss, and what it decided. Both are recorded: winning it and batting are not the same. */
export function setToss(match: CricketMatch, by: string, wonBy: CricketSide, chose: "bat" | "bowl"): CricketMatch {
  requireAccess(match, by);
  if (match.status === "closed") throw new CricketError("This match is closed.");
  const battingFirst = chose === "bat" ? wonBy : otherSide(wonBy);
  return { ...match, toss: { wonBy, chose }, battingFirst, updatedAt: new Date().toISOString() };
}

export function startCricketMatch(match: CricketMatch, by: string): CricketMatch {
  requireAccess(match, by);
  if (match.status !== "scheduled") throw new CricketError("This match has already started.");
  if (!match.battingFirst) throw new CricketError("Record the toss first.");
  return { ...match, status: "live", updatedAt: new Date().toISOString() };
}

/** Who is at the crease: the opening pair, or the batter coming in after a wicket. */
export function setBatters(
  match: CricketMatch,
  by: string,
  strikerId: string,
  nonStrikerId?: string,
): CricketMatch {
  requireAccess(match, by);
  requireLive(match);
  const side = battingSideOf(match, match.innings);
  const squad = match.sides[side].players;
  for (const id of [strikerId, nonStrikerId].filter(Boolean) as string[]) {
    if (!squad.some((p) => p.id === id)) throw new CricketError("That player is not in the batting side.");
  }
  if (nonStrikerId && strikerId === nonStrikerId) {
    throw new CricketError("The two batters must be different players.");
  }
  const state = cricketState(match).current;
  const out = new Set((state?.batting ?? []).filter((b) => b.out).map((b) => b.playerId));
  if (out.has(strikerId) || (nonStrikerId && out.has(nonStrikerId))) {
    throw new CricketError("That batter is already out.");
  }
  return append(match, {
    ...stamp(match, by),
    kind: "batters",
    innings: match.innings,
    strikerId,
    nonStrikerId,
  });
}

/**
 * Adds somebody to a side while the match is on.
 *
 * Squads are optional when a match is made, and at a ground half the names arrive with the players.
 * Without this a match with no squads could be started and then never scored: the first thing it asks
 * for is the opening batter, and there was nobody to choose.
 */
export function addCricketPlayer(match: CricketMatch, by: string, side: CricketSide, name: string, jersey?: string): CricketMatch {
  requireAccess(match, by);
  if (match.status === "closed") throw new CricketError("This match is closed.");
  const clean = name.trim();
  if (!clean) throw new CricketError("Type the player's name.");
  const players = match.sides[side].players;
  if (players.length >= 20) throw new CricketError("Twenty players is as many as a side can have.");
  if (players.some((p) => p.name.toLowerCase() === clean.toLowerCase())) throw new CricketError(`${clean} is already in ${match.sides[side].name}.`);
  const player: CricketPlayer = { id: newId(), name: clean, jersey: jersey?.trim() || undefined };
  return {
    ...match,
    sides: { ...match.sides, [side]: { ...match.sides[side], players: [...players, player] } },
    updatedAt: new Date().toISOString(),
  };
}

/** Who bowls the next over. */
export function setBowler(match: CricketMatch, by: string, bowlerId: string): CricketMatch {
  requireAccess(match, by);
  requireLive(match);
  const innings = cricketState(match).current;
  if (!innings) throw new CricketError("This innings has not started.");
  const squad = match.sides[innings.bowlingSide].players;
  if (!squad.some((p) => p.id === bowlerId)) throw new CricketError("That player is not in the fielding side.");
  if (innings.bowlerId) throw new CricketError("An over is already under way.");
  if (bowlerId === innings.previousBowlerId) {
    throw new CricketError("A bowler cannot bowl two overs in a row.");
  }
  if (match.rules.maxOversPerBowler > 0) {
    const bowled = innings.bowling.find((b) => b.playerId === bowlerId)?.legalBalls ?? 0;
    if (bowled >= match.rules.maxOversPerBowler * match.rules.ballsPerOver) {
      const name = squad.find((p) => p.id === bowlerId)?.name ?? "That bowler";
      throw new CricketError(`${name} has bowled their ${match.rules.maxOversPerBowler} overs.`);
    }
  }
  return append(match, { ...stamp(match, by), kind: "bowler", innings: match.innings, bowlerId });
}

/** The only ways out on a free hit, which are the ways out off a no ball. */
export const FREE_HIT_WICKETS: Dismissal["how"][] = ["run_out", "obstructing", "hit_twice"];

export interface NewBall {
  batRuns?: number;
  extra?: ExtraKind;
  extraRuns?: number;
  wicket?: Dismissal;
  boundary?: "four" | "six";
}

/**
 * One delivery.
 *
 * The checks here are the ones a scorer would otherwise discover three overs later: a ball with
 * nobody facing it, a wicket on a free hit that was not a run-out, a boundary recorded as three.
 */
export function recordBall(match: CricketMatch, by: string, ball: NewBall): { match: CricketMatch; ball: CricketBall } {
  requireAccess(match, by);
  requireLive(match);
  const innings = cricketState(match).current;
  if (!innings) throw new CricketError("This innings has not started.");
  if (innings.closed) throw new CricketError("This innings is over.");
  if (!innings.strikerId) throw new CricketError("Choose who is on strike first.");
  if (!innings.bowlerId) throw new CricketError("Choose who is bowling this over first.");

  const batRuns = ball.batRuns ?? 0;
  const extraRuns = ball.extraRuns ?? 0;
  if (batRuns < 0 || batRuns > 8) throw new CricketError("Runs off the bat must be between 0 and 8.");
  if (extraRuns < 0 || extraRuns > 8) throw new CricketError("Extra runs must be between 0 and 8.");
  if ((ball.extra === "wide" || ball.extra === "bye" || ball.extra === "leg_bye") && batRuns > 0) {
    throw new CricketError("A wide, bye or leg bye scores no runs off the bat.");
  }
  if (ball.boundary === "four" && batRuns + extraRuns !== 4) {
    throw new CricketError("A four has to be four runs.");
  }
  if (ball.boundary === "six" && batRuns + extraRuns !== 6) {
    throw new CricketError("A six has to be six runs.");
  }
  if (ball.wicket) {
    if (innings.freeHit && !FREE_HIT_WICKETS.includes(ball.wicket.how)) {
      throw new CricketError("On a free hit a batter can only be run out, obstructing, or hit the ball twice.");
    }
    if (ball.extra === "wide" && !["run_out", "stumped", "hit_wicket", "obstructing"].includes(ball.wicket.how)) {
      throw new CricketError("Off a wide a batter can only be run out, stumped, hit wicket, or obstructing.");
    }
    if (ball.extra === "no_ball" && !["run_out", "obstructing", "hit_twice"].includes(ball.wicket.how)) {
      throw new CricketError("Off a no ball a batter can only be run out, obstructing, or hit the ball twice.");
    }
    const outId = ball.wicket.playerId ?? innings.strikerId;
    if (outId !== innings.strikerId && outId !== innings.nonStrikerId) {
      throw new CricketError("Only a batter at the crease can be out.");
    }
  }

  const made: CricketBall = {
    ...stamp(match, by),
    kind: "ball",
    innings: match.innings,
    batRuns,
    extra: ball.extra,
    extraRuns,
    wicket: ball.wicket,
    boundary: ball.boundary,
  };
  return { match: append(match, made), ball: made };
}

/** Takes back the last thing recorded. The event stays in the log, marked undone. */
export function undoLastCricket(match: CricketMatch, targetId: string, by: string): CricketMatch {
  requireAccess(match, by);
  if (match.status === "closed") throw new CricketError("This match is closed.");
  const target = match.events.find((e) => e.id === targetId);
  if (!target) throw new CricketError("That entry is not in this match.");
  if (activeEvents(match.events).every((e) => e.id !== targetId)) {
    throw new CricketError("That entry has already been taken back.");
  }
  return append(match, { ...stamp(match, by), kind: "undo", targetId });
}

/**
 * What undo would take back, in words, or null when there is nothing.
 *
 * A button that says "undo" and not what makes the scorer press it to find out. Starting the second
 * innings counts as a step too: it is the last thing that happened, so it is the first to go back.
 */
export function nextCricketUndo(match: CricketMatch): string | null {
  if (match.status !== "live") return null;
  const last = activeEvents(match.events).at(-1);
  if (match.innings > 1 && !activeEvents(match.events).some((e) => e.innings === match.innings)) {
    return "the start of the second innings";
  }
  if (!last) return null;
  const name = (id?: string) => [...match.sides.A.players, ...match.sides.B.players].find((p) => p.id === id)?.name ?? "a player";
  switch (last.kind) {
    case "batters":
      return `${name(last.nonStrikerId && !last.strikerId ? last.nonStrikerId : last.strikerId)} at the crease`;
    case "bowler":
      return `${name(last.bowlerId)} to bowl`;
    case "retire":
      return `${name(last.playerId)} retiring`;
    case "penalty":
      return `${last.runs} penalty runs to ${match.sides[last.side].name}`;
    case "innings_end":
      return "the end of the innings";
    case "ball": {
      if (last.wicket) return "the wicket";
      if (last.extra) return `the ${EXTRA_NAME[last.extra].toLowerCase()}`;
      return last.batRuns === 0 ? "the dot ball" : `the ${last.batRuns}`;
    }
  }
}

/** Takes back the last thing that happened, including moving on to the second innings. */
export function stepBackCricket(match: CricketMatch, by: string): CricketMatch {
  requireAccess(match, by);
  requireLive(match);
  const active = activeEvents(match.events);
  // The change of innings is not in the log, so it is undone by going back rather than by naming an
  // event. Undoing the last ball of the first innings from inside the second would rewrite a target
  // the other side is already chasing.
  if (match.innings > 1 && !active.some((e) => e.innings === match.innings)) {
    return { ...match, innings: match.innings - 1, updatedAt: new Date().toISOString() };
  }
  const last = active.at(-1);
  if (!last) throw new CricketError("There is nothing to take back.");
  return undoLastCricket(match, last.id, by);
}

/** Opens a closed match again, for the mistake somebody notices on the way home. */
export function reopenCricketMatch(match: CricketMatch, by: string): CricketMatch {
  if (!mayReopen(match, by)) throw new CricketError("Only the organiser can re-open a closed match.");
  if (match.status !== "closed") throw new CricketError("This match is not closed.");
  return { ...match, status: "live", autoClosed: undefined, outcome: undefined, updatedAt: new Date().toISOString() };
}

/** A batter walks off: retired hurt, who may return, or retired out, who may not. */
export function retireBatter(match: CricketMatch, by: string, playerId: string, out: boolean): CricketMatch {
  requireAccess(match, by);
  requireLive(match);
  const innings = cricketState(match).current;
  if (!innings) throw new CricketError("This innings has not started.");
  if (playerId !== innings.strikerId && playerId !== innings.nonStrikerId) {
    throw new CricketError("Only a batter at the crease can retire.");
  }
  return append(match, { ...stamp(match, by), kind: "retire", innings: match.innings, playerId, out });
}

/** Penalty runs from the umpire, which belong to the side rather than to a batter. */
export function recordPenalty(
  match: CricketMatch,
  by: string,
  side: CricketSide,
  runs: number,
  note?: string,
): CricketMatch {
  requireAccess(match, by);
  requireLive(match);
  if (runs < 1 || runs > 10) throw new CricketError("Penalty runs must be between 1 and 10.");
  return append(match, {
    ...stamp(match, by),
    kind: "penalty",
    innings: match.innings,
    side,
    runs,
    note: note?.trim() || undefined,
  });
}

/** Ends the innings: declared, or stopped for rain, or because the scorer says so. */
export function endInnings(
  match: CricketMatch,
  by: string,
  reason: "declared" | "stopped" | "all_out" | "overs" | "target" = "declared",
): CricketMatch {
  requireAccess(match, by);
  requireLive(match);
  const innings = cricketState(match).current;
  if (!innings) throw new CricketError("This innings has not started.");
  if (innings.closed) throw new CricketError("This innings is already over.");
  return append(match, { ...stamp(match, by), kind: "innings_end", innings: match.innings, reason });
}

/**
 * Moves on to the second innings.
 *
 * Separate from ending the first, because between the two somebody has to be told the target and
 * the sides have to change over — and because a scorer who taps "end innings" by mistake should
 * not find the match has already turned around.
 */
export function startNextInnings(match: CricketMatch, by: string): CricketMatch {
  requireAccess(match, by);
  requireLive(match);
  const state = cricketState(match);
  if (!state.current?.closed) throw new CricketError("The innings is still being played.");
  if (match.innings >= 2) throw new CricketError("Both innings have been played.");
  return { ...match, innings: match.innings + 1, updatedAt: new Date().toISOString() };
}

export function closeCricketMatch(match: CricketMatch, by: string): CricketMatch {
  requireAccess(match, by);
  if (match.status === "closed") throw new CricketError("This match is already closed.");
  return { ...match, status: "closed", updatedAt: new Date().toISOString() };
}

/** A match that never produced a result: rain, a forfeit, or a side that did not turn up. */
export function setCricketOutcome(
  match: CricketMatch,
  by: string,
  outcome: { type: "no_result" | "forfeit" | "abandoned"; winner?: CricketSide; note?: string },
): CricketMatch {
  requireAccess(match, by);
  if (outcome.type === "forfeit" && !outcome.winner) {
    throw new CricketError("Say which side the forfeit went to.");
  }
  return { ...match, outcome, status: "closed", updatedAt: new Date().toISOString() };
}

export function changeCricketRules(match: CricketMatch, by: string, rules: CricketRules): CricketMatch {
  requireAccess(match, by);
  if (match.status === "closed") throw new CricketError("This match is closed.");
  const error = validateCricketRules(rules);
  if (error) throw new CricketError(error);
  const bowled = activeEvents(match.events).filter((e) => e.kind === "ball" && isLegal(e)).length;
  if (bowled > ballsInInnings(rules)) {
    throw new CricketError(`More than ${rules.oversPerInnings} overs have already been bowled.`);
  }
  return { ...match, rules, updatedAt: new Date().toISOString() };
}

export function setPlayerJersey(
  match: CricketMatch,
  by: string,
  side: CricketSide,
  playerId: string,
  jersey: string,
): CricketMatch {
  requireAccess(match, by);
  const clean = jersey.trim();
  if (clean && !/^\d{1,3}$/.test(clean)) throw new CricketError("A shirt number is up to three digits.");
  const players = match.sides[side].players;
  if (!players.some((p) => p.id === playerId)) throw new CricketError("That player is not in this side.");
  const clash = players.find((p) => p.id !== playerId && (p.jersey ?? "") === clean && clean);
  if (clash) throw new CricketError(`${clash.name} already has shirt ${clean}.`);
  return {
    ...match,
    sides: {
      ...match.sides,
      [side]: {
        ...match.sides[side],
        players: players.map((p) => (p.id === playerId ? { ...p, jersey: clean || undefined } : p)),
      },
    },
    updatedAt: new Date().toISOString(),
  };
}

export function setMatchOfficials(match: CricketMatch, by: string, officials: Officials): CricketMatch {
  requireAccess(match, by);
  return { ...match, officials: cleanOfficials(officials), updatedAt: new Date().toISOString() };
}

export { CRICKET_RULES };
