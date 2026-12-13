/**
 * Career kabaddi figures for a player card.
 *
 * Built from projected rows rather than from match documents, for the same reason the rest of the
 * record is: the card, the export and any future dashboard then cannot disagree.
 *
 * Super 10s and High 5s are per-match milestones, so they are counted by grouping the rows by match
 * and applying the thresholds to each match's total — not by summing career points and dividing,
 * which would award a Super 10 to a player who scored two points in five matches.
 */
import { HIGH_FIVE, SUPER_TEN } from "../kabaddi/stats";
import type { LedgerRows } from "./projection";

export interface KabaddiCareer {
  cardId: string;
  matches: number;
  raidPoints: number;
  tacklePoints: number;
  superRaids: number;
  superTackles: number;
  allOuts: number;
  superTens: number;
  highFives: number;
  doubles: number;
  /** Best raid-point haul in a single match. */
  bestRaid: number;
  /** Best tackle-point haul in a single match. */
  bestDefence: number;
}

const RAID_ACTIONS = new Set(["raid_touch", "bonus", "super_raid"]);
const TACKLE_ACTIONS = new Set(["tackle", "super_tackle"]);

export function kabaddiCareer(rowsList: LedgerRows[], cardId: string): KabaddiCareer {
  const career: KabaddiCareer = {
    cardId,
    matches: 0,
    raidPoints: 0,
    tacklePoints: 0,
    superRaids: 0,
    superTackles: 0,
    allOuts: 0,
    superTens: 0,
    highFives: 0,
    doubles: 0,
    bestRaid: 0,
    bestDefence: 0,
  };

  for (const rows of rowsList) {
    if (rows.match.sport !== "kabaddi") continue;
    if (!rows.sides.some((s) => s.cardIds.includes(cardId))) continue;
    career.matches += 1;

    let raid = 0;
    let tackle = 0;
    for (const point of rows.points) {
      if (point.actorCardId !== cardId) continue;
      if (point.actionKey && RAID_ACTIONS.has(point.actionKey)) {
        raid += point.points;
        if (point.actionKey === "super_raid") career.superRaids += 1;
      } else if (point.actionKey && TACKLE_ACTIONS.has(point.actionKey)) {
        tackle += point.points;
        if (point.actionKey === "super_tackle") career.superTackles += 1;
      } else if (point.actionKey === "all_out") {
        career.allOuts += 1;
        // An all out is a team point and belongs to neither tally, by the same rule that keeps
        // technical points out of a Super 10.
      }
    }

    career.raidPoints += raid;
    career.tacklePoints += tackle;
    career.bestRaid = Math.max(career.bestRaid, raid);
    career.bestDefence = Math.max(career.bestDefence, tackle);
    if (raid >= SUPER_TEN) career.superTens += 1;
    if (tackle >= HIGH_FIVE) career.highFives += 1;
    if (raid >= SUPER_TEN && tackle >= HIGH_FIVE) career.doubles += 1;
  }

  return career;
}
