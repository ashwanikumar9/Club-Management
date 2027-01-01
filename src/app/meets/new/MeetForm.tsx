"use client";

import { SportBadge, SportGlyph } from "@/components/SportGlyph";
import { Glyph } from "@/components/Glyph";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { IdentityForm } from "@/components/IdentityForm";
import { ActionBar, StepHeader } from "@/components/Wizard";
import { IDENTITY_ICON, identityKind } from "@/lib/identity";
import { createMeet, eventLabel, type NewEventInput } from "@/lib/meet/meet";
import { MutationError } from "@/lib/rally/mutations";
import { EVENT_PRESETS } from "@/lib/athletics/rules";
import { ALL_SPORTS, isRallySport, SPORT_LABEL, type AnySport } from "@/lib/sports";
import { FORMAT_LABELS, SPORTS } from "@/lib/rally/sports";
import type { MatchFormat } from "@/lib/rally/types";
import { TEMPLATES } from "@/lib/tournament/presets";
import { saveMeet, useUser } from "@/lib/store";

type Step = 1 | 2 | 3 | 4;
const TITLES: Record<Step, string> = { 1: "Sports meet details", 2: "Sports and events", 3: "Admins for each sport", 4: "Team registration" };

interface EventDraft extends NewEventInput {
  key: string;
  name: string;
  template: string;
  admins: string[];
}

/** The events a school or club meet usually runs. Anything else is added from the meet's own page. */
const SCHOOL_EVENTS = EVENT_PRESETS.filter((p) =>
  ["100m", "200m", "400m", "800m", "1500m", "4x100", "long_jump", "high_jump", "shot_put", "discus", "javelin"].includes(p.key),
);

/** "100 m (2)", then "(3)": adding a third used to give a second "(2)", which the meet then refused. */
function nextName(name: string, taken: string[]): string {
  const base = name.replace(/ \(\d+\)$/, "");
  let n = 2;
  while (taken.includes(`${base} (${n})`)) n += 1;
  return `${base} (${n})`;
}

/** Templates that make sense for an event: team ones only for team formats. */
function templatesFor(sport: AnySport, format: MatchFormat) {
  return TEMPLATES.filter((t) => t.sports.includes(sport) && (t.key !== "team_championship" || format === "team") && (t.key !== "beach" || format === "team"));
}

export function MeetForm() {
  const router = useRouter();
  const user = useUser();
  const [step, setStep] = useState<Step>(1);
  const [name, setName] = useState("");
  const [venue, setVenue] = useState("");
  const [city, setCity] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [events, setEvents] = useState<EventDraft[]>([]);
  const [open, setOpen] = useState(true);
  const [formUrl, setFormUrl] = useState("");
  const [info, setInfo] = useState("");
  const [error, setError] = useState<string | null>(null);

  if (!user) {
    return (
      <div className="space-y-3 py-6 text-center">
        <h1 className="text-xl font-bold">New sports meet</h1>
        <p className="text-muted">Sign in first (top right). You become the organiser of meets you create.</p>
      </div>
    );
  }

  const has = (sport: AnySport, format: MatchFormat) => events.some((e) => e.sport === sport && e.format === format);
  function toggle(sport: AnySport, format: MatchFormat) {
    if (has(sport, format)) {
      setEvents(events.filter((e) => !(e.sport === sport && e.format === format)));
      return;
    }
    // Kabaddi, kho-kho and football are team events by nature but have no rubber-by-rubber tie
    // system, so they take the ordinary championship rather than the Thomas Cup shape.
    const template = !isRallySport(sport)
      ? "one_day_team"
      : format === "team" && sport !== "volleyball"
        ? "team_championship"
        : "championship";
    setEvents([...events, { key: crypto.randomUUID(), sport, format, name: eventLabel(sport, format), template, admins: [] }]);
  }
  /** Athletics is picked event by event: a sports day is a 100 metres, a long jump and a relay, not "athletics". */
  function toggleTrack(presetKey: string, presetName: string) {
    const had = events.find((e) => e.athleticsPreset === presetKey);
    if (had) setEvents(events.filter((e) => e !== had));
    else setEvents([...events, { key: crypto.randomUUID(), sport: "athletics", format: "team", name: presetName, template: "", admins: [], athleticsPreset: presetKey }]);
  }
  const update = (key: string, change: Partial<EventDraft>) => setEvents(events.map((e) => (e.key === key ? { ...e, ...change } : e)));

  function next() {
    setError(null);
    if (step === 1 && !name.trim()) return setError("Give the sports meet a name.");
    if (step === 1 && endDate && startDate && endDate < startDate) return setError("The end date is before the start date.");
    if (step === 2 && events.length === 0) return setError("Pick at least one sport and format.");
    if (step < 4) setStep((step + 1) as Step);
  }

  function submit() {
    try {
      const r = createMeet({
        name,
        venue,
        city,
        startDate,
        endDate,
        organiser: user!,
        events: events.map(({ sport, format, name, template, admins, athleticsPreset }) => ({ sport, format, name, template, admins, athleticsPreset })),
        registration: { open, formUrl, info },
      });
      saveMeet(r.meet, r.tournaments, r.athletics);
      router.push(`/meets/${r.meet.id}`);
    } catch (e) {
      if (e instanceof MutationError) setError(e.message);
      else throw e;
    }
  }

  return (
    <div className="space-y-5">
      <StepHeader step={step} total={4} title={TITLES[step]} onBack={() => setStep((step - 1) as Step)} />

      {step === 1 && (
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Name</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Inter-College Sports Meet" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Venue</span>
              <input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. Main Ground" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">City</span>
              <input value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Patna" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Starts</span>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm font-medium">Ends</span>
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </label>
          </div>
          <p className="text-xs text-muted">The city puts the meet under &ldquo;Near you&rdquo; for people in that city.</p>
        </section>
      )}

      {step === 2 && (
        <section className="space-y-3">
          <p className="text-sm text-muted">Tap each sport and format you want. You can add more later.</p>
          {ALL_SPORTS.map((key) => {
            // The rally sports choose between singles, doubles and team; the others are played
            // between teams and have one format, so they show one button rather than a lone choice.
            const formats = isRallySport(key) ? SPORTS[key].formats : (["team"] as MatchFormat[]);
            return (
              <div key={key} className={`sport-${key} card p-4`}>
                <p className="flex items-center gap-3 font-semibold">
                  <SportBadge sport={key} />
                  {SPORT_LABEL[key]}
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {key === "athletics" &&
                    SCHOOL_EVENTS.map((p) => {
                      const on = events.some((e) => e.athleticsPreset === p.key);
                      return (
                        <button
                          key={p.key}
                          type="button"
                          aria-pressed={on}
                          data-testid={`meet-athletics-${p.key}`}
                          onClick={() => toggleTrack(p.key, p.name)}
                          className={`min-h-9 rounded-full border px-3 text-sm ${on ? "opt-on font-semibold" : "border-border"}`}
                        >
                          {on && <Glyph name="check" className="mr-1 inline h-3.5 w-3.5" />}
                          {p.name}
                        </button>
                      );
                    })}
                  {key !== "athletics" && formats.map((f) => (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={has(key, f)}
                      data-testid={`meet-${key}-${f}`}
                      onClick={() => toggle(key, f)}
                      className={`min-h-9 rounded-full border px-3 text-sm ${has(key, f) ? "opt-on font-semibold" : "border-border"}`}
                    >
                      {has(key, f) && <Glyph name="check" className="mr-1 inline h-3.5 w-3.5" />}
                      {isRallySport(key) ? FORMAT_LABELS[f] : "Add this sport"}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}

          {events.length > 0 && (
            <div className="space-y-2">
              <h2 className="font-semibold">Your events ({events.length})</h2>
              {events.map((e) => (
                <div key={e.key} className="space-y-2 rounded-xl border border-border bg-surface p-3">
                  <div className="flex gap-2">
                    <input value={e.name} onChange={(ev) => update(e.key, { name: ev.target.value })} aria-label="Event name" />
                    <button
                      type="button"
                      aria-label={`Remove ${e.name}`}
                      onClick={() => setEvents(events.filter((x) => x.key !== e.key))}
                      className="shrink-0 rounded-lg border border-border px-3 text-danger"
                    >
                      <Glyph name="close" className="h-4 w-4" />
                    </button>
                  </div>
                  {e.sport !== "athletics" && <label className="block text-sm">
                    <span className="mb-1 block text-xs text-muted">Format</span>
                    <select value={e.template} onChange={(ev) => update(e.key, { template: ev.target.value })} aria-label={`${e.name} format`}>
                      {templatesFor(e.sport, e.format).map((t) => (
                        <option key={t.key} value={t.key}>
                          {t.label}: {t.who}
                        </option>
                      ))}
                    </select>
                  </label>}
                  <button
                    type="button"
                    onClick={() =>
                      setEvents([
                        ...events,
                        { ...e, key: crypto.randomUUID(), name: nextName(e.name, events.map((x) => x.name)), admins: [] },
                      ])
                    }
                    className="text-xs font-medium text-side-a"
                  >
                    + Another {SPORT_LABEL[e.sport].toLowerCase()} event (e.g. women&rsquo;s, under-17)
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {step === 3 && (
        <section className="space-y-3">
          <p className="text-sm text-muted">
            Optional. An admin runs one event like you do: approves its teams, sets up and schedules its fixtures, and can score. Leave it
            blank to run it yourself.
          </p>
          {events.map((e) => (
            <div key={e.key} className="space-y-2 rounded-2xl border border-border bg-surface p-4">
              <p className="font-semibold">
                <SportGlyph sport={e.sport} className="mr-1.5 inline h-5 w-5 align-[-4px] text-muted" />
                {e.name}
              </p>
              {e.admins.length > 0 ? (
                <ul className="flex flex-wrap gap-2">
                  {e.admins.map((a) => (
                    <li key={a} className="flex items-center gap-1.5 rounded-full bg-surface-2 py-1 pl-3 pr-1 text-sm">
                      <Glyph name={IDENTITY_ICON[identityKind(a)]} className="h-4 w-4" /> {a}
                      <button type="button" aria-label={`Remove ${a}`} onClick={() => update(e.key, { admins: e.admins.filter((x) => x !== a) })} className="px-2 text-muted">
                        <Glyph name="close" className="h-4 w-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-muted">No admin: you run this event.</p>
              )}
              <IdentityForm
                submitLabel="Add"
                onSubmit={(key) => {
                  if (key === user) return "You're the organiser already.";
                  if (e.admins.includes(key)) return "Already added.";
                  update(e.key, { admins: [...e.admins, key] });
                  return null;
                }}
              />
            </div>
          ))}
        </section>
      )}

      {step === 4 && (
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
          <label className="flex items-center gap-2 font-medium">
            <input type="checkbox" checked={open} onChange={(e) => setOpen(e.target.checked)} />
            Teams can register through a link
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Google Form link (optional)</span>
            <input type="url" value={formUrl} onChange={(e) => setFormUrl(e.target.value)} placeholder="https://forms.gle/…" />
            <span className="mt-1 block text-xs text-muted">
              Teams see this first and fill it in (player details, fees). Then they send their registration request here, and you
              approve it.
            </span>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Information for teams (optional)</span>
            <textarea rows={3} value={info} onChange={(e) => setInfo(e.target.value)} placeholder="e.g. Fee ₹500 per team, pay by UPI to … · Last date 5 Nov" />
          </label>
        </section>
      )}

      {error && <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      <ActionBar>
        {step < 4 ? (
          <button type="button" onClick={next} className="btn-grad w-full rounded-xl py-3 font-semibold">
            Next{step === 2 && events.length ? ` (${events.length} event${events.length === 1 ? "" : "s"})` : ""}
          </button>
        ) : (
          <button type="button" onClick={submit} className="btn-grad w-full rounded-xl py-3 font-semibold">
            Create sports meet
          </button>
        )}
      </ActionBar>
    </div>
  );
}
