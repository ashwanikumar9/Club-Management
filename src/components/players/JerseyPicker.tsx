"use client";

/**
 * Picking a player by their shirt.
 *
 * A scorer at a ground does not know the squad list — they know what they can see, which is a number
 * on a back. Asking them to find "Sunil" in a row of text chips means translating from the number
 * they just read to a name they may never have heard, at the moment they are trying to keep up with
 * play. So the number is the thing shown, drawn as a shirt at the size of a thumb, with the name
 * underneath for anyone who does know it.
 *
 * The shirt is drawn rather than photographed: it is one small inline SVG, it scales, it costs no
 * network request, and it takes the side's colour so the two teams never get confused.
 *
 * Used by every sport in the app. A badminton pair and an eleven-a-side football squad get the same
 * control, because the question — which of these people did it — is the same question.
 */
export interface JerseyPlayer {
  id: string;
  name: string;
  jersey?: string;
  /** Marked out in the grid: already on the pitch, sent off, whatever the sport needs. */
  dimmed?: boolean;
}

/** Initials, for a player with no number yet. Better than an empty shirt. */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Shirt({
  label,
  selected = false,
  side,
}: {
  label: string;
  selected?: boolean;
  side: "a" | "b";
}) {
  // A long label (initials, or a three-digit number) has to shrink or it spills off the shirt.
  const size = label.length > 2 ? 13 : label.length > 1 ? 17 : 20;
  return (
    <svg viewBox="0 0 40 40" className="h-11 w-11" aria-hidden="true" focusable="false">
      {/* Shirt body with sleeves: one path, so it scales cleanly at any size. */}
      <path
        d="M13 5 L20 8 L27 5 L35 10 L31 16 L28 14 V35 H12 V14 L9 16 L5 10 Z"
        fill={selected ? `var(--side-${side})` : "var(--surface-2)"}
        stroke={`var(--side-${side})`}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      <text
        x="20"
        y="26"
        textAnchor="middle"
        fontSize={size}
        fontWeight="700"
        fill={selected ? "#fff" : "var(--foreground)"}
        style={{ fontVariantNumeric: "tabular-nums" }}
      >
        {label}
      </text>
    </svg>
  );
}

export function JerseyPicker({
  players,
  selected,
  onPick,
  label,
  testid,
  side = "a",
  emptyNote,
}: {
  players: JerseyPlayer[];
  selected?: string;
  onPick: (id: string | undefined) => void;
  label: string;
  testid: string;
  /** Which side's colour the shirts take. */
  side?: "a" | "b";
  /** Shown instead of the grid when there is nobody to pick. */
  emptyNote?: string;
}) {
  if (players.length === 0) {
    return emptyNote ? (
      <>
        <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
        <p className="mt-1 text-xs text-muted">{emptyNote}</p>
      </>
    ) : null;
  }

  return (
    <>
      <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <div className="mt-1 flex flex-wrap gap-1.5" data-testid={testid}>
        {players.map((p) => {
          const isSelected = selected === p.id;
          const shirtLabel = p.jersey?.trim() ? p.jersey.trim() : initials(p.name);
          return (
            <button
              key={p.id}
              type="button"
              // The accessible name carries both, so a screen reader and a test can find the player
              // by number or by name — the drawn number alone is invisible to both.
              aria-label={p.jersey?.trim() ? `${p.name}, shirt ${p.jersey.trim()}` : p.name}
              aria-pressed={isSelected}
              onClick={() => onPick(isSelected ? undefined : p.id)}
              data-testid={`jersey-${p.id}`}
              data-jersey={p.jersey?.trim() ?? ""}
              className={`flex w-[4.5rem] flex-col items-center rounded-xl px-1 py-1.5 transition active:scale-95 ${
                isSelected ? "bg-accent/15 ring-2 ring-accent" : "hover:bg-surface-2"
              } ${p.dimmed ? "opacity-40" : ""}`}
            >
              <Shirt label={shirtLabel} selected={isSelected} side={side} />
              <span className="mt-0.5 w-full truncate text-center text-[11px] font-medium leading-tight">
                {p.name}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
}

/**
 * The same grid, but several players can be chosen at once.
 *
 * Kabaddi needs it: a tackle can be made by more than one defender, and the order matters because
 * the first is credited with the points and the rest are assists. So each chosen shirt carries the
 * position it was picked in, which is the only way the scorer can see that they tapped them the
 * wrong way round.
 */
export function JerseyMultiPicker({
  players,
  selected,
  onToggle,
  label,
  testid,
  side = "a",
  note,
}: {
  players: JerseyPlayer[];
  selected: string[];
  onToggle: (id: string) => void;
  label: string;
  testid: string;
  side?: "a" | "b";
  note?: string;
}) {
  if (players.length === 0) return null;

  return (
    <>
      <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-muted">{label}</p>
      <div className="mt-1 flex flex-wrap gap-1.5" data-testid={testid}>
        {players.map((p) => {
          const at = selected.indexOf(p.id);
          const isSelected = at >= 0;
          const shirtLabel = p.jersey?.trim() ? p.jersey.trim() : initials(p.name);
          return (
            <button
              key={p.id}
              type="button"
              aria-label={p.jersey?.trim() ? `${p.name}, shirt ${p.jersey.trim()}` : p.name}
              aria-pressed={isSelected}
              onClick={() => onToggle(p.id)}
              data-testid={`jersey-${p.id}`}
              data-jersey={p.jersey?.trim() ?? ""}
              data-order={isSelected ? at + 1 : ""}
              className={`relative flex w-[4.5rem] flex-col items-center rounded-xl px-1 py-1.5 transition active:scale-95 ${
                isSelected ? "bg-accent/15 ring-2 ring-accent" : "hover:bg-surface-2"
              }`}
            >
              {isSelected && (
                <span className="absolute right-1 top-0.5 rounded-full bg-accent-fill px-1.5 text-[10px] font-bold text-white">
                  {at + 1}
                </span>
              )}
              <Shirt label={shirtLabel} selected={isSelected} side={side} />
              <span className="mt-0.5 w-full truncate text-center text-[11px] font-medium leading-tight">
                {p.name}
              </span>
            </button>
          );
        })}
      </div>
      {note && <p className="mt-1 text-xs text-muted">{note}</p>}
    </>
  );
}
