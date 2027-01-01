"use client";

import { SportHeading } from "@/components/SportGlyph";
import { ErrorNote } from "@/components/Bits";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { parseSquad } from "@/lib/players/squad";
import { createAthleticsEvent } from "@/lib/athletics/mutations";
import { EVENT_PRESETS, PRESET_GROUPS, describeEvent, presetByKey } from "@/lib/athletics/rules";
import { ensureCards, saveAthleticsEvent, useUser } from "@/lib/store";

/**
 * Creating an athletics event.
 *
 * The event is picked from the catalogue rather than described, because almost everything about
 * scoring it follows from which event it is — whether a wind reading is legal, how many attempts
 * there are, which way "better" points. Asking an organiser to set those by hand would be asking
 * them to get one wrong.
 */
export function NewAthleticsForm() {
  const router = useRouter();
  const user = useUser();
  const [presetKey, setPresetKey] = useState("100m");
  const [name, setName] = useState("");
  const [venue, setVenue] = useState("");
  const [field, setField] = useState("");
  const [heights, setHeights] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const preset = presetByKey(presetKey)!;

  if (!user) {
    return (
      <p className="py-10 text-center text-muted">
        Sign in from the top right. You become the organiser of events you create.
      </p>
    );
  }

  const create = async () => {
    setBusy(true);
    try {
      // "101 Asha 9876543210, Red House": the house comes after a comma, so it can be any words at all.
      const lines = field.split(/\r?\n/).filter((l) => l.trim());
      const clubs = lines.map((l) => (l.includes(",") ? l.slice(l.indexOf(",") + 1).trim() : undefined));
      const rows = lines.flatMap((l, i) => parseSquad(l.split(",")[0]).map((r) => ({ ...r, club: clubs[i] })));
      const carded = rows.filter((r) => r.contact);
      const linked = carded.length
        ? await ensureCards(
            carded.map((r) => ({ name: r.name, contact: r.contact!, jersey: r.jersey })),
            user,
            "athletics",
          )
        : [];
      let i = 0;
      const athletes = rows.map((r) => ({
        name: r.name,
        // The number at the start of the line is the bib, as it is the shirt in the team sports.
        bib: r.jersey,
        club: r.club,
        contact: r.contact,
        cardId: r.contact ? linked[i++]?.cardId : undefined,
      }));

      const event = createAthleticsEvent({
        name: name.trim() || preset.name,
        venue,
        rules: preset.rules,
        athletes,
        organiser: user,
        heights:
          preset.rules.discipline === "vertical"
            ? heights
                .split(/[\s,]+/)
                .map((n) => Number(n))
                .filter((n) => !Number.isNaN(n) && n > 0)
            : undefined,
      });
      saveAthleticsEvent(event);
      router.push(`/athletics/${event.id}/score`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4">
      <SportHeading sport="athletics">New athletics event</SportHeading>

      <div className="space-y-2">
        <label className="block text-sm font-semibold">Event</label>
        {PRESET_GROUPS.map((group) => (
          <div key={group}>
            <p className="mt-2 text-[11px] font-semibold uppercase tracking-wide text-muted">{group}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {EVENT_PRESETS.filter((p) => p.group === group).map((p) => (
                <button
                  key={p.key}
                  type="button"
                  onClick={() => setPresetKey(p.key)}
                  data-testid={`event-${p.key}`}
                  aria-pressed={presetKey === p.key}
                  className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${
                    presetKey === p.key ? "opt-on" : "border-border bg-surface"
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        ))}
        <p className="text-[11px] text-muted" data-testid="event-rules">
          {describeEvent(preset.rules)}
        </p>
      </div>

      <div className="space-y-2">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={`Name shown (default: ${preset.name})`}
          data-testid="event-name"
          className="w-full rounded-xl border border-border bg-surface px-4 py-3"
        />
        <input
          value={venue}
          onChange={(e) => setVenue(e.target.value)}
          placeholder="Ground (optional)"
          className="w-full rounded-xl border border-border bg-surface px-4 py-3"
        />
      </div>

      {preset.rules.discipline === "vertical" && (
        <div className="space-y-1">
          <label className="block text-sm font-semibold">Heights (cm, in order)</label>
          <input
            value={heights}
            onChange={(e) => setHeights(e.target.value)}
            placeholder="150 155 160 165 170"
            data-testid="heights"
            className="w-full rounded-xl border border-border bg-surface px-4 py-3 tabular-nums"
          />
          <p className="text-xs text-muted">Just the first will do. You set each new height as the bar goes up.</p>
        </div>
      )}

      <div className="space-y-2">
        <label className="block text-sm font-semibold">Field</label>
        <p className="text-xs text-muted">
          One athlete per line: <code>101 Asha 9876543210, Red House</code>. The number at the start is
          the bib and the one at the end is the mobile, which links them to their card. A house, school
          or club goes after a comma. Only the name is needed.
        </p>
        <textarea
          value={field}
          onChange={(e) => setField(e.target.value)}
          rows={6}
          data-testid="field-list"
          placeholder={"101 Asha, Red\n102 Bina, Blue\n103 Chitra, Green"}
          className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm"
        />
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <button
        type="button"
        onClick={() => void create()}
        disabled={busy}
        data-testid="create-athletics"
        className="btn-grad w-full rounded-xl py-3 font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Creating…" : "Create event"}
      </button>
    </section>
  );
}
