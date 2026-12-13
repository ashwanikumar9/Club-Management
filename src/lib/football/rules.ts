import type { FootballRules, PeriodKind } from "./types";

/**
 * Full-sided football under the Laws of the Game: 11 a side, two halves of 45 minutes.
 *
 * Five substitutions rather than three, which is the current Law and what competitions below the
 * elite level overwhelmingly use. Extra time and penalties are on, because a tournament knockout
 * needs them and a league simply never reaches them — leaving them on costs a league nothing, while
 * leaving them off strands a knockout final with no way to finish.
 */
export const FOOTBALL_RULES: FootballRules = {
  playersPerSide: 11,
  halves: 2,
  halfMinutes: 45,
  substitutions: 5,
  extraTime: true,
  extraHalfMinutes: 15,
  penaltyShootout: true,
  shootoutKicks: 5,
  yellowsForRed: 2,
};

export interface FootballPreset {
  key: string;
  label: string;
  official?: boolean;
  note: string;
  rules: FootballRules;
}

/**
 * The presets cover the formats this app actually meets.
 *
 * India's AIFF Sub-Junior League plays the full 90 minutes even at under-14, and sends a level
 * semi-final or final straight to penalties with no extra time — so that is a preset of its own
 * rather than an assumption baked into the default. The age-group halves follow the standard youth
 * code: 35 minutes at under-13 and under-14, 40 at under-15 and under-16.
 */
export const FOOTBALL_PRESETS: FootballPreset[] = [
  {
    key: "full",
    label: "Full (2 × 45 min)",
    official: true,
    note: "Laws of the Game: 11 a side, five substitutions, extra time and penalties.",
    rules: FOOTBALL_RULES,
  },
  {
    key: "sub_junior",
    label: "Sub-junior league (2 × 45, straight to penalties)",
    official: true,
    note: "AIFF under-14 format: full 90 minutes, five subs, and a level knockout goes straight to penalties.",
    rules: { ...FOOTBALL_RULES, extraTime: false },
  },
  {
    key: "youth_40",
    label: "Under-15 / 16 (2 × 40 min)",
    official: true,
    note: "Standard youth code for under-15 and under-16.",
    rules: { ...FOOTBALL_RULES, halfMinutes: 40 },
  },
  {
    key: "youth_35",
    label: "Under-13 / 14 (2 × 35 min)",
    official: true,
    note: "Standard youth code for under-13 and under-14.",
    rules: { ...FOOTBALL_RULES, halfMinutes: 35 },
  },
  {
    key: "seven_a_side",
    label: "Seven a side (2 × 20 min)",
    note: "School meets and tournaments played on a short pitch, with rolling substitutions.",
    rules: {
      ...FOOTBALL_RULES,
      playersPerSide: 7,
      halfMinutes: 20,
      substitutions: 99,
      extraTime: false,
      extraHalfMinutes: 5,
    },
  },
];

/** Periods of normal time plus, when the rules allow them, extra time and the shootout. */
export function periodsInMatch(rules: FootballRules): number {
  return Math.max(1, rules.halves) + (rules.extraTime ? 2 : 0) + (rules.penaltyShootout ? 1 : 0);
}

/** The last period of play, i.e. before any shootout. */
export const lastPlayingPeriod = (rules: FootballRules): number =>
  Math.max(1, rules.halves) + (rules.extraTime ? 2 : 0);

/** What a period number is. */
export function periodKind(rules: FootballRules, period: number): PeriodKind {
  const halves = Math.max(1, rules.halves);
  if (period <= halves) return "regular";
  if (rules.extraTime && period <= halves + 2) return "extra";
  return "shootout";
}

/** Minutes in a period. Zero for the shootout, which has no clock. */
export function periodMinutes(rules: FootballRules, period: number): number {
  const kind = periodKind(rules, period);
  if (kind === "shootout") return 0;
  return kind === "extra" ? rules.extraHalfMinutes : rules.halfMinutes;
}

/**
 * How a period is named on screen.
 *
 * Football's periods have names everyone knows, and numbering them "period 3" in a feed that
 * otherwise reads like commentary would be the one obviously machine-written thing on the page.
 */
export function periodLabel(rules: FootballRules, period: number): string {
  const halves = Math.max(1, rules.halves);
  const kind = periodKind(rules, period);
  if (kind === "shootout") return "Penalties";
  if (kind === "extra") return period === halves + 1 ? "Extra time, first half" : "Extra time, second half";
  if (halves === 2) return period === 1 ? "First half" : "Second half";
  return `Period ${period}`;
}

/**
 * The minute a reading inside a period is announced as.
 *
 * Football counts from the start of the match, not the start of the half, and anything past the
 * period length is stoppage time written as "45+2" rather than "47". Both of those are what a
 * scoresheet and a feed actually say, and getting it wrong makes every goal in the second half look
 * like it happened in the first.
 *
 * The minute reported is the one being played, not the number completed: a goal in the opening
 * seconds is in the 1st minute, and the second half opens in the 46th. The two conventions differ by
 * one all the way through, so it is worth stating which this is.
 */
export function matchMinute(rules: FootballRules, period: number, atMs: number): string {
  const kind = periodKind(rules, period);
  if (kind === "shootout") return "pens";

  // Minutes already played before this period began.
  let before = 0;
  for (let p = 1; p < period; p += 1) before += periodMinutes(rules, p);

  const length = periodMinutes(rules, period);
  const played = Math.floor(atMs / 60_000);
  // A goal in the first second is the 1st minute, not the 0th, which is how football counts.
  const minute = Math.min(played, length) + 1;
  if (played >= length) {
    const added = played - length + 1;
    return `${before + length}+${added}`;
  }
  return `${before + minute}`;
}

export function describeFootballRules(rules: FootballRules): string {
  const parts = [
    `${rules.halves} × ${rules.halfMinutes} min`,
    `${rules.playersPerSide} a side`,
    rules.substitutions >= 99 ? "rolling subs" : `${rules.substitutions} subs`,
  ];
  if (rules.extraTime) parts.push(`extra time ${rules.extraHalfMinutes} min halves`);
  parts.push(rules.penaltyShootout ? `penalties (${rules.shootoutKicks} kicks)` : "no penalties");
  return parts.join(" · ");
}
