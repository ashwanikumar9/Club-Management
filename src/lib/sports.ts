import type { SportKey } from "./rally/types";

/**
 * Every sport the app scores, across scoring families.
 *
 * `SportKey` stays the rally family's own type: widening it would make `SPORTS[sport]` and every
 * rally rule preset claim to handle kabaddi, which they do not. This union is for the layers above
 * the engines — the ledger, player records, search, export — where a match is a match whatever
 * produced it.
 *
 * There are three scoring families now: rallies, kabaddi raids, and kho-kho turns. Each non-rally
 * sport keeps its own collection, engine and document type; this union is where they meet again.
 */
export type AnySport = SportKey | "kabaddi" | "kho_kho";

export const SPORT_LABEL: Record<AnySport, string> = {
  badminton: "Badminton",
  table_tennis: "Table tennis",
  volleyball: "Volleyball",
  kabaddi: "Kabaddi",
  kho_kho: "Kho-kho",
};

export const SPORT_ICON: Record<AnySport, string> = {
  badminton: "🏸",
  table_tennis: "🏓",
  volleyball: "🏐",
  kabaddi: "🤼",
  kho_kho: "🏃",
};

export const ALL_SPORTS: AnySport[] = ["badminton", "table_tennis", "volleyball", "kabaddi", "kho_kho"];

/** Kabaddi and kho-kho are not scored rally by rally, and each has its own collection and engine. */
export const isRallySport = (sport: AnySport): sport is SportKey => sport !== "kabaddi" && sport !== "kho_kho";

/**
 * The rally sport key, or undefined for kabaddi and kho-kho.
 *
 * For the handful of places that genuinely need rally configuration — the SPORTS table, rally rule
 * presets, the player-card resolver's sport argument — rather than widening those to pretend they
 * handle every family.
 */
export const rallySportOf = (sport: AnySport): SportKey | undefined => (isRallySport(sport) ? sport : undefined);
