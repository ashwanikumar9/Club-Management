"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { KABADDI_PRESETS, describeKabaddiRules } from "@/lib/kabaddi/rules";
import { createKabaddiMatch } from "@/lib/kabaddi/mutations";
import { saveKabaddiMatch, useUser } from "@/lib/store";

/**
 * Creating a kabaddi match.
 *
 * Teams rather than individual players, because kabaddi is seven a side and typing fourteen names
 * before a match starts is how a scorer decides to use paper instead. Names can be added on the
 * scorer screen once play is under way, which is when the organiser actually knows the line-up.
 */
export function NewKabaddiForm() {
  const router = useRouter();
  const user = useUser();
  const [preset, setPreset] = useState(KABADDI_PRESETS[0]);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [venue, setVenue] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!user) {
    return (
      <p className="py-10 text-center text-muted">
        Sign in from the top right. You become the organiser of matches you create.
      </p>
    );
  }

  const create = () => {
    try {
      const match = createKabaddiMatch({
        title: "",
        venue,
        livestreamUrl: "",
        rules: preset.rules,
        sides: { A: { name: a, players: [] }, B: { name: b, players: [] } },
        organiser: user,
      });
      saveKabaddiMatch(match);
      router.push(`/kabaddi/${match.id}/score`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">🤼 New kabaddi match</h1>

      <div className="space-y-2">
        <label className="block text-sm font-semibold">Teams</label>
        <input
          value={a}
          onChange={(e) => setA(e.target.value)}
          placeholder="Raiding team, e.g. Patna Pirates"
          className="w-full rounded-xl border border-border bg-surface px-4 py-3"
        />
        <input
          value={b}
          onChange={(e) => setB(e.target.value)}
          placeholder="Other team"
          className="w-full rounded-xl border border-border bg-surface px-4 py-3"
        />
        <input
          value={venue}
          onChange={(e) => setVenue(e.target.value)}
          placeholder="Venue (optional)"
          className="w-full rounded-xl border border-border bg-surface px-4 py-3"
        />
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-semibold">Format</label>
        {KABADDI_PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setPreset(p)}
            className={`block w-full rounded-xl border p-3 text-left ${
              preset.key === p.key ? "border-accent bg-accent/10" : "border-border bg-surface"
            }`}
          >
            <span className="block text-sm font-semibold">
              {p.label}
              {p.official && <span className="ml-1.5 text-xs font-normal text-muted">★ Official</span>}
            </span>
            <span className="block text-xs text-muted">{p.note}</span>
          </button>
        ))}
        <p className="text-xs text-muted">{describeKabaddiRules(preset.rules)}</p>
      </div>

      {error && <p className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <button
        type="button"
        onClick={create}
        data-testid="create-kabaddi"
        className="btn-grad w-full rounded-xl py-3 font-semibold text-white"
      >
        Create match & record the toss
      </button>
    </section>
  );
}
