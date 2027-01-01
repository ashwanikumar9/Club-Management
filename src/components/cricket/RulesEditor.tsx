"use client";

import { CRICKET_PRESETS, describeCricketRules, fitCricketRules, validateCricketRules } from "@/lib/cricket/rules";
import type { CricketRules } from "@/lib/cricket/types";

/**
 * The format, changed mid-match when the umpires cut the overs for rain or the sides agree to a
 * shorter game — which at club level happens before the toss about as often as after it.
 */
export function CricketRulesEditor({
  rules,
  onChange,
}: {
  rules: CricketRules;
  onChange: (rules: CricketRules) => void;
}) {
  const number = (
    key: keyof CricketRules,
    label: string,
    hint: string,
    min: number,
    max: number,
  ) => (
    <label className="block">
      <span className="text-xs font-semibold">{label}</span>
      <span className="block text-[11px] text-muted">{hint}</span>
      <input
        type="number"
        inputMode="numeric"
        min={min}
        max={max}
        value={rules[key] as number}
        data-testid={`rule-${String(key)}`}
        onChange={(e) => onChange(fitCricketRules({ ...rules, [key]: Number(e.target.value) }))}
        className="mt-1 w-24 rounded-lg border border-border bg-surface px-2 py-1 text-sm tabular-nums"
      />
    </label>
  );

  const toggle = (key: keyof CricketRules, label: string, hint: string) => (
    <label className="flex items-start gap-2">
      <input
        type="checkbox"
        checked={rules[key] as boolean}
        data-testid={`rule-${String(key)}`}
        onChange={(e) => onChange({ ...rules, [key]: e.target.checked })}
        className="mt-0.5"
      />
      <span>
        <span className="text-xs font-semibold">{label}</span>
        <span className="block text-[11px] text-muted">{hint}</span>
      </span>
    </label>
  );

  const problem = validateCricketRules(rules);

  return (
    <div className="space-y-3" data-testid="cricket-rules">
      <div>
        <p className="text-sm font-semibold">Format</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {CRICKET_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => onChange(p.rules)}
              data-testid={`preset-${p.key}`}
              title={p.hint}
              aria-pressed={sameRules(rules, p.rules)}
              className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${sameRules(rules, p.rules) ? "opt-on" : "border-border"}`}
            >
              {p.name}
            </button>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {number("oversPerInnings", "Overs", "Each innings", 1, 100)}
        {number("playersPerSide", "Players a side", `${Math.max(1, rules.playersPerSide - (rules.lastManStands ? 0 : 1))} wickets ends it`, 2, 15)}
        {number("maxOversPerBowler", "Overs a bowler", "0 for no limit", 0, 100)}
        {number("ballsPerOver", "Balls an over", "Six, unless agreed", 1, 12)}
        {number("wideRuns", "Wide costs", "Runs, before any run", 0, 5)}
        {number("noBallRuns", "No ball costs", "Runs, before any run", 0, 5)}
        {number("powerplayOvers", "Powerplay", "Shown, not enforced", 0, 100)}
      </div>
      <div className="space-y-2">
        {toggle("freeHitAfterNoBall", "Free hit", "Only a run out can dismiss on the next ball")}
        {toggle("lastManStands", "Last man stands", "The last batter carries on alone")}
      </div>
      {problem ? (
        <p className="text-xs font-medium text-danger" data-testid="cricket-rules-problem">
          {problem}
        </p>
      ) : (
        <p className="text-[11px] text-muted">{describeCricketRules(rules)}</p>
      )}
    </div>
  );
}

const sameRules = (a: CricketRules, b: CricketRules) =>
  (Object.keys(b) as (keyof CricketRules)[]).every((k) => a[k] === b[k]);
