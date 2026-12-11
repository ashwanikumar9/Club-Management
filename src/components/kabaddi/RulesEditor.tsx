"use client";

import { useState } from "react";
import { KABADDI_PRESETS, describeKabaddiRules } from "@/lib/kabaddi/rules";
import type { KabaddiRules } from "@/lib/kabaddi/types";

/**
 * Picking and adjusting kabaddi rules.
 *
 * A preset covers almost every match, so presets come first and the numbers stay folded away. But
 * grassroots kabaddi bends its own rules constantly — a school meet plays 12-minute halves, a
 * village tournament plays five a side on a short mat — and a scorer who cannot say so ends up
 * recording a match the app has scored wrongly. So every number is editable, and the app says what
 * each one does rather than assuming the scorer knows the rulebook by its field names.
 */
const FIELDS: { key: keyof KabaddiRules; label: string; hint: string; min: number; max: number }[] = [
  { key: "halves", label: "Halves", hint: "Two in the standard game.", min: 1, max: 4 },
  { key: "halfMinutes", label: "Minutes per half", hint: "20 under Pro Kabaddi rules.", min: 1, max: 60 },
  { key: "playersPerSide", label: "Players a side", hint: "Seven on a full mat.", min: 3, max: 12 },
  { key: "allOutPoints", label: "All-out points", hint: "Awarded for putting the whole side out.", min: 0, max: 5 },
  { key: "superTackleAt", label: "Super tackle at", hint: "Defenders left at or below which a tackle is a super tackle.", min: 1, max: 6 },
  { key: "superTacklePoints", label: "Super tackle points", hint: "Points for a super tackle.", min: 1, max: 5 },
  { key: "superTackleRevives", label: "Super tackle revives", hint: "Defenders brought back by a super tackle.", min: 0, max: 3 },
  { key: "bonusMinDefenders", label: "Bonus needs", hint: "Defenders on the mat for a bonus to be available.", min: 1, max: 12 },
  { key: "doOrDieAfter", label: "Do-or-die after", hint: "Empty raids by one side before the next must score.", min: 1, max: 5 },
  { key: "superRaidTouches", label: "Super raid at", hint: "Touch points in one raid that make it a super raid.", min: 1, max: 7 },
];

export function KabaddiRulesEditor({
  rules,
  onChange,
  disabled = false,
}: {
  rules: KabaddiRules;
  onChange: (rules: KabaddiRules) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // A preset is "selected" when every number still matches it, so editing one number quietly drops
  // the highlight rather than claiming the match is still standard when it is not.
  const activePreset = KABADDI_PRESETS.find((p) => JSON.stringify(p.rules) === JSON.stringify(rules));

  const set = (key: keyof KabaddiRules, value: number) => onChange({ ...rules, [key]: value });

  return (
    <div data-testid="kabaddi-rules-editor">
      <div className="grid grid-cols-2 gap-2">
        {KABADDI_PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            disabled={disabled}
            onClick={() => onChange(p.rules)}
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

      <p className="mt-2 text-xs text-muted" data-testid="kabaddi-rules-summary">
        {describeKabaddiRules(rules)}
        {!activePreset && <span className="ml-1 font-semibold text-accent">· custom</span>}
      </p>

      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        data-testid="kabaddi-rules-toggle"
        className="mt-2 text-sm font-semibold text-side-a"
      >
        {open ? "Hide rules" : "Edit rules"}
      </button>

      {open && (
        <div className="mt-2 space-y-2 rounded-xl border border-border bg-surface-2 p-3">
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={rules.bonusEnabled}
              disabled={disabled}
              onChange={(e) => onChange({ ...rules, bonusEnabled: e.target.checked })}
              data-testid="rule-bonusEnabled"
              className="mt-0.5 h-4 w-4"
            />
            <span>
              <span className="font-medium">Bonus line</span>
              <span className="block text-xs text-muted">Off for traditional play where no bonus line is marked.</span>
            </span>
          </label>

          {FIELDS.map((f) => (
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
                  // An empty or out-of-range box must not become a rule: a half of NaN minutes would
                  // leave the clock showing nothing at all.
                  if (Number.isFinite(n)) set(f.key, Math.min(f.max, Math.max(f.min, Math.round(n))));
                }}
                data-testid={`rule-${f.key}`}
                className="w-16 rounded-lg border border-border bg-surface px-2 py-1.5 text-right tabular-nums"
              />
            </label>
          ))}
        </div>
      )}
    </div>
  );
}
