/**
 * Who people are, as far as this phone may know: the signed-in person, and the names of everybody else.
 *
 * Records hold people by id (see people.ts). Names are fetched for the ids that are actually on screen, a
 * handful at a time, and kept on the phone so that a page opened without signal still has names on it.
 */
import { useCallback, useSyncExternalStore } from "react";
import { worthRetrying } from "./errors/network";
import { asSentence, checkName, checkUsername, isPerson, NO_NAME, typedAs, usernamesLike } from "./people";
import { findPersonRemote, loadNames, remoteEnabled, saveProfileRemote } from "./remote";

const listeners = new Set<() => void>();
const changed = () => {
  for (const listener of listeners) listener();
};

function keep(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked: it is remembered for as long as the page is open.
  }
}

function kept<T>(key: string, otherwise: T): T {
  try {
    return (JSON.parse(localStorage.getItem(key) ?? "null") as T | null) ?? otherwise;
  } catch {
    return otherwise;
  }
}

// ---------------------------------------------------------------------------------------------------------
// The signed-in person

export interface Me {
  /** What records call them. */
  id: string;
  /** What everybody sees. Null until they give one. */
  name: string | null;
  /** What others type to add them. Shown to nobody but them. */
  username: string;
  /** False until they have given their name themselves. Until then it may be the one on their player card. */
  chosen: boolean;
  /** The number or email they sign in with. Shown to nobody else. Null for a username in prototype mode. */
  contact: string | null;
}

const ME_KEY = "cm.me.v1";
let me: Me | null = null;

export const currentMe = (): Me | null => me;

/** The last person signed in here, so the app can open without signal and still know who is holding it. */
export const rememberedMe = (): Me | null => (remoteEnabled ? kept<Me | null>(ME_KEY, null) : null);

export function setMe(next: Me | null) {
  me = next;
  if (remoteEnabled) keep(ME_KEY, next);
  if (next) learn({ [next.id]: next.name ?? "" });
  changed();
}

export const useMe = (): Me | null => useSyncExternalStore(subscribe, currentMe, () => null);

// ---------------------------------------------------------------------------------------------------------
// Everybody's names

const NAMES_KEY = "cm.names.v1";
/** Null: added by somebody, and has not signed in yet. Empty: signed in, and has not given a name. */
type Known = Record<string, string | null>;
let known: Known | null = null;
const asked = new Set<string>();
let waiting: string[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let quietUntil = 0;

const names = (): Known => (known ??= remoteEnabled ? kept<Known>(NAMES_KEY, {}) : Object.fromEntries(localPeople().map((p) => [p.id, p.username ? (p.name ?? "") : null])));

function learn(found: Known) {
  const now = names();
  if (Object.entries(found).every(([id, name]) => now[id] === name)) return;
  known = { ...now, ...found };
  if (remoteEnabled) keep(NAMES_KEY, known);
  changed();
}

/** Looks a name up once each time the app is opened, so a changed name arrives without asking all day. */
function lookUp(id: string) {
  if (!remoteEnabled || asked.has(id) || Date.now() < quietUntil) return;
  asked.add(id);
  waiting.push(id);
  timer ??= setTimeout(() => {
    const ids = waiting;
    waiting = [];
    timer = undefined;
    loadNames(ids).then(
      (found) => learn(Object.fromEntries(ids.map((i) => [i, found[i] ?? null]))),
      () => {
        for (const i of ids) asked.delete(i);
        quietUntil = Date.now() + 15_000;
      },
    );
  }, 20);
}

const INVITED_KEY = "cm.invited.v1";
let invited: Record<string, string> | null = null;
const invitations = () => (invited ??= kept<Record<string, string>>(INVITED_KEY, {}));

function nameOf(all: Known, id: string | undefined, viewer: string | null): string {
  if (!id) return "";
  if (id === viewer) return "you";
  // Anything but an id here would be somebody's number or email.
  if (!isPerson(id)) return "someone";
  lookUp(id);
  const name = all[id];
  if (name) return name;
  if (name === "") return NO_NAME;
  if (name === null) return `Invited (${invitations()[id] ?? "not joined yet"})`;
  return "…";
}

export interface Names {
  /** "Riya Sharma", or "you" for the person looking. */
  (id: string | undefined): string;
  /** "Riya Sharma" for everybody, including the person looking. */
  plain(id: string | undefined): string;
  /** A sentence with ids in it, such as a line of a change log. */
  inText(text: string): string;
}

const NONE: Known = {};

/** Names for the people in a record. Anything shown to a person goes through this; an id never is. */
export function useNames(): Names {
  const all = useSyncExternalStore(subscribe, names, () => NONE);
  const viewer = useMe()?.id ?? null;
  const name = useCallback((id: string | undefined) => nameOf(all, id, viewer), [all, viewer]);
  return Object.assign((id: string | undefined) => name(id), {
    plain: (id: string | undefined) => nameOf(all, id, null),
    inText: (text: string) => asSentence(text, name),
  });
}

/** The same outside a component, for a message about to be shown. */
export const namesInText = (text: string): string => asSentence(text, (id) => nameOf(names(), id, me?.id ?? null));

/**
 * On the phone that added somebody: how they were added, when the name alone may not say who it is. Names are
 * not unique, and are whatever people call themselves. For a number that is always worth saying; for a username,
 * only when two people in the same list share a name.
 */
export function useAddedAs(list: string[]): (id: string) => string | undefined {
  const all = useSyncExternalStore(subscribe, names, () => NONE);
  return (id) => {
    const typed = invitations()[id];
    if (!typed || all[id] === null) return undefined; // "Invited (...)" says it already
    return !typed.startsWith("@") || list.some((other) => other !== id && all[other] === all[id]) ? typed : undefined;
  };
}

// ---------------------------------------------------------------------------------------------------------
// Finding and naming people

/**
 * The id of somebody given by username, mobile number or email, to give them access. Somebody who has never
 * signed in gets one too, and finds the access waiting when they do.
 */
export async function findPerson(key: string): Promise<{ id: string } | { error: string }> {
  if (!remoteEnabled) {
    const person = localPerson(key, false);
    remember(person.id, key);
    return { id: person.id };
  }
  try {
    const id = await findPersonRemote(key);
    remember(id, key);
    return { id };
  } catch (e) {
    if (worthRetrying(e)) return { error: "Adding somebody needs a connection. Try again when there is signal." };
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

function remember(id: string, key: string) {
  if (id === me?.id) return;
  invited = { ...invitations(), [id]: typedAs(key) };
  keep(INVITED_KEY, invited);
  changed();
}

/**
 * Saves the signed-in person's name, and the username others add them by. Returns what is wrong, or null.
 *
 * `suggested` means the app made the username up from the name, so when it is taken the next one will do as well.
 */
export async function saveProfile(wantedName: string, wantedUsername: string, suggested: boolean): Promise<string | null> {
  if (!me) return "Sign in first.";
  const name = checkName(wantedName);
  if (!name.ok) return name.error;
  const username = wantedUsername ? checkUsername(wantedUsername) : null;
  if (username && !username.ok) return username.error;

  // Empty keeps the username they have. It is also where a suggestion ends up if every one like it is taken.
  const tries = !username ? [""] : suggested && username.username !== me.username ? [...usernamesLike(username.username), ""] : [username.username];
  let problem: string | null = null;
  for (const wanted of tries) {
    try {
      const saved = remoteEnabled ? await saveProfileRemote(name.name, wanted) : saveLocalProfile(me, name.name, wanted);
      if (me) setMe({ ...me, ...saved, chosen: true });
      return null;
    } catch (e) {
      if (worthRetrying(e)) return "That needs a connection. Try again when there is signal.";
      problem = e instanceof Error ? e.message : String(e);
      if (!/ is taken\./.test(problem)) return problem;
    }
  }
  return problem;
}

// ---------------------------------------------------------------------------------------------------------
// Prototype mode: the same idea, in this browser

interface LocalPerson {
  id: string;
  contact: string | null;
  username?: string;
  name?: string;
  chosen: boolean;
}

const PEOPLE_KEY = "cm.people.v1";
const localPeople = () => kept<LocalPerson[]>(PEOPLE_KEY, []);

function saveLocalPeople(all: LocalPerson[]) {
  keep(PEOPLE_KEY, all);
  known = null;
  changed();
}

function saveLocalProfile(who: Me, name: string, wanted: string): { name: string; username: string } {
  const all = localPeople();
  const username = wanted || who.username;
  if (all.some((p) => p.username === username && p.id !== who.id)) throw new Error(`@${username} is taken. Try another.`);
  saveLocalPeople(all.map((p) => (p.id === who.id ? { ...p, name, username, chosen: true } : p)));
  return { name, username };
}

const letters = (n: number, from: string) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => from[b % from.length]).join("");

/** Whoever goes by this number, email or "@username" here. They get a username when they arrive themselves. */
export function localPerson(key: string, arriving: boolean): LocalPerson {
  const all = localPeople();
  const byName = key.startsWith("@") ? key.slice(1) : null;
  const found = all.find((p) => (byName ? p.username === byName : p.contact === key));
  if (found && (found.username || !arriving)) return found;
  const person: LocalPerson = {
    id: found?.id ?? `u_${letters(12, "abcdefghijklmnopqrstuvwxyz0123456789")}`,
    contact: byName ? null : key,
    username: byName ?? (arriving ? `player_${letters(6, "abcdefghjkmnpqrstuvwxyz")}` : undefined),
    // Somebody who comes in as "@asha" has said what to call them: there is nobody to ask in a prototype.
    name: byName ? byName.charAt(0).toUpperCase() + byName.slice(1) : found?.name,
    chosen: !!byName,
  };
  saveLocalPeople([...all.filter((p) => p.id !== person.id), person]);
  return person;
}

/** The id behind a number, if there is one. Used to tell which player cards are the signed-in person's. */
export function personFor(contact: string): string | undefined {
  if (me?.contact === contact) return me.id;
  return remoteEnabled ? undefined : localPeople().find((p) => p.contact === contact)?.id;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === PEOPLE_KEY || e.key === NAMES_KEY) known = null;
    else if (e.key === INVITED_KEY) invited = null;
    else return;
    listener();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}
