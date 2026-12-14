/**
 * Per-player statistics for one football match.
 *
 * Football is the sport in this app where the player card matters most and the score says least: a
 * 1–0 tells you almost nothing about who played well. So this counts the things a football player is
 * actually known by — goals, assists, cards, minutes on the pitch, and a clean sheet for the
 * goalkeeper who kept one.
 *
 * Two decisions worth stating:
 *
 *   - **An own goal is recorded against the player who scored it and is never counted as a goal.**
 *     It happened, a card that hid it would be dishonest, and a card that counted it as a goal for
 *     their own team would be absurd.
 *   - **Minutes are counted on regulation period lengths, not including stoppage time.** Stoppage is
 *     a judgement the referee makes and the app only knows about it if the scorer left the clock
 *     running; counting it would make minutes played differ between two scorers watching the same
 *     match. Every published football statistic does the same thing.
 */
import { footballState, otherSide } from "./engine";
import { periodKind, periodMinutes } from "./rules";
import type { FootballMatch, FootballSide } from "./types";

export interface FootballPlayerStats {
  playerId: string;
  name: string;
  jersey?: string;
  cardId?: string;
  side: FootballSide;
  goals: number;
  assists: number;
  ownGoals: number;
  penaltiesScored: number;
  yellows: number;
  reds: number;
  sentOff: boolean;
  /** Minutes on the pitch, on regulation period lengths. */
  minutes: number;
  started: boolean;
  cameOn: boolean;
  cameOff: boolean;
  /** Shootout kicks taken and scored. Kept apart from goals, because a shootout is not a goal. */
  shootoutTaken: number;
  shootoutScored: number;
  /** Shots that did not score. A goal is a shot too: `shots` below counts both. */
  shotsOnTarget: number;
  shotsOffTarget: number;
  saves: number;
  dribbles: number;
  keyPasses: number;
  fouls: number;
  corners: number;
  offsides: number;
  /** Every shot, goals included, which is how a shot count is normally quoted. */
  shots: number;
  /** Goalkeeper who was on the pitch for the whole match and conceded nothing. */
  cleanSheet: boolean;
}

function blank(
  player: { id: string; name: string; jersey?: string; cardId?: string; starting?: boolean },
  side: FootballSide,
): FootballPlayerStats {
  return {
    playerId: player.id,
    name: player.name,
    jersey: player.jersey,
    cardId: player.cardId,
    side,
    goals: 0,
    assists: 0,
    ownGoals: 0,
    penaltiesScored: 0,
    yellows: 0,
    reds: 0,
    sentOff: false,
    minutes: 0,
    started: false,
    cameOn: false,
    cameOff: false,
    shootoutTaken: 0,
    shootoutScored: 0,
    shotsOnTarget: 0,
    shotsOffTarget: 0,
    saves: 0,
    dribbles: 0,
    keyPasses: 0,
    fouls: 0,
    corners: 0,
    offsides: 0,
    shots: 0,
    cleanSheet: false,
  };
}

/** Absolute match minute of a reading inside a period, on regulation lengths. */
function absoluteMinute(match: FootballMatch, period: number, atMs?: number): number {
  let before = 0;
  for (let p = 1; p < period; p += 1) before += periodMinutes(match.rules, p);
  const length = periodMinutes(match.rules, period);
  const within = Math.min(length, Math.floor((atMs ?? 0) / 60_000));
  return before + within;
}

/** Regulation minutes of every period that was actually played. */
function minutesPlayed(match: FootballMatch): number {
  let total = 0;
  for (let p = 1; p <= match.period; p += 1) {
    if (periodKind(match.rules, p) === "shootout") continue;
    total += periodMinutes(match.rules, p);
  }
  return total;
}

export function matchPlayerStats(match: FootballMatch): FootballPlayerStats[] {
  const state = footballState(match);
  const byId = new Map<string, FootballPlayerStats>();
  for (const side of ["A", "B"] as FootballSide[]) {
    for (const player of match.sides[side].players) byId.set(player.id, blank(player, side));
  }

  const fullMatch = minutesPlayed(match);
  // Everyone who started is on from minute 0 until something takes them off.
  for (const side of ["A", "B"] as FootballSide[]) {
    for (const id of state.sides[side].onPitch) {
      const s = byId.get(id);
      if (s) s.minutes = fullMatch;
    }
  }
  for (const side of ["A", "B"] as FootballSide[]) {
    const starters = new Set(
      match.sides[side].players.filter((p) => p.starting).map((p) => p.id),
    );
    // No starting eleven marked: the engine takes the first of the squad, so mirror that here rather
    // than reporting that nobody started.
    const effective =
      starters.size > 0
        ? starters
        : new Set(match.sides[side].players.slice(0, Math.max(1, match.rules.playersPerSide)).map((p) => p.id));
    for (const id of effective) {
      const s = byId.get(id);
      if (s) {
        s.started = true;
        s.minutes = fullMatch;
      }
    }
    for (const p of match.sides[side].players) {
      const s = byId.get(p.id);
      if (s && !effective.has(p.id)) s.minutes = 0;
    }
  }

  for (const event of match.events.filter((e) => !e.undoneAt && !e.deletedAt).sort((a, b) => a.order - b.order)) {
    if (event.kind === "goal") {
      if (event.how === "own_goal") {
        // The player is on the side that did NOT get the goal.
        const scorer = event.scorerId ? byId.get(event.scorerId) : undefined;
        if (scorer) scorer.ownGoals += 1;
      } else {
        const scorer = event.scorerId ? byId.get(event.scorerId) : undefined;
        if (scorer) {
          scorer.goals += 1;
          if (event.how === "penalty") scorer.penaltiesScored += 1;
        }
        const assist = event.assistId ? byId.get(event.assistId) : undefined;
        if (assist) assist.assists += 1;
      }
      continue;
    }

    if (event.kind === "card") {
      const s = event.playerId ? byId.get(event.playerId) : undefined;
      if (!s) continue;
      if (event.colour === "yellow") s.yellows += 1;
      else s.reds += 1;
      if (state.cards[event.playerId!]?.sentOff && !s.sentOff) {
        s.sentOff = true;
        // Off the pitch from this minute on.
        s.minutes = Math.min(s.minutes, absoluteMinute(match, event.period, event.atMs));
      }
      continue;
    }

    if (event.kind === "substitution") {
      const at = absoluteMinute(match, event.period, event.atMs);
      const off = event.offId ? byId.get(event.offId) : undefined;
      if (off) {
        off.cameOff = true;
        off.minutes = Math.min(off.minutes, at);
      }
      const on = event.onId ? byId.get(event.onId) : undefined;
      if (on) {
        on.cameOn = true;
        on.minutes = Math.max(on.minutes, fullMatch - at);
      }
      continue;
    }

    if (event.kind === "action") {
      const s = event.playerId ? byId.get(event.playerId) : undefined;
      if (!s) continue;
      switch (event.how) {
        case "shot_on":
          s.shotsOnTarget += 1;
          s.shots += 1;
          break;
        case "shot_off":
          s.shotsOffTarget += 1;
          s.shots += 1;
          break;
        case "save":
          s.saves += 1;
          break;
        case "dribble":
          s.dribbles += 1;
          break;
        case "key_pass":
          s.keyPasses += 1;
          break;
        case "foul":
          s.fouls += 1;
          break;
        case "corner":
          s.corners += 1;
          break;
        case "offside":
          s.offsides += 1;
          break;
      }
      continue;
    }

    const s = event.playerId ? byId.get(event.playerId) : undefined;
    if (s) {
      s.shootoutTaken += 1;
      if (event.scored) s.shootoutScored += 1;
    }
  }

  // A goal is a shot on target as well. Counted here rather than at entry so the scorer never has to
  // record a shot and a goal for the same kick, which is the commonest way a shot count goes wrong.
  for (const s of byId.values()) s.shots += s.goals;

  // A clean sheet belongs to a goalkeeper who was there for all of it. A keeper substituted at 80
  // minutes into a 0–0 did keep a clean sheet; one who came on at 80 did not keep the whole one, and
  // the honest line is to credit only a keeper who played the full match.
  for (const side of ["A", "B"] as FootballSide[]) {
    if (state.score[otherSide(side)] !== 0) continue;
    if (match.status !== "closed") continue;
    for (const player of match.sides[side].players) {
      if (!player.keeper) continue;
      const s = byId.get(player.id);
      if (s && s.started && !s.cameOff && !s.sentOff) s.cleanSheet = true;
    }
  }

  return [...byId.values()];
}

/** Players who did something worth listing, best first: the match's stat line. */
export function notableStats(match: FootballMatch): FootballPlayerStats[] {
  return matchPlayerStats(match)
    .filter(
      (s) =>
        s.goals > 0 ||
        s.assists > 0 ||
        s.ownGoals > 0 ||
        s.yellows > 0 ||
        s.reds > 0 ||
        s.shootoutTaken > 0 ||
        s.shots > 0 ||
        s.saves > 0 ||
        s.dribbles > 0 ||
        s.keyPasses > 0 ||
        s.fouls > 0,
    )
    .sort((a, b) => b.goals * 3 + b.assists * 2 - (a.goals * 3 + a.assists * 2));
}
