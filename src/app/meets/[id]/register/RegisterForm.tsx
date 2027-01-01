"use client";

import { SportBadge } from "@/components/SportGlyph";
import { Glyph } from "@/components/Glyph";
import { BackLabel } from "@/components/Bits";

import Link from "next/link";
import { use, useState } from "react";
import { cardPlayer, checkPlayers, emptyPlayer, PlayerInput, resolvePlayers, type PlayerDraft } from "@/components/PlayerInput";
import { TeamPicker } from "@/components/TeamBits";
import { useMe } from "@/lib/directory";
import { formFor } from "@/lib/meet/meet";
import { createRegistration } from "@/lib/meet/registration";
import type { Meet, MeetEvent, Registration } from "@/lib/meet/types";
import { MutationError } from "@/lib/rally/mutations";
import { sendRegistration, updateTeam, useMeet, useRegistrations, useUser } from "@/lib/store";
import { addMembers, canManageTeam, type Team } from "@/lib/teams/teams";

export function RegisterForm({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const meet = useMeet(id);
  if (meet === undefined) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (meet === null) return <p className="py-10 text-center text-muted">This sports meet does not exist.</p>;
  return <Form meet={meet} />;
}

const START_ROWS = { singles: 1, doubles: 2, team: 6 } as const;

function Form({ meet }: { meet: Meet }) {
  const user = useUser();
  const mine = useMe()?.contact ?? "";
  const existing = useRegistrations();
  const [event, setEvent] = useState<MeetEvent | null>(meet.events.length === 1 ? meet.events[0] : null);
  const [formDone, setFormDone] = useState(false);
  const [teamName, setTeamName] = useState("");
  const [rows, setRows] = useState<PlayerDraft[]>(Array.from({ length: event ? START_ROWS[event.format] : 1 }, emptyPlayer));
  const [team, setTeam] = useState<Team | null>(null);
  const [typedContact, setContact] = useState<string | null>(null);
  const contact = typedContact ?? mine;
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Registration | null>(null);
  const [busy, setBusy] = useState(false);

  const back = (
    <Link href={`/meets/${meet.id}`} className="text-sm font-medium text-side-a">
      <BackLabel>{meet.name}</BackLabel>
    </Link>
  );

  if (!meet.registration.open) {
    return (
      <div className="space-y-3 py-4">
        {back}
        <p className="rounded-2xl border border-border bg-surface p-4">Registration for {meet.name} is closed.</p>
      </div>
    );
  }
  if (!user) {
    return (
      <div className="space-y-3 py-4">
        {back}
        <h1 className="text-xl font-bold">Register a team</h1>
        <p className="rounded-2xl border border-border bg-surface p-4 text-sm">
          Sign in (top right) with your mobile number first. You&rsquo;ll see your request&rsquo;s status here.
        </p>
      </div>
    );
  }
  if (sent) {
    return (
      <div className="space-y-4 py-4">
        {back}
        <div className="card p-5 text-center">
          <Glyph name="mail" className="mx-auto h-10 w-10 text-accent" />
          <p className="mt-1 text-lg font-bold">Request sent</p>
          <p className="mt-1 text-sm">
            {sent.teamName} for {event?.name}. The organiser has been notified; you&rsquo;ll see &ldquo;Approved&rdquo; on the meet page once
            they accept it.
          </p>
        </div>
        <Link href={`/meets/${meet.id}`} className="btn-grad block rounded-xl py-3 text-center font-semibold">
          See the meet
        </Link>
      </div>
    );
  }

  function choose(e: MeetEvent) {
    setEvent(e);
    setFormDone(false);
    setRows(Array.from({ length: START_ROWS[e.format] }, emptyPlayer));
    setTeam(null);
    setError(null);
  }

  async function submit() {
    if (!event || busy) return;
    const drafts = rows.map((draft, i) => ({ draft, label: `player ${i + 1}` }));
    const checked = checkPlayers(drafts);
    if ("error" in checked) return setError(checked.error);
    const input = { eventId: event.id, captain: user!, teamName, teamId: team?.id, contact, note, formDone };
    try {
      // Checks everything else before any player card is made.
      createRegistration(meet, { ...input, players: checked.rows }, existing);
    } catch (e) {
      if (e instanceof MutationError) return setError(e.message);
      throw e;
    }
    setBusy(true);
    const resolved = await resolvePlayers(drafts, user!, event.sport);
    if ("error" in resolved) {
      setBusy(false);
      return setError(resolved.error);
    }
    const reg = createRegistration(meet, { ...input, players: resolved.players }, existing);
    // Players added here also join the saved team, when the captain runs it.
    if (team && canManageTeam(team, user)) updateTeam(team.id, (t) => addMembers(t, user!, resolved.players));
    const err = await sendRegistration(reg);
    setBusy(false);
    if (err) setError(err);
    else setSent(reg);
  }

  // A team enters a tournament. Athletes are put on a start list by the organiser, one by one.
  const entered = meet.events.filter((e) => e.sport !== "athletics");
  const form = event && formFor(meet, event);
  return (
    <div className="space-y-5 pb-10">
      {back}
      <h1 className="text-xl font-bold">Register a team</h1>
      {meet.registration.info && <p className="whitespace-pre-wrap rounded-2xl bg-surface-2 p-4 text-sm">{meet.registration.info}</p>}

      <section className="space-y-2">
        <h2 className="font-semibold">1. Which event?</h2>
        <div className="grid gap-2">
          {entered.map((e) => (
            <button
              key={e.id}
              type="button"
              aria-pressed={event?.id === e.id}
              onClick={() => choose(e)}
              className={`sport-${e.sport} sport-pick flex items-center gap-3 rounded-xl p-3 text-left`}
            >
              <SportBadge sport={e.sport} />
              <span className="font-medium">{e.name}</span>
            </button>
          ))}
        </div>
        {entered.length < meet.events.length && (
          <p className="text-xs text-muted">
            {entered.length === 0 ? "This meet is athletics only. " : "For athletics, "}
            {entered.length === 0 ? "Give" : "give"} your athletes&rsquo; names and events to the organiser, who puts them on the start lists.
          </p>
        )}
      </section>

      {event && form && (
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
          <h2 className="font-semibold">2. Fill in the organiser&rsquo;s form</h2>
          <p className="text-sm text-muted">Player details and fees go here. It opens in a new tab; come back when you&rsquo;ve submitted it.</p>
          <a href={form} target="_blank" rel="noopener noreferrer" className="block rounded-xl bg-side-a-fill py-3 text-center font-semibold text-white">
            Open the form
          </a>
          <label className="flex items-center gap-2 text-sm font-medium">
            <input type="checkbox" checked={formDone} onChange={(e) => setFormDone(e.target.checked)} />
            I have filled in and submitted the form
          </label>
        </section>
      )}

      {event && (!form || formDone) && (
        <section className="space-y-3 rounded-2xl border border-border bg-surface p-4">
          <h2 className="font-semibold">{form ? "3" : "2"}. Your {event.format === "singles" ? "entry" : event.format === "doubles" ? "pair" : "team"}</h2>
          {event.format === "team" && (
            <TeamPicker
              sport={event.sport}
              label={team ? `Team: ${team.name} (change)` : "Pick your team, or create it"}
              onPick={(t) => {
                setTeam(t);
                setTeamName(t.name);
                if (t.players.length) setRows(t.players.map(cardPlayer));
              }}
            />
          )}
          {event.format !== "singles" && (
            <label className="block">
              <span className="mb-1 block text-sm font-medium">{event.format === "doubles" ? "Pair name (optional)" : "Team name"}</span>
              <input
                value={teamName}
                onChange={(e) => {
                  setTeamName(e.target.value);
                  setTeam(null);
                }}
                placeholder={event.format === "doubles" ? "e.g. Meera / Karan" : "e.g. Smashers BC"}
              />
            </label>
          )}
          <div className="space-y-2">
            <span className="block text-sm font-medium">{event.format === "singles" ? "Player" : "Players"}</span>
            {rows.map((r, i) => (
              <PlayerInput key={i} value={r} onChange={(next) => setRows(rows.map((x, j) => (j === i ? next : x)))} label={`Player ${i + 1}`} sport={event.sport} />
            ))}
            {event.format === "team" && (
              <button type="button" onClick={() => setRows([...rows, emptyPlayer()])} className="text-sm font-medium text-side-a">
                + Add player
              </button>
            )}
          </div>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">How the organiser can reach you</span>
            <input value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Your number, or the coach's" />
            <span className="mt-1 block text-xs text-muted">Only the organiser and this event&rsquo;s admins see this.</span>
          </label>
          <label className="block">
            <span className="mb-1 block text-sm font-medium">Message to the organiser (optional)</span>
            <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Fee paid by UPI, ref 1234" />
          </label>
          {error && <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
          <button type="button" disabled={busy} onClick={() => void submit()} className="btn-grad w-full rounded-xl py-3 font-semibold disabled:opacity-50">
            {busy ? "Sending…" : "Send registration request"}
          </button>
        </section>
      )}
    </div>
  );
}
