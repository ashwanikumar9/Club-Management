/**
 * Recording a football match. Pure functions over the match document, as in the other three sports,
 * so a change can be replayed onto another device's version without a second code path.
 */
import { matchClock } from "./clock";
import { cleanOfficials, type Officials } from "../officials";
import type { FootballClockEvent } from "./clock";
import { footballState, nextShootoutSide, otherSide } from "./engine";
import { FOOTBALL_RULES, lastPlayingPeriod, periodKind, periodsInMatch } from "./rules";
import type { ActionKind, FootballEvent, FootballMatch, FootballRules, FootballSide, FootballTeam, GoalKind } from "./types";

import { MutationError } from "../errors/mutation";
import { mayReopen } from "../match/access";

/** Refusals the scorer is shown: FootballError is a MutationError so the store surfaces it rather than throwing. */
export class FootballError extends MutationError {}

const now = () => new Date().toISOString();
const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export interface NewFootballMatchInput {
  title: string;
  venue: string;
  livestreamUrl: string;
  rules: FootballRules;
  sides: Record<
    FootballSide,
    { name: string; players: { name: string; jersey?: string; cardId?: string; starting?: boolean; keeper?: boolean }[] }
  >;
  organiser: string;
  scorers?: string[];
}

export function createFootballMatch(input: NewFootballMatchInput): FootballMatch {
  const side = (key: FootballSide): FootballTeam => ({
    name: input.sides[key].name.trim() || (key === "A" ? "Side A" : "Side B"),
    players: input.sides[key].players
      .filter((p) => p.name.trim())
      .map((p) => ({
        id: newId(),
        name: p.name.trim(),
        jersey: p.jersey?.trim() || undefined,
        cardId: p.cardId,
        starting: p.starting,
        keeper: p.keeper,
      })),
  });

  return {
    id: newId(),
    sport: "football",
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
    period: 1,
    events: [],
    history: [],
    createdAt: now(),
    version: 0,
  };
}

function audit(match: FootballMatch, kind: string, by: string, summary: string): FootballMatch {
  return { ...match, history: [...match.history, { id: newId(), at: now(), by, kind, summary }] };
}

const requireLive = (match: FootballMatch) => {
  if (match.status !== "live") throw new FootballError("Scoring is only possible while the match is live.");
};

export function isFootballOrganiser(match: FootballMatch, user: string | null): boolean {
  return !!user && match.organiser === user;
}

export function hasFootballAccess(match: FootballMatch, user: string | null): boolean {
  return !!user && (isFootballOrganiser(match, user) || match.scorers.some((s) => s.user === user));
}

function requireActiveScorer(match: FootballMatch, by: string) {
  if (!hasFootballAccess(match, by)) throw new FootballError("You don't have scoring access to this match.");
  if (match.activeScorer !== by) {
    throw new FootballError(
      match.activeScorer
        ? `${match.activeScorer} is scoring this match. Take over scoring to continue.`
        : "Nobody is scoring this match. Take over scoring to continue.",
    );
  }
}

const nextOrder = (match: FootballMatch) => match.events.reduce((max, e) => Math.max(max, e.order), 0) + 1;
const clockNow = (match: FootballMatch) => matchClock(match, Date.now()).elapsedMs;

/** Who kicks off, recorded because the scoresheet and the feed both report it. */
export function setKickOff(match: FootballMatch, by: string, side: FootballSide): FootballMatch {
  if (!hasFootballAccess(match, by)) throw new FootballError("You don't have scoring access to this match.");
  if (match.status === "closed") throw new FootballError("This match is closed.");
  return audit({ ...match, kickOff: side }, "toss", by, `${match.sides[side].name} kick off`);
}

export function startFootballMatch(match: FootballMatch, by: string): FootballMatch {
  if (!hasFootballAccess(match, by)) throw new FootballError("You don't have scoring access to this match.");
  if (match.status !== "scheduled") throw new FootballError("This match has already started.");
  if (!match.kickOff) throw new FootballError("Record the toss before starting: who kicks off?");
  const started = { ...match, status: "live" as const, startedAt: now(), activeScorer: by };
  return audit(withClock(started, "start", by), "start", by, "Match started");
}

export interface GoalInput {
  /** The side the goal counts for. For an own goal, the side that benefits. */
  side: FootballSide;
  how?: GoalKind;
  /** The player who kicked it: on the opposing side when this is an own goal. */
  scorerId?: string;
  assistId?: string;
  note?: string;
  atMs?: number;
}

/**
 * Records a goal.
 *
 * Unlike the other sports, the side is asked for rather than derived: either side can score at any
 * moment, which is the whole shape of football and not something the app can infer.
 *
 * An own goal is stored with `side` as the side that benefits and `scorerId` as the player who put
 * it in — who is on the other team. An assist on an own goal or a penalty is refused rather than
 * silently dropped, because neither exists and recording one would put a fictitious assist on a
 * player's card.
 */
export function recordGoal(match: FootballMatch, by: string, input: GoalInput): { match: FootballMatch; goal: FootballEvent } {
  requireLive(match);
  requireActiveScorer(match, by);
  if (periodKind(match.rules, match.period) === "shootout") {
    throw new FootballError("The shootout is on: record kicks rather than goals.");
  }

  const how = input.how ?? "open_play";
  if (input.assistId && (how === "own_goal" || how === "penalty")) {
    throw new FootballError(how === "penalty" ? "A penalty has no assist." : "An own goal has no assist.");
  }
  if (input.scorerId) {
    const scoringSide = how === "own_goal" ? otherSide(input.side) : input.side;
    if (!match.sides[scoringSide].players.some((p) => p.id === input.scorerId)) {
      throw new FootballError(
        how === "own_goal"
          ? "An own goal is credited to a player on the other side."
          : "That player is not in this side's squad.",
      );
    }
  }
  if (input.assistId && !match.sides[input.side].players.some((p) => p.id === input.assistId)) {
    throw new FootballError("The assist must be a player on the scoring side.");
  }

  const goal: FootballEvent = {
    kind: "goal",
    id: newId(),
    order: nextOrder(match),
    side: input.side,
    how,
    scorerId: input.scorerId,
    assistId: input.assistId,
    note: input.note,
    period: match.period,
    atMs: input.atMs ?? clockNow(match),
    createdAt: now(),
    createdBy: by,
  };

  return { match: { ...match, events: [...match.events, goal] }, goal };
}

/**
 * A player action: a shot, a save, a dribble, a foul.
 *
 * None of these change the score, so they are recorded freely and undone freely. They exist so a
 * player card says something about a player who did not score, which in football is almost everyone
 * in almost every match.
 *
 * There is deliberately no "pass": see the ActionKind comment in ./types.ts.
 */
export function recordAction(
  match: FootballMatch,
  by: string,
  input: { side: FootballSide; how: ActionKind; playerId?: string; atMs?: number },
): FootballMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  if (periodKind(match.rules, match.period) === "shootout") {
    throw new FootballError("The shootout is on: record kicks rather than actions.");
  }
  if (input.playerId && !match.sides[input.side].players.some((p) => p.id === input.playerId)) {
    throw new FootballError("That player is not in this side's squad.");
  }
  return {
    ...match,
    events: [
      ...match.events,
      {
        kind: "action",
        id: newId(),
        order: nextOrder(match),
        side: input.side,
        how: input.how,
        playerId: input.playerId,
        period: match.period,
        atMs: input.atMs ?? clockNow(match),
        createdAt: now(),
        createdBy: by,
      },
    ],
  };
}

/** A booking. A second yellow becomes a sending-off on its own; see the engine. */
export function recordCard(
  match: FootballMatch,
  by: string,
  input: { side: FootballSide; playerId?: string; colour: "yellow" | "red"; reason?: string; atMs?: number },
): FootballMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  if (input.playerId && !match.sides[input.side].players.some((p) => p.id === input.playerId)) {
    throw new FootballError("That player is not in this side's squad.");
  }
  if (input.playerId && footballState(match).sides[input.side].sentOff.includes(input.playerId)) {
    const name = match.sides[input.side].players.find((p) => p.id === input.playerId)?.name ?? "That player";
    throw new FootballError(`${name} has already been sent off.`);
  }
  return {
    ...match,
    events: [
      ...match.events,
      {
        kind: "card",
        id: newId(),
        order: nextOrder(match),
        side: input.side,
        playerId: input.playerId,
        colour: input.colour,
        reason: input.reason,
        period: match.period,
        atMs: input.atMs ?? clockNow(match),
        createdAt: now(),
        createdBy: by,
      },
    ],
  };
}

/** A substitution, refused once the side has used its allowance. */
export function recordSubstitution(
  match: FootballMatch,
  by: string,
  input: { side: FootballSide; offId?: string; onId?: string; atMs?: number },
): FootballMatch {
  requireLive(match);
  requireActiveScorer(match, by);

  const state = footballState(match);
  if (state.sides[input.side].subsLeft <= 0) {
    throw new FootballError(`${match.sides[input.side].name} have used all ${match.rules.substitutions} substitutions.`);
  }
  if (input.onId && state.sides[input.side].onPitch.includes(input.onId)) {
    throw new FootballError("That player is already on the pitch.");
  }
  if (input.offId && !state.sides[input.side].onPitch.includes(input.offId)) {
    throw new FootballError("That player is not on the pitch.");
  }
  // With no names typed there is nobody to choose, and the change is counted on its own. With names, an
  // empty one would use up a substitution and change nobody.
  if (match.sides[input.side].players.length > 0 && (!input.offId || !input.onId)) {
    throw new FootballError("Choose who is going off and who is coming on.");
  }

  return {
    ...match,
    events: [
      ...match.events,
      {
        kind: "substitution",
        id: newId(),
        order: nextOrder(match),
        side: input.side,
        offId: input.offId,
        onId: input.onId,
        period: match.period,
        atMs: input.atMs ?? clockNow(match),
        createdAt: now(),
        createdBy: by,
      },
    ],
  };
}

/** One kick of the shootout. The side is derived: kicks alternate. */
export function recordShootoutKick(
  match: FootballMatch,
  by: string,
  input: { scored: boolean; playerId?: string; side?: FootballSide },
): FootballMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  if (periodKind(match.rules, match.period) !== "shootout") {
    throw new FootballError("The shootout has not started.");
  }
  const state = footballState(match);
  if (state.shootoutWinner) throw new FootballError("The shootout is already decided.");

  const side = input.side ?? nextShootoutSide(state);
  return {
    ...match,
    events: [
      ...match.events,
      {
        kind: "shootout",
        id: newId(),
        order: nextOrder(match),
        side,
        playerId: input.playerId,
        scored: input.scored,
        createdAt: now(),
        createdBy: by,
      },
    ],
  };
}

/**
 * Undo, with the id of what the scorer believes they are undoing.
 *
 * Checked rather than trusted: two scorers can be watching the same match, and undoing a goal
 * somebody else just recorded is the one mistake that leaves no trace afterwards.
 */
export function undoLastFootball(match: FootballMatch, expectedId: string, by: string): FootballMatch {
  if (match.status === "closed") throw new FootballError("Re-open the match to change it.");
  requireActiveScorer(match, by);
  const live = match.events.filter((e) => !e.undoneAt && !e.deletedAt).sort((a, b) => a.order - b.order);
  const last = live.at(-1);
  if (!last) throw new FootballError("There is nothing to undo.");
  if (last.id !== expectedId) throw new FootballError("The log has changed. Check the latest entry and try again.");
  return {
    ...match,
    events: match.events.map((e) => (e.id === last.id ? { ...e, undoneAt: now(), undoneBy: by } : e)),
  };
}

/**
 * Ends the period and starts the next.
 *
 * Extra time and the shootout are skipped when the sides are not level, because they only exist to
 * separate them: a side two goals up at full time does not play extra time, and a scorer should not
 * have to press through two empty periods to close the match.
 */
export function nextPeriod(match: FootballMatch, by: string): FootballMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  if (match.period >= periodsInMatch(match.rules)) throw new FootballError("This is the last period.");

  const state = footballState(match);
  const regulationOver = match.period >= Math.max(1, match.rules.halves);
  if (regulationOver && state.leader !== null) {
    throw new FootballError("The sides are not level, so there is nothing left to play. Close the match instead.");
  }

  const stopped = stopClock(match, by);
  // Jump straight to the shootout when the rules allow no extra time, rather than walking the
  // scorer through periods this competition does not play.
  const target =
    stopped.period === Math.max(1, stopped.rules.halves) && !stopped.rules.extraTime && stopped.rules.penaltyShootout
      ? lastPlayingPeriod(stopped.rules) + 1
      : stopped.period + 1;

  const next = { ...stopped, period: target };
  return audit(next, "period", by, `${periodName(next)} started`);
}

const periodName = (match: FootballMatch): string => {
  const kind = periodKind(match.rules, match.period);
  if (kind === "shootout") return "Penalty shootout";
  return `Period ${match.period}`;
};

/**
 * Adds extra time to a level match that was not set up to play it.
 *
 * Competitions decide this differently and often late: a league match that turns into a play-off, a
 * school final nobody expected to be level, an organiser who set the match up as a group game. So
 * rather than making the scorer re-create the match under different rules, extra time can be added
 * to the one being played — and because it is added as a rules change, the extra periods are scored
 * by exactly the same engine and counted in exactly the same totals.
 *
 * Refused when the sides are not level, because extra time exists only to separate them.
 */
export function addExtraTime(match: FootballMatch, by: string): FootballMatch {
  if (!hasFootballAccess(match, by)) throw new FootballError("You don't have scoring access to this match.");
  if (match.status === "closed") throw new FootballError("Re-open the match to add extra time.");
  if (match.rules.extraTime) throw new FootballError("This match already plays extra time.");
  if (periodKind(match.rules, match.period) === "shootout") {
    throw new FootballError("The shootout has started, so extra time can no longer be added.");
  }
  const state = footballState(match);
  if (state.leader !== null) throw new FootballError("The sides are not level, so there is no extra time to play.");

  const rules = { ...match.rules, extraTime: true };
  return audit({ ...match, rules }, "rules", by, "Extra time added");
}

/**
 * Adds a penalty shootout to a level match that was not set up to play one.
 *
 * The counterpart to `addExtraTime`, and the one a knockout actually needs: a final that is level
 * with no shootout in its rules has no way to finish at all.
 */
export function addPenaltyShootout(match: FootballMatch, by: string): FootballMatch {
  if (!hasFootballAccess(match, by)) throw new FootballError("You don't have scoring access to this match.");
  if (match.status === "closed") throw new FootballError("Re-open the match to add penalties.");
  if (match.rules.penaltyShootout) throw new FootballError("This match already plays penalties.");
  const state = footballState(match);
  if (state.leader !== null) throw new FootballError("The sides are not level, so there are no penalties to take.");

  const rules = { ...match.rules, penaltyShootout: true };
  return audit({ ...match, rules }, "rules", by, "Penalty shootout added");
}

/**
 * Moves a level match straight to penalties, skipping extra time.
 *
 * The AIFF sub-junior format does exactly this, and so does most school and district football: there
 * is no appetite for thirty more minutes on a Sunday afternoon. Separate from `nextPeriod` because
 * that walks through the periods in order, which is the right behaviour when extra time is being
 * played and the wrong one when it is being skipped.
 */
export function goToPenalties(match: FootballMatch, by: string): FootballMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  const state = footballState(match);
  if (state.leader !== null) throw new FootballError("The sides are not level, so there are no penalties to take.");
  if (match.period < Math.max(1, match.rules.halves)) {
    throw new FootballError("Normal time is not over yet.");
  }
  if (periodKind(match.rules, match.period) === "shootout") throw new FootballError("The shootout has already started.");

  const rules = match.rules.penaltyShootout ? match.rules : { ...match.rules, penaltyShootout: true };
  const stopped = stopClock({ ...match, rules }, by);
  const next = { ...stopped, period: lastPlayingPeriod(rules) + 1 };
  return audit(next, "period", by, "Penalty shootout started");
}

export function closeFootballMatch(match: FootballMatch, by: string, outcome?: FootballMatch["outcome"]): FootballMatch {
  if (!hasFootballAccess(match, by)) throw new FootballError("You don't have scoring access to this match.");
  if (match.status === "closed") throw new FootballError("This match is already closed.");
  const halted = stopClock(match, by);
  return audit(
    { ...halted, status: "closed" as const, closedAt: now(), closedBy: by, outcome, activeScorer: undefined },
    "close",
    by,
    outcome ? `Match closed: ${outcome.type}` : "Match closed",
  );
}

export function reopenFootballMatch(match: FootballMatch, by: string): FootballMatch {
  if (!mayReopen(match, by)) throw new FootballError("Only the organiser can re-open a closed match.");
  if (match.status !== "closed") throw new FootballError("This match is not closed.");
  return audit(
    { ...match, status: "live", autoClosed: undefined, closedAt: undefined, closedBy: undefined, outcome: undefined, activeScorer: by },
    "reopen",
    by,
    "Match re-opened",
  );
}

/** Rules can change mid-match, as in the other sports, but not after the match is closed. */
export function changeFootballRules(match: FootballMatch, by: string, rules: FootballRules): FootballMatch {
  if (match.status === "closed") throw new FootballError("Re-open the match to change its rules.");
  if (!hasFootballAccess(match, by)) throw new FootballError("You don't have scoring access to this match.");
  if (periodsInMatch(rules) < match.period) {
    throw new FootballError(`Period ${match.period} is being played, so these rules are too short for this match.`);
  }
  return audit({ ...match, rules: { ...rules } }, "rules", by, "Rules changed");
}

// --- Match clock -------------------------------------------------------------------------------
// A log of stamps rather than a stored count; see src/lib/football/clock.ts for why.

function withClock(match: FootballMatch, action: "start" | "pause", by: string): FootballMatch {
  const event: FootballClockEvent = { id: newId(), period: match.period, action, at: now(), by };
  return { ...match, clock: [...(match.clock ?? []), event] };
}

function stopClock(match: FootballMatch, by: string): FootballMatch {
  return matchClock(match, Date.now()).running ? withClock(match, "pause", by) : match;
}

export function startFootballClock(match: FootballMatch, by: string): FootballMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  if (matchClock(match, Date.now()).running) return match;
  return withClock(match, "start", by);
}

export function pauseFootballClock(match: FootballMatch, by: string): FootballMatch {
  requireLive(match);
  requireActiveScorer(match, by);
  if (!matchClock(match, Date.now()).running) return match;
  return withClock(match, "pause", by);
}

/**
 * One tap on the clock stops or starts it.
 *
 * The same control as the other two timed sports. Football's clock is not stopped for every throw-in
 * the way kabaddi's is for every raid, but it is stopped for injuries and for the long waits around
 * a card, and the scorer's hands are busy with the team sheet.
 */
export function toggleFootballClock(match: FootballMatch, by: string): FootballMatch {
  return matchClock(match, Date.now()).running ? pauseFootballClock(match, by) : startFootballClock(match, by);
}

export const DEFAULT_FOOTBALL_RULES = FOOTBALL_RULES;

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
  match: FootballMatch,
  by: string,
  side: FootballSide,
  playerId: string,
  jersey: string,
): FootballMatch {
  if (!hasFootballAccess(match, by)) throw new FootballError("You don't have scoring access to this match.");
  const clean = jersey.trim();
  if (clean && !/^[0-9]{1,3}$/.test(clean)) throw new FootballError("A shirt number is up to three digits.");
  if (!match.sides[side].players.some((p) => p.id === playerId)) {
    throw new FootballError("That player is not in this side's squad.");
  }
  // Two players in the same shirt is a scoresheet nobody can read, so it is refused rather than
  // silently allowed and discovered later from the match report.
  const clash = match.sides[side].players.find((p) => p.id !== playerId && (p.jersey ?? "") === clean);
  if (clean && clash) throw new FootballError(`${clash.name} already has shirt ${clean}.`);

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
export function setMatchOfficials(match: FootballMatch, by: string, officials: Officials): FootballMatch {
  if (!hasFootballAccess(match, by)) throw new FootballError("You don't have scoring access to this match.");
  return { ...match, officials: cleanOfficials(officials) };
}

/** Records which side won the toss. What they chose with it is already stored above. */
export function setTossWinner(match: FootballMatch, by: string, side: FootballSide): FootballMatch {
  if (!hasFootballAccess(match, by)) throw new FootballError("You don't have scoring access to this match.");
  if (match.status === "closed") throw new FootballError("This match is closed.");
  return { ...match, tossWonBy: side };
}
