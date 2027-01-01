/**
 * Decathlon, heptathlon and pentathlon scoring.
 *
 * Each event turns a performance into points with one of two formulas, and the points are added up:
 *
 *   track:  points = floor(A × (B − T)^C)   T in seconds
 *   field:  points = floor(A × (M − B)^C)   M in centimetres for a jump, metres for a throw
 *
 * A, B and C are the constants of the World Athletics Scoring Tables for Combined Events. They are checked
 * in spec/athletics/combined.spec.ts against two published world records, event by event, because a wrong
 * digit here gives a score that looks perfectly reasonable.
 */
export type CombinedKey = "decathlon" | "heptathlon" | "pentathlon";

export interface CombinedEvent {
  key: string;
  name: string;
  short: string;
  kind: "track" | "jump" | "throw";
  A: number;
  B: number;
  C: number;
  /** An example of how the mark is typed. */
  example: string;
}

const DECATHLON: CombinedEvent[] = [
  { key: "100m", name: "100 m", short: "100", kind: "track", A: 25.4347, B: 18, C: 1.81, example: "11.24" },
  { key: "long_jump", name: "Long jump", short: "LJ", kind: "jump", A: 0.14354, B: 220, C: 1.4, example: "6.80" },
  { key: "shot_put", name: "Shot put", short: "SP", kind: "throw", A: 51.39, B: 1.5, C: 1.05, example: "13.20" },
  { key: "high_jump", name: "High jump", short: "HJ", kind: "jump", A: 0.8465, B: 75, C: 1.42, example: "1.85" },
  { key: "400m", name: "400 m", short: "400", kind: "track", A: 1.53775, B: 82, C: 1.81, example: "51.30" },
  { key: "110mh", name: "110 m hurdles", short: "110H", kind: "track", A: 5.74352, B: 28.5, C: 1.92, example: "15.60" },
  { key: "discus", name: "Discus", short: "DT", kind: "throw", A: 12.91, B: 4, C: 1.1, example: "38.40" },
  { key: "pole_vault", name: "Pole vault", short: "PV", kind: "jump", A: 0.2797, B: 100, C: 1.35, example: "4.20" },
  { key: "javelin", name: "Javelin", short: "JT", kind: "throw", A: 10.14, B: 7, C: 1.08, example: "52.10" },
  { key: "1500m", name: "1500 m", short: "1500", kind: "track", A: 0.03768, B: 480, C: 1.85, example: "4:38.20" },
];

const W = {
  hurdles: { key: "100mh", name: "100 m hurdles", short: "100H", kind: "track", A: 9.23076, B: 26.7, C: 1.835, example: "14.60" },
  highJump: { key: "high_jump", name: "High jump", short: "HJ", kind: "jump", A: 1.84523, B: 75, C: 1.348, example: "1.60" },
  shot: { key: "shot_put", name: "Shot put", short: "SP", kind: "throw", A: 56.0211, B: 1.5, C: 1.05, example: "11.40" },
  m200: { key: "200m", name: "200 m", short: "200", kind: "track", A: 4.99087, B: 42.5, C: 1.81, example: "26.10" },
  longJump: { key: "long_jump", name: "Long jump", short: "LJ", kind: "jump", A: 0.188807, B: 210, C: 1.41, example: "5.60" },
  javelin: { key: "javelin", name: "Javelin", short: "JT", kind: "throw", A: 15.9803, B: 3.8, C: 1.04, example: "36.20" },
  m800: { key: "800m", name: "800 m", short: "800", kind: "track", A: 0.11193, B: 254, C: 1.88, example: "2:24.10" },
} satisfies Record<string, CombinedEvent>;

export const COMBINED_EVENTS: Record<CombinedKey, CombinedEvent[]> = {
  decathlon: DECATHLON,
  heptathlon: [W.hurdles, W.highJump, W.shot, W.m200, W.longJump, W.javelin, W.m800],
  // The five-event women's competition run outdoors before the heptathlon, still common at school meets.
  pentathlon: [W.hurdles, W.highJump, W.shot, W.longJump, W.m800],
};

/** Points for one performance: milliseconds for a race, centimetres for a jump or a throw. */
export function combinedPoints(event: CombinedEvent, value: number): number {
  const p = event.kind === "track" ? value / 1000 : event.kind === "jump" ? value : value / 100;
  const over = event.kind === "track" ? event.B - p : p - event.B;
  // Short of the baseline scores nothing. It never scores less than nothing.
  return over <= 0 ? 0 : Math.floor(event.A * over ** event.C);
}
