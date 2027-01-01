"use client";

import { SportHeading } from "@/components/SportGlyph";
import { ErrorNote } from "@/components/Bits";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { SquadDraftNumbers } from "@/components/players/SquadDraftNumbers";
import { parseSquad } from "@/lib/players/squad";
import { FootballRulesEditor } from "@/components/football/RulesEditor";
import { FOOTBALL_PRESETS } from "@/lib/football/rules";
import { createFootballMatch } from "@/lib/football/mutations";
import { ensureCards, saveFootballMatch, useUser } from "@/lib/store";

/**
 * Creating a football match.
 *
 * Squads pasted as a block, like the other team sports: eleven a side means twenty-two names and
 * nobody types twenty-two names into separate fields before a kick-off.
 *
 * The first eleven lines of each squad are taken as the starting eleven, which is how a team sheet is
 * written anyway, and the scorer can substitute from there. Marking a goalkeeper is optional and only
 * affects whether a clean sheet can be credited.
 */
export function NewFootballForm() {
  const router = useRouter();
  const user = useUser();
  const [rules, setRules] = useState(FOOTBALL_PRESETS[0].rules);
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
              "football",
            )
          : [];
        let i = 0;
        return rows.map((r, index) => ({
          ...r,
          cardId: r.contact ? linked[i++]?.cardId : undefined,
          // The team sheet's order is the line-up: the first eleven start.
          starting: index < rules.playersPerSide,
          // The first name is taken as the goalkeeper, which is how team sheets are written. It only
          // decides whether a clean sheet can be credited, so a wrong guess costs nothing else.
          keeper: index === 0,
        }));
      };
      const playersA = await withCards(parseSquad(squadA));
      const playersB = await withCards(parseSquad(squadB));

      const match = createFootballMatch({
        title: "",
        venue,
        livestreamUrl: "",
        rules,
        sides: { A: { name: a, players: playersA }, B: { name: b, players: playersB } },
        organiser: user,
      });
      saveFootballMatch(match);
      router.push(`/football/${match.id}/score`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4">
      <SportHeading sport="football">New football match</SportHeading>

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
          One player per line: <code>1 Gurpreet 9876543210</code>. The number at the start is the
          shirt, the one at the end is the mobile, which links the player to their card. The first{" "}
          {rules.playersPerSide} lines are the starting eleven and the first is taken as the keeper.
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
        <FootballRulesEditor rules={rules} onChange={setRules} />
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      <button
        type="button"
        onClick={() => void create()}
        disabled={busy}
        data-testid="create-football"
        className="btn-grad w-full rounded-xl py-3 font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Creating…" : "Create match & record the toss"}
      </button>
    </section>
  );
}
