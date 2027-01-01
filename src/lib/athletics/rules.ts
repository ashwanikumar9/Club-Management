import { COMBINED_EVENTS, type CombinedEvent, type CombinedKey } from "./combined";
import type { AthleticsEvent, AthleticsRules, Discipline } from "./types";

/**
 * The events a club or school meet actually runs, with the rules that come with each.
 *
 * This is a catalogue rather than a free-form field because almost everything about scoring an
 * event follows from which event it is: whether a wind reading is legal, how many attempts there
 * are, whether lower or higher wins. Asking an organiser to set eight switches for "100m" would be
 * asking them to get one wrong.
 */
export const BASE: AthleticsRules = {
  discipline: "track",
  distanceMetres: 100,
  attempts: 6,
  cutTo: 8,
  failuresAllowed: 3,
  windLegal: false,
  windLimit: 2,
  lanes: 8,
  qualifyByPlace: 2,
  qualifyByTime: 2,
};

export interface EventPreset {
  key: string;
  name: string;
  /** The group it sits under in the picker. */
  group: "Sprints" | "Middle distance" | "Long distance" | "Hurdles" | "Relays" | "Jumps" | "Throws" | "Combined" | "Road";
  rules: AthleticsRules;
}

const track = (distanceMetres: number, windLegal = false): AthleticsRules => ({
  ...BASE,
  discipline: "track",
  distanceMetres,
  windLegal,
  attempts: 0,
  cutTo: 0,
});

const field = (discipline: Discipline, windLegal = false): AthleticsRules => ({
  ...BASE,
  discipline,
  distanceMetres: 0,
  windLegal,
  lanes: 0,
  qualifyByPlace: 0,
  qualifyByTime: 0,
  attempts: discipline === "vertical" ? 0 : 6,
  cutTo: discipline === "vertical" ? 0 : 8,
});

const relay = (distanceMetres: number): AthleticsRules => ({
  ...BASE,
  discipline: "relay",
  distanceMetres,
  windLegal: false,
  attempts: 0,
  cutTo: 0,
});

const combined = (key: CombinedKey): AthleticsRules => ({
  ...BASE,
  discipline: "combined",
  distanceMetres: 0,
  lanes: 0,
  attempts: 0,
  cutTo: 0,
  qualifyByPlace: 0,
  qualifyByTime: 0,
  combined: key,
});

/**
 * Wind is legal on sprints up to and including 200m, the short hurdles, the long jump and the
 * triple jump — and on nothing else. A 400m has no wind reading, because the athlete runs into and
 * away from it, so one figure would mean nothing.
 */
export const EVENT_PRESETS: EventPreset[] = [
  { key: "60m", name: "60 m", group: "Sprints", rules: track(60, true) },
  { key: "100m", name: "100 m", group: "Sprints", rules: track(100, true) },
  { key: "200m", name: "200 m", group: "Sprints", rules: track(200, true) },
  { key: "400m", name: "400 m", group: "Sprints", rules: track(400) },

  { key: "800m", name: "800 m", group: "Middle distance", rules: { ...track(800), lanes: 0 } },
  { key: "1500m", name: "1500 m", group: "Middle distance", rules: { ...track(1500), lanes: 0 } },
  { key: "mile", name: "1 mile", group: "Middle distance", rules: { ...track(1609), lanes: 0 } },

  { key: "3000m", name: "3000 m", group: "Long distance", rules: { ...track(3000), lanes: 0 } },
  { key: "5000m", name: "5000 m", group: "Long distance", rules: { ...track(5000), lanes: 0 } },
  { key: "10000m", name: "10,000 m", group: "Long distance", rules: { ...track(10000), lanes: 0 } },
  { key: "3000sc", name: "3000 m steeplechase", group: "Long distance", rules: { ...track(3000), lanes: 0 } },

  { key: "100mh", name: "100 m hurdles", group: "Hurdles", rules: track(100, true) },
  { key: "110mh", name: "110 m hurdles", group: "Hurdles", rules: track(110, true) },
  { key: "400mh", name: "400 m hurdles", group: "Hurdles", rules: track(400) },

  { key: "4x100", name: "4 × 100 m relay", group: "Relays", rules: relay(400) },
  { key: "4x400", name: "4 × 400 m relay", group: "Relays", rules: relay(1600) },
  { key: "medley", name: "Medley relay", group: "Relays", rules: relay(1200) },

  { key: "long_jump", name: "Long jump", group: "Jumps", rules: field("horizontal", true) },
  { key: "triple_jump", name: "Triple jump", group: "Jumps", rules: field("horizontal", true) },
  { key: "high_jump", name: "High jump", group: "Jumps", rules: field("vertical") },
  { key: "pole_vault", name: "Pole vault", group: "Jumps", rules: field("vertical") },

  { key: "shot_put", name: "Shot put", group: "Throws", rules: field("horizontal") },
  { key: "discus", name: "Discus", group: "Throws", rules: field("horizontal") },
  { key: "javelin", name: "Javelin", group: "Throws", rules: field("horizontal") },
  { key: "hammer", name: "Hammer", group: "Throws", rules: field("horizontal") },

  { key: "5k_road", name: "5 km road", group: "Road", rules: { ...BASE, discipline: "road", distanceMetres: 5000, lanes: 0, attempts: 0, cutTo: 0, qualifyByPlace: 0, qualifyByTime: 0 } },
  { key: "10k_road", name: "10 km road", group: "Road", rules: { ...BASE, discipline: "road", distanceMetres: 10000, lanes: 0, attempts: 0, cutTo: 0, qualifyByPlace: 0, qualifyByTime: 0 } },
  { key: "half", name: "Half marathon", group: "Road", rules: { ...BASE, discipline: "road", distanceMetres: 21097, lanes: 0, attempts: 0, cutTo: 0, qualifyByPlace: 0, qualifyByTime: 0 } },
  { key: "marathon", name: "Marathon", group: "Road", rules: { ...BASE, discipline: "road", distanceMetres: 42195, lanes: 0, attempts: 0, cutTo: 0, qualifyByPlace: 0, qualifyByTime: 0 } },

  { key: "decathlon", name: "Decathlon", group: "Combined", rules: combined("decathlon") },
  { key: "heptathlon", name: "Heptathlon", group: "Combined", rules: combined("heptathlon") },
  { key: "pentathlon", name: "Pentathlon", group: "Combined", rules: combined("pentathlon") },
];

export const presetByKey = (key: string) => EVENT_PRESETS.find((p) => p.key === key);

export const PRESET_GROUPS = [
  "Sprints",
  "Middle distance",
  "Long distance",
  "Hurdles",
  "Relays",
  "Jumps",
  "Throws",
  "Road",
  "Combined",
] as const;

/**
 * A time, written the way athletics writes it.
 *
 * Under a minute it is seconds to two places: 10.49. Over a minute the seconds are padded and the
 * minutes lead: 4:03.22. Over an hour the hours lead: 2:08:41.50. Hand timing is to a tenth and
 * electronic to a hundredth, so two places is the right precision for both.
 */
export function formatTime(ms: number | null): string {
  if (ms === null) return "—";
  const total = ms / 1000;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${seconds.toFixed(2).padStart(5, "0")}`;
  }
  if (minutes > 0) {
    return `${minutes}:${seconds.toFixed(2).padStart(5, "0")}`;
  }
  return seconds.toFixed(2);
}

/**
 * Reads a time the way an official would type it: "10.49", "4:03.22", "2:08:41.5".
 *
 * Returns null on anything it cannot read, rather than a wrong number — a silently misread time is
 * worse than a refused one, because nobody checks a result that looks plausible.
 */
export function parseTime(text: string): number | null {
  const clean = text.trim();
  if (!clean) return null;
  if (!/^(\d+:)?(\d+:)?\d+(\.\d+)?$/.test(clean)) return null;
  const parts = clean.split(":").map(Number);
  if (parts.some((n) => Number.isNaN(n))) return null;
  let seconds = 0;
  for (const part of parts) seconds = seconds * 60 + part;
  // Guard against a typo that would stand as a world record or a four-day race.
  if (seconds <= 0 || seconds > 60 * 60 * 24) return null;
  return Math.round(seconds * 1000);
}

/** A distance or height, written in metres to two places: 7.42, 2.01, 18.29. */
export function formatMark(cm: number | null): string {
  if (cm === null) return "—";
  return (cm / 100).toFixed(2);
}

/** Reads "7.42" or "742" — metres, or centimetres when the official types them that way. */
export function parseMark(text: string): number | null {
  const clean = text.trim();
  if (!clean) return null;
  if (!/^\d+(\.\d+)?$/.test(clean)) return null;
  const value = Number(clean);
  if (Number.isNaN(value) || value <= 0) return null;
  // With a decimal point it is metres; without one and over 100 it is centimetres.
  const cm = clean.includes(".") ? Math.round(value * 100) : value >= 100 ? value : Math.round(value * 100);
  return cm > 0 && cm < 20000 ? cm : null;
}

/** "+1.8", "-0.4", "0.0" — a wind reading always carries its sign. */
export function formatWind(wind: number | undefined): string {
  if (wind === undefined) return "";
  return `${wind > 0 ? "+" : wind < 0 ? "" : "+"}${wind.toFixed(1)}`;
}

/** Over the limit a mark still stands, but it cannot be a record. */
export const windAssisted = (wind: number | undefined, limit: number) =>
  wind !== undefined && wind > limit;

/**
 * The events that make up this combined event.
 *
 * An event made before the rules said which one it was is told apart by its name, which the presets set.
 */
export function combinedEventsOf(event: Pick<AthleticsEvent, "rules" | "name">): CombinedEvent[] {
  const key = event.rules.combined ?? (/hept/i.test(event.name) ? "heptathlon" : /pent/i.test(event.name) ? "pentathlon" : "decathlon");
  return COMBINED_EVENTS[key];
}

/** The event in a sentence, for the info panel and the card. */
export function describeEvent(rules: AthleticsRules): string {
  const parts: string[] = [];
  if (rules.discipline === "track" || rules.discipline === "road" || rules.discipline === "relay") {
    parts.push(rules.distanceMetres >= 1000 ? `${(rules.distanceMetres / 1000).toFixed(rules.distanceMetres % 1000 === 0 ? 0 : 3)} km` : `${rules.distanceMetres} m`);
    if (rules.lanes > 0) parts.push(`${rules.lanes} lanes`);
  }
  if (rules.discipline === "horizontal") {
    parts.push(`${rules.attempts} attempts`);
    if (rules.cutTo > 0) parts.push(`best ${rules.cutTo} after three`);
  }
  if (rules.discipline === "vertical") parts.push(`${rules.failuresAllowed} failures in a row and out`);
  if (rules.discipline === "combined") parts.push(`${COMBINED_EVENTS[rules.combined ?? "decathlon"].length} events, scored to points`);
  if (rules.windLegal) parts.push(`wind legal to +${rules.windLimit.toFixed(1)}`);
  return parts.join(" · ");
}

export function validateAthleticsRules(r: AthleticsRules): string | null {
  if (r.distanceMetres < 0 || r.distanceMetres > 200000) return "That distance is not a race.";
  if (r.attempts < 0 || r.attempts > 12) return "An event has between 0 and 12 attempts.";
  if (r.cutTo < 0 || r.cutTo > 64) return "The cut must be between 0 and 64 athletes.";
  if (r.failuresAllowed < 1 || r.failuresAllowed > 6) return "Failures allowed must be between 1 and 6.";
  if (r.lanes < 0 || r.lanes > 12) return "A track has between 0 and 12 lanes.";
  if (r.windLimit < 0 || r.windLimit > 10) return "The wind limit must be between 0 and 10 m/s.";
  return null;
}
