import type { MatchFormat, RallyRules } from "../rally/types";
import type { RankingKey } from "./ranking";
import type { EventLevel } from "../integrity/levels";
import type { AnySport } from "../sports";
import type { KabaddiRules } from "../kabaddi/types";
import type { KhoKhoRules } from "../khokho/types";
import type { FootballRules } from "../football/types";
import type { CricketRules } from "../cricket/types";

export type Structure = "league" | "knockout" | "groups_knockout";

export type TournamentPhase = "setup" | "groups" | "knockout" | "complete";

export interface EntryPlayer {
  name: string;
  jersey?: string;
  /** Player card, when picked from the player cards. */
  cardId?: string;
}

/** A team, pair or individual player taking part. */
export interface Entry {
  id: string;
  name: string;
  players: EntryPlayer[];
  /** The saved team this entry was picked from (team events). */
  teamId?: string;
  /** 1 = top seed. Unseeded entries are placed after all seeded ones. */
  seed?: number;
}

export interface Group {
  id: string;
  name: string;
  entryIds: string[];
}

/** Where a knockout side comes from: a known entry, the winner or loser of an earlier fixture, or a bye. */
export type Source =
  | { type: "entry"; entryId: string }
  | { type: "winner"; fixtureId: string }
  | { type: "loser"; fixtureId: string }
  | { type: "bye" };

/** When and where a match is played. Dates are YYYY-MM-DD and times HH:MM (local to the venue). */
/**
 * When a fixture is played, where, and who runs it.
 *
 * Venue sits beside court because a tournament can run across more than one ground: the court is
 * which mat or table inside a venue, and on a one-venue event it is the only one of the two that
 * gets filled in. Referees are plain names — the person with the whistle at a school meet is
 * usually not in the app, and making them sign up to be written on a fixture would mean they are
 * simply left off.
 */
export interface Schedule {
  date?: string;
  time?: string;
  court?: string;
  /** The ground, hall or school, when the tournament runs across more than one. */
  venue?: string;
  /** Match officials, in the order they were entered; the first is the one in charge. */
  referees?: string[];
}

export interface Fixture {
  id: string;
  stage: "group" | "knockout";
  groupId?: string;
  /** Group round (1-based) or knockout round (1 = first round). */
  round: number;
  /** Position within the round. */
  index: number;
  a: Source;
  b: Source;
  /** The live-scored match, created once both sides are known. */
  matchId?: string;
  /** For kabaddi tournaments: the kabaddi match played for this fixture. */
  kabaddiId?: string;
  /** For kho-kho tournaments: the kho-kho match played for this fixture. */
  khoKhoId?: string;
  /** For football tournaments: the football match played for this fixture. */
  footballId?: string;
  /** For cricket tournaments: the cricket match played for this fixture. */
  cricketId?: string;
  /** For team-tie tournaments: the tie played for this fixture. */
  tieId?: string;
  /** The third-place play-off between the semi-final losers. */
  third?: boolean;
  schedule?: Schedule;
  /** Set for fixtures of an extra round added by the organiser (not part of the main structure). */
  stageId?: string;
}

/**
 * An extra round the organiser adds on top of the main structure, e.g. a "Super 4" round-robin, a
 * "Plate" knockout for teams that didn't qualify, or a few one-off matches.
 */
export interface Stage {
  id: string;
  name: string;
  kind: "league" | "knockout" | "matches";
  entryIds: string[];
  /** League rounds: the groups of this round (separate from the main groups). */
  groups: Group[];
  thirdPlace: boolean;
}

export interface PointsConfig {
  win: number;
  loss: number;
  /**
   * Points for a draw.
   *
   * Optional because it arrived with football: every tournament created before it has no value
   * stored, and the rankings read it as 1 when it is missing, which is the conventional figure in
   * every sport that draws. Sports that cannot draw never consult it.
   */
  draw?: number;
}

export interface Tournament {
  id: string;
  name: string;
  sport: AnySport;
  /**
   * The level the organiser says this event is (club, district, state, national, international).
   * A claim only: it raises a player's record only if the organiser is verified at that level.
   * See src/lib/integrity/levels.ts.
   */
  level?: EventLevel;
  format: MatchFormat;
  venue: string;
  startDate: string;
  /** Courts / tables / grounds matches are played on. */
  courts: string[];
  organiser: string;
  /** People who manage the tournament like the organiser (e.g. a sports meet's admin for this sport). */
  admins?: string[];
  /** People given scoring access to every match of the tournament. */
  scorers: string[];
  /** Town or city, for "near you" on the home page. */
  city?: string;
  /** The sports meet this tournament is one event of. */
  meet?: { id: string; name: string; eventId: string };
  rules: RallyRules;
  /** Rules for a kabaddi tournament. `rules` is the rally family's and is unused for kabaddi. */
  kabaddiRules?: KabaddiRules;
  /** Rules for a kho-kho tournament. `rules` is likewise unused there. */
  khoKhoRules?: KhoKhoRules;
  /** Rules for a football tournament. `rules` is likewise unused there. */
  footballRules?: FootballRules;
  /** Rules for a cricket tournament. `rules` is likewise unused there. */
  cricketRules?: CricketRules;
  points: PointsConfig;
  /** How group tables are ordered. Missing on older tournaments, which use "custom". */
  ranking?: RankingKey;
  structure: Structure;
  /** Times each pair meets in a league or group: 1, or 2 for home and away. Missing = 1. */
  legs?: 1 | 2;
  /** The organiser ended the league with some pairs never having met, so the table as it stands is final. */
  finishedEarly?: boolean;
  /** Teams per group that go through to the knockout (groups → knockout only). */
  qualifiersPerGroup: number;
  /** Knockout includes a third-place match between the semi-final losers. */
  thirdPlace: boolean;
  /**
   * Badminton / table tennis team events: each fixture is a tie of this many matches (odd). Line-ups are
   * set on the tie page before each match.
   */
  tieMatchCount?: number;
  /** Official team system for ties (see tie/systems.ts); overrides `tieMatchCount`. */
  tieSystem?: string;
  entries: Entry[];
  /** Groups of the main structure. */
  groups: Group[];
  fixtures: Fixture[];
  /** Extra rounds added by the organiser. */
  stages: Stage[];
  phase: TournamentPhase;
  createdAt: string;
  version: number;
}
