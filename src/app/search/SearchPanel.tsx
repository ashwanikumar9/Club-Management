"use client";

import { SportGlyph } from "@/components/SportGlyph";
import { Glyph, type GlyphName } from "@/components/Glyph";
import Link from "next/link";
import { useMemo, useState } from "react";
import { search, type ResultKind } from "@/lib/search/search";
import { ALL_SPORTS, SPORT_LABEL, type AnySport } from "@/lib/sports";
import { useAthleticsEvents, useCricketMatches,
  useFootballMatches, useKabaddiMatches, useKhoKhoMatches, useMatches, useMeets, usePlayers, useTeams, useTournaments } from "@/lib/store";

/**
 * One box for "when does Riya play next".
 *
 * Searching happens as the person types, over data already loaded for the rest of the app, so there
 * is no request per keystroke and no spinner. The filters are chips rather than a dropdown because
 * at an event this is used one-handed, standing up.
 */
const KINDS: { key: ResultKind | null; label: string }[] = [
  { key: null, label: "Everything" },
  { key: "match", label: "Matches" },
  { key: "player", label: "Players" },
  { key: "team", label: "Teams" },
  { key: "tournament", label: "Tournaments" },
  { key: "meet", label: "Meets" },
];

const ICON: Record<ResultKind, GlyphName> = { match: "target", player: "card", team: "people", tournament: "trophy", meet: "medal" };

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${
        active ? "opt-on" : "border-border bg-surface text-muted"
      }`}
    >
      {children}
    </button>
  );
}

export function SearchPanel() {
  const [text, setText] = useState("");
  const [kind, setKind] = useState<ResultKind | null>(null);
  const [sport, setSport] = useState<AnySport | null>(null);

  const matches = useMatches();
  const tournaments = useTournaments();
  const meets = useMeets();
  const teams = useTeams();
  const players = usePlayers();
  const kabaddi = useKabaddiMatches();
  const khokho = useKhoKhoMatches();
  const football = useFootballMatches();
  const cricket = useCricketMatches();
  const athletics = useAthleticsEvents();

  const results = useMemo(
    () =>
      search(
        {
          matches: Object.values(matches ?? {}),
          kabaddi: Object.values(kabaddi ?? {}),
          khokho: Object.values(khokho ?? {}),
          football: Object.values(football ?? {}),
          cricket: Object.values(cricket ?? {}),
          athletics: Object.values(athletics ?? {}),
          tournaments: Object.values(tournaments ?? {}),
          meets: Object.values(meets ?? {}),
          teams: Object.values(teams ?? {}),
          players: Object.values(players ?? {}),
        },
        { text, kind, sport },
      ),
    [matches, kabaddi, khokho, football, cricket, athletics, tournaments, meets, teams, players, text, kind, sport],
  );

  const searching = text.trim().length > 0 || kind !== null || sport !== null;

  return (
    <section className="space-y-3">
      <h1 className="text-xl font-bold tracking-tight">Search</h1>

      <input
        type="search"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Player, team, tournament or match"
        aria-label="Search"
        data-testid="search-input"
        className="w-full rounded-xl border border-border bg-surface px-4 py-3 text-base"
      />

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {KINDS.map((k) => (
          <Chip key={k.label} active={kind === k.key} onClick={() => setKind(k.key)}>
            {k.label}
          </Chip>
        ))}
      </div>

      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        <Chip active={sport === null} onClick={() => setSport(null)}>
          All sports
        </Chip>
        {/* From the app's own list: written out by hand here, it had stopped at six sports of eight. */}
        {ALL_SPORTS.map((s) => (
          <Chip key={s} active={sport === s} onClick={() => setSport(s)}>
            <SportGlyph sport={s} className="h-4 w-4" />
            {SPORT_LABEL[s]}
          </Chip>
        ))}
      </div>

      {!searching ? (
        <p className="py-8 text-center text-sm text-muted">
          Type a name, or pick a filter to browse. Live matches come first.
        </p>
      ) : results.length === 0 ? (
        <p data-testid="search-empty" className="py-8 text-center text-sm text-muted">
          Nothing found. Check the spelling, or widen the filters.
        </p>
      ) : (
        <ul data-testid="search-results" className="space-y-2">
          {results.map((r) => (
            <li key={`${r.kind}-${r.id}`}>
              <Link
                href={r.href}
                className="flex items-center gap-3 rounded-xl border border-border bg-surface p-3 active:bg-surface-2"
              >
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-surface-2 text-muted">
                  {r.sport ? <SportGlyph sport={r.sport} className="h-5 w-5" /> : <Glyph name={ICON[r.kind]} className="h-5 w-5" />}
                </span>
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{r.title}</span>
                  <span className="block truncate text-xs text-muted">{r.subtitle}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
