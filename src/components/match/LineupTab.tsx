"use client";

/**
 * The Lineups tab: who is on, who is off, who never came on.
 *
 * Sofascore draws a pitch; on a phone, in a hall, a list of shirts reads faster and does not need
 * to know a formation nobody recorded. Grouped the way a team sheet is: those who started, those
 * who came on, those who did not play.
 */
import { Shirt } from "@/components/players/JerseyPicker";
import { TabEmpty, TabSection } from "./MatchTabs";

export interface LineupPlayer {
  id: string;
  name: string;
  jersey?: string;
  /** "Captain", "Keeper", "Sent off", "On 62'" — whatever is true of them right now. */
  note?: string;
  /** Dims them: off the field, sent off, or never used. */
  out?: boolean;
}

export interface LineupGroup {
  title: string;
  hint?: string;
  players: LineupPlayer[];
}

function Players({ players, side }: { players: LineupPlayer[]; side: "a" | "b" }) {
  return (
    <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
      {players.map((p) => (
        <li key={p.id} className={`flex items-center gap-2.5 px-3 py-2 ${p.out ? "opacity-55" : ""}`} data-testid={`lineup-${p.id}`}>
          <span className="shrink-0 scale-90">
            <Shirt label={p.jersey || "—"} side={side} />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{p.name}</span>
            {p.note && <span className="block text-xs text-muted">{p.note}</span>}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function LineupTab({
  sides,
  emptyHint,
}: {
  sides: { key: "A" | "B"; name: string; groups: LineupGroup[] }[];
  emptyHint: string;
}) {
  const anyone = sides.some((s) => s.groups.some((g) => g.players.length > 0));
  if (!anyone) return <TabEmpty>{emptyHint}</TabEmpty>;

  return (
    <div className="space-y-5" data-testid="lineup-tab">
      {sides.map((s) => (
        <section key={s.key} data-testid={`lineup-side-${s.key}`}>
          <h3 className={`text-sm font-bold ${s.key === "A" ? "text-side-a" : "text-side-b"}`}>{s.name}</h3>
          {s.groups.every((g) => g.players.length === 0) ? (
            <p className="mt-1.5 rounded-xl border border-border bg-surface p-3 text-sm text-muted">
              No players were named for this side.
            </p>
          ) : (
            s.groups
              .filter((g) => g.players.length > 0)
              .map((g) => (
                <TabSection key={g.title} title={g.title} hint={g.hint}>
                  <Players players={g.players} side={s.key === "A" ? "a" : "b"} />
                </TabSection>
              ))
          )}
        </section>
      ))}
    </div>
  );
}
