"use client";

import Link from "next/link";
import { useState } from "react";
import { EditCard } from "@/components/cards/EditCard";
import { ReportsPanel } from "@/components/Reports";
import { PlayerCardView } from "@/components/cards/PlayerCardView";
import { useMe } from "@/lib/directory";
import { identityKind } from "@/lib/identity";
import { myCards, type PlayerCard } from "@/lib/players/cards";
import { overallRecord, projectClosed } from "@/lib/players/overall";
import { playerStats } from "@/lib/players/stats";
import { usePlayerContacts, usePlayers, useTournamentData, useTournaments, useUser } from "@/lib/store";

/** The signed-in person's own card(s), reachable from the header at all times. */
export function MyCard() {
  const user = useUser();
  const contact = useMe()?.contact ?? null;
  const cards = usePlayers();
  const contacts = usePlayerContacts();
  const data = useTournamentData();
  const tournaments = useTournaments();
  const [editing, setEditing] = useState<PlayerCard | null>(null);

  if (!user) {
    return (
      <div className="space-y-2 py-6 text-center">
        <h1 className="text-xl font-bold">My player card</h1>
        <p className="text-muted">Sign in (top right) with your mobile number or email to see your card.</p>
      </div>
    );
  }
  if (!cards || !data || !tournaments) return <p className="py-10 text-center text-muted">Loading…</p>;
  const rows = projectClosed(data);
  const mine = myCards(Object.values(cards), contacts, user);

  return (
    <div className="space-y-4 pb-10">
      <h1 className="text-xl font-bold">My player card</h1>
      {mine.map((c) => (
        <div key={c.id} className="space-y-2">
          <PlayerCardView card={c} stats={playerStats(c.id, data, Object.values(tournaments))} overall={overallRecord(rows, c.id)} href={`/players/${c.id}`} mine />
          <button type="button" onClick={() => setEditing(c)} className="w-full rounded-xl border border-border py-2.5 text-sm font-semibold">
            Edit my profile: name, age, playing style
          </button>
        </div>
      ))}
      {contact && <ReportsPanel cards={mine.map((c) => ({ id: c.id, name: c.name }))} />}
      {editing && <EditCard card={cards[editing.id] ?? editing} mine onClose={() => setEditing(null)} />}
      {mine.length === 0 && (
        <div className="space-y-3 rounded-2xl border border-dashed border-border p-6 text-center">
          {contact ? (
            <>
              <p className="font-medium">No card linked to {contact} yet</p>
              <p className="text-sm text-muted">
                If an organiser already made a card for you with this {identityKind(contact) === "email" ? "email" : "number"}, it appears here
                automatically. Otherwise create your own.
              </p>
              <Link href="/players/new" className="btn-grad inline-block rounded-lg px-4 py-2 text-sm font-semibold">
                Create my card
              </Link>
            </>
          ) : (
            <p className="text-sm text-muted">Player cards belong to a mobile number or email. Sign in with one of those to have your own card.</p>
          )}
        </div>
      )}
    </div>
  );
}
