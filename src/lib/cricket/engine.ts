/**
 * The whole match, worked out from the ball log.
 *
 * Nothing in here is stored. Walking the balls is the only way to keep a scorecard honest once
 * undo exists, and a scorer undoes something most overs: a wide that was a leg-bye, a four that
 * was a three, a catch given to the wrong fielder.
 *
 * The three things cricket gets wrong most often, and what this does about them:
 *
 *  - **Strike.** It changes on an odd number of runs *completed*, which includes byes and leg-byes
 *    and the runs taken off a wide, and again at the end of every over. A run-out mid-run can
 *    leave either batter at either end, so the scorer says who is on strike next.
 *  - **Who the ball is charged to.** A bowler concedes everything except byes, leg-byes and
 *    penalties. A batter faces everything except wides.
 *  - **Who gets the wicket.** Bowled, caught, lbw, stumped and hit wicket are the bowler's. A
 *    run-out is nobody's.
 */
import { ballsInInnings } from "./rules";
import {
  BOWLER_WICKETS,
  otherSide,
  type CricketBall,
  type CricketEvent,
  type CricketMatch,
  type CricketSide,
  type Dismissal,
  type ExtraKind,
} from "./types";

export interface BatterCard {
  playerId: string;
  name: string;
  jersey?: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out?: Dismissal;
  /** "c Jadeja b Bumrah", "run out (Patel)", "not out". */
  howOut: string;
  /** Came to the crease but has not been dismissed. */
  batted: boolean;
  atCrease: boolean;
  retiredHurt: boolean;
  /** Runs per hundred balls, blank until they have faced one. */
  strikeRate: number | null;
}

export interface BowlerCard {
  playerId: string;
  name: string;
  jersey?: string;
  legalBalls: number;
  /** Everything charged to them: off the bat, wides and no-balls. Never byes or leg-byes. */
  runs: number;
  wickets: number;
  maidens: number;
  wides: number;
  noBalls: number;
  dots: number;
  /** Runs per over, null before their first ball. */
  economy: number | null;
}

export interface FallOfWicket {
  wicket: number;
  runs: number;
  /** "7.3" */
  overs: string;
  playerId: string;
  name: string;
}

export interface OverSummary {
  /** 1-based. */
  number: number;
  bowlerId?: string;
  bowlerName: string;
  runs: number;
  wickets: number;
  /** "1 4 W . 2 nb1" — the over as a scorer writes it. */
  balls: string[];
  complete: boolean;
}

export interface Partnership {
  runs: number;
  balls: number;
  batters: [string, string];
}

export interface Extras {
  wides: number;
  noBalls: number;
  byes: number;
  legByes: number;
  penalty: number;
  total: number;
}

export interface InningsState {
  number: number;
  battingSide: CricketSide;
  bowlingSide: CricketSide;
  runs: number;
  wickets: number;
  legalBalls: number;
  /** "14.3" */
  overs: string;
  extras: Extras;
  strikerId?: string;
  nonStrikerId?: string;
  bowlerId?: string;
  /** The bowler of the over before this one, who may not bowl two in a row. */
  previousBowlerId?: string;
  batting: BatterCard[];
  bowling: BowlerCard[];
  fallOfWickets: FallOfWicket[];
  overSummaries: OverSummary[];
  partnership: Partnership | null;
  /** Only a run-out can dismiss the striker on the next ball. */
  freeHit: boolean;
  /** Last man stands, and this is the last one: they bat on with nobody at the other end. */
  alone: boolean;
  /** A batter has to come in before another ball can be bowled. */
  needsBatter: boolean;
  closed: boolean;
  closedReason?: string;
  /** Balls left in the innings, or null when it is over. */
  ballsLeft: number | null;
}

export interface CricketState {
  innings: InningsState[];
  current: InningsState | null;
  /** The side batting second needs this many to win; null in the first innings. */
  target: number | null;
  /** How the match stands, in one line. */
  status: string;
  winner: CricketSide | null;
  /** True when the sides finished level and neither won. */
  tied: boolean;
  complete: boolean;
}

/** Events that an undo has cancelled, and the undos themselves, are skipped everywhere. */
export function activeEvents(events: CricketEvent[]): Exclude<CricketEvent, { kind: "undo" }>[] {
  const undone = new Set(events.filter((e) => e.kind === "undo").map((e) => e.targetId));
  return events
    .filter((e): e is Exclude<CricketEvent, { kind: "undo" }> => e.kind !== "undo" && !undone.has(e.id))
    .sort((a, b) => a.order - b.order);
}

/** The last event a scorer can take back: the most recent ball or team change still standing. */
export function lastUndoable(events: CricketEvent[]): string | undefined {
  const active = activeEvents(events);
  return active.at(-1)?.id;
}

/** A wide or a no-ball does not count towards the over. */
export const isLegal = (b: CricketBall) => b.extra !== "wide" && b.extra !== "no_ball";

/** What the fielding side concedes: everything but byes, leg-byes and umpire penalties. */
export function runsOffBall(b: CricketBall, wideRuns: number, noBallRuns: number): number {
  const penalty = b.extra === "wide" ? wideRuns : b.extra === "no_ball" ? noBallRuns : 0;
  return b.batRuns + b.extraRuns + penalty;
}

/** What is charged to the bowler, which excludes runs the batters stole rather than earned. */
function chargedToBowler(b: CricketBall, wideRuns: number, noBallRuns: number): number {
  if (b.extra === "bye" || b.extra === "leg_bye") return 0;
  return runsOffBall(b, wideRuns, noBallRuns);
}

/** Runs actually run between the wickets, which is what decides who ends up on strike. */
function runsCompleted(b: CricketBall): number {
  // A boundary is not run, so it never changes the strike — four off the bat leaves the striker
  // where they were. Byes and leg-byes to the rope behave the same way.
  if (b.boundary) return 0;
  return b.batRuns + b.extraRuns;
}

const EXTRA_MARK: Record<ExtraKind, string> = { wide: "wd", no_ball: "nb", bye: "b", leg_bye: "lb" };

/** One ball as a scorer writes it in the book: ".", "4", "W", "wd2", "nb1", "1lb". */
export function ballNotation(b: CricketBall): string {
  if (b.wicket && b.wicket.how !== "retired_out") {
    const runs = b.batRuns + b.extraRuns;
    // A wicket off a wide or a no ball is not one of the six, and a scorer counting the over has to
    // be able to see that.
    const off = b.extra === "wide" || b.extra === "no_ball" ? EXTRA_MARK[b.extra] : "";
    return `${runs > 0 ? runs : ""}W${off}`;
  }
  if (b.extra === "wide") return b.extraRuns > 0 ? `wd${b.extraRuns}` : "wd";
  if (b.extra === "no_ball") {
    const off = b.batRuns + b.extraRuns;
    return off > 0 ? `nb${off}` : "nb";
  }
  if (b.extra === "bye" || b.extra === "leg_bye") return `${b.extraRuns}${EXTRA_MARK[b.extra]}`;
  return b.batRuns === 0 ? "." : String(b.batRuns);
}

function emptyExtras(): Extras {
  return { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0, total: 0 };
}

/** How a dismissal reads under a batter's name on the card. */
function describeDismissal(match: CricketMatch, innings: number, d: Dismissal, bowlerId?: string): string {
  const side = battingSideOf(match, innings);
  const fielding = match.sides[otherSide(side)].players;
  const nameOf = (id?: string) => fielding.find((p) => p.id === id)?.name;
  const bowler = nameOf(bowlerId);
  const fielder = nameOf(d.fielderId);

  switch (d.how) {
    case "bowled":
      return bowler ? `b ${bowler}` : "bowled";
    case "lbw":
      return bowler ? `lbw b ${bowler}` : "lbw";
    case "caught":
      if (fielder && bowler) return fielder === bowler ? `c & b ${bowler}` : `c ${fielder} b ${bowler}`;
      return bowler ? `c b ${bowler}` : "caught";
    case "stumped":
      return fielder && bowler ? `st ${fielder} b ${bowler}` : bowler ? `st b ${bowler}` : "stumped";
    case "hit_wicket":
      return bowler ? `hit wicket b ${bowler}` : "hit wicket";
    case "run_out":
      return fielder ? `run out (${fielder})` : "run out";
    case "retired_out":
      return "retired out";
    case "obstructing":
      return "obstructing the field";
    case "timed_out":
      return "timed out";
    case "hit_twice":
      return "hit the ball twice";
  }
}

/** Which side bats in a given innings, from the toss. Innings 3 and 4 are the super over. */
export function battingSideOf(match: CricketMatch, innings: number): CricketSide {
  const first = match.battingFirst ?? "A";
  // 1 and 4 are the side batting first; 2 and 3 the other. A super over reverses the order, which
  // is the rule: the side that batted second in the match bats first in the super over.
  return innings === 1 || innings === 4 ? first : otherSide(first);
}

interface WorkingBatter {
  card: BatterCard;
  /** Balls faced at the start of the current partnership, for partnership length. */
  joinedAtRuns: number;
}

/**
 * How many wickets end an innings.
 *
 * The rules say how many are in a side, and that is what counts: a squad typed with eight names in an
 * eleven-a-side match may be a side of eight or a scorer who has not finished typing, and the app
 * cannot tell which. When the names run out the scorer is asked instead. Last man stands is the
 * exception, because there the last name on the list really does bat on alone.
 */
export function wicketsToEnd(match: CricketMatch, side: CricketSide): number {
  const { rules } = match;
  if (!rules.lastManStands) return rules.playersPerSide - 1;
  const named = match.sides[side].players.length;
  return named > 0 ? Math.min(rules.playersPerSide, named) : rules.playersPerSide;
}

/** The state of one innings, walked ball by ball. `target` is what this side needs to win, if it is chasing. */
function buildInnings(
  match: CricketMatch,
  number: number,
  events: ReturnType<typeof activeEvents>,
  target: number | null = null,
): InningsState {
  const { rules } = match;
  const battingSide = battingSideOf(match, number);
  const bowlingSide = otherSide(battingSide);
  const batters = match.sides[battingSide].players;
  const bowlers = match.sides[bowlingSide].players;

  const batting = new Map<string, WorkingBatter>();
  const bowling = new Map<string, BowlerCard>();
  const extras = emptyExtras();
  const fallOfWickets: FallOfWicket[] = [];
  const overSummaries: OverSummary[] = [];

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let strikerId: string | undefined;
  let nonStrikerId: string | undefined;
  let bowlerId: string | undefined;
  let previousBowlerId: string | undefined;
  let freeHit = false;
  let closed = false;
  let closedReason: string | undefined;
  let partnershipRuns = 0;
  let partnershipBalls = 0;

  const allOutAt = wicketsToEnd(match, battingSide);
  const alone = () => rules.lastManStands && wickets === allOutAt - 1;
  /** The batters change ends. Somebody batting alone has nobody to change with, so they keep the strike. */
  const swapEnds = () => {
    if (alone()) {
      strikerId = strikerId ?? nonStrikerId;
      nonStrikerId = undefined;
      return;
    }
    [strikerId, nonStrikerId] = [nonStrikerId, strikerId];
  };

  // Penalty runs go to a side, not to an innings. Awarded to the side in the field they count in its
  // own innings: the one it has finished, or the one it is still to play.
  const carried = events.filter((e) => e.kind === "penalty" && e.side === battingSide && e.innings !== number);
  const addPenalty = (n: number) => {
    runs += n;
    extras.penalty += n;
    extras.total += n;
  };
  for (const e of carried) if (e.kind === "penalty" && e.innings < number) addPenalty(e.runs);

  let over: OverSummary | null = null;
  let overRunsOffBowler = 0;
  let overHadBowlerRuns = false;

  const batterCard = (id: string): WorkingBatter => {
    const existing = batting.get(id);
    if (existing) return existing;
    const p = batters.find((x) => x.id === id);
    const made: WorkingBatter = {
      card: {
        playerId: id,
        name: p?.name ?? "Unknown",
        jersey: p?.jersey,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        howOut: "not out",
        batted: true,
        atCrease: true,
        retiredHurt: false,
        strikeRate: null,
      },
      joinedAtRuns: runs,
    };
    batting.set(id, made);
    return made;
  };

  const bowlerCard = (id: string): BowlerCard => {
    const existing = bowling.get(id);
    if (existing) return existing;
    const p = bowlers.find((x) => x.id === id);
    const made: BowlerCard = {
      playerId: id,
      name: p?.name ?? "Unknown",
      jersey: p?.jersey,
      legalBalls: 0,
      runs: 0,
      wickets: 0,
      maidens: 0,
      wides: 0,
      noBalls: 0,
      dots: 0,
      economy: null,
    };
    bowling.set(id, made);
    return made;
  };

  /** Closes the over in progress and starts the book-keeping for the next one. */
  const endOver = () => {
    if (over) {
      over.complete = true;
      // A maiden is an over in which the bowler conceded nothing. Byes off it do not spoil it.
      if (overRunsOffBowler === 0 && overHadBowlerRuns && over.bowlerId) {
        bowlerCard(over.bowlerId).maidens += 1;
      }
    }
    over = null;
    overRunsOffBowler = 0;
    overHadBowlerRuns = false;
    previousBowlerId = bowlerId;
    bowlerId = undefined;
    // Ends change, so the batters swap.
    swapEnds();
  };

  for (const e of events) {
    if (e.innings !== undefined && e.innings !== number) continue;

    if (e.kind === "batters") {
      // The incoming batter takes strike where the scorer says; this is also how a run-out that
      // crossed is recorded, since either batter can end up at either end.
      const joins = (id: string) => {
        const { card } = batterCard(id);
        // Somebody who went off hurt and has come back picks their innings up where they left it.
        card.atCrease = true;
        card.retiredHurt = false;
        if (!card.out) card.howOut = "not out";
      };
      strikerId = e.strikerId;
      joins(e.strikerId);
      if (e.nonStrikerId) {
        nonStrikerId = e.nonStrikerId;
        joins(e.nonStrikerId);
      }
      continue;
    }

    if (e.kind === "bowler") {
      bowlerId = e.bowlerId;
      bowlerCard(e.bowlerId);
      over = {
        number: Math.floor(legalBalls / rules.ballsPerOver) + 1,
        bowlerId: e.bowlerId,
        bowlerName: bowlerCard(e.bowlerId).name,
        runs: 0,
        wickets: 0,
        balls: [],
        complete: false,
      };
      overRunsOffBowler = 0;
      overHadBowlerRuns = false;
      continue;
    }

    if (e.kind === "retire") {
      const card = batting.get(e.playerId);
      if (card) {
        card.card.atCrease = false;
        if (e.out) {
          card.card.howOut = "retired out";
          card.card.out = { how: "retired_out", playerId: e.playerId };
          wickets += 1;
          fallOfWickets.push({
            wicket: wickets,
            runs,
            overs: oversText(legalBalls, rules.ballsPerOver),
            playerId: e.playerId,
            name: card.card.name,
          });
        } else {
          card.card.retiredHurt = true;
          card.card.howOut = "retired hurt";
        }
      }
      if (strikerId === e.playerId) strikerId = undefined;
      if (nonStrikerId === e.playerId) nonStrikerId = undefined;
      // A new pair is a new stand, whichever way the last one ended.
      partnershipRuns = 0;
      partnershipBalls = 0;
      if (alone()) swapEnds();
      continue;
    }

    if (e.kind === "penalty") {
      if (e.side === battingSide) addPenalty(e.runs);
      continue;
    }

    if (e.kind === "innings_end") {
      closed = true;
      closedReason = e.reason;
      continue;
    }

    // From here: a ball.
    const b = e;
    const conceded = runsOffBall(b, rules.wideRuns, rules.noBallRuns);
    const charged = chargedToBowler(b, rules.wideRuns, rules.noBallRuns);
    runs += conceded;
    partnershipRuns += conceded;

    if (b.extra === "wide") {
      extras.wides += rules.wideRuns + b.extraRuns;
      extras.total += rules.wideRuns + b.extraRuns;
    } else if (b.extra === "no_ball") {
      extras.noBalls += rules.noBallRuns;
      extras.total += rules.noBallRuns;
      if (b.extraRuns > 0) {
        // Runs run off a no-ball that did not come from the bat are byes.
        extras.byes += b.extraRuns;
        extras.total += b.extraRuns;
      }
    } else if (b.extra === "bye") {
      extras.byes += b.extraRuns;
      extras.total += b.extraRuns;
    } else if (b.extra === "leg_bye") {
      extras.legByes += b.extraRuns;
      extras.total += b.extraRuns;
    }

    const striker = strikerId ? batterCard(strikerId) : undefined;
    if (striker) {
      // A batter faces everything but a wide — including a no-ball, which they can be out to only
      // by running themselves out, but which still counts as a ball faced.
      if (b.extra !== "wide") {
        striker.card.balls += 1;
        partnershipBalls += 1;
      }
      if (b.batRuns > 0) {
        striker.card.runs += b.batRuns;
        if (b.boundary === "four") striker.card.fours += 1;
        if (b.boundary === "six") striker.card.sixes += 1;
      }
    }

    if (bowlerId) {
      const bc = bowlerCard(bowlerId);
      bc.runs += charged;
      if (b.extra === "wide") bc.wides += 1;
      if (b.extra === "no_ball") bc.noBalls += 1;
      if (isLegal(b)) {
        bc.legalBalls += 1;
        if (conceded === 0) bc.dots += 1;
      }
      overRunsOffBowler += charged;
      overHadBowlerRuns = true;
    }

    if (over) {
      over.runs += conceded;
      over.balls.push(ballNotation(b));
    }

    if (isLegal(b)) legalBalls += 1;

    if (b.wicket) {
      const outId = b.wicket.playerId ?? strikerId;
      const card = outId ? batterCard(outId) : undefined;
      if (card) {
        card.card.out = b.wicket;
        card.card.atCrease = false;
        card.card.howOut = describeDismissal(match, number, b.wicket, bowlerId);
      }
      wickets += 1;
      if (over) over.wickets += 1;
      if (bowlerId && BOWLER_WICKETS.includes(b.wicket.how)) bowlerCard(bowlerId).wickets += 1;
      fallOfWickets.push({
        wicket: wickets,
        runs,
        overs: oversText(legalBalls, rules.ballsPerOver),
        playerId: outId ?? "",
        name: card?.card.name ?? "Unknown",
      });
      if (outId === strikerId) strikerId = undefined;
      if (outId === nonStrikerId) nonStrikerId = undefined;
      partnershipRuns = 0;
      partnershipBalls = 0;
    }

    // Strike changes on an odd number of runs actually run.
    if (runsCompleted(b) % 2 === 1) swapEnds();
    else if (b.wicket && alone()) swapEnds();

    // A free hit that is itself a wide or another no ball has not been used: the next ball is one too.
    freeHit = rules.freeHitAfterNoBall && (b.extra === "no_ball" || (freeHit && b.extra === "wide"));

    if (isLegal(b) && legalBalls % rules.ballsPerOver === 0) endOver();
  }

  for (const e of carried) if (e.kind === "penalty" && e.innings > number) addPenalty(e.runs);

  const totalBalls = ballsInInnings(rules);
  const outOfBalls = legalBalls >= totalBalls;
  const allOut = wickets >= allOutAt;
  // The chase is over the moment the target is passed. Waiting for the overs or the wickets to run
  // out left the scorer with a live scoring pad on a match that had already been won.
  const reached = target !== null && runs >= target;
  const finished = closed || outOfBalls || allOut || reached;

  const battingCards = [...batting.values()].map((w) => ({
    ...w.card,
    strikeRate: w.card.balls > 0 ? (w.card.runs / w.card.balls) * 100 : null,
  }));
  // Everyone who did not bat still appears, so a team sheet and a scorecard agree.
  for (const p of batters) {
    if (!batting.has(p.id)) {
      battingCards.push({
        playerId: p.id,
        name: p.name,
        jersey: p.jersey,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        howOut: "did not bat",
        batted: false,
        atCrease: false,
        retiredHurt: false,
        strikeRate: null,
      });
    }
  }

  const bowlingCards = [...bowling.values()].map((b) => ({
    ...b,
    economy: b.legalBalls > 0 ? (b.runs / b.legalBalls) * rules.ballsPerOver : null,
  }));

  return {
    number,
    battingSide,
    bowlingSide,
    runs,
    wickets,
    legalBalls,
    overs: oversText(legalBalls, rules.ballsPerOver),
    extras,
    strikerId,
    nonStrikerId,
    bowlerId,
    previousBowlerId,
    batting: battingCards,
    bowling: bowlingCards,
    fallOfWickets,
    overSummaries: overSummaries.concat(collectOvers(events, number, match)),
    partnership:
      strikerId && nonStrikerId
        ? { runs: partnershipRuns, balls: partnershipBalls, batters: [strikerId, nonStrikerId] }
        : null,
    freeHit: freeHit && !finished,
    alone: !finished && alone(),
    needsBatter: !finished && !alone() && (!strikerId || !nonStrikerId),
    closed: finished,
    closedReason: reached ? "target" : allOut ? "all_out" : closed ? closedReason : outOfBalls ? "overs" : undefined,
    ballsLeft: finished ? null : totalBalls - legalBalls,
  };
}

const oversText = (balls: number, perOver: number) => {
  const o = Math.floor(balls / perOver);
  const b = balls % perOver;
  return b === 0 ? `${o}` : `${o}.${b}`;
};

/** Over-by-over, rebuilt separately so the walk above stays readable. */
function collectOvers(
  events: ReturnType<typeof activeEvents>,
  innings: number,
  match: CricketMatch,
): OverSummary[] {
  const out: OverSummary[] = [];
  let current: OverSummary | null = null;
  let legal = 0;
  const name = (id?: string) =>
    match.sides[otherSide(battingSideOf(match, innings))].players.find((p) => p.id === id)?.name ?? "Unknown";

  for (const e of events) {
    if (e.innings !== innings) continue;
    if (e.kind === "bowler") {
      current = {
        number: Math.floor(legal / match.rules.ballsPerOver) + 1,
        bowlerId: e.bowlerId,
        bowlerName: name(e.bowlerId),
        runs: 0,
        wickets: 0,
        balls: [],
        complete: false,
      };
      out.push(current);
      continue;
    }
    if (e.kind !== "ball") continue;
    if (current) {
      current.runs += runsOffBall(e, match.rules.wideRuns, match.rules.noBallRuns);
      if (e.wicket) current.wickets += 1;
      current.balls.push(ballNotation(e));
    }
    if (isLegal(e)) {
      legal += 1;
      if (legal % match.rules.ballsPerOver === 0 && current) {
        current.complete = true;
        current = null;
      }
    }
  }
  return out;
}

/** The whole match. */
export function cricketState(match: CricketMatch): CricketState {
  const events = activeEvents(match.events);
  const played = Math.max(1, match.innings);
  const first = buildInnings(match, 1, events);
  const innings: InningsState[] = [first];
  for (let i = 2; i <= played; i++) innings.push(buildInnings(match, i, events, i === 2 ? first.runs + 1 : null));

  const second = innings[1];
  const target = first && (first.closed || played > 1) ? first.runs + 1 : null;

  let winner: CricketSide | null = null;
  let tied = false;
  let complete = false;

  if (second && first) {
    const chaseDone = second.closed;
    if (second.runs >= target!) {
      winner = second.battingSide;
      complete = true;
    } else if (chaseDone) {
      complete = true;
      if (second.runs === first.runs) tied = true;
      else winner = first.battingSide;
    }
  }

  if (match.outcome?.type === "forfeit" && match.outcome.winner) {
    winner = match.outcome.winner;
    complete = true;
  }
  if (match.outcome?.type === "no_result" || match.outcome?.type === "abandoned") {
    winner = null;
    complete = true;
  }

  return {
    innings,
    current: innings[played - 1] ?? null,
    target,
    status: describeStatus(match, innings, target, winner, tied, complete),
    winner,
    tied,
    complete,
  };
}

/** The one line at the top of the screen: what is happening, or what happened. */
function describeStatus(
  match: CricketMatch,
  innings: InningsState[],
  target: number | null,
  winner: CricketSide | null,
  tied: boolean,
  complete: boolean,
): string {
  const name = (s: CricketSide) => match.sides[s].name;
  if (match.status === "scheduled") return "Not started";
  if (match.outcome?.type === "no_result") return "No result";
  if (match.outcome?.type === "abandoned") return "Match abandoned";
  if (match.outcome?.type === "forfeit" && match.outcome.winner) {
    return `${name(match.outcome.winner)} win by walkover`;
  }

  const second = innings[1];
  const first = innings[0];

  if (complete && first && second) {
    if (tied) return `Match tied — ${first.runs} each`;
    if (winner === second.battingSide) {
      const wicketsLeft = Math.max(1, wicketsToEnd(match, second.battingSide) - second.wickets);
      const ballsLeft = ballsInInnings(match.rules) - second.legalBalls;
      return `${name(winner)} win by ${wicketsLeft} wicket${wicketsLeft === 1 ? "" : "s"}${
        ballsLeft > 0 ? ` with ${ballsLeft} ball${ballsLeft === 1 ? "" : "s"} to spare` : ""
      }`;
    }
    if (winner) {
      const margin = first.runs - second.runs;
      return `${name(winner)} win by ${margin} run${margin === 1 ? "" : "s"}`;
    }
  }

  if (second && target !== null) {
    const need = target - second.runs;
    const balls = second.ballsLeft ?? 0;
    if (!second.closed) {
      return `${name(second.battingSide)} need ${need} from ${balls} ball${balls === 1 ? "" : "s"}`;
    }
  }

  if (first && !first.closed) {
    return `${name(first.battingSide)} batting — ${first.runs}/${first.wickets} (${first.overs})`;
  }
  if (first?.closed && !second) return `${name(first.battingSide)} made ${first.runs}/${first.wickets}`;
  return "In progress";
}

/** Bowlers who may bowl the next over, with the reason any of them may not. */
export function availableBowlers(
  match: CricketMatch,
  innings: InningsState,
): { playerId: string; name: string; jersey?: string; reason?: string }[] {
  const { rules } = match;
  const quota = rules.maxOversPerBowler > 0 ? rules.maxOversPerBowler * rules.ballsPerOver : Infinity;
  return match.sides[innings.bowlingSide].players.map((p) => {
    const card = innings.bowling.find((b) => b.playerId === p.id);
    const bowled = card?.legalBalls ?? 0;
    const reason =
      p.id === innings.previousBowlerId
        ? "bowled the last over"
        : bowled >= quota
          ? `has bowled their ${rules.maxOversPerBowler} overs`
          : undefined;
    return { playerId: p.id, name: p.name, jersey: p.jersey, reason };
  });
}

/** Batters who can come in: in the squad, not out, not already at the crease. Retired hurt may return. */
export function availableBatters(match: CricketMatch, innings: InningsState) {
  const out = new Set(innings.batting.filter((b) => b.out).map((b) => b.playerId));
  const hurt = new Set(innings.batting.filter((b) => b.retiredHurt).map((b) => b.playerId));
  const atCrease = new Set([innings.strikerId, innings.nonStrikerId].filter(Boolean));
  // Retired hurt is not out: they may come back, and are listed last because they usually do not.
  return match.sides[innings.battingSide].players
    .filter((p) => !out.has(p.id) && !atCrease.has(p.id))
    .map((p) => ({ ...p, retiredHurt: hurt.has(p.id) }))
    .sort((a, b) => Number(a.retiredHurt) - Number(b.retiredHurt));
}

/** The over in progress, for the strip of balls above the scoring buttons. */
export function currentOver(innings: InningsState): OverSummary | null {
  const last = innings.overSummaries.at(-1);
  return last && !last.complete ? last : null;
}
