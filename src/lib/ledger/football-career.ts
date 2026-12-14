/**
 * Career football figures for a player card.
 *
 * Built from projected rows rather than match documents, so the card, the export and any future
 * dashboard cannot disagree.
 *
 * Football is the sport where a career record is most of the point. Goals and assists are what a
 * player is known by, and unlike kabaddi's Super 10 there is no threshold to invent: the numbers
 * themselves are the thing everyone already quotes.
 */
import type { LedgerRows } from "./projection";

const GOAL_ACTIONS = new Set(["open_play", "header", "free_kick", "penalty"]);

export interface FootballCareer {
  cardId: string;
  matches: number;
  goals: number;
  assists: number;
  ownGoals: number;
  penalties: number;
  yellows: number;
  reds: number;
  /** Shootout kicks taken and scored, kept apart from goals. */
  shootoutTaken: number;
  shootoutScored: number;
  /** Best goal haul in a single match. */
  bestMatch: number;
  /** Matches in which they scored at all. */
  scoringMatches: number;
  /** Hat-tricks: three or more goals in one match, which is the one named milestone football has. */
  hatTricks: number;
  /** Every shot, goals included. */
  shots: number;
  shotsOnTarget: number;
  saves: number;
  dribbles: number;
  keyPasses: number;
  fouls: number;
}

export function footballCareer(rowsList: LedgerRows[], cardId: string): FootballCareer {
  const career: FootballCareer = {
    cardId,
    matches: 0,
    goals: 0,
    assists: 0,
    ownGoals: 0,
    penalties: 0,
    yellows: 0,
    reds: 0,
    shootoutTaken: 0,
    shootoutScored: 0,
    bestMatch: 0,
    scoringMatches: 0,
    hatTricks: 0,
    shots: 0,
    shotsOnTarget: 0,
    saves: 0,
    dribbles: 0,
    keyPasses: 0,
    fouls: 0,
  };

  for (const rows of rowsList) {
    if (rows.match.sport !== "football") continue;
    if (!rows.sides.some((s) => s.cardIds.includes(cardId))) continue;
    career.matches += 1;

    let goalsThisMatch = 0;
    for (const point of rows.points) {
      if (point.actorCardId !== cardId) continue;
      const key = point.actionKey ?? "";
      if (GOAL_ACTIONS.has(key)) {
        goalsThisMatch += 1;
        if (key === "penalty") career.penalties += 1;
      } else if (key === "own_goal") {
        career.ownGoals += 1;
      } else if (key === "assist") {
        career.assists += 1;
      } else if (key === "yellow_card") {
        career.yellows += 1;
      } else if (key === "red_card") {
        career.reds += 1;
      } else if (key === "shootout_scored") {
        career.shootoutTaken += 1;
        career.shootoutScored += 1;
      } else if (key === "shootout_missed") {
        career.shootoutTaken += 1;
      } else if (key === "shot_on") {
        career.shots += 1;
        career.shotsOnTarget += 1;
      } else if (key === "shot_off") {
        career.shots += 1;
      } else if (key === "save") {
        career.saves += 1;
      } else if (key === "dribble") {
        career.dribbles += 1;
      } else if (key === "key_pass") {
        career.keyPasses += 1;
      } else if (key === "foul") {
        career.fouls += 1;
      }
    }

    career.goals += goalsThisMatch;
    // A goal is a shot on target too, counted here so the scorer never records both for one kick.
    career.shots += goalsThisMatch;
    career.shotsOnTarget += goalsThisMatch;
    career.bestMatch = Math.max(career.bestMatch, goalsThisMatch);
    if (goalsThisMatch > 0) career.scoringMatches += 1;
    // Three in a match. Counted per match from the match's own total rather than from a career
    // average, for the same reason kabaddi counts Super 10s that way.
    if (goalsThisMatch >= 3) career.hatTricks += 1;
  }

  return career;
}
