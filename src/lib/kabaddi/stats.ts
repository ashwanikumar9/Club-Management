/**
 * Per-player statistics for one kabaddi match.
 *
 * Kabaddi's individual milestones are specific and well known, so they are worth getting exactly
 * right rather than approximating:
 *   - Super 10: a raider scoring 10 or more raid points in one match. Raid points are touch points
 *     plus bonus points; team points such as technicals do not count towards it.
 *   - High 5: a defender scoring 5 or more tackle points in one match.
 *   - Double: both in the same match, which is rare enough to be worth naming.
 *
 * One deliberate decision about shared tackles. A scorer may name several defenders, and the first
 * is credited with the tackle points while the rest are recorded as assists. Crediting every named
 * defender would make the individual tallies add up to more than the team actually scored, and a
 * player card that inflates with the number of names a scorer happened to tap is worse than one
 * that under-credits a genuine joint tackle. The invariant is tested.
 */
import { kabaddiState, otherSide } from "./engine";
import type { KabaddiMatch, KabaddiSide } from "./types";

export const SUPER_TEN = 10;
export const HIGH_FIVE = 5;

export interface KabaddiPlayerStats {
  playerId: string;
  name: string;
  jersey?: string;
  cardId?: string;
  side: KabaddiSide;
  /** Touch points plus bonus points. */
  raidPoints: number;
  touchPoints: number;
  bonusPoints: number;
  /** Raids that scored at least one point. */
  successfulRaids: number;
  raids: number;
  superRaids: number;
  /** Points from tackles, including the extra point of a super tackle. */
  tacklePoints: number;
  successfulTackles: number;
  superTackles: number;
  /** Named on a tackle, but not the credited tackler. */
  assists: number;
  superTen: boolean;
  highFive: boolean;
  /** Both a Super 10 and a High 5 in the same match. */
  double: boolean;
}

function blank(player: { id: string; name: string; jersey?: string; cardId?: string }, side: KabaddiSide): KabaddiPlayerStats {
  return {
    playerId: player.id,
    name: player.name,
    jersey: player.jersey,
    cardId: player.cardId,
    side,
    raidPoints: 0,
    touchPoints: 0,
    bonusPoints: 0,
    successfulRaids: 0,
    raids: 0,
    superRaids: 0,
    tacklePoints: 0,
    successfulTackles: 0,
    superTackles: 0,
    assists: 0,
    superTen: false,
    highFive: false,
    double: false,
  };
}

/** Per-player figures for one match, in squad order per side. */
export function matchPlayerStats(match: KabaddiMatch): KabaddiPlayerStats[] {
  const byId = new Map<string, KabaddiPlayerStats>();
  for (const side of ["A", "B"] as KabaddiSide[]) {
    for (const player of match.sides[side].players) byId.set(player.id, blank(player, side));
  }

  for (const result of kabaddiState(match).raids) {
    const { raid } = result;

    const raider = raid.raiderId ? byId.get(raid.raiderId) : undefined;
    if (raider) {
      raider.raids += 1;
      raider.touchPoints += raid.touches;
      if (raid.bonus) raider.bonusPoints += 1;
      raider.raidPoints += raid.touches + (raid.bonus ? 1 : 0);
      if (raid.touches > 0 || raid.bonus) raider.successfulRaids += 1;
      if (result.superRaid) raider.superRaids += 1;
    }

    if (raid.raiderOut) {
      const [credited, ...assisting] = raid.tacklerIds ?? [];
      const tackler = credited ? byId.get(credited) : undefined;
      if (tackler) {
        tackler.successfulTackles += 1;
        tackler.tacklePoints += result.points[otherSide(raid.side)] > 0 ? (result.superTackle ? match.rules.superTacklePoints : 1) : 1;
        if (result.superTackle) tackler.superTackles += 1;
      }
      for (const id of assisting) {
        const mate = byId.get(id);
        if (mate) mate.assists += 1;
      }
    }
  }

  for (const stats of byId.values()) {
    stats.superTen = stats.raidPoints >= SUPER_TEN;
    stats.highFive = stats.tacklePoints >= HIGH_FIVE;
    stats.double = stats.superTen && stats.highFive;
  }

  return [...byId.values()];
}

/** Players who did something worth listing, best first: the match's stat line. */
export function notableStats(match: KabaddiMatch): KabaddiPlayerStats[] {
  return matchPlayerStats(match)
    .filter((s) => s.raidPoints > 0 || s.tacklePoints > 0 || s.raids > 0 || s.assists > 0)
    .sort((a, b) => b.raidPoints + b.tacklePoints - (a.raidPoints + a.tacklePoints));
}
