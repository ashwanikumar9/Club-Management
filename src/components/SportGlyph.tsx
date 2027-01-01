/**
 * One drawn mark for each sport.
 *
 * The same reasoning as Glyph, and more of it: the emoji for these are a wrestler for kabaddi and the
 * same runner for both kho-kho and athletics, so two of the eight sports were told apart only by the
 * word next to them. Each mark here is the thing you would point at: the shuttlecock, the pole, the
 * hurdle.
 */
import type { AnySport } from "@/lib/sports";

const MARKS: Record<AnySport, React.ReactNode> = {
  // A shuttlecock, cork down.
  badminton: (
    <>
      <path d="M9 14.5 6 4.5h12l-3 10" />
      <path d="M10.7 14.5 10 4.5M13.3 14.5l.7-10M7.3 9h9.4" />
      <path d="M8.5 14.5h7v2a3.5 3.5 0 0 1-7 0v-2Z" />
    </>
  ),
  // A bat and the ball.
  table_tennis: (
    <>
      <path d="M15.2 14.2a6.5 6.5 0 1 0-3 2.3l1 .2 4.8 4.3 2.2-2.2-4.6-4.1-.4-.5Z" />
      <path d="m7 15.3 8.2-4.2" />
      <circle cx="19.5" cy="6" r="1.5" />
    </>
  ),
  volleyball: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 12c-.3-3.6 1-6.7 3.9-8.1M12 12c3.3-1.5 6.6-1 8.9 1.2M12 12c-2.9 2.1-4 5.2-3.1 8.4" />
      <path d="M8.3 12.8C7.7 8.8 8.9 5.6 11.3 3.1M14 15.3c3.4 1.5 5.3 1.3 6.3.1M9.5 9.5C6 11 3.9 13.4 3.5 15" />
    </>
  ),
  // Two players locked at the shoulders.
  kabaddi: (
    <>
      <circle cx="6.5" cy="6" r="2" />
      <circle cx="17.5" cy="6" r="2" />
      <path d="M6.5 9.5 9.5 12h5l3-2.5M6.5 9.5 5.5 15l-2 5M17.5 9.5l1 5.5 2 5M5.5 15l4 1.5L9 20.5M18.5 15l-4 1.5.5 4" />
    </>
  ),
  // The pole, and a runner turning round it.
  kho_kho: (
    <>
      <path d="M18 3v18M15.5 21h5" />
      <circle cx="10.5" cy="5" r="2" />
      <path d="M14.5 9.5 11 8.5 7 10l-2 3M11 8.5 9.5 14l3.5 2v4.5M9.5 14l-2 3.5H4" />
    </>
  ),
  football: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m12 8 3.8 2.8-1.4 4.4H9.6l-1.4-4.4L12 8Z" />
      <path d="M12 8V3.2M15.8 10.8l4.6-1.4M14.4 15.2l2.8 3.9M9.6 15.2l-2.8 3.9M8.2 10.8 3.6 9.4" />
    </>
  ),
  // A bat with the ball beside it.
  cricket: (
    <>
      <path d="m13.5 7.5 4 4-8.8 8.3a1.8 1.8 0 0 1-2.5 0l-1.5-1.5a1.8 1.8 0 0 1 0-2.5l8.8-8.3Z" />
      <path d="m15.5 9.5 5-5" />
      <circle cx="18.5" cy="18" r="2" />
    </>
  ),
  // A hurdle: a runner would be kho-kho's mark again.
  athletics: <path d="M5 20V7h14v13M5 11.5h14M3 20h5M16 20h5M9.5 7v4.5M14.5 7v4.5" />,
};

export function SportGlyph({ sport, className = "h-[1.15em] w-[1.15em]" }: { sport: AnySport; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      {MARKS[sport]}
    </svg>
  );
}

/** The mark on a square of the sport's own colour. */
export function SportBadge({ sport, size = "md" }: { sport: AnySport; size?: "sm" | "md" | "lg" }) {
  const box = size === "lg" ? "h-12 w-12 rounded-xl" : size === "sm" ? "h-8 w-8 rounded-lg" : "h-10 w-10 rounded-xl";
  const mark = size === "lg" ? "h-7 w-7" : size === "sm" ? "h-5 w-5" : "h-6 w-6";
  return (
    <span className={`sport-${sport} sport-badge grid shrink-0 place-items-center ${box}`}>
      <SportGlyph sport={sport} className={mark} />
    </span>
  );
}

/** "New cricket match", with the sport's mark: the heading every new-match form shares. */
export function SportHeading({ sport, children }: { sport: AnySport; children: React.ReactNode }) {
  return (
    <h1 className="flex items-center gap-3 text-xl font-bold tracking-tight">
      <SportBadge sport={sport} />
      {children}
    </h1>
  );
}
