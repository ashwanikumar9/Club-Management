"use client";

import { EmailReportButton } from "@/components/Reports";
import Link from "next/link";
import { use, useState } from "react";
import { EditCard } from "@/components/cards/EditCard";
import { PlayerCardView } from "@/components/cards/PlayerCardView";
import { ScoreCard } from "@/components/cards/ScoreCard";
import { canEditCard, ownsCard } from "@/lib/players/cards";
import { playerStats, type Appearance } from "@/lib/players/stats";

import { AthleticsCareerCard } from "@/components/cards/AthleticsCareerCard";
import { athleticsCareer } from "@/lib/athletics/career";
import { CricketCard } from "@/components/cards/CricketCard";
import { cricketCareer } from "@/lib/ledger/cricket-career";
import { projectCricketMatch } from "@/lib/ledger/cricket-projection";
import { useMatches, usePlayer, usePlayerContacts, useAthleticsEvents, useCricketMatches, useFootballMatches, useKabaddiMatches, useKhoKhoMatches, useTies, useTournaments, useUser } from "@/lib/store";
import { KabaddiCard } from "@/components/cards/KabaddiCard";
import { KhoKhoCard } from "@/components/cards/KhoKhoCard";
import { FootballCard } from "@/components/cards/FootballCard";
import { RecordTable } from "@/components/cards/RecordTable";
import { effectiveLevel } from "@/lib/integrity/levels";
import { ORGANISER_VERIFICATIONS } from "@/lib/integrity/verified";
import { projectMatch } from "@/lib/ledger/projection";
import { projectKabaddiMatch } from "@/lib/ledger/kabaddi-projection";
import { projectKhoKhoMatch } from "@/lib/ledger/khokho-projection";
import { projectFootballMatch } from "@/lib/ledger/football-projection";
import { kabaddiCareer } from "@/lib/ledger/kabaddi-career";
import { khoKhoCareer } from "@/lib/ledger/khokho-career";
import { footballCareer } from "@/lib/ledger/football-career";
import { playerRecord } from "@/lib/ledger/record";
import { SPORT_LABEL } from "@/lib/sports";

const MEDAL = { 1: "🥇 Champion", 2: "🥈 Runner-up", 3: "🥉 Third" } as const;

export function PlayerProfile({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const card = usePlayer(id);
  const matches = useMatches();
  const ties = useTies();
  const tournaments = useTournaments();
  const kabaddiMatches = useKabaddiMatches();
  const khoKhoMatches = useKhoKhoMatches();
  const footballMatches = useFootballMatches();
  const cricketMatches = useCricketMatches();
  const athleticsEvents = useAthleticsEvents();
  const contacts = usePlayerContacts();
  const user = useUser();
  const [editing, setEditing] = useState(false);

  if (card === undefined || !matches || !ties || !tournaments) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (card === null)
    return (
      <div className="py-10 text-center">
        <p className="text-muted">This player card does not exist.</p>
        <Link href="/players" className="mt-3 inline-block font-medium text-side-a underline">
          All players
        </Link>
      </div>
    );

  const stats = playerStats(card.id, { matches, ties }, Object.values(tournaments));

  // The level-split record comes from the same projection the export and the read model use, so the
  // card, the API and any future dashboard can never disagree about a player's numbers.
  const byId = Object.fromEntries(Object.values(tournaments).map((t) => [t.id, t]));
  const safely = <T,>(items: T[], project: (item: T) => ReturnType<typeof projectMatch>) =>
    items.flatMap((item) => {
      try {
        return [project(item)];
      } catch {
        // A document the projection cannot read must not take the whole card down.
        return [];
      }
    });

  // Kabaddi projects into the same rows, so the record below needs no knowledge that it exists.
  const projected = [
    ...safely(Object.values(matches).filter((m) => m.status === "closed"), projectMatch),
    ...safely(Object.values(kabaddiMatches ?? {}).filter((m) => m.status === "closed"), projectKabaddiMatch),
    ...safely(Object.values(khoKhoMatches ?? {}).filter((m) => m.status === "closed"), projectKhoKhoMatch),
    ...safely(Object.values(footballMatches ?? {}).filter((m) => m.status === "closed"), projectFootballMatch),
    ...safely(Object.values(cricketMatches ?? {}).filter((m) => m.status === "closed"), projectCricketMatch),
  ];
  const record = playerRecord(projected, card.id, (rows) => {
    const tournament = rows.match.tournamentId ? byId[rows.match.tournamentId] : undefined;
    return effectiveLevel(
      tournament ? { organiser: tournament.organiser, claimedLevel: tournament.level } : null,
      ORGANISER_VERIFICATIONS,
      rows.match.closedAt ?? undefined,
    );
  });
  // The "All" row of the level record covers every sport, so the header and the table agree.
  const all = record.byLevel.at(-1);
  const overall = all ? { played: all.played, won: all.won, form: all.form } : undefined;

  const editable = canEditCard(card, contacts, user);
  const mine = ownsCard(card, contacts, user);

  return (
    <div className="space-y-5 pb-10">
      <Link href="/players" className="text-sm font-medium text-side-a">
        ← Players
      </Link>
      <PlayerCardView card={card} stats={stats} mine={mine} overall={overall} />
      {editable && (
        <button type="button" onClick={() => setEditing(true)} className="w-full rounded-xl border border-border py-2.5 text-sm font-semibold">
          {mine ? "Edit my profile" : "Edit card"}
        </button>
      )}

      {mine && <EmailReportButton kind="player" id={card.id} label="Email me my performance report" />}

      <RecordTable rows={record.byLevel} caption="Record by level" kind="level" />
      <KabaddiCard career={kabaddiCareer(projected, card.id)} />
      <KhoKhoCard career={khoKhoCareer(projected, card.id)} />
      <FootballCard career={footballCareer(projected, card.id)} />
      <CricketCard career={cricketCareer(projected, card.id)} />
      {/* Athletics comes from its own documents, not the two-sided ledger: see athletics/career.ts. */}
      <AthleticsCareerCard career={athleticsCareer(Object.values(athleticsEvents ?? {}), card.id)} />
      {record.bySport.length > 1 && <RecordTable rows={record.bySport} caption="Record by sport" kind="sport" />}

      <Matches title="Playing now" list={stats.live} />
      <Matches title="Upcoming" list={stats.upcoming} />

      {stats.bySport.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">By sport</h2>
          <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
            <table className="tabular w-full text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="py-2 pl-4 text-left font-medium">Sport</th>
                  <th className="font-medium">P</th>
                  <th className="font-medium">W–L</th>
                  <th className="font-medium">Games</th>
                  <th className="pr-4 text-right font-medium">Points</th>
                </tr>
              </thead>
              <tbody>
                {stats.bySport.map((s) => (
                  <tr key={s.sport} className="border-t border-border">
                    <td className="py-2 pl-4 font-medium">{SPORT_LABEL[s.sport]}</td>
                    <td className="text-center">{s.played}</td>
                    <td className="text-center">
                      {s.won}–{s.lost}
                    </td>
                    <td className="text-center">
                      {s.gamesWon}–{s.gamesLost}
                    </td>
                    <td className="pr-4 text-right">
                      {s.pointsWon}–{s.pointsLost}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {stats.medals.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Medals</h2>
          <ul className="space-y-2">
            {stats.medals.map((m) => (
              <li key={m.tournament.id}>
                <Link href={`/tournaments/${m.tournament.id}`} className="flex items-center justify-between rounded-xl border border-border bg-surface px-4 py-3">
                  <span className="font-medium">{m.tournament.name}</span>
                  <span className="text-sm">{MEDAL[m.place]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {stats.topShots.length > 0 && (
        <section>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">Winning shots</h2>
          <ul className="flex flex-wrap gap-2">
            {stats.topShots.map((s) => (
              <li key={s.label} className="rounded-full bg-surface-2 px-3 py-1 text-sm">
                {s.label} <span className="font-semibold">×{s.count}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {stats.teams.length > 0 && <p className="text-sm text-muted">Teams and pairs: {stats.teams.join(", ")}</p>}

      <Matches title="Results" list={stats.results} />
      {stats.results.length + stats.upcoming.length + stats.live.length === 0 && (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted">
          No matches yet. Pick this card when adding {card.name} to a match, tie or tournament.
        </p>
      )}

      {editing && <EditCard card={card} mine={mine} onClose={() => setEditing(false)} />}
    </div>
  );
}

function Matches({ title, list }: { title: string; list: Appearance[] }) {
  if (list.length === 0) return null;
  return (
    <section>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{title}</h2>
      <ul className="space-y-2">
        {list.map((a) => (
          <li key={a.match.id}>
            <ScoreCard match={a.match} highlight={a.side} />
          </li>
        ))}
      </ul>
    </section>
  );
}
