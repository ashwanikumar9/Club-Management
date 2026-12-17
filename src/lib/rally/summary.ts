/**
 * A rally match — badminton, table tennis, volleyball — set by set.
 *
 * The unit here is the set, not the point: a badminton scoreline is "21-19, 18-21, 21-16" and the
 * interesting thing inside a set is the runs and the turning points, not every rally. So the
 * summary is the set list plus the points that actually decided something, and the per-player
 * numbers are winners and errors, which is what the action catalogue already records.
 */
import { currentRun, plural, type Insight } from "../insights";
import { matchState, other } from "./engine";
import type { MatchState } from "./engine";
import { describeOutcome } from "./outcome";
import { SPORTS } from "./sports";
import type { Match, SideKey } from "./types";

export interface RallySetLine {
  index: number;
  label: string;
  score: string;
  winner: SideKey | null;
  /** The biggest lead either side held in the set, which is how a close set is told from a rout. */
  biggestLead: string;
  points: number;
}

const sideName = (match: Match, side: SideKey) => match.sides[side].name;

/** Each set, with its score and how one-sided it was. */
export function rallySetLines(match: Match, state: MatchState): RallySetLine[] {
  const label = SPORTS[match.sport].setLabel;
  return state.sets.map((set, index) => {
    let lead = 0;
    let leader: SideKey | null = null;
    for (const p of state.points.filter((x) => x.setIndex === index && !x.ignored)) {
      const diff = p.score.A - p.score.B;
      if (Math.abs(diff) > Math.abs(lead)) {
        lead = diff;
        leader = diff > 0 ? "A" : "B";
      }
    }
    return {
      index,
      label: `${label} ${index + 1}`,
      score: `${set.A}–${set.B}`,
      winner: set.winner,
      biggestLead: leader && Math.abs(lead) > 1 ? `${sideName(match, leader)} by ${Math.abs(lead)}` : "never more than one",
      points: set.A + set.B,
    };
  });
}

export interface RallyMoment {
  id: string;
  when: string;
  side: SideKey;
  text: string;
  score: string;
  big: boolean;
}

/**
 * The points worth writing down: the one that took each set, and any that was a set or match point
 * saved. Everything else is in the commentary.
 */
export function rallyKeyMoments(match: Match, state: MatchState): RallyMoment[] {
  const label = SPORTS[match.sport].setLabel;
  const out: RallyMoment[] = [];
  let pendingSetPoint: SideKey | null = null;

  for (const p of state.points) {
    if (p.ignored) continue;
    const when = `${label} ${p.setIndex + 1}`;
    const name = sideName(match, p.event.side);
    const score = `${p.score.A}–${p.score.B}`;

    if (p.matchWon) {
      out.push({ id: p.event.id, when, side: p.event.side, text: `${name} take the match`, score, big: true });
    } else if (p.setWon) {
      out.push({
        id: p.event.id,
        when,
        side: p.event.side,
        text: `${name} take ${label.toLowerCase()} ${p.setIndex + 1}`,
        score,
        big: true,
      });
    } else if (pendingSetPoint && pendingSetPoint !== p.event.side) {
      // The side facing set point won the rally: that is a save, and it is worth a line.
      out.push({
        id: p.event.id,
        when,
        side: p.event.side,
        text: `${name} save ${label.toLowerCase()} point`,
        score,
        big: false,
      });
    }
    pendingSetPoint = p.setPoint;
  }
  return out;
}

export interface RallyPlayerLine {
  id: string;
  name: string;
  jersey?: string;
  side: SideKey;
  /** Points won by something this player did. */
  winners: number;
  /** Points the other side got because of something this player did. */
  errors: number;
  /** Points on this player's side that nobody was credited with. */
  points: number;
}

/**
 * Winners and errors per player.
 *
 * The catalogue records a credit of "winner" or "error" with each action, and an error is stored
 * against the player who made it, on the losing side of the rally — so the two have to be counted
 * from different ends of the same event.
 */
export function rallyPlayerLines(match: Match, state: MatchState): RallyPlayerLine[] {
  const rows = new Map<string, RallyPlayerLine>();
  for (const side of ["A", "B"] as SideKey[]) {
    for (const p of match.sides[side].players ?? []) {
      rows.set(p.id, { id: p.id, name: p.name, jersey: p.jersey, side, winners: 0, errors: 0, points: 0 });
    }
  }

  for (const p of state.points) {
    if (p.ignored || !p.event.actorId) continue;
    const row = rows.get(p.event.actorId);
    if (!row) continue;
    if (p.event.action?.credit === "error") row.errors += p.event.points;
    else row.winners += p.event.points;
  }

  // A side's points that were never attributed sit against the side, not a player.
  for (const row of rows.values()) row.points = row.winners;
  return [...rows.values()];
}

/** Paired team numbers for the split bars. */
export function rallyTeamStats(match: Match, state: MatchState) {
  const side = (s: SideKey) => {
    const mine = state.points.filter((p) => !p.ignored && p.event.side === s);
    const theirs = state.points.filter((p) => !p.ignored && p.event.side === other(s));
    return {
      points: mine.reduce((n, p) => n + p.event.points, 0),
      // A point whose action is an error belongs to the other side's mistake, not this side's skill.
      winners: mine.filter((p) => p.event.action && p.event.action.credit !== "error").length,
      opponentErrors: theirs.filter((p) => p.event.action?.credit === "error").length,
      unattributed: mine.filter((p) => !p.event.actorId).length,
      sets: state.setsWon[s],
      longestRun: longestRun(state, s),
    };
  };
  return { A: side("A"), B: side("B") };
}

/** The longest unbroken sequence of points, the run that usually decides a set. */
function longestRun(state: MatchState, side: SideKey): number {
  let best = 0;
  let run = 0;
  for (const p of state.points) {
    if (p.ignored) continue;
    run = p.event.side === side ? run + 1 : 0;
    best = Math.max(best, run);
  }
  return best;
}

/** The one-line result. */
export function rallyResultText(match: Match): string {
  const state = matchState(match);
  if (match.outcome) return describeOutcome(match, match.outcome);
  if (!state.winner) return "";
  const scoreline = state.sets
    .filter((s) => s.A + s.B > 0)
    .map((s) => `${s.A}–${s.B}`)
    .join(", ");
  return `${sideName(match, state.winner)} win ${state.setsWon[state.winner]}–${state.setsWon[other(state.winner)]}${scoreline ? ` (${scoreline})` : ""}.`;
}

/** What a commentator would point out, in counts rather than characterisations. */
export function rallyInsights(match: Match, state: MatchState): Insight[] {
  const out: Insight[] = [];
  const points = state.points.filter((p) => !p.ignored);
  if (points.length < 4) return out;

  const run = currentRun(points, (p) => p.event.side);
  if (run && run.length >= 3) {
    out.push({
      id: "run",
      text: `${sideName(match, run.side as SideKey)} have won ${plural(run.length, "point")} in a row.`,
    });
  }

  const current = state.sets[state.currentSet];
  if (current && Math.abs(current.A - current.B) >= 5) {
    const ahead: SideKey = current.A > current.B ? "A" : "B";
    out.push({
      id: "gap",
      text: `${sideName(match, ahead)} lead this ${SPORTS[match.sport].setLabel.toLowerCase()} by ${Math.abs(current.A - current.B)}.`,
    });
  } else if (current && current.A === current.B && current.A > 0) {
    out.push({ id: "level", text: `Level at ${current.A}–${current.B}.` });
  }

  if (state.setPoint) {
    out.push({
      id: "setpoint",
      text: `${sideName(match, state.setPoint)} are on ${SPORTS[match.sport].setLabel.toLowerCase()} point.`,
    });
  }
  if (state.matchPoint) out.push({ id: "matchpoint", text: `${sideName(match, state.matchPoint)} are on match point.` });

  const longest = { A: longestRun(state, "A"), B: longestRun(state, "B") };
  if (Math.max(longest.A, longest.B) >= 5) {
    const who: SideKey = longest.A >= longest.B ? "A" : "B";
    out.push({
      id: "longest",
      text: `Longest run of the match: ${plural(longest[who], "point")} to ${sideName(match, who)}.`,
    });
  }

  return out.slice(0, 4);
}
