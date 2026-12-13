import type { KhoKhoRules, OutKind } from "./types";

/**
 * KKFI rules: the kho-kho that district, state, school and national championships actually play.
 *
 * Two innings, each of two nine-minute turns, nine players on the field from a squad of twelve, one
 * point per runner out, runners entering in batches of three. The chasing captain may end a
 * first-innings turn early once more than nine points up.
 *
 * This is the default rather than the league's rules because this app is used at events, and at
 * events this is the rulebook on the table. Dream Runs are off here: KKFI awards nothing for
 * surviving, and awarding points no official would award is worse than not offering the feature.
 */
export const KHO_KHO_RULES: KhoKhoRules = {
  playersOnField: 9,
  innings: 2,
  turnMinutes: 9,
  batchSize: 3,
  pointsPerOut: 1,
  poleDiveBonus: 0,
  skyDiveBonus: 0,
  dreamRunEnabled: false,
  dreamRunAfterSeconds: 180,
  dreamRunEverySeconds: 30,
  dreamRunPoints: 1,
  declareAfterPoints: 9,
};

/**
 * Ultimate Kho Kho, as the league has scored it since its second season.
 *
 * The league unified its points deliberately — a running touch, a pole dive and a sky dive are all
 * worth two — so the dive bonuses are zero here and the dives stay as labels. The Dream Run is the
 * real difference: a batch surviving three minutes earns a point for the defending side, and another
 * for every further thirty seconds it lasts.
 *
 * Season one scored dives higher than ordinary tags. That is not offered as a preset because it is a
 * retired rule set, but the fields are there for anyone who wants it.
 */
export const ULTIMATE_KHO_KHO_RULES: KhoKhoRules = {
  playersOnField: 9,
  innings: 2,
  turnMinutes: 7,
  batchSize: 3,
  pointsPerOut: 2,
  poleDiveBonus: 0,
  skyDiveBonus: 0,
  dreamRunEnabled: true,
  dreamRunAfterSeconds: 180,
  dreamRunEverySeconds: 30,
  dreamRunPoints: 1,
  declareAfterPoints: 0,
};

export interface KhoKhoPreset {
  key: string;
  label: string;
  official?: boolean;
  note: string;
  rules: KhoKhoRules;
}

export const KHO_KHO_PRESETS: KhoKhoPreset[] = [
  {
    key: "kkfi",
    label: "Championship (2 × 9 min turns)",
    official: true,
    note: "KKFI rules: 9 on the field, one point an out, batches of three, declare at +9.",
    rules: KHO_KHO_RULES,
  },
  {
    key: "ultimate",
    label: "Ultimate Kho Kho",
    official: true,
    note: "League rules: 7-minute turns, two points an out, Dream Run after three minutes.",
    rules: ULTIMATE_KHO_KHO_RULES,
  },
  {
    key: "sub_junior",
    label: "Sub-junior (2 × 7 min turns)",
    official: true,
    note: "KKFI age-group rules: shorter turns, everything else as the championship game.",
    rules: { ...KHO_KHO_RULES, turnMinutes: 7 },
  },
  {
    key: "school",
    label: "School meet (7 a side)",
    note: "Short turns and a smaller field, for a games period or a crowded meet schedule.",
    rules: { ...KHO_KHO_RULES, playersOnField: 7, turnMinutes: 5, batchSize: 3, declareAfterPoints: 0 },
  },
];

/** The turns in a match: each innings gives both sides one turn chasing. */
export const turnsInMatch = (rules: KhoKhoRules): number => Math.max(1, rules.innings) * 2;

/** The innings a turn belongs to, 1-based. */
export const inningsOfTurn = (turn: number): number => Math.floor((turn - 1) / 2) + 1;

export function describeKhoKhoRules(rules: KhoKhoRules): string {
  const parts = [
    `${rules.innings} innings · ${rules.turnMinutes} min turns`,
    `${rules.playersOnField} a side`,
    `${rules.pointsPerOut} point${rules.pointsPerOut === 1 ? "" : "s"} an out`,
    `batches of ${rules.batchSize}`,
  ];
  if (rules.dreamRunEnabled) {
    parts.push(`dream run after ${Math.round(rules.dreamRunAfterSeconds / 60)} min`);
  }
  if (rules.poleDiveBonus > 0 || rules.skyDiveBonus > 0) {
    parts.push(`dives +${Math.max(rules.poleDiveBonus, rules.skyDiveBonus)}`);
  }
  return parts.join(" · ");
}

/** Points one out is worth, which is where the dive bonuses apply. */
export function pointsForOut(rules: KhoKhoRules, how: OutKind): number {
  const base = rules.pointsPerOut;
  if (how === "pole_dive") return base + rules.poleDiveBonus;
  if (how === "sky_dive") return base + rules.skyDiveBonus;
  return base;
}

/**
 * Dream Run points a batch has earned by surviving this long.
 *
 * First award at `dreamRunAfterSeconds`, then one per `dreamRunEverySeconds`. Returned as a count of
 * awards rather than points, because the scorer is shown how many are owed and the rule's point
 * value is applied once.
 */
export function dreamRunsEarned(rules: KhoKhoRules, survivedMs: number): number {
  if (!rules.dreamRunEnabled) return 0;
  const first = rules.dreamRunAfterSeconds * 1000;
  if (survivedMs < first) return 0;
  const every = Math.max(1, rules.dreamRunEverySeconds) * 1000;
  return 1 + Math.floor((survivedMs - first) / every);
}
