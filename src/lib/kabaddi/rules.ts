import type { KabaddiRules } from "./types";

/**
 * Standard modern kabaddi, as played under Pro Kabaddi and AKFI rules.
 *
 * Super raid is a label rather than extra points. Sources disagree — some sites award a super raid
 * two extra points — but the Pro Kabaddi and glossary definitions treat three or more touch points in
 * one raid as a description of what happened, not a bonus. Scoring it as a bonus would silently
 * inflate every raider's tally, so it is a label here and the rule is noted rather than guessed at.
 */
export const KABADDI_RULES: KabaddiRules = {
  playersPerSide: 7,
  halfMinutes: 20,
  halves: 2,
  allOutPoints: 2,
  superTackleAt: 3,
  superTacklePoints: 2,
  // A super tackle is worth two points but brings back one player: the second point is a reward, not
  // a second revival. This is the common reading and it is a rule option so a local body can differ.
  superTackleRevives: 1,
  bonusMinDefenders: 6,
  doOrDieAfter: 2,
  superRaidTouches: 3,
  bonusEnabled: true,
};

export interface KabaddiPreset {
  key: string;
  label: string;
  official?: boolean;
  note: string;
  rules: KabaddiRules;
}

export const KABADDI_PRESETS: KabaddiPreset[] = [
  {
    key: "standard",
    label: "Standard (2 × 20 min)",
    official: true,
    note: "Pro Kabaddi and AKFI rules: 7 a side, super tackle at 3 defenders, bonus at 6.",
    rules: KABADDI_RULES,
  },
  {
    key: "short",
    label: "Short (2 × 10 min)",
    note: "Club nights and school meets, where a full 40 minutes does not fit the schedule.",
    rules: { ...KABADDI_RULES, halfMinutes: 10 },
  },
  {
    key: "youth",
    label: "Youth (2 × 15 min)",
    note: "Age-group matches; shorter halves, otherwise the standard rules.",
    rules: { ...KABADDI_RULES, halfMinutes: 15 },
  },
  {
    key: "no_bonus",
    label: "No bonus line",
    note: "Village and traditional play where the bonus line is not marked.",
    rules: { ...KABADDI_RULES, bonusEnabled: false },
  },
];

export function describeKabaddiRules(rules: KabaddiRules): string {
  const parts = [
    `${rules.halves} × ${rules.halfMinutes} min`,
    `${rules.playersPerSide} a side`,
    `all out +${rules.allOutPoints}`,
    `super tackle at ${rules.superTackleAt}`,
  ];
  parts.push(rules.bonusEnabled ? `bonus at ${rules.bonusMinDefenders} defenders` : "no bonus line");
  parts.push(`do-or-die after ${rules.doOrDieAfter} empty raids`);
  return parts.join(" · ");
}
