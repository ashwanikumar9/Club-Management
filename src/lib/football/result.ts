/**
 * How a football result is written, in one place.
 *
 * A football score alone can be a lie. "2–2" is the honest score of a cup tie that somebody won and
 * went through from, and a table that records it as a draw — which is correct — still has to tell a
 * reader who progressed. So the result is written with the shootout in brackets after the score:
 *
 *     2–2 (Patna Pirates won 4–3 on penalties)
 *
 * The score stays the real score, the brackets carry what settled it, and nothing has to guess.
 *
 * This lives in its own module because the same sentence is needed by the scoreboard, the commentary
 * feed, the tournament fixture card, the shared result text and the CSV export. Written five times
 * it would read five ways, and the one in the export would be the one nobody noticed was wrong.
 */
import { otherSide, type FootballState } from "./engine";
import { periodKind } from "./rules";
import type { FootballMatch, FootballSide } from "./types";

export interface FootballResult {
  /** The goals, always: "2–2". */
  score: string;
  /** What settled it, when something other than the goals did: "Patna won 4–3 on penalties". */
  decidedBy: string | null;
  /** Score and decider together, which is what most places want. */
  text: string;
  /** The side that progresses, which is not the same as the side that won on goals. */
  progressed: FootballSide | null;
  /** Won on penalties rather than on goals. */
  onPenalties: boolean;
  /** Won after extra time rather than inside normal time. */
  afterExtraTime: boolean;
}

const name = (match: FootballMatch, side: FootballSide) => match.sides[side].name;

/** The result as a sentence: "Patna won 2–1", "Drawn 1–1, Patna won 4–2 on penalties". */
export function footballHeadline(match: FootballMatch, state: FootballState): string {
  const r = footballResult(match, state);
  if (match.outcome) return r.text;
  if (r.onPenalties) return `Drawn ${r.score}. ${r.decidedBy}.`;
  if (!r.progressed) return `Drawn ${r.score}`;
  // The winner's goals first, whichever side of the card they are on.
  const w = r.progressed;
  return `${name(match, w)} won ${state.score[w]}–${state.score[otherSide(w)]}${r.afterExtraTime ? " after extra time" : ""}`;
}

export function footballResult(match: FootballMatch, state: FootballState): FootballResult {
  const score = `${state.score.A}–${state.score.B}`;
  const blank: FootballResult = {
    score,
    decidedBy: null,
    text: score,
    progressed: null,
    onPenalties: false,
    afterExtraTime: false,
  };

  if (match.outcome?.type === "abandoned") {
    return { ...blank, decidedBy: "abandoned", text: `${score} (abandoned)` };
  }
  if (match.outcome?.type === "no_result") {
    return { ...blank, decidedBy: "no result", text: "No result" };
  }
  if (match.outcome?.type === "forfeit" && match.outcome.winner) {
    const winner = match.outcome.winner;
    return {
      ...blank,
      decidedBy: `${name(match, winner)} win by walkover`,
      text: `${name(match, winner)} win by walkover`,
      progressed: winner,
    };
  }

  // Won on penalties: the goals were level, so the score stands as a draw and the brackets say who
  // went through and by how much. This is the case the whole module exists for.
  if (state.leader === null && state.shootoutWinner) {
    const w = state.shootoutWinner;
    const pens = `${state.sides[w].shootoutScore}–${state.sides[otherSide(w)].shootoutScore}`;
    const decidedBy = `${name(match, w)} won ${pens} on penalties`;
    return {
      score,
      decidedBy,
      text: `${score} (${decidedBy})`,
      progressed: w,
      onPenalties: true,
      afterExtraTime: false,
    };
  }

  if (state.leader) {
    // Won in extra time: worth saying, because 2–1 after 120 minutes is a different match from 2–1
    // in 90 and every scoresheet marks it.
    const wentToExtraTime = periodKind(match.rules, match.period) !== "regular";
    const decidedBy = wentToExtraTime ? `${name(match, state.leader)} won after extra time` : null;
    return {
      score,
      decidedBy,
      text: decidedBy ? `${score} (after extra time)` : score,
      progressed: state.leader,
      onPenalties: false,
      afterExtraTime: wentToExtraTime,
    };
  }

  return blank;
}

/** The full-time sentence for the commentary feed. */
export function footballFullTime(match: FootballMatch, state: FootballState): string {
  const result = footballResult(match, state);

  if (match.outcome?.type === "no_result") return "No result.";
  if (match.outcome?.type === "abandoned") return `Match abandoned at ${result.score}.`;
  if (match.outcome?.type === "forfeit" && match.outcome.winner) {
    return `${name(match, match.outcome.winner)} win by walkover.`;
  }

  if (result.onPenalties) {
    return `Full time, and it is settled on penalties. ${result.text}.`;
  }
  if (state.leader) {
    const w = state.leader;
    const margin = `${state.score[w]}–${state.score[otherSide(w)]}`;
    return result.afterExtraTime
      ? `Full time after extra time. ${name(match, w)} win ${margin}.`
      : `Full time. ${name(match, w)} win ${margin}.`;
  }
  return `Full time. ${result.score}, a draw.`;
}
