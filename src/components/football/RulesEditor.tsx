"use client";

import { useState } from "react";
import { FOOTBALL_PRESETS, describeFootballRules } from "@/lib/football/rules";
import type { FootballRules } from "@/lib/football/types";

/**
 * Picking and adjusting football rules.
 *
 * Extra time and penalties are the two that actually get chosen rather than assumed, so they are
 * checkboxes at the top of the panel rather than numbers buried in the list: a group match plays
 * neither, a final plays both, and the AIFF sub-junior format plays penalties and no extra time.
 * They can also be added to a match already under way — see the scorer screen — because a tournament
 * decides this late more often than not.
 */
const FIELDS: { key: keyof FootballRules; label: string; hint: string; min: number; max: number }[] = [
  { key: "halves", label: "Halves", hint: "Two in the standard game.", min: 1, max: 4 },
  { key: "halfMinutes", label: "Minutes per half", hint: "45 full, 40 at under-16, 35 at under-14.", min: 1, max: 60 },
  { key: "playersPerSide", label: "Players a side", hint: "Eleven on a full pitch, including the keeper.", min: 5, max: 11 },
  { key: "substitutions", label: "Substitutions", hint: "Five under the current Law. Set 99 for rolling subs.", min: 0, max: 99 },
  { key: "yellowsForRed", label: "Yellows for a red", hint: "Two: the second booking is a sending-off.", min: 1, max: 5 },
];

const DECIDER_FIELDS: { key: keyof FootballRules; label: string; hint: string; min: number; max: number }[] = [
  { key: "extraHalfMinutes", label: "Extra time half (min)", hint: "15 in the full game.", min: 1, max: 30 },
  { key: "shootoutKicks", label: "Kicks each", hint: "Five, then sudden death.", min: 1, max: 11 },
];

export function FootballRulesEditor({
  rules,
  onChange,
  disabled = false,
}: {
  rules: FootballRules;
  onChange: (rules: FootballRules) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const activePreset = FOOTBALL_PRESETS.find((p) => JSON.stringify(p.rules) === JSON.stringify(rules));

  const set = (key: keyof FootballRules, value: number) => onChange({ ...rules, [key]: value });

  const numberField = (f: (typeof FIELDS)[number]) => (
    <label key={f.key} className="flex items-center gap-3 text-sm">
      <span className="min-w-0 flex-1">
        <span className="font-medium">{f.label}</span>
        <span className="block text-xs text-muted">{f.hint}</span>
      </span>
      <input
        type="number"
        inputMode="numeric"
        min={f.min}
        max={f.max}
        disabled={disabled}
        value={rules[f.key] as number}
        onChange={(e) => {
          const n = Number(e.target.value);
          // An empty or out-of-range box must not become a rule: a half of NaN minutes leaves the
          // clock showing nothing at all.
          if (Number.isFinite(n)) set(f.key, Math.min(f.max, Math.max(f.min, Math.round(n))));
        }}
        data-testid={`rule-${f.key}`}
        className="w-20 rounded-lg border border-border bg-surface px-2 py-1.5 text-right tabular-nums"
      />
    </label>
  );

  return (
    <div data-testid="football-rules-editor">
      <div className="grid grid-cols-2 gap-2">
        {FOOTBALL_PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            disabled={disabled}
            onClick={() => onChange(p.rules)}
            data-testid={`preset-${p.key}`}
            className={`rounded-xl border px-3 py-2 text-left text-sm disabled:opacity-50 ${
              activePreset?.key === p.key ? "border-accent bg-accent/10" : "border-border bg-surface"
            }`}
          >
            <span className="font-semibold">{p.label}</span>
            {p.official && <span className="ml-1 text-[10px] font-bold uppercase text-accent">official</span>}
            <span className="mt-0.5 block text-xs text-muted">{p.note}</span>
          </button>
        ))}
      </div>

      {/* The two deciders, up front: these are chosen per competition, not assumed. */}
      <div className="mt-3 space-y-2 rounded-xl border border-border bg-surface-2 p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted">If the sides are level</p>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={rules.extraTime}
            disabled={disabled}
            onChange={(e) => onChange({ ...rules, extraTime: e.target.checked })}
            data-testid="rule-extraTime"
            className="mt-0.5 h-4 w-4"
          />
          <span>
            <span className="font-medium">Extra time</span>
            <span className="block text-xs text-muted">
              Two further halves when a knockout match is level. Off for a league, and off in formats
              that go straight to penalties.
            </span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={rules.penaltyShootout}
            disabled={disabled}
            onChange={(e) => onChange({ ...rules, penaltyShootout: e.target.checked })}
            data-testid="rule-penaltyShootout"
            className="mt-0.5 h-4 w-4"
          />
          <span>
            <span className="font-medium">Penalty shootout</span>
            <span className="block text-xs text-muted">
              With neither of these on, a level match is simply a draw — which is right for a league
              and leaves a knockout with no way to finish.
            </span>
          </span>
        </label>
        {(rules.extraTime || rules.penaltyShootout) && DECIDER_FIELDS.filter((f) =>
          f.key === "extraHalfMinutes" ? rules.extraTime : rules.penaltyShootout,
        ).map(numberField)}
      </div>

      <p className="mt-2 text-xs text-muted" data-testid="football-rules-summary">
        {describeFootballRules(rules)}
        {!activePreset && <span className="ml-1 font-semibold text-accent">· custom</span>}
      </p>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        data-testid="football-rules-toggle"
        className="mt-2 text-sm font-semibold text-side-a"
      >
        {open ? "Hide rules" : "Edit rules"}
      </button>

      {open && <div className="mt-2 space-y-2 rounded-xl border border-border bg-surface-2 p-3">{FIELDS.map(numberField)}</div>}
    </div>
  );
}
