/**
 * A squad pasted as text, one player per line.
 *
 * Shared by every team sport in the app. Typing fourteen names into separate fields on a phone
 * before a match is how a scorer decides to use paper instead, so the whole team sheet goes in as
 * one block and this reads it.
 *
 * A leading number is a jersey and a trailing mobile or email is the contact, because that is how
 * team sheets are actually written out.
 */
import { DEFAULT_COUNTRY, parseIdentity } from "../identity";

export interface SquadRow {
  name: string;
  jersey?: string;
  /** Mobile or email, which is what links the player to their card. */
  contact?: string;
}

export function parseSquad(text: string): SquadRow[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      // A trailing mobile number or email is the player's contact, which is how every other sport
      // links a squad to player cards. Without it the player is scored but earns no card.
      const contactMatch = /[,\s]([\w.+-]+@[\w-]+\.[\w.-]+|\+?\d[\d\s-]{7,})$/.exec(line);
      // Normalised to international form here: cards store contacts that way and reject anything
      // else, so a number typed as "98765 43210" has to become "+919876543210" before it is used.
      const parsed = contactMatch ? parseIdentity(contactMatch[1], DEFAULT_COUNTRY, false) : null;
      const contact = parsed?.ok ? parsed.key : undefined;
      const rest = (contactMatch ? line.slice(0, contactMatch.index) : line).replace(/,\s*$/, "").trim();
      const jerseyMatch = /^(\d{1,3})[.)\s]+(.*)$/.exec(rest);
      return jerseyMatch
        ? { jersey: jerseyMatch[1], name: jerseyMatch[2].trim(), contact }
        : { name: rest, contact };
    })
    .filter((p) => p.name);
}
