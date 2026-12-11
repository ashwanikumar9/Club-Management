import type { SportKey } from "./rally/types";

/**
 * Every sport the app scores, across scoring families.
 *
 * `SportKey` stays the rally family's own type: widening it would make `SPORTS[sport]` and every
 * rally rule preset claim to handle kabaddi, which they do not. This union is for the layers above
 * the engines — the ledger, player records, search, export — where a match is a match whatever
 * produced it.
 */
export type AnySport = SportKey | "kabaddi";

export const SPORT_LABEL: Record<AnySport, string> = {
  badminton: "Badminton",
  table_tennis: "Table tennis",
  volleyball: "Volleyball",
  kabaddi: "Kabaddi",
};

export const SPORT_ICON: Record<AnySport, string> = {
  badminton: "🏸",
  table_tennis: "🏓",
  volleyball: "🏐",
  kabaddi: "🤼",
};

export const ALL_SPORTS: AnySport[] = ["badminton", "table_tennis", "volleyball", "kabaddi"];

/** Kabaddi is scored by raids, not rallies, and lives in its own collection and engine. */
export const isRallySport = (sport: AnySport): sport is SportKey => sport !== "kabaddi";

/**
 * The rally sport key, or undefined for kabaddi.
 *
 * For the handful of places that genuinely need rally configuration — the SPORTS table, rally rule
 * presets, the player-card resolver's sport argument — rather than widening those to pretend they
 * handle kabaddi.
 */
export const rallySportOf = (sport: AnySport): SportKey | undefined => (isRallySport(sport) ? sport : undefined);
