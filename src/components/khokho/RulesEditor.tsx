"use client";

import { useState } from "react";
import { KHO_KHO_PRESETS, describeKhoKhoRules } from "@/lib/khokho/rules";
import type { KhoKhoRules } from "@/lib/khokho/types";

/**
 * Picking and adjusting kho-kho rules.
 *
 * Kho-kho needs this more than any other sport in the app, because two incompatible rule sets are
 * both current: the championship game scores one point an out with no reward for surviving, and the
 * league scores two and pays the defending side for a Dream Run. A scorer who picks the wrong one
 * does not get a slightly odd scoreboard — they get a result that is wrong by a factor of two. So
 * the presets are the first thing on the screen and each says plainly which game it is.
 *
 * Every number underneath is still editable, because a school meet plays seven a side on a short
 * field and a scorer who cannot say so ends up recording a match the app has scored wrongly.
 */
const FIELDS: { key: keyof KhoKhoRules; label: string; hint: string; min: number; max: number }[] = [
  { key: "innings", label: "Innings", hint: "Two in the standard game. Each gives both sides a turn chasing.", min: 1, max: 6 },
  { key: "turnMinutes", label: "Minutes per turn", hint: "Nine under KKFI rules, seven in the league.", min: 1, max: 30 },
  { key: "playersOnField", label: "Players a side", hint: "Nine on a full field, from a squad of twelve.", min: 3, max: 15 },
  { key: "batchSize", label: "Runners a batch", hint: "Three enter together; the next batch comes on when they are out.", min: 1, max: 6 },
  { key: "pointsPerOut", label: "Points an out", hint: "One in championship rules, two in the league.", min: 1, max: 5 },
  { key: "poleDiveBonus", label: "Pole dive bonus", hint: "Extra points on top, above the ordinary out. Zero in both current rule sets.", min: 0, max: 5 },
  { key: "skyDiveBonus", label: "Sky dive bonus", hint: "Extra points on top, above the ordinary out.", min: 0, max: 5 },
  { key: "declareAfterPoints", label: "Declare after", hint: "Points needed in a first-innings turn before the chasing captain may end it early.", min: 0, max: 30 },
];

const DREAM_RUN_FIELDS: { key: keyof KhoKhoRules; label: string; hint: string; min: number; max: number }[] = [
  { key: "dreamRunAfterSeconds", label: "First award after (sec)", hint: "180 in the league: three minutes on the field.", min: 30, max: 600 },
  { key: "dreamRunEverySeconds", label: "Then every (sec)", hint: "30 in the league.", min: 5, max: 300 },
  { key: "dreamRunPoints", label: "Points each", hint: "One in the league.", min: 1, max: 5 },
];

export function KhoKhoRulesEditor({
  rules,
  onChange,
  disabled = false,
}: {
  rules: KhoKhoRules;
  onChange: (rules: KhoKhoRules) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // A preset is "selected" only while every number still matches it, so editing one quietly drops
  // the highlight rather than claiming the match is still the championship game when it is not.
  const activePreset = KHO_KHO_PRESETS.find((p) => JSON.stringify(p.rules) === JSON.stringify(rules));

  const set = (key: keyof KhoKhoRules, value: number) => onChange({ ...rules, [key]: value });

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
          // An empty or out-of-range box must not become a rule: a turn of NaN minutes would leave
          // the clock showing nothing at all.
          if (Number.isFinite(n)) set(f.key, Math.min(f.max, Math.max(f.min, Math.round(n))));
        }}
        data-testid={`rule-${f.key}`}
        className="w-20 rounded-lg border border-border bg-surface px-2 py-1.5 text-right tabular-nums"
      />
    </label>
  );

  return (
    <div data-testid="khokho-rules-editor">
      <div className="grid grid-cols-2 gap-2">
        {KHO_KHO_PRESETS.map((p) => (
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

      <p className="mt-2 text-xs text-muted" data-testid="khokho-rules-summary">
        {describeKhoKhoRules(rules)}
        {!activePreset && <span className="ml-1 font-semibold text-accent">· custom</span>}
      </p>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        data-testid="khokho-rules-toggle"
        className="mt-2 text-sm font-semibold text-side-a"
      >
        {open ? "Hide rules" : "Edit rules"}
      </button>

      {open && (
        <div className="mt-2 space-y-2 rounded-xl border border-border bg-surface-2 p-3">
          {FIELDS.map(numberField)}

          <label className="flex items-start gap-2 border-t border-border pt-2 text-sm">
            <input
              type="checkbox"
              checked={rules.dreamRunEnabled}
              disabled={disabled}
              onChange={(e) => onChange({ ...rules, dreamRunEnabled: e.target.checked })}
              data-testid="rule-dreamRunEnabled"
              className="mt-0.5 h-4 w-4"
            />
            <span>
              <span className="font-medium">Dream runs</span>
              <span className="block text-xs text-muted">
                The defending side scores for a batch that survives. On in the league, off under KKFI
                rules, which award nothing for surviving.
              </span>
            </span>
          </label>

          {rules.dreamRunEnabled && DREAM_RUN_FIELDS.map(numberField)}
        </div>
      )}
    </div>
  );
}
