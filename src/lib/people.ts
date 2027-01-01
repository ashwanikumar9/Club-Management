/**
 * People, as records know them and as screens show them.
 *
 * A record never holds a mobile number or email. It holds an id like "u_3f9c1a7be204", which means nothing on
 * its own. The number behind it is in a table nobody can read. What every screen shows is the person's name; a
 * username is only what somebody types to find them.
 */
import { identityKind } from "./identity";

const ID = "u_[a-z0-9]{12}";
const PERSON = new RegExp(`^${ID}$`);

export const isPerson = (value: string): boolean => PERSON.test(value);

/** A sentence with people's ids in it, such as a line of a match's change log, with their names instead. */
export const withNames = (text: string, name: (id: string) => string): string => text.replace(new RegExp(`\\b${ID}\\b`, "g"), (id) => name(id));

const RESERVED =
  /^(admin|administrator|khelfolio|organiser|organizer|referee|umpire|scorer|support|help|official|moderator|system|null|undefined|you|me|everyone)$/;

/** Checks a username while it is being typed. The database applies the same rules, and has the last word. */
export function checkUsername(input: string): { ok: true; username: string } | { ok: false; error: string } {
  const username = input.trim().replace(/^@/, "").toLowerCase();
  const no = (error: string) => ({ ok: false as const, error });
  if (!/^[a-z0-9_.]{3,20}$/.test(username)) return no("Use 3 to 20 letters, numbers, dots or underscores.");
  if (!/[a-z]/.test(username)) return no("Use at least one letter.");
  if (/\d{6}/.test(username) || username.replace(/\D/g, "").length > 7) {
    return no("That looks like a phone number. Choose something else.");
  }
  if (RESERVED.test(username)) return no("That name is reserved. Choose another.");
  return { ok: true, username };
}

/** Checks the name a person gives for everybody to see. The database applies the same rules (name_problem). */
export function checkName(input: string): { ok: true; name: string } | { ok: false; error: string } {
  const name = input.replace(/[ \t\r\n]+/g, " ").replace(/^ | $/g, "");
  const no = (error: string) => ({ ok: false as const, error });
  if (/@|:\/\/|www\./.test(name) || /[0-9०-९]{5}/.test(name) || name.replace(/[^0-9०-९]/g, "").length > 5) {
    return no("Everyone sees this, so leave out numbers, emails and links.");
  }
  // Besides brackets, these are characters nobody can see, some of which make one name look like another.
  if (/[\u0001-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069<>]/.test(name)) return no("Leave out symbols.");
  if ([...name.replace(/[\u0001-\u0040\u005b-\u0060\u007b-\u007f०-९]/g, "")].length < 2) return no("Enter your name.");
  if ([...name].length > 40) return no("Use 40 letters or fewer.");
  if (NOT_A_NAME.test(name.toLowerCase())) return no("Enter your own name.");
  return { ok: true, name };
}

const NOT_A_NAME =
  /^(khelfolio|invited|admin$|administrator$|official$|system$|support$|moderator$|organiser$|organizer$|referee$|umpire$|scorer$|null$|undefined$|you$|someone$|everyone$|name not added$)/;

/** "Riya Sharma" → "riya.sharma". Only ever from a name, never from a number or email. */
export function suggestUsername(name: string | undefined): string {
  const base = (name ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ".")
    .replace(/^\.+|\.+$/g, "")
    .slice(0, 20)
    .replace(/\.$/, "");
  return checkUsername(base).ok ? base : "";
}

/** Usernames to try when the first is taken and nobody chose it themselves: riya.sharma, riya.sharma2, ... */
export const usernamesLike = (base: string): string[] => [base, ...[2, 3, 4, 5, 6, 7, 8, 9].map((n) => `${base.slice(0, 19)}${n}`)];

/** What stands in for a name until somebody who has signed in gives one. */
export const NO_NAME = "Someone (no name yet)";

/** The same, as a line of a list: "You gave scoring access to Arjun Mehta". */
export function asSentence(text: string, name: (id: string) => string): string {
  const said = withNames(text, (id) => name(id).replace(/^Invited \(/, "someone invited (").replace(/^Someone /, "someone "));
  return said.charAt(0).toUpperCase() + said.slice(1);
}

/** What somebody was added by, for the person who typed it. Kept on that phone only. */
export function typedAs(key: string): string {
  if (key.startsWith("@")) return key;
  if (identityKind(key) === "email") return `${key.slice(0, 1)}•••${key.slice(key.indexOf("@"))}`;
  return `number ending ${key.slice(-4)}`;
}

/** The fields of a record that say who somebody is. */
const WHO = new Set([
  "organiser", "scorers", "admins", "user", "by", "addedBy", "createdBy", "undoneBy", "deletedBy", "closedBy",
  "decidedBy", "editedBy", "activeScorer", "from", "to", "captain",
]);
/** Private details that used to be part of a public record. */
const GONE = new Set(["contact", "contactHints", "birthYear", "inviteCode", "scorerCode"]);
const isContact = (s: string) => /^\+\d{8,15}$/.test(s) || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s);
const IN_TEXT = /\+\d{8,15}|[^@\s(),]+@[^@\s(),]+\.[a-z]{2,}/gi;

/** Every contact standing for a person in a record made before usernames. Empty for anything newer. */
export function contactsIn(value: unknown, key = ""): string[] {
  if (typeof value === "string") {
    if (WHO.has(key)) return isContact(value) ? [value] : [];
    return key === "summary" ? (value.match(IN_TEXT) ?? []) : [];
  }
  if (Array.isArray(value)) return value.flatMap((v) => contactsIn(v, key));
  if (value && typeof value === "object") return Object.entries(value).flatMap(([k, v]) => contactsIn(v, k));
  return [];
}

/**
 * The same conversion the database did to its records, for one that was scored on this phone before usernames
 * and never reached it. Without this those points would be refused for good.
 */
export function withoutContacts<T>(value: T, ids: Record<string, string>, key = ""): T {
  if (typeof value === "string") {
    if (WHO.has(key)) return (ids[value.toLowerCase()] ?? value) as T;
    return (key === "summary" ? value.replace(IN_TEXT, (c) => ids[c.toLowerCase()] ?? c) : value) as T;
  }
  if (Array.isArray(value)) return value.map((v) => withoutContacts(v, ids, key)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([k]) => !GONE.has(k))
        .map(([k, v]) => [k, withoutContacts(v, ids, k)]),
    ) as T;
  }
  return value;
}
