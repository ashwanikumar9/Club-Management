"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { DEFAULT_COUNTRY, parseIdentity } from "@/lib/identity";
import { KABADDI_PRESETS, describeKabaddiRules } from "@/lib/kabaddi/rules";
import { createKabaddiMatch } from "@/lib/kabaddi/mutations";
import { ensureCards, saveKabaddiMatch, useUser } from "@/lib/store";

/**
 * Creating a kabaddi match.
 *
 * Teams rather than individual players, because kabaddi is seven a side and typing fourteen names
 * before a match starts is how a scorer decides to use paper instead. Names can be added on the
 * scorer screen once play is under way, which is when the organiser actually knows the line-up.
 */
/**
 * A squad pasted as text, one player per line.
 *
 * Typing fourteen names into separate fields on a phone before a match is how a scorer decides to
 * use paper. A leading number is read as a jersey, because that is how team sheets are written.
 */
export interface SquadRow {
  name: string;
  jersey?: string;
  /** Mobile or email, which is what links the player to their card. */
  contact?: string;
}

export function parseSquad(text: string): SquadRow[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      // A trailing mobile number or email is the player's contact, which is how every other sport
      // links a squad to player cards. Without it the player is scored but earns no card.
      const contactMatch = /[,\s]([\w.+-]+@[\w-]+\.[\w.-]+|\+?\d[\d\s-]{7,})$/.exec(line);
      // Normalised to international form here: cards store contacts that way and reject anything
      // else, so a number typed as "98765 43210" has to become "+919876543210" before it is used.
      const parsed = contactMatch ? parseIdentity(contactMatch[1], DEFAULT_COUNTRY, false) : null;
      const contact = parsed?.ok ? parsed.key : undefined;
      const rest = (contactMatch ? line.slice(0, contactMatch.index) : line).replace(/,\s*$/, "").trim();
      const jerseyMatch = /^(\d{1,3})[.)\s]+(.*)$/.exec(rest);
      return jerseyMatch
        ? { jersey: jerseyMatch[1], name: jerseyMatch[2].trim(), contact }
        : { name: rest, contact };
    })
    .filter((p) => p.name);
}

export function NewKabaddiForm() {
  const router = useRouter();
  const user = useUser();
  const [preset, setPreset] = useState(KABADDI_PRESETS[0]);
  const [a, setA] = useState("");
  const [b, setB] = useState("");
  const [venue, setVenue] = useState("");
  const [squadA, setSquadA] = useState("");
  const [squadB, setSquadB] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!user) {
    return (
      <p className="py-10 text-center text-muted">
        Sign in from the top right. You become the organiser of matches you create.
      </p>
    );
  }

  const create = async () => {
    setBusy(true);
    try {
      // Squad members with a contact get a player card, exactly as in the other sports, so their
      // Super 10s and High 5s land on a card rather than vanishing with the match.
      const withCards = async (rows: ReturnType<typeof parseSquad>) => {
        const carded = rows.filter((r) => r.contact);
        const linked = carded.length
          ? await ensureCards(
              carded.map((r) => ({ name: r.name, contact: r.contact!, jersey: r.jersey })),
              user,
              "kabaddi",
            )
          : [];
        let i = 0;
        return rows.map((r) => (r.contact ? { ...r, cardId: linked[i++]?.cardId } : r));
      };
      const playersA = await withCards(parseSquad(squadA));
      const playersB = await withCards(parseSquad(squadB));

      const match = createKabaddiMatch({
        title: "",
        venue,
        livestreamUrl: "",
        rules: preset.rules,
        sides: { A: { name: a, players: playersA }, B: { name: b, players: playersB } },
        organiser: user,
      });
      saveKabaddiMatch(match);
      router.push(`/kabaddi/${match.id}/score`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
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
        <label className="block text-sm font-semibold">Squads (optional)</label>
        <p className="text-xs text-muted">
          One player per line: <code>7 Pardeep 9876543210</code>. The number at the start is the jersey,
          the one at the end is the mobile, which links the player to their card. Without a mobile they
          can still be scored, but their Super 10s and High 5s stay with the match.
        </p>
        <textarea
          value={squadA}
          onChange={(e) => setSquadA(e.target.value)}
          rows={4}
          data-testid="squad-a"
          placeholder={`${a || "Team A"} squad`}
          className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm"
        />
        <textarea
          value={squadB}
          onChange={(e) => setSquadB(e.target.value)}
          rows={4}
          data-testid="squad-b"
          placeholder={`${b || "Team B"} squad`}
          className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm"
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
        onClick={() => void create()}
        disabled={busy}
        data-testid="create-kabaddi"
        className="btn-grad w-full rounded-xl py-3 font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Creating…" : "Create match & record the toss"}
      </button>
    </section>
  );
}
