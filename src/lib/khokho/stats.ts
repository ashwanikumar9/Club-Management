/**
 * Per-player statistics for one kho-kho match.
 *
 * A deliberate omission first. Kabaddi's Super 10 and High 5 are real, named, universally quoted
 * milestones, so the app counts them. Kho-kho has no equivalent: neither KKFI nor the league
 * publishes a threshold with a name attached. What the league does publish, every match, is an
 * Attacker of the Match and a Defender of the Match — the best chasing and best defending figures of
 * that match. So those are what this produces. Inventing a "Super 5" and printing it on a player's
 * card would look authoritative and mean nothing, which is worse than having no badge.
 *
 * Chase points go to the chaser the scorer named. A self-out or an out of bounds still scores for the
 * chasing side, but it is credited to the team rather than to a chaser, because no chaser made it
 * happen — and a chaser's card that counts runners who ran off the field themselves is a lie about
 * how good they are. Team points of that sort are reported separately so the figures still add up.
 */
import { khoKhoState } from "./engine";
import type { KhoKhoMatch, KhoKhoSide } from "./types";

/** Outs where nobody chased the runner down, so no chaser is credited. */
const UNCREDITED = new Set(["boundary", "self_out"]);

export interface KhoKhoPlayerStats {
  playerId: string;
  name: string;
  jersey?: string;
  cardId?: string;
  side: KhoKhoSide;
  /** Points from runners this player put out. */
  chasePoints: number;
  outs: number;
  poleDives: number;
  skyDives: number;
  /** Dream Run points earned while this player was named as one of the surviving runners. */
  dreamRunPoints: number;
  dreamRuns: number;
  /** Times this player was put out as a runner. */
  timesOut: number;
  /** Best in the match on chase points. */
  topAttacker: boolean;
  /** Best in the match on Dream Run points. */
  topDefender: boolean;
}

function blank(
  player: { id: string; name: string; jersey?: string; cardId?: string },
  side: KhoKhoSide,
): KhoKhoPlayerStats {
  return {
    playerId: player.id,
    name: player.name,
    jersey: player.jersey,
    cardId: player.cardId,
    side,
    chasePoints: 0,
    outs: 0,
    poleDives: 0,
    skyDives: 0,
    dreamRunPoints: 0,
    dreamRuns: 0,
    timesOut: 0,
    topAttacker: false,
    topDefender: false,
  };
}

export interface KhoKhoMatchStats {
  players: KhoKhoPlayerStats[];
  /** Chase points that scored for a side but belong to no chaser, by side. */
  teamChasePoints: Record<KhoKhoSide, number>;
  /** Dream Run points where the scorer named no runners, by side. */
  teamDreamRunPoints: Record<KhoKhoSide, number>;
}

/** Per-player figures for one match, in squad order per side. */
export function matchPlayerStats(match: KhoKhoMatch): KhoKhoMatchStats {
  const byId = new Map<string, KhoKhoPlayerStats>();
  for (const side of ["A", "B"] as KhoKhoSide[]) {
    for (const player of match.sides[side].players) byId.set(player.id, blank(player, side));
  }

  const teamChasePoints: Record<KhoKhoSide, number> = { A: 0, B: 0 };
  const teamDreamRunPoints: Record<KhoKhoSide, number> = { A: 0, B: 0 };
  const state = khoKhoState(match);

  for (const turn of state.turns) {
    for (const result of turn.outs) {
      const { out } = result;
      const chaser = out.chaserId && !UNCREDITED.has(out.how) ? byId.get(out.chaserId) : undefined;
      if (chaser) {
        chaser.outs += 1;
        chaser.chasePoints += result.points;
        if (out.how === "pole_dive") chaser.poleDives += 1;
        if (out.how === "sky_dive") chaser.skyDives += 1;
      } else {
        teamChasePoints[turn.chasing] += result.points;
      }

      const runner = out.runnerId ? byId.get(out.runnerId) : undefined;
      if (runner) runner.timesOut += 1;
    }
  }

  for (const turn of state.turns) {
    for (const result of turn.dreamRuns) {
      const named = (result.event.runnerIds ?? [])
        .map((id) => byId.get(id))
        .filter((p): p is KhoKhoPlayerStats => !!p);
      if (named.length === 0) {
        teamDreamRunPoints[turn.defending] += result.points;
        continue;
      }
      // Every runner in the batch survived it, so every named runner is credited with the full
      // award. Unlike kabaddi's shared tackle there is nothing to split: the batch is the unit that
      // earns a Dream Run, so these per-player figures are deliberately not meant to sum to the
      // team total, and the team total is reported separately rather than derived from them.
      for (const runner of named) {
        runner.dreamRuns += 1;
        runner.dreamRunPoints += result.points;
      }
    }
  }

  const players = [...byId.values()];
  const bestChase = Math.max(0, ...players.map((p) => p.chasePoints));
  const bestDefence = Math.max(0, ...players.map((p) => p.dreamRunPoints));
  for (const p of players) {
    p.topAttacker = bestChase > 0 && p.chasePoints === bestChase;
    p.topDefender = bestDefence > 0 && p.dreamRunPoints === bestDefence;
  }

  return { players, teamChasePoints, teamDreamRunPoints };
}

/** Players who did something worth listing, best first: the match's stat line. */
export function notableStats(match: KhoKhoMatch): KhoKhoPlayerStats[] {
  return matchPlayerStats(match)
    .players.filter((s) => s.chasePoints > 0 || s.dreamRunPoints > 0 || s.timesOut > 0)
    .sort((a, b) => b.chasePoints + b.dreamRunPoints - (a.chasePoints + a.dreamRunPoints));
}
