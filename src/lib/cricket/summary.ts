/**
 * The things a viewer wants above the scorecard: how it stands in a sentence, who did the damage,
 * and the comparison bars.
 *
 * Neutral by construction — every insight names the player or the number, and nothing is phrased
 * as a side "cruising" or "collapsing".
 */
import type { Insight } from "../insights";
import { plural } from "../insights";
import type { StatPair } from "@/components/match/TeamStats";
import type { BatterCard, BowlerCard, CricketState, InningsState } from "./engine";
import { formatOvers, runRate } from "./rules";
import type { CricketMatch, CricketSide } from "./types";

/** Top order first, then anyone who came in later. */
export const battingOrder = (cards: BatterCard[]) =>
  [...cards].sort((x, y) => Number(y.batted) - Number(x.batted));

/** Most wickets, then best economy — how a scorecard lists bowlers. */
export const bowlingOrder = (cards: BowlerCard[]) =>
  [...cards].sort((x, y) => y.wickets - x.wickets || (x.economy ?? 99) - (y.economy ?? 99));

/** "4-0-24-3" — overs, maidens, runs, wickets, as a card prints it. */
export const bowlingFigures = (c: BowlerCard, ballsPerOver: number) =>
  `${formatOvers(c.legalBalls, ballsPerOver)}-${c.maidens}-${c.runs}-${c.wickets}`;

/** "47 (31)" — runs and balls, as it appears next to a name everywhere. */
export const battingLine = (c: BatterCard) => `${c.runs} (${c.balls})`;

/**
 * The innings compared as split bars.
 *
 * Only the counts belong here — a bar between "164/6" and "158/8" would be meaningless, so the
 * score, the overs and the run rate are shown as their own line above the bars instead.
 */
export function cricketTeamStats(state: CricketState): StatPair[] {
  const [first, second] = state.innings;
  if (!first) return [];

  const boundaries = (i?: InningsState) => (i ? i.batting.reduce((n, c) => n + c.fours + c.sixes, 0) : 0);
  const sixes = (i?: InningsState) => (i ? i.batting.reduce((n, c) => n + c.sixes, 0) : 0);
  const dots = (i?: InningsState) => (i ? i.bowling.reduce((n, c) => n + c.dots, 0) : 0);

  // The bars are per batting side, so an innings' runs sit under the side that scored them.
  const sideOf = (i?: InningsState) => i?.battingSide;
  const put = (label: string, pick: (i?: InningsState) => number): StatPair => {
    const out = { label, a: 0, b: 0 };
    for (const innings of [first, second]) {
      const side = sideOf(innings);
      if (side) out[side === "A" ? "a" : "b"] += pick(innings);
    }
    return out;
  };

  return [
    put("Runs", (i) => i?.runs ?? 0),
    put("Wickets lost", (i) => i?.wickets ?? 0),
    put("Boundaries", boundaries),
    put("Sixes", sixes),
    put("Extras conceded", (i) => i?.extras.total ?? 0),
    put("Dot balls bowled", dots),
  ];
}

/** The score line above the bars: what a bar cannot show. */
export function cricketScoreLines(
  match: CricketMatch,
  state: CricketState,
): { label: string; score: string; rate: string }[] {
  const per = match.rules.ballsPerOver;
  return state.innings.map((i) => ({
    label: match.sides[i.battingSide].name,
    score: inningsScoreText(i),
    rate: runRate(i.runs, i.legalBalls, per),
  }));
}

/** Who stood out, on either side, with no favourites. */
export function cricketAwards(match: CricketMatch, state: CricketState) {
  const awards: { label: string; name: string; detail: string }[] = [];
  const per = match.rules.ballsPerOver;

  const allBatting = state.innings.flatMap((i) => i.batting.filter((c) => c.balls > 0));
  const allBowling = state.innings.flatMap((i) => i.bowling.filter((c) => c.legalBalls > 0));

  const topBat = [...allBatting].sort((x, y) => y.runs - x.runs)[0];
  if (topBat && topBat.runs > 0) {
    awards.push({
      label: "Top score",
      name: topBat.name,
      detail: `${topBat.runs} off ${plural(topBat.balls, "ball")}`,
    });
  }
  const topBowl = bowlingOrder(allBowling)[0];
  if (topBowl && topBowl.wickets > 0) {
    awards.push({
      label: "Best bowling",
      name: topBowl.name,
      detail: `${topBowl.wickets}-${topBowl.runs} from ${formatOvers(topBowl.legalBalls, per)}`,
    });
  }
  const sixHitter = [...allBatting].sort((x, y) => y.sixes - x.sixes)[0];
  if (sixHitter && sixHitter.sixes > 1) {
    awards.push({
      label: "Most sixes",
      name: sixHitter.name,
      detail: plural(sixHitter.sixes, "six", "sixes"),
    });
  }
  return awards;
}

/** Milestones worth a badge on the scorecard. */
export function batterBadges(c: BatterCard): { label: string; testid?: string }[] {
  const badges: { label: string; testid?: string }[] = [];
  if (c.runs >= 100) badges.push({ label: "Century", testid: "badge-century" });
  else if (c.runs >= 50) badges.push({ label: "Fifty", testid: "badge-fifty" });
  if (c.balls >= 10 && c.strikeRate !== null && c.strikeRate >= 200) {
    badges.push({ label: "SR 200+", testid: "badge-strike-rate" });
  }
  return badges;
}

export function bowlerBadges(c: BowlerCard, ballsPerOver: number): { label: string; testid?: string }[] {
  const badges: { label: string; testid?: string }[] = [];
  if (c.wickets >= 5) badges.push({ label: "Five-for", testid: "badge-five-for" });
  else if (c.wickets >= 3) badges.push({ label: "Three-for", testid: "badge-three-for" });
  if (c.maidens > 0) badges.push({ label: plural(c.maidens, "maiden"), testid: "badge-maiden" });
  if (c.legalBalls >= ballsPerOver * 2 && c.economy !== null && c.economy < 4) {
    badges.push({ label: "Econ under 4", testid: "badge-economy" });
  }
  return badges;
}

/** Lines for the summary tab: facts, each one checkable against the scorecard. */
export function cricketInsights(match: CricketMatch, state: CricketState): Insight[] {
  const out: Insight[] = [];
  const per = match.rules.ballsPerOver;
  const [first, second] = state.innings;
  const name = (s: CricketSide) => match.sides[s].name;

  if (!first) return out;

  if (second && state.target !== null && !second.closed) {
    const need = state.target - second.runs;
    const balls = second.ballsLeft ?? 0;
    if (balls > 0) {
      out.push({
        id: "chase",
        text: `${name(second.battingSide)} need ${need} from ${plural(balls, "ball")}, a required rate of ${runRate(
          need,
          balls,
          per,
        )}.`,
      });
    }
  }

  const current = state.current;
  if (current && current.partnership && current.partnership.runs > 20) {
    const [x, y] = current.partnership.batters;
    const nx = current.batting.find((c) => c.playerId === x)?.name;
    const ny = current.batting.find((c) => c.playerId === y)?.name;
    if (nx && ny) {
      out.push({
        id: "partnership",
        text: `${nx} and ${ny} have put on ${current.partnership.runs} together off ${plural(
          current.partnership.balls,
          "ball",
        )}.`,
      });
    }
  }

  for (const innings of state.innings) {
    const top = [...innings.batting].sort((x, y) => y.runs - x.runs)[0];
    if (top && top.runs >= 30) {
      out.push({
        id: `top-${innings.number}`,
        text: `${top.name} made ${top.runs} off ${plural(top.balls, "ball")} for ${name(innings.battingSide)}.`,
      });
    }
    const best = bowlingOrder(innings.bowling)[0];
    if (best && best.wickets >= 2) {
      out.push({
        id: `bowl-${innings.number}`,
        text: `${best.name} took ${best.wickets} for ${best.runs} in ${formatOvers(best.legalBalls, per)} overs.`,
      });
    }
    if (innings.extras.total >= 10) {
      out.push({
        id: `extras-${innings.number}`,
        text: `${innings.extras.total} extras were conceded in that innings, including ${plural(
          innings.extras.wides,
          "wide",
        )}.`,
      });
    }
  }

  if (state.complete && second && first) {
    out.push({ id: "result", text: state.status + "." });
  }

  return out.slice(0, 6);
}

/** The result in a sentence, for cards and lists. */
export const cricketResultText = (state: CricketState) => state.status;

/** The score as a card shows it: "164/6 (20)". */
export const inningsScoreText = (i: InningsState) => `${i.runs}/${i.wickets} (${i.overs})`;
