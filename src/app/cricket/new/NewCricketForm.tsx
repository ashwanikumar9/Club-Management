"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { SquadDraftNumbers } from "@/components/players/SquadDraftNumbers";
import { parseSquad } from "@/lib/players/squad";
import { CricketRulesEditor } from "@/components/cricket/RulesEditor";
import { CRICKET_PRESETS } from "@/lib/cricket/rules";
import { createCricketMatch } from "@/lib/cricket/mutations";
import { ensureCards, saveCricketMatch, useUser } from "@/lib/store";

/**
 * Creating a cricket match.
 *
 * Squads pasted as a block, as in the other team sports. The batting order is the order of the
 * lines, which is how a team sheet is written anyway — the scorer still picks who is actually on
 * strike, so a line out of order costs nothing.
 *
 * The toss is not asked for here. It happens at the ground, minutes before the first ball, and
 * putting it on the create form would mean either guessing it or creating the match twice.
 */
export function NewCricketForm() {
  const router = useRouter();
  const user = useUser();
  const [rules, setRules] = useState(CRICKET_PRESETS[0].rules);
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
      const withCards = async (rows: ReturnType<typeof parseSquad>) => {
        const carded = rows.filter((r) => r.contact);
        const linked = carded.length
          ? await ensureCards(
              carded.map((r) => ({ name: r.name, contact: r.contact!, jersey: r.jersey })),
              user,
              "cricket",
            )
          : [];
        let i = 0;
        return rows.map((r) => ({
          ...r,
          cardId: r.contact ? linked[i++]?.cardId : undefined,
        }));
      };
      const playersA = await withCards(parseSquad(squadA));
      const playersB = await withCards(parseSquad(squadB));

      const match = createCricketMatch({
        title: "",
        venue,
        livestreamUrl: "",
        rules,
        sides: { A: { name: a, players: playersA }, B: { name: b, players: playersB } },
        organiser: user,
      });
      saveCricketMatch(match);
      router.push(`/cricket/${match.id}/score`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4">
      <h1 className="text-xl font-bold tracking-tight">🏏 New cricket match</h1>

      <div className="space-y-2">
        <label className="block text-sm font-semibold">Teams</label>
        <input
          value={a}
          onChange={(e) => setA(e.target.value)}
          placeholder="Home team"
          data-testid="team-a"
          className="w-full rounded-xl border border-border bg-surface px-4 py-3"
        />
        <input
          value={b}
          onChange={(e) => setB(e.target.value)}
          placeholder="Away team"
          data-testid="team-b"
          className="w-full rounded-xl border border-border bg-surface px-4 py-3"
        />
        <input
          value={venue}
          onChange={(e) => setVenue(e.target.value)}
          placeholder="Ground (optional)"
          className="w-full rounded-xl border border-border bg-surface px-4 py-3"
        />
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-semibold">Squads (optional)</label>
        <p className="text-xs text-muted">
          One player per line: <code>7 Dhoni 9876543210</code>. The number at the start is the shirt,
          the one at the end is the mobile, which links the player to their card. The order is the
          batting order, and you can change who is on strike at any time.
        </p>
        <textarea
          value={squadA}
          onChange={(e) => setSquadA(e.target.value)}
          rows={5}
          data-testid="squad-a"
          placeholder={`${a || "Home"} squad`}
          className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm"
        />
        <SquadDraftNumbers text={squadA} onChange={setSquadA} side="a" label={a || "Home"} testid="squad-a-numbers" />
        <textarea
          value={squadB}
          onChange={(e) => setSquadB(e.target.value)}
          rows={5}
          data-testid="squad-b"
          placeholder={`${b || "Away"} squad`}
          className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-sm"
        />
        <SquadDraftNumbers text={squadB} onChange={setSquadB} side="b" label={b || "Away"} testid="squad-b-numbers" />
      </div>

      <div className="space-y-2">
        <label className="block text-sm font-semibold">Format</label>
        <CricketRulesEditor rules={rules} onChange={setRules} />
      </div>

      {error && <p className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>}

      <button
        type="button"
        onClick={() => void create()}
        disabled={busy}
        data-testid="create-cricket"
        className="btn-grad w-full rounded-xl py-3 font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Creating…" : "Create match & record the toss"}
      </button>
    </section>
  );
}
