/**
 * Replays the football event log into a score, a team sheet and a result.
 *
 * Everything is derived and nothing stored, as in the other three engines. Football's version of the
 * tangle the other sports have is the team sheet: who is on the pitch depends on the starting
 * eleven, every substitution so far, and every sending-off — and a sending-off is itself derived
 * from the cards. Hold any of that as a counter and an undo has to unwind four things in step.
 *
 * Two derivations are worth reading before changing anything here:
 *
 *   - **A second yellow is a sending-off, and is never recorded as one.** The scorer books a player
 *     twice; the engine works out that they are off. Asking a scorer to also remember the red is
 *     how a team ends a match with twelve players on the sheet.
 *   - **An own goal counts for the other side, and for no striker.** `Goal.side` is always the side
 *     the goal benefits; `scorerId` is always the player who kicked it. For an own goal those are
 *     opposite teams, which is the one place in this app where the two come apart.
 */
import { lastPlayingPeriod, periodKind } from "./rules";
import type { Card, FootballEvent, FootballMatch, FootballRules, FootballSide, Goal, ShootoutKick, Substitution } from "./types";

export const otherSide = (side: FootballSide): FootballSide => (side === "A" ? "B" : "A");

export interface GoalResult {
  goal: Goal;
  /** The side the goal counted for. */
  side: FootballSide;
  scoreAfter: Record<FootballSide, number>;
}

export interface PlayerCardCount {
  yellows: number;
  reds: number;
  /** Sent off: a red, or enough yellows to add up to one. */
  sentOff: boolean;
}

export interface SideState {
  /** Players currently on the pitch, in team-sheet order. */
  onPitch: string[];
  /** Substitutions used. */
  subsUsed: number;
  /** Substitutions still available. */
  subsLeft: number;
  /** Players sent off. */
  sentOff: string[];
  goals: number;
  /** Goals this side conceded. */
  conceded: number;
  shootoutScore: number;
  shootoutTaken: number;
}

export interface FootballState {
  score: Record<FootballSide, number>;
  sides: Record<FootballSide, SideState>;
  goals: GoalResult[];
  /** Cards by player id. */
  cards: Record<string, PlayerCardCount>;
  /** Leader on goals, or null when level. */
  leader: FootballSide | null;
  /** The shootout has separated the sides. */
  shootoutWinner: FootballSide | null;
  /** The shootout is still in progress and nobody has won it yet. */
  shootoutLive: boolean;
  /** Winner once the match is closed; null for a draw. */
  winner: FootballSide | null;
  /** Level with no way left to separate them under these rules: a draw stands. */
  drawn: boolean;
}

/** Events that still count: not undone during play, not deleted after close. */
export function activeEvents(events: FootballEvent[]): FootballEvent[] {
  return events.filter((e) => !e.undoneAt && !e.deletedAt).sort((a, b) => a.order - b.order);
}

/**
 * The eleven that started.
 *
 * A scorer who named a squad but never marked a starting eleven gets the first `playersPerSide` of
 * it, which is the order a team sheet is written in anyway. Guessing beats refusing: the alternative
 * is an empty pitch and no substitutions possible all match.
 */
function startingEleven(players: { id: string; starting?: boolean }[], rules: FootballRules): string[] {
  const marked = players.filter((p) => p.starting).map((p) => p.id);
  if (marked.length > 0) return marked;
  return players.slice(0, Math.max(1, rules.playersPerSide)).map((p) => p.id);
}

export function computeFootballState(
  events: FootballEvent[],
  rules: FootballRules,
  sides: Record<FootballSide, { players: { id: string; starting?: boolean }[] }>,
  period: number,
): FootballState {
  const score: Record<FootballSide, number> = { A: 0, B: 0 };
  const shootout: Record<FootballSide, { scored: number; taken: number }> = {
    A: { scored: 0, taken: 0 },
    B: { scored: 0, taken: 0 },
  };
  const onPitch: Record<FootballSide, string[]> = {
    A: startingEleven(sides.A.players, rules),
    B: startingEleven(sides.B.players, rules),
  };
  const subsUsed: Record<FootballSide, number> = { A: 0, B: 0 };
  const sentOff: Record<FootballSide, string[]> = { A: [], B: [] };
  const cards: Record<string, PlayerCardCount> = {};
  const goals: GoalResult[] = [];

  const sideOfPlayer = (id: string): FootballSide | null => {
    if (sides.A.players.some((p) => p.id === id)) return "A";
    if (sides.B.players.some((p) => p.id === id)) return "B";
    return null;
  };

  for (const event of activeEvents(events)) {
    if (event.kind === "goal") {
      const goal: Goal = event;
      score[goal.side] += 1;
      goals.push({ goal, side: goal.side, scoreAfter: { ...score } });
      continue;
    }

    if (event.kind === "card") {
      const card: Card = event;
      if (!card.playerId) continue;
      const count = (cards[card.playerId] ??= { yellows: 0, reds: 0, sentOff: false });
      if (card.colour === "yellow") count.yellows += 1;
      else count.reds += 1;

      // Derived, not recorded: a second yellow is a sending-off, and the scorer never has to say so.
      const off = count.reds > 0 || count.yellows >= Math.max(1, rules.yellowsForRed);
      if (off && !count.sentOff) {
        count.sentOff = true;
        const side = sideOfPlayer(card.playerId) ?? card.side;
        sentOff[side].push(card.playerId);
        onPitch[side] = onPitch[side].filter((id) => id !== card.playerId);
      }
      continue;
    }

    if (event.kind === "substitution") {
      const sub: Substitution = event;
      subsUsed[sub.side] += 1;
      if (sub.offId) onPitch[sub.side] = onPitch[sub.side].filter((id) => id !== sub.offId);
      if (sub.onId && !onPitch[sub.side].includes(sub.onId)) onPitch[sub.side].push(sub.onId);
      continue;
    }

    // Player actions change nothing the engine tracks: they are per-player detail, counted in
    // stats.ts. Skipped explicitly rather than by falling through, so adding another event kind
    // later cannot be mistaken for a shootout kick.
    if (event.kind === "action") continue;

    const kick: ShootoutKick = event;
    shootout[kick.side].taken += 1;
    if (kick.scored) shootout[kick.side].scored += 1;
  }

  const leader = score.A === score.B ? null : score.A > score.B ? "A" : "B";
  const decided = shootoutOutcome(rules, shootout);

  const sideState = (side: FootballSide): SideState => ({
    onPitch: onPitch[side],
    subsUsed: subsUsed[side],
    subsLeft: Math.max(0, rules.substitutions - subsUsed[side]),
    sentOff: sentOff[side],
    goals: score[side],
    conceded: score[otherSide(side)],
    shootoutScore: shootout[side].scored,
    shootoutTaken: shootout[side].taken,
  });

  // A draw stands once the last period that could separate them has been played and the rules offer
  // nothing further. A league match reaches that at full time; a knockout only after penalties.
  const pastPlay = period > lastPlayingPeriod(rules);
  const noShootout = !rules.penaltyShootout;
  const drawn =
    leader === null &&
    decided === null &&
    (noShootout ? period >= lastPlayingPeriod(rules) : pastPlay && shootout.A.taken + shootout.B.taken > 0);

  return {
    score,
    sides: { A: sideState("A"), B: sideState("B") },
    goals,
    cards,
    leader,
    shootoutWinner: decided,
    shootoutLive: periodKind(rules, period) === "shootout" && decided === null,
    winner: null,
    drawn,
  };
}

/**
 * Who has won the shootout, or null while it is still open.
 *
 * Two rules matter and both are easy to get wrong. A shootout ends the moment one side cannot be
 * caught even if every remaining kick goes in — that is why a shootout can finish 3–0 after seven
 * kicks rather than running all ten. And once both sides have taken their allotted kicks it becomes
 * sudden death, decided only after an equal number each.
 */
export function shootoutOutcome(
  rules: FootballRules,
  shootout: Record<FootballSide, { scored: number; taken: number }>,
): FootballSide | null {
  const kicks = Math.max(1, rules.shootoutKicks);
  const a = shootout.A;
  const b = shootout.B;
  if (a.taken === 0 && b.taken === 0) return null;

  const inFirstRound = a.taken < kicks || b.taken < kicks;
  if (inFirstRound) {
    // Unassailable lead: the other side cannot catch up with the kicks it has left.
    const aRemaining = Math.max(0, kicks - a.taken);
    const bRemaining = Math.max(0, kicks - b.taken);
    if (a.scored > b.scored + bRemaining) return "A";
    if (b.scored > a.scored + aRemaining) return "B";
    return null;
  }

  // Sudden death: only an equal number of kicks each can settle it.
  if (a.taken !== b.taken) return null;
  if (a.scored === b.scored) return null;
  return a.scored > b.scored ? "A" : "B";
}

export function footballState(match: FootballMatch): FootballState {
  const state = computeFootballState(match.events, match.rules, match.sides, match.period);
  if (match.status !== "closed") return state;
  if (match.outcome?.type === "no_result" || match.outcome?.type === "abandoned") {
    return { ...state, winner: null };
  }
  if (match.outcome?.winner) return { ...state, winner: match.outcome.winner };
  // Goals first, then the shootout. A side that lost on penalties did not lose the match on goals,
  // which is why the table still records it as a draw: see the ledger projection.
  return { ...state, winner: state.leader ?? state.shootoutWinner };
}

/** Whether this side may still make a substitution. */
export const canSubstitute = (state: FootballState, side: FootballSide): boolean => state.sides[side].subsLeft > 0;

/** Players of a side who are not on the pitch and have not been sent off: the bench. */
export function bench(
  state: FootballState,
  side: FootballSide,
  players: { id: string }[],
): string[] {
  const on = new Set(state.sides[side].onPitch);
  const off = new Set(state.sides[side].sentOff);
  return players.filter((p) => !on.has(p.id) && !off.has(p.id)).map((p) => p.id);
}

/** Which side takes the next shootout kick: they alternate, and A goes first. */
export function nextShootoutSide(state: FootballState): FootballSide {
  return state.sides.A.shootoutTaken <= state.sides.B.shootoutTaken ? "A" : "B";
}
