import type { SportKey } from "./rally/types";

/**
 * Every sport the app scores, across scoring families.
 *
 * `SportKey` stays the rally family's own type: widening it would make `SPORTS[sport]` and every
 * rally rule preset claim to handle kabaddi, which they do not. This union is for the layers above
 * the engines — the ledger, player records, search, export — where a match is a match whatever
 * produced it.
 *
 * There are five scoring families now: rallies, kabaddi raids, kho-kho turns, football's goals over
 * periods, and cricket's ball-by-ball log. Each non-rally sport keeps its own collection, engine and
 * document type; this union is where they meet again.
 */
export type AnySport = SportKey | "kabaddi" | "kho_kho" | "football" | "cricket" | "athletics";

export const SPORT_LABEL: Record<AnySport, string> = {
  badminton: "Badminton",
  table_tennis: "Table tennis",
  volleyball: "Volleyball",
  kabaddi: "Kabaddi",
  kho_kho: "Kho-kho",
  football: "Football",
  cricket: "Cricket",
  athletics: "Athletics",
};

export const SPORT_ICON: Record<AnySport, string> = {
  badminton: "🏸",
  table_tennis: "🏓",
  volleyball: "🏐",
  kabaddi: "🤼",
  kho_kho: "🏃",
  football: "⚽",
  cricket: "🏏",
  athletics: "🏃‍♀️",
};

export const ALL_SPORTS: AnySport[] = [
  "badminton",
  "table_tennis",
  "volleyball",
  "kabaddi",
  "kho_kho",
  "football",
  "cricket",
  "athletics",
];

const NON_RALLY = new Set<AnySport>(["kabaddi", "kho_kho", "football", "cricket", "athletics"]);

/**
 * Athletics is not two sides at all.
 *
 * Every other sport here, rally or not, is A against B. An athletics event is N athletes against
 * the clock or the tape, so anything built on two sides — a fixture, a group table, the two-sided
 * ledger — has to leave it out rather than squeeze it in.
 */
export const isHeadToHead = (sport: AnySport) => sport !== "athletics";

/** The non-rally sports are not scored rally by rally, and each has its own collection and engine. */
export const isRallySport = (sport: AnySport): sport is SportKey => !NON_RALLY.has(sport);

/**
 * The rally sport key, or undefined for the non-rally sports.
 *
 * For the handful of places that genuinely need rally configuration — the SPORTS table, rally rule
 * presets, the player-card resolver's sport argument — rather than widening those to pretend they
 * handle every family.
 */
export const rallySportOf = (sport: AnySport): SportKey | undefined => (isRallySport(sport) ? sport : undefined);
