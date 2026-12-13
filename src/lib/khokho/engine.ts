/**
 * Replays the kho-kho event log into a score, a turn structure, and what the scorer is being asked
 * next.
 *
 * Everything is derived and nothing is stored, as in the rally and kabaddi engines. The reason bites
 * harder here than anywhere else in the app, because kho-kho state is almost entirely positional:
 * which side is chasing depends on the turn number, which batch is on the field depends on how many
 * runners have gone out in this turn, whether a Dream Run is owed depends on when the current batch
 * came on, and all of it has to survive an undo. Holding any of that as a counter would mean keeping
 * six of them in step through undo, a rules change mid-match and a post-close correction. Recomputing
 * from the log cannot drift.
 *
 * The one thing taken from outside the log is the clock, and only for suggesting a Dream Run. The
 * score itself never depends on the clock: see `batchSurvivedMs`.
 */
import { dreamRunsEarned, inningsOfTurn, pointsForOut, turnsInMatch } from "./rules";
import type { KhoKhoDreamRun, KhoKhoEvent, KhoKhoMatch, KhoKhoOut, KhoKhoRules, KhoKhoSide } from "./types";

export const otherSide = (side: KhoKhoSide): KhoKhoSide => (side === "A" ? "B" : "A");

/**
 * The side chasing in a turn.
 *
 * Turns alternate from the toss: the side that chases first chases again in every odd turn, so an
 * innings always gives both sides one turn on each job. Deriving it means the scorer is never asked
 * whose turn it is — a question the app can already answer, and one more thing to get wrong at pace.
 */
export const chasingIn = (turn: number, firstChaser: KhoKhoSide): KhoKhoSide =>
  turn % 2 === 1 ? firstChaser : otherSide(firstChaser);

export interface OutResult {
  out: KhoKhoOut;
  /** Points this out gave the chasing side. */
  points: number;
  /** Batch the runner belonged to, 1-based within the turn and counting past an all out. */
  batch: number;
  /** True when this out emptied the field: the whole defending side was out. */
  allOut: boolean;
  /** True when it was the last runner of its batch. */
  endedBatch: boolean;
  scoreAfter: Record<KhoKhoSide, number>;
}

export interface DreamRunResult {
  event: KhoKhoDreamRun;
  points: number;
  batch: number;
  scoreAfter: Record<KhoKhoSide, number>;
}

export interface TurnState {
  /** Turn number, 1-based across the match. */
  turn: number;
  innings: number;
  chasing: KhoKhoSide;
  defending: KhoKhoSide;
  outs: OutResult[];
  /** Dream Runs awarded to the defending side in this turn. */
  dreamRuns: DreamRunResult[];
  /** Points the chasing side took in this turn, from outs. */
  chasePoints: number;
  /** Dream Run points the defending side took in this turn. */
  dreamRunPoints: number;
  /** Technical points awarded in this turn, by side. */
  technicalPoints: Record<KhoKhoSide, number>;
  /** Batch on the field: 1-based, and it keeps counting after an all out. */
  batch: number;
  /** Runners of the current batch already out. */
  outInBatch: number;
  /** Times the whole defending side has been put out in this turn. */
  allOuts: number;
  /** Clock reading when the current batch came on, in milliseconds into the turn. */
  batchEnteredAtMs: number;
  /** Dream Runs already awarded to the batch on the field. */
  dreamRunsForBatch: number;
  /** The chasing captain ended this turn early. */
  declared: boolean;
}

export interface KhoKhoState {
  score: Record<KhoKhoSide, number>;
  turns: TurnState[];
  /** The turn in play, or the last one once the match is closed. */
  current: TurnState | null;
  /** Leader, or null when level. */
  leader: KhoKhoSide | null;
  /** Winner once the match is closed; null for a tie. */
  winner: KhoKhoSide | null;
  /** Points the leader is ahead by. */
  margin: number;
  /** The match is level with every turn played, so an extra innings is needed to separate them. */
  needsExtraInnings: boolean;
}

/** Events that still count: not undone during play, not deleted after close. */
export function activeEvents(events: KhoKhoEvent[]): KhoKhoEvent[] {
  return events.filter((e) => !e.undoneAt && !e.deletedAt).sort((a, b) => a.order - b.order);
}

function blankTurn(turn: number, firstChaser: KhoKhoSide): TurnState {
  const chasing = chasingIn(turn, firstChaser);
  return {
    turn,
    innings: inningsOfTurn(turn),
    chasing,
    defending: otherSide(chasing),
    outs: [],
    dreamRuns: [],
    chasePoints: 0,
    dreamRunPoints: 0,
    technicalPoints: { A: 0, B: 0 },
    batch: 1,
    outInBatch: 0,
    allOuts: 0,
    batchEnteredAtMs: 0,
    dreamRunsForBatch: 0,
    declared: false,
  };
}

export function computeKhoKhoState(
  events: KhoKhoEvent[],
  rules: KhoKhoRules,
  options: { firstChaser?: KhoKhoSide; turn?: number; declaredTurns?: number[] } = {},
): KhoKhoState {
  const firstChaser = options.firstChaser;
  const score: Record<KhoKhoSide, number> = { A: 0, B: 0 };

  if (!firstChaser) {
    return { score, turns: [], current: null, leader: null, winner: null, margin: 0, needsExtraInnings: false };
  }

  const declared = new Set(options.declaredTurns ?? []);
  const currentTurn = Math.max(1, options.turn ?? 1);
  const lastTurn = Math.max(currentTurn, turnsInMatch(rules));

  const turns: TurnState[] = [];
  for (let t = 1; t <= lastTurn; t += 1) {
    const state = blankTurn(t, firstChaser);
    state.declared = declared.has(t);
    turns.push(state);
  }
  const turnAt = (turn: number): TurnState => {
    let found = turns.find((t) => t.turn === turn);
    if (!found) {
      // A turn number past the scheduled end can only come from a log recorded under a longer rule
      // set — an extra innings that was later shortened, say. Keeping the events rather than
      // dropping them means a rules change can never silently delete points.
      found = blankTurn(turn, firstChaser);
      found.declared = declared.has(turn);
      turns.push(found);
    }
    return found;
  };

  for (const event of activeEvents(events)) {
    if (event.kind === "technical") {
      const turn = turnAt(event.turn);
      score[event.side] += event.points;
      turn.technicalPoints[event.side] += event.points;
      continue;
    }

    if (event.kind === "dream_run") {
      const turn = turnAt(event.turn);
      // The points go to whoever was defending in that turn, which the turn number settles, rather
      // than to the event's own `side`. The two agree when the event was written, but a toss
      // corrected afterwards flips every turn's sides, and the turn is the thing that stays true.
      score[turn.defending] += event.points;
      turn.dreamRunPoints += event.points;
      turn.dreamRunsForBatch += 1;
      turn.dreamRuns.push({ event, points: event.points, batch: event.batch, scoreAfter: { ...score } });
      continue;
    }

    const turn = turnAt(event.turn);
    const out: KhoKhoOut = event;
    const gained = pointsForOut(rules, out.how);

    score[turn.chasing] += gained;
    turn.chasePoints += gained;

    const outsBefore = turn.outs.length;
    const batch = Math.floor(outsBefore / Math.max(1, rules.batchSize)) + 1;
    const endedBatch = (outsBefore + 1) % Math.max(1, rules.batchSize) === 0;
    const allOut = (outsBefore + 1) % Math.max(1, rules.playersOnField) === 0;

    turn.outs.push({
      out,
      points: gained,
      batch,
      allOut,
      endedBatch,
      scoreAfter: { ...score },
    });

    if (allOut) turn.allOuts += 1;

    if (endedBatch) {
      turn.batch = batch + 1;
      turn.outInBatch = 0;
      // The next batch comes on when the last of this one goes out, so that moment is when its own
      // survival clock starts. Without a recorded reading the batch is treated as having entered at
      // the start of the turn, which under-counts rather than inventing time it did not survive.
      turn.batchEnteredAtMs = out.atMs ?? turn.batchEnteredAtMs;
      turn.dreamRunsForBatch = 0;
    } else {
      turn.batch = batch;
      turn.outInBatch = (outsBefore + 1) % Math.max(1, rules.batchSize);
    }
  }

  const leader = score.A === score.B ? null : score.A > score.B ? "A" : "B";
  turns.sort((a, b) => a.turn - b.turn);

  return {
    score,
    turns,
    current: turnAt(currentTurn),
    leader,
    winner: null,
    margin: Math.abs(score.A - score.B),
    needsExtraInnings: leader === null && currentTurn >= turnsInMatch(rules),
  };
}

export function khoKhoState(match: KhoKhoMatch): KhoKhoState {
  const state = computeKhoKhoState(match.events, match.rules, {
    firstChaser: match.firstChaser,
    turn: match.turn,
    declaredTurns: match.declaredTurns,
  });
  if (match.status !== "closed") return state;
  if (match.outcome?.type === "no_result") return { ...state, winner: null };
  if (match.outcome?.winner) return { ...state, winner: match.outcome.winner };
  return { ...state, winner: state.leader };
}

/**
 * How long the batch on the field has survived, in milliseconds.
 *
 * `elapsedMs` is the turn clock, passed in rather than read here, so this stays a pure function and
 * the caller decides which moment it is asking about. Nothing in the score depends on it: it drives
 * the Dream Run prompt the scorer sees, and the scorer's tap is what actually awards the points.
 */
export function batchSurvivedMs(turn: TurnState, elapsedMs: number): number {
  return Math.max(0, elapsedMs - turn.batchEnteredAtMs);
}

/**
 * Dream Runs the batch on the field is owed but has not been given.
 *
 * Suggested rather than awarded. An automatic award would have to settle, on its own, whether a
 * paused clock and a disputed batch change mean the batch really survived — and would then be a
 * score the scorer cannot undo without undoing the clock. Kabaddi's bonus works the same way: the
 * app works out whether it is available, the scorer says whether it happened.
 */
export function dreamRunsOwed(turn: TurnState, rules: KhoKhoRules, elapsedMs: number): number {
  const earned = dreamRunsEarned(rules, batchSurvivedMs(turn, elapsedMs));
  return Math.max(0, earned - turn.dreamRunsForBatch);
}

/**
 * Whether the chasing captain may end this turn early.
 *
 * KKFI restricts a declaration to a first-innings turn in which the chasers are already past the
 * threshold, and allows it freely afterwards. A threshold of zero means the rule is not in use at
 * all, which has to be checked separately: "more than zero points" would still block a captain who
 * wants to end a turn before scoring, and that is exactly what no restriction is supposed to permit.
 */
export function canDeclare(turn: TurnState, rules: KhoKhoRules): boolean {
  if (rules.declareAfterPoints <= 0) return true;
  if (turn.innings > 1) return true;
  return turn.chasePoints > rules.declareAfterPoints;
}

/** Runners of the defending side still on the field. */
export const runnersOnField = (turn: TurnState, rules: KhoKhoRules): number =>
  Math.max(0, Math.min(rules.batchSize, rules.playersOnField) - turn.outInBatch);
