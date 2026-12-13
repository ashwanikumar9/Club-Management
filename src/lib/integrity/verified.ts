import type { OrganiserVerification } from "./levels";

/**
 * Organisers verified to run events above club level.
 *
 * Empty today, deliberately. Until a district, state or national body has actually recognised an
 * organiser, every result on the platform is self-reported, and the player cards say so. Claiming
 * otherwise would be the one thing that makes the whole record worthless.
 *
 * This is a module rather than a table because the list is currently empty and adding a table with
 * no rows and no admin screen is premature. When the first body verifies an organiser, this moves
 * into the database with an admin screen behind it; `effectiveLevel` already takes the list as an
 * argument, so nothing else changes.
 */
export const ORGANISER_VERIFICATIONS: OrganiserVerification[] = [];
