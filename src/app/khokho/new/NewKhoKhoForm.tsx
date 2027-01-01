"use client";

import { SportHeading } from "@/components/SportGlyph";
import { ErrorNote } from "@/components/Bits";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SquadDraftNumbers } from "@/components/players/SquadDraftNumbers";
import { parseSquad } from "@/lib/players/squad";
import { KhoKhoRulesEditor } from "@/components/khokho/RulesEditor";
import { KHO_KHO_PRESETS } from "@/lib/khokho/rules";
import { createKhoKhoMatch } from "@/lib/khokho/mutations";
import { ensureCards, saveKhoKhoMatch, useUser } from "@/lib/store";

/**
 * Creating a kho-kho match.
 *
 * Teams rather than individual players, and squads pasted as a block, for the same reason as every
 * other team sport here: nine a side means eighteen names, and nobody types eighteen names into
 * separate fields on a phone minutes before a whistle. Names can be added on the scorer screen once
 * play is under way, which is when the organiser actually knows the line-up.
 */
export function NewKhoKhoForm() {
  const router = useRouter();
  const user = useUser();
  const [rules, setRules] = useState(KHO_KHO_PRESETS[0].rules);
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
      // dives and Dream Runs land on a card rather than vanishing with the match.
      const withCards = async (rows: ReturnType<typeof parseSquad>) => {
        const carded = rows.filter((r) => r.contact);
        const linked = carded.length
          ? await ensureCards(
              carded.map((r) => ({ name: r.name, contact: r.contact!, jersey: r.jersey })),
              user,
              "kho_kho",
            )
          : [];
        let i = 0;
        return rows.map((r) => (r.contact ? { ...r, cardId: linked[i++]?.cardId } : r));
      };
      const playersA = await withCards(parseSquad(squadA));
      const playersB = await withCards(parseSquad(squadB));

      const match = createKhoKhoMatch({
        title: "",
        venue,
        livestreamUrl: "",
        rules,
        sides: { A: { name: a, players: playersA }, B: { name: b, players: playersB } },
        organiser: user,
      });
      saveKhoKhoMatch(match);
      router.push(`/khokho/${match.id}/score`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4">
      <SportHeading sport="kho_kho">New kho-kho match</SportHeading>

      <div className="space-y-2">
        <label className="block text-sm font-semibold">Teams</label>
        <input
          value={a}
          onChange={(e) => setA(e.target.value)}
          placeholder="One team, e.g. Maharashtra"
          data-testid="team-a"
          className="w-full rounded-xl border border-border bg-surface px-4 py-3"
        />
        <input
          value={b}
          onChange={(e) => setB(e.target.value)}
          placeholder="Other team"
          data-testid="team-b"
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
          One player per line: <code>7 Ramji 9876543210</code>. The number at the start is the jersey,
          the one at the end is the mobile, which links the player to their card. Without a mobile they
          can still be scored, but their outs and dives stay with the match.
        </p>
        <textarea
          value={squadA}
          onChange={(e) => setSquadA(e.target.value)}
          rows={4}
          data-testid="squad-a"
          placeholder={`${a || "Team A"} squad`}
          className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm"
        />

        <SquadDraftNumbers text={squadA} onChange={setSquadA} side="a" label={a || "Home"} testid="squad-a-numbers" />
        <textarea
          value={squadB}
          onChange={(e) => setSquadB(e.target.value)}
          rows={4}
          data-testid="squad-b"
          placeholder={`${b || "Team B"} squad`}
          className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm"
        />

        <SquadDraftNumbers text={squadB} onChange={setSquadB} side="b" label={b || "Away"} testid="squad-b-numbers" />
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-semibold">Format</label>
        <KhoKhoRulesEditor rules={rules} onChange={setRules} />
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <button
        type="button"
        onClick={() => void create()}
        disabled={busy}
        data-testid="create-khokho"
        className="btn-grad w-full rounded-xl py-3 font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Creating…" : "Create match & record the toss"}
      </button>
    </section>
  );
}
