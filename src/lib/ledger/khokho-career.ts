/**
 * Career kho-kho figures for a player card.
 *
 * Built from projected rows rather than from match documents, for the same reason the rest of the
 * record is: the card, the export and any future dashboard then cannot disagree.
 *
 * There are no named milestones to count here. Kabaddi has Super 10s and High 5s, which are real and
 * universally quoted; kho-kho has nothing equivalent published by KKFI or the league, so this counts
 * what actually happened — chase points, dives, Dream Runs — and the best single match of each,
 * which is the honest way to say "how good is this player" without inventing a threshold.
 */
import type { LedgerRows } from "./projection";

/** Action keys the kho-kho projection writes for an out. */
const CHASE_ACTIONS = new Set(["touch", "pole_dive", "sky_dive", "boundary", "self_out", "all_out"]);

export interface KhoKhoCareer {
  cardId: string;
  matches: number;
  /** Points from runners this player put out. */
  chasePoints: number;
  outs: number;
  poleDives: number;
  skyDives: number;
  /** Points from Dream Runs this player was named in. */
  dreamRunPoints: number;
  dreamRuns: number;
  /** Best chase-point haul in a single match. */
  bestChase: number;
  /** Best Dream Run haul in a single match. */
  bestDefence: number;
}

export function khoKhoCareer(rowsList: LedgerRows[], cardId: string): KhoKhoCareer {
  const career: KhoKhoCareer = {
    cardId,
    matches: 0,
    chasePoints: 0,
    outs: 0,
    poleDives: 0,
    skyDives: 0,
    dreamRunPoints: 0,
    dreamRuns: 0,
    bestChase: 0,
    bestDefence: 0,
  };

  for (const rows of rowsList) {
    if (rows.match.sport !== "kho_kho") continue;
    if (!rows.sides.some((s) => s.cardIds.includes(cardId))) continue;
    career.matches += 1;

    let chase = 0;
    let defence = 0;
    for (const point of rows.points) {
      if (point.actorCardId !== cardId) continue;
      if (point.actionKey === "dream_run") {
        defence += point.points;
        career.dreamRuns += 1;
      } else if (point.actionKey && CHASE_ACTIONS.has(point.actionKey)) {
        // A row the projection marked as the defending side's own doing — a runner who stepped out
        // or gave up — credits no chaser at all, so it never carries this card and never lands here.
        chase += point.points;
        career.outs += 1;
        if (point.actionKey === "pole_dive") career.poleDives += 1;
        if (point.actionKey === "sky_dive") career.skyDives += 1;
      }
    }

    career.chasePoints += chase;
    career.dreamRunPoints += defence;
    career.bestChase = Math.max(career.bestChase, chase);
    career.bestDefence = Math.max(career.bestDefence, defence);
  }

  return career;
}
