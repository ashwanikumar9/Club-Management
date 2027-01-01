/**
 * Career cricket figures for a player card.
 *
 * Built from projected rows rather than match documents, so the card, the export and any future
 * dashboard cannot disagree.
 *
 * Cricket is the sport where the career record is the point, and where the conventions are fixed:
 * an average is runs per dismissal, not per innings; a strike rate is runs per hundred balls; an
 * economy is runs per over. Each of those is undefined before the first dismissal, ball or over, and
 * is reported as null rather than as zero — a batter who has never been out does not average 0.
 */
import type { LedgerRows } from "./projection";

export interface CricketCareer {
  cardId: string;
  matches: number;
  innings: number;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  /** Times dismissed, which is the divisor of a batting average. */
  dismissals: number;
  notOuts: number;
  /** Best score in an innings, and whether they were out making it. */
  best: number;
  bestNotOut: boolean;
  fifties: number;
  hundreds: number;
  /** Runs per dismissal. Null until they have been out once. */
  average: number | null;
  /** Runs per hundred balls. Null until they have faced one. */
  strikeRate: number | null;

  ballsBowled: number;
  runsConceded: number;
  wickets: number;
  wides: number;
  noBalls: number;
  dots: number;
  /** Best bowling in a match, as wickets then fewest runs. */
  bestWickets: number;
  bestRuns: number;
  threeFors: number;
  fiveFors: number;
  /** Runs an over. Null until they have bowled a ball. */
  economy: number | null;
  /** Balls per wicket. Null until they have taken one. */
  bowlingAverage: number | null;

  catches: number;
  stumpings: number;
  runOuts: number;
}

const empty = (cardId: string): CricketCareer => ({
  cardId,
  matches: 0,
  innings: 0,
  runs: 0,
  ballsFaced: 0,
  fours: 0,
  sixes: 0,
  dismissals: 0,
  notOuts: 0,
  best: 0,
  bestNotOut: false,
  fifties: 0,
  hundreds: 0,
  average: null,
  strikeRate: null,
  ballsBowled: 0,
  runsConceded: 0,
  wickets: 0,
  wides: 0,
  noBalls: 0,
  dots: 0,
  bestWickets: 0,
  bestRuns: 0,
  threeFors: 0,
  fiveFors: 0,
  economy: null,
  bowlingAverage: null,
  catches: 0,
  stumpings: 0,
  runOuts: 0,
});

export function cricketCareer(rowsList: LedgerRows[], cardId: string, ballsPerOver = 6): CricketCareer {
  const career = empty(cardId);

  for (const rows of rowsList) {
    if (rows.match.sport !== "cricket") continue;
    if (!rows.sides.some((s) => s.cardIds.includes(cardId))) continue;
    career.matches += 1;

    let runsThisMatch = 0;
    let outThisMatch = false;
    let battedThisMatch = false;
    let wicketsThisMatch = 0;
    let concededThisMatch = 0;

    for (const row of rows.points) {
      if (row.actorCardId !== cardId) continue;
      const key = row.actionKey ?? "";

      if (key.startsWith("bat_out_")) {
        outThisMatch = true;
        career.dismissals += 1;
        continue;
      }
      if (key.startsWith("bat_")) {
        battedThisMatch = true;
        runsThisMatch += row.points;
        career.runs += row.points;
        career.ballsFaced += 1;
        if (key === "bat_four") career.fours += 1;
        if (key === "bat_six") career.sixes += 1;
        continue;
      }
      if (key === "bowl_wicket") {
        career.wickets += 1;
        wicketsThisMatch += 1;
        continue;
      }
      if (key.startsWith("bowl_")) {
        // Every bowling row carries what that ball cost its bowler, byes excepted.
        career.runsConceded += row.points;
        concededThisMatch += row.points;
        // A wide and a no-ball are not legal deliveries, so they add to the runs conceded but never
        // to the overs bowled — which is what keeps an economy rate honest.
        if (key === "bowl_wide") career.wides += 1;
        else if (key === "bowl_no_ball") career.noBalls += 1;
        else {
          career.ballsBowled += 1;
          if (key === "bowl_dot") career.dots += 1;
        }
        continue;
      }
      if (key === "field_catch") career.catches += 1;
      if (key === "field_stumping") career.stumpings += 1;
      if (key === "field_run_out") career.runOuts += 1;
    }

    if (battedThisMatch) {
      career.innings += 1;
      if (!outThisMatch) career.notOuts += 1;
      if (runsThisMatch > career.best || (runsThisMatch === career.best && !outThisMatch)) {
        career.best = runsThisMatch;
        career.bestNotOut = !outThisMatch;
      }
      if (runsThisMatch >= 100) career.hundreds += 1;
      else if (runsThisMatch >= 50) career.fifties += 1;
    }
    if (wicketsThisMatch >= 5) career.fiveFors += 1;
    else if (wicketsThisMatch >= 3) career.threeFors += 1;
    // Best bowling is most wickets and then fewest runs: three for ten is better than three for forty.
    if (
      wicketsThisMatch > career.bestWickets ||
      (wicketsThisMatch > 0 && wicketsThisMatch === career.bestWickets && concededThisMatch < career.bestRuns)
    ) {
      career.bestWickets = wicketsThisMatch;
      career.bestRuns = concededThisMatch;
    }
  }

  career.average = career.dismissals > 0 ? career.runs / career.dismissals : null;
  career.strikeRate = career.ballsFaced > 0 ? (career.runs / career.ballsFaced) * 100 : null;
  career.economy =
    career.ballsBowled > 0 ? (career.runsConceded / career.ballsBowled) * ballsPerOver : null;
  career.bowlingAverage = career.wickets > 0 ? career.runsConceded / career.wickets : null;

  return career;
}

/** "1,284 runs at 34.70, 41 wickets at 22.1" — the line a cricketer's card leads with. */
export function cricketCareerLine(c: CricketCareer): string {
  const parts: string[] = [];
  if (c.runs > 0) {
    parts.push(
      `${c.runs} run${c.runs === 1 ? "" : "s"}${c.average !== null ? ` at ${c.average.toFixed(2)}` : ""}`,
    );
  }
  if (c.wickets > 0) {
    parts.push(
      `${c.wickets} wicket${c.wickets === 1 ? "" : "s"}${
        c.bowlingAverage !== null ? ` at ${c.bowlingAverage.toFixed(2)}` : ""
      }`,
    );
  }
  const field = c.catches + c.stumpings + c.runOuts;
  if (field > 0) parts.push(`${field} in the field`);
  return parts.join(" · ");
}
